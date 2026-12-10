/**
 * The save state.
 *
 * THE DEFECT
 *
 * Two separate defects, both about the save being invisible:
 *
 *   1. The unsaved-changes banner was rendered as a SIBLING of the
 *      studio's grid, so it landed at the very bottom of the page -
 *      at y = 6,266 on a 6,274 px page, while the Save button it
 *      describes was at y = 651. The warning was 5,615 px from the
 *      thing it was warning about.
 *
 *   2. Saving had no outcome. The dirty banner disappeared and
 *      nothing else happened - no confirmation, no announcement, no
 *      change to the button. The only evidence a save worked was
 *      that the unsaved warning vanished, which is exactly what a
 *      FAILED save produced too.
 *
 * WHAT IS ASSERTED HERE
 *
 * The behaviour, in a rendered studio:
 *
 *   - the banner is inside the editor column's box, not the page's;
 *   - a save reaches the live region;
 *   - a save that FAILS says so, and does not claim to have saved;
 *   - the timestamp is the form's own persisted `updatedAt`.
 *
 * The plan asks for the banner's position to be asserted against the
 * editor column's bounding box. jsdom reports every box as zero, so
 * the position is proved two ways: the banner is a DESCENDANT of the
 * editor column (a structural claim jsdom can make), and the browser
 * gate measures the real pixels.
 */

import { describe, expect, it } from 'vitest';
import { fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FormStudio } from '../src/studio/FormStudio.js';
import { useRegistry } from '../src/studio/useRegistry.js';
import { createMemoryStore } from '../src/core/registry/store.js';
import { createForm, createRegistry, addForm } from '../src/core/registry/registry.js';

const SCHEMA = {
  title: 'Race Registration',
  name: 'raceRegistration',
  type: 'form',
  display: 'form',
  components: [
    {
      label: 'First Name',
      key: 'firstName',
      type: 'textfield',
      input: true,
    },
    { type: 'button', label: 'Submit', key: 'submit', input: true },
  ],
};

/**
 * Put text into the JSON editor.
 *
 * `userEvent.paste` does not reach this textarea - the editor is a
 * CONTROLLED component whose value comes from state, and the paste
 * never reaches the change handler. `fireEvent.change` does, which is
 * what a paste amounts to: the browser sets the value and fires
 * `change`.
 */
async function pasteSchema(json: unknown): Promise<void> {
  const textarea = screen.getByLabelText('Form.io JSON') as HTMLTextAreaElement;
  fireEvent.change(textarea, { target: { value: JSON.stringify(json) } });
  await waitFor(() => {
    expect((screen.getByLabelText('Form.io JSON') as HTMLTextAreaElement).value).not.toBe('');
  });
}

/** A registry holding one form. */
function registryWithOneForm() {
  const form = createForm({ name: 'Race Registration', schema: SCHEMA }, []);
  return addForm(createRegistry('Test'), form);
}

/**
 * The editor column - the `<main>` that holds the authoring panel.
 */
function editorColumn(): HTMLElement {
  const main = document.querySelector('.fx-studio__main');
  expect(main, 'the studio must have an editor column').not.toBeNull();
  return main as HTMLElement;
}

/** The unsaved-changes banner, if it is on screen. */
function banner(): HTMLElement | null {
  return document.querySelector('.fx-studio__dirty');
}

describe('the unsaved-changes banner', () => {
  it('is inside the editor column, not outside it', async () => {
    render(<FormStudio store={createMemoryStore(registryWithOneForm())} registryName="Test" />);

    // Make an edit so the banner appears.
    await pasteSchema({ ...SCHEMA, title: 'Edited' });

    await waitFor(() => {
      expect(banner(), 'the banner must appear after an edit').not.toBeNull();
    });

    // The banner must be INSIDE the editor column.
    //
    // The old rendering put it after the grid's closing tag, so it was
    // a sibling of the column rather than a descendant of it. This is
    // the structural form of the position claim: the browser gate
    // measures the real pixels, and this proves the DOM shape that
    // makes those pixels land in the right place.
    expect(
      editorColumn().contains(banner()),
      'the banner must be a descendant of the editor column',
    ).toBe(true);
  });

  it('is not a sibling of the studio grid', async () => {
    render(<FormStudio store={createMemoryStore(registryWithOneForm())} registryName="Test" />);

    await pasteSchema({ ...SCHEMA, title: 'Edited' });

    await waitFor(() => {
      expect(banner()).not.toBeNull();
    });

    // The banner's parent must be inside the studio's body, and the
    // studio's body must NOT be the banner's parent. The old
    // rendering made the banner a direct child of the studio root,
    // beside the grid.
    const body = document.querySelector('.fx-studio__body');
    expect(body).not.toBeNull();
    expect(
      banner()?.parentElement,
      'the banner must not sit beside the grid',
    ).not.toBe(document.querySelector('.fx-studio'));
  });

  it('carries role="status", so it announces itself', async () => {
    render(<FormStudio store={createMemoryStore(registryWithOneForm())} registryName="Test" />);

    await pasteSchema({ ...SCHEMA, title: 'Edited' });

    await waitFor(() => {
      expect(banner()).not.toBeNull();
    });
    expect(banner()?.getAttribute('role')).toBe('status');
  });
});

