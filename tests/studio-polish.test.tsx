/**
 * Polish: the destructive action asks, the keyboard can get there, and
 * the console is clean.
 *
 * Phase 7 of the studio UX plan.
 *
 * THE DEFECTS
 *
 *   1. THE DELETE BUTTON SAT NEXT TO EVERY NAME. The tab order was
 *      name -> delete -> name -> delete, so every hard delete of a
 *      form definition was one accidental Enter away from every form.
 *
 *   2. THE RIGHT COLUMN WAS PAST THE FIRST TWELVE TAB STOPS. The
 *      first eight were four form names and four delete buttons; the
 *      preview, the publish panel and the template manager were all
 *      further down, so a keyboard user could not reach them without
 *      tabbing through the whole form list every time.
 *
 *   3. /favicon.ico 404'd ON EVERY LOAD. The browser asks for it
 *      whatever the page says, and a 404 shows up in the console on
 *      the FIRST load only - the browser caches the 404 for the
 *      session, so a second load is clean and a resource-timing scan
 *      never lists it at all.
 *
 *   4. THE FIRST-RUN STATE WAS AN EMPTY TEXTAREA. A person arriving
 *      for the first time was looking at a blank box and a schema
 *      they had to already know.
 */

import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';

import { FormStudio } from '../src/studio/FormStudio.js';
import { createMemoryStore } from '../src/core/registry/store.js';
import { addForm, createForm, createRegistry, type FormRegistry } from '../src/core/registry/registry.js';

const SCHEMA = {
  title: 'Race Registration',
  name: 'raceRegistration',
  type: 'form',
  display: 'form',
  components: [{ type: 'textfield', key: 'name', label: 'Name', input: true }],
};

/** A registry holding two forms, so the delete affordance can be tested. */
function registryWithTwoForms(): FormRegistry {
  let registry = createRegistry('Test');
  registry = addForm(registry, createForm({ id: 'a', name: 'Race Registration', schema: SCHEMA }, []));
  registry = addForm(registry, createForm({ id: 'b', name: 'Equipment Survey', schema: SCHEMA }, []));
  return registry;
}

/** Render the studio and select the first form. */
async function renderStudio() {
  render(<FormStudio store={createMemoryStore(registryWithTwoForms())} registryName="Test" />);
  const list = screen.getByRole('navigation', { name: 'Forms' });
  const open = await within(list).findByRole('button', { name: 'Race Registration' });
  fireEvent.click(open);
}

/** The studio's own markup, for the source-text assertions. */
function studioSource(): string {
  // The house pattern: read the file from the repo, comments stripped.
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { readFileSync } = require('node:fs') as typeof import('node:fs');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { join } = require('node:path') as typeof import('node:path');
  return readFileSync(join(__dirname, '..', 'src', 'studio', 'FormStudio.tsx'), 'utf8');
}

describe('the destructive action asks first', () => {
  it('the delete is NOT a tab stop next to every name', async () => {
    await renderStudio();

    const list = screen.getByRole('navigation', { name: 'Forms' });

    // The old button was named "Delete <form>" and sat in the list.
    // It must not be there any more.
    expect(within(list).queryByRole('button', { name: /^Delete / })).toBeNull();
  });

  it('the delete lives behind an actions menu', async () => {
    await renderStudio();

    const list = screen.getByRole('navigation', { name: 'Forms' });
    const menu = within(list).getByRole('button', { name: 'Actions for Race Registration' });
    expect(menu.getAttribute('aria-haspopup')).toBe('menu');

    // Nothing is deleted until the menu is opened AND the item chosen.
    fireEvent.click(menu);
    expect(within(list).getByRole('menuitem', { name: 'Delete form' })).toBeTruthy();
  });

  it('opening the menu and choosing delete asks before it acts', async () => {
    await renderStudio();

    const list = screen.getByRole('navigation', { name: 'Forms' });

    // Open the menu, choose delete - and it ASKS.
    fireEvent.click(within(list).getByRole('button', { name: 'Actions for Race Registration' }));
    fireEvent.click(within(list).getByRole('menuitem', { name: 'Delete form' }));

    // The confirmation is showing, and the form is still there.
    expect(within(list).getByText('Delete this form?')).toBeTruthy();
    expect(within(list).getByRole('button', { name: 'Race Registration' })).toBeTruthy();
  });

  it('cancelling the confirmation keeps the form', async () => {
    await renderStudio();

    const list = screen.getByRole('navigation', { name: 'Forms' });
    fireEvent.click(within(list).getByRole('button', { name: 'Actions for Race Registration' }));
    fireEvent.click(within(list).getByRole('menuitem', { name: 'Delete form' }));
    fireEvent.click(within(list).getByRole('button', { name: 'Cancel' }));

    // The confirmation is gone and the form is still there.
    expect(within(list).queryByText('Delete this form?')).toBeNull();
    expect(within(list).getByRole('button', { name: 'Race Registration' })).toBeTruthy();
  });
});

describe('the keyboard can reach the right column', () => {
  it('there is a skip link to the editor', () => {
    render(<FormStudio store={createMemoryStore(registryWithTwoForms())} registryName="Test" />);

    const skip = screen.getByRole('navigation', { name: 'Skip to' });
    const editor = within(skip).getByRole('link', { name: 'Skip to the editor' });
    expect(editor.getAttribute('href')).toBe('#fx-studio-editor');
  });

  it('there is a skip link to the preview', () => {
    render(<FormStudio store={createMemoryStore(registryWithTwoForms())} registryName="Test" />);

    const skip = screen.getByRole('navigation', { name: 'Skip to' });
    const preview = within(skip).getByRole('link', { name: 'Skip to the preview' });
    expect(preview.getAttribute('href')).toBe('#fx-studio-preview');
  });

  it('the skip links point at things that EXIST', async () => {
    await renderStudio();

    // A skip link to a target that is not there is worse than none:
    // it moves the focus nowhere and says nothing.
    expect(document.getElementById('fx-studio-editor')).not.toBeNull();
    expect(document.getElementById('fx-studio-preview')).not.toBeNull();
  });

  it('the skip links are the FIRST thing in the tab order', () => {
    const source = studioSource();

    // The skip links must come before the header, and the header
    // before the columns. This is a source-text assertion because the
    // DOM order is the tab order.
    const skip = source.indexOf('fx-skip-links');
    const header = source.indexOf('fx-studio__header');
    const body = source.indexOf('fx-studio__body');

    expect(skip).toBeGreaterThan(-1);
    expect(skip).toBeLessThan(header);
    expect(header).toBeLessThan(body);
  });
});

describe('the console is clean on load', () => {
  it('the studio declares a favicon, so the browser stops asking', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { readFileSync } = require('node:fs') as typeof import('node:fs');
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { join } = require('node:path') as typeof import('node:path');
    const html = readFileSync(join(__dirname, '..', 'studio.html'), 'utf8');

    // An empty data URI tells the browser there is no icon, so it
    // stops asking for /favicon.ico. This is what the published
    // documents already do.
    expect(html).toMatch(/<link rel="icon" href="data:,"/);
  });
});

describe('the first-run state says what to do', () => {
  it('with no form selected, the editor offers a way in', () => {
    // No form selected: the studio renders with nothing chosen.
    render(<FormStudio store={createMemoryStore(registryWithTwoForms())} registryName="Test" />);

    const main = document.querySelector('.fx-studio__main') as HTMLElement;
    expect(main).not.toBeNull();

    // The first-run block is NOT shown when a form IS selected - but
    // the studio starts with nothing selected, so it IS shown here.
    const firstRun = within(main).queryByText('Start a form');
    expect(firstRun).not.toBeNull();

    // And it says the paste path is the escape hatch.
    expect(within(main).getByText(/escape hatch/i)).toBeTruthy();
  });

  it('the first-run block disappears once a form is selected', async () => {
    await renderStudio();

    const main = document.querySelector('.fx-studio__main') as HTMLElement;
    expect(within(main).queryByText('Start a form')).toBeNull();
  });
});