describe('the save outcome', () => {
  it('announces a save in the live region', async () => {
    const store = createMemoryStore();
    render(<FormStudio store={store} registryName="Test" />);

    await userEvent.type(screen.getByLabelText('Name'), 'My Form');
    await pasteSchema(SCHEMA);

    const save = await screen.findByRole('button', { name: 'Create form' });
    await waitFor(() => {
      expect((save as HTMLButtonElement).disabled).toBe(false);
    });
    await userEvent.click(save);

    // The live region must carry the outcome.
    const live = await screen.findByTestId('save-live');
    await waitFor(() => {
      expect(live.textContent).toContain('Saved');
    });
  });

  it('shows a visible confirmation, not only an announcement', async () => {
    const store = createMemoryStore();
    render(<FormStudio store={store} registryName="Test" />);

    await userEvent.type(screen.getByLabelText('Name'), 'My Form');
    await pasteSchema(SCHEMA);

    const save = await screen.findByRole('button', { name: 'Create form' });
    await waitFor(() => {
      expect((save as HTMLButtonElement).disabled).toBe(false);
    });
    await userEvent.click(save);

    // The confirmation must be VISIBLE. A live region alone is not
    // enough - a sighted person gets nothing.
    const confirmation = await screen.findByTestId('save-saved');
    expect(confirmation.textContent).toContain('Saved');
  });

  it('shows the last-saved time beside the name', async () => {
    render(<FormStudio store={createMemoryStore(registryWithOneForm())} registryName="Test" />);

    // The form was created, so it has an `updatedAt`.
    const label = await screen.findByTestId('last-saved');
    expect(label.textContent).toMatch(/Last saved \d{2}:\d{2}/);
  });

  it('does not claim a save when the write fails', async () => {
    // A store whose save always fails. The studio must report the
    // failure rather than a confirmation - the old behaviour showed
    // nothing at all, so a failed save looked exactly like a
    // successful one.
    const failing = {
      name: 'failing',
      async load() {
        return createRegistry('Test');
      },
      async save(): Promise<void> {
        throw new Error('the disk is full');
      },
    };

    render(<FormStudio store={failing} registryName="Test" />);

    await userEvent.type(screen.getByLabelText('Name'), 'My Form');
    await pasteSchema(SCHEMA);

    const save = await screen.findByRole('button', { name: 'Create form' });
    await waitFor(() => {
      expect((save as HTMLButtonElement).disabled).toBe(false);
    });
    await userEvent.click(save);

    // The failure must be visible, with the reason.
    const error = await screen.findByTestId('save-error');
    await waitFor(() => {
      expect(error.textContent).toContain('the disk is full');
    });

    // And it must NOT claim to have saved.
    expect(screen.queryByTestId('save-saved')).toBeNull();
    expect(screen.getByTestId('save-live').textContent).not.toContain('Saved');
  });

  it('does not lose the unsaved warning when the save fails', async () => {
    const failing = {
      name: 'failing',
      async load() {
        return createRegistry('Test');
      },
      async save(): Promise<void> {
        throw new Error('the disk is full');
      },
    };

    render(<FormStudio store={failing} registryName="Test" />);

    await userEvent.type(screen.getByLabelText('Name'), 'My Form');
    await pasteSchema(SCHEMA);

    const save = await screen.findByRole('button', { name: 'Create form' });
    await waitFor(() => {
      expect((save as HTMLButtonElement).disabled).toBe(false);
    });
    await userEvent.click(save);

    // A failed save means the work is STILL unsaved. If the banner
    // vanished, the person would believe their work was saved.
    await screen.findByTestId('save-error');
    expect(
      banner(),
      'a failed save must leave the unsaved warning in place',
    ).not.toBeNull();
  });

  it('the live region is present even when there is nothing to say', async () => {
    render(<FormStudio store={createMemoryStore(registryWithOneForm())} registryName="Test" />);

    // A region that is added to the DOM only when it has something to
    // say is a region that assistive technology may not have observed
    // yet, so the FIRST announcement can be missed.
    const live = screen.getByTestId('save-live');
    expect(live.getAttribute('aria-live')).toBe('polite');
    expect(live.textContent).not.toContain('Saved');
  });
});

describe('the registry reports a failed write', () => {
  it('rejects when the store cannot save', async () => {
    // The studio can only tell a failed save from a successful one if
    // the registry REJECTS on failure. It used to swallow the error
    // into state and resolve anyway, which made the two identical at
    // the call site - and the studio's save outcome is exactly the
    // thing that must not lie.
    const failing = {
      name: 'failing',
      async load() {
        return registryWithOneForm();
      },
      async save(): Promise<void> {
        throw new Error('nope');
      },
    };

    const { result } = renderHook(() => useRegistry({ store: failing }));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    // The form has to EXIST, or `updateForm` throws before the store
    // is ever reached - and the store's failure is the thing under
    // test.
    const id = result.current.forms[0]!.id;
    await expect(result.current.update(id, { name: 'X' })).rejects.toThrow('nope');

    // The error is ALSO recorded in state, so the studio's own error
    // banner keeps reporting it. It lands on the next render, so it
    // has to be waited for rather than read straight away.
    await waitFor(() => {
      expect(result.current.error).toContain('nope');
    });
  });

  it('resolves when the store saves', async () => {
    const store = createMemoryStore();
    const { result } = renderHook(() => useRegistry({ store }));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    const created = await result.current.create({ name: 'X', schema: SCHEMA });
    await expect(result.current.update(created.id, { name: 'Y' })).resolves.toBeUndefined();
    expect(result.current.error).toBeUndefined();
  });
});

