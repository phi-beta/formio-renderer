/**
 * Tests for the studio.
 *
 * The load-bearing property is the brief's "clean option that displays no
 * governance or management controls": the studio's preview renders the form
 * through the SAME `<FormRenderer>` a consumer would use standalone, so
 * the preview and the published form are the same thing.
 */

import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FormStudio } from '../src/studio/FormStudio.js';
import { FormRenderer } from '../src/react/FormRenderer.js';
import { createMemoryStore } from '../src/core/registry/store.js';
import { createForm, createRegistry, addForm } from '../src/core/registry/registry.js';

const SCHEMA = {
  title: 'Race Registration',
  name: 'raceRegistration',
  type: 'form',
  display: 'form',
  components: [
    {
      type: 'panel',
      key: 'entrantInfo',
      title: 'Entrant Info',
      input: false,
      components: [
        {
          label: 'First Name',
          key: 'firstName',
          type: 'textfield',
          input: true,
          validate: { required: true },
        },
      ],
    },
    { type: 'button', label: 'Submit', key: 'submit', input: true },
  ],
};

/** A registry holding one form. */
function registryWithOneForm() {
  const form = createForm({ name: 'Race Registration', schema: SCHEMA }, []);
  return addForm(createRegistry('Test'), form);
}

describe('FormStudio', () => {
  it('renders the studio chrome and the form list', async () => {
    const store = createMemoryStore(registryWithOneForm());
    render(<FormStudio store={store} registryName="Test" />);

    expect(screen.getByRole('heading', { name: 'Form studio' })).toBeDefined();
    const list = screen.getByRole('navigation', { name: 'Forms' });
    // Exact name: the delete button is named 'Delete Race Registration',
    // so a loose regex would match it too.
    expect(await within(list).findByRole('button', { name: 'Race Registration' })).toBeDefined();
  });

  it('lists every form in the registry', async () => {
    let registry = createRegistry('Test');
    registry = addForm(registry, createForm({ name: 'First', schema: SCHEMA }, []));
    registry = addForm(registry, createForm({ name: 'Second', schema: SCHEMA }, []));

    render(<FormStudio store={createMemoryStore(registry)} registryName="Test" />);

    const list = screen.getByRole('navigation', { name: 'Forms' });
    expect(await within(list).findByRole('button', { name: 'First' })).toBeDefined();
    expect(within(list).getByRole('button', { name: 'Second' })).toBeDefined();
  });

  it('offers the three authoring methods', () => {
    render(<FormStudio store={createMemoryStore()} />);
    expect(screen.getByRole('tab', { name: 'Paste JSON' })).toBeDefined();
    expect(screen.getByRole('tab', { name: 'Freeform' })).toBeDefined();
    expect(screen.getByRole('tab', { name: 'Generate with AI' })).toBeDefined();
  });

  it('switches between authoring methods', async () => {
    render(<FormStudio store={createMemoryStore()} />);
    await userEvent.click(screen.getByRole('tab', { name: 'Freeform' }));
    expect(screen.getByText('Add field')).toBeDefined();

    await userEvent.click(screen.getByRole('tab', { name: 'Generate with AI' }));
    expect(screen.getByText(/Describe the form you want/)).toBeDefined();
  });

  it('reports that no generator is configured', async () => {
    render(<FormStudio store={createMemoryStore()} />);
    await userEvent.click(screen.getByRole('tab', { name: 'Generate with AI' }));
    // The copy is user-facing: it says generation needs a model and
    // what the person can do instead. It used to name a `generate`
    // function and a parameter, which is developer-facing prose in a
    // user-facing surface.
    expect(screen.getByText(/Generating needs a model/)).toBeDefined();
    expect(screen.getByText(/paste a Form.io schema/i)).toBeDefined();
  });

  it('validates a pasted schema and reports problems', async () => {
    render(<FormStudio store={createMemoryStore()} />);
    const textarea = screen.getByLabelText('Form.io JSON');
    // `paste` rather than `type`: userEvent.type() treats `{` and `[` as
    // special-key syntax, so a JSON payload cannot be typed literally.
    await userEvent.click(textarea);
    await userEvent.paste('{ not json');

    await waitFor(() => {
      expect(screen.getByText(/not valid JSON/i)).toBeDefined();
    });
  });

  it('saves a pasted schema into the registry', async () => {
    const store = createMemoryStore();
    render(<FormStudio store={store} registryName="Test" />);

    await userEvent.type(screen.getByLabelText('Name'), 'My Form');
    await userEvent.click(screen.getByLabelText('Form.io JSON'));
    await userEvent.paste(JSON.stringify(SCHEMA));

    const save = await screen.findByRole('button', { name: 'Create form' });
    await waitFor(() => {
      expect((save as HTMLButtonElement).disabled).toBe(false);
    });
    await userEvent.click(save);

    await waitFor(async () => {
      const snapshot = store.snapshot();
      expect(snapshot.forms).toHaveLength(1);
      expect(snapshot.forms[0]?.name).toBe('My Form');
    });
  });

  it('renders the preview of the selected form', async () => {
    render(<FormStudio store={createMemoryStore(registryWithOneForm())} registryName="Test" />);

    // The preview renders the form's own fields. The preview
    // SUPPRESSES the renderer's title, so the only heading called
    // "Race Registration" is the studio's h1.
    expect(await screen.findByRole('heading', { name: 'Race Registration', level: 1 })).toBeDefined();
    expect(screen.getByLabelText(/First Name/)).toBeDefined();
  });

  it('shows the template picker with swatches', async () => {
    render(<FormStudio store={createMemoryStore(registryWithOneForm())} registryName="Test" />);
    await screen.findByRole('heading', { name: 'Race Registration', level: 1 });
    const aside = document.querySelector('.fx-studio__aside')!;
    expect(within(aside as HTMLElement).getByRole('radiogroup', { name: 'Template' })).toBeDefined();
  });
});

describe('the clean rendering option', () => {
  it('the standalone renderer carries no authoring controls', () => {
    render(<FormRenderer schema={SCHEMA} />);

    // The form renders...
    expect(screen.getByRole('heading', { name: 'Race Registration' })).toBeDefined();
    expect(screen.getByLabelText(/First Name/)).toBeDefined();

    // ...and carries NONE of the studio's management chrome.
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.queryByRole('radiogroup', { name: 'Template' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Delete/ })).toBeNull();
    expect(screen.queryByRole('navigation', { name: 'Forms' })).toBeNull();
    expect(screen.queryByText('Form studio')).toBeNull();
  });

  it('the studio preview carries no authoring controls either', async () => {
    render(<FormStudio store={createMemoryStore(registryWithOneForm())} registryName="Test" />);
    await screen.findByRole('heading', { name: 'Race Registration', level: 1 });

    // The preview region has the form, but the management controls live
    // outside it. The preview is the same component the clean renderer uses.
    const preview = document.querySelector('.fx-preview')!;
    expect(preview.querySelector('[role="tablist"]')).toBeNull();
    expect(preview.querySelector('.fx-studio')).toBeNull();
  });

  it('applies the template as CSS custom properties on the form root', () => {
    const { container } = render(<FormRenderer schema={SCHEMA} templateId="noetroniq-dark" />);
    const root = container.querySelector('.fx-form') as HTMLElement;
    expect(root.dataset.fxTemplate).toBe('noetroniq-dark');
    expect(root.style.getPropertyValue('--fx-background')).toBe('#001f3f');
    expect(root.style.getPropertyValue('--fx-accent')).toBe('#d4af37');
  });

  it('applies the template layout options as class names', () => {
    const { container } = render(<FormRenderer schema={SCHEMA} templateId="neutral-compact" />);
    const root = container.querySelector('.fx-form') as HTMLElement;
    expect(root.className).toContain('fx-form--template-plain');
    expect(root.className).toContain('fx-form--density-compact');
    expect(root.className).toContain('fx-form--labels-inline');
  });
});

describe('the LLM authoring path', () => {
  it('calls the caller-supplied generator and validates the draft', async () => {
    const generate = vi.fn(async () => ({
      title: 'Generated Form',
      fields: [
        { label: 'Name', type: 'textfield', required: true },
        { label: 'Email', type: 'email', validation: 'email' },
      ],
    }));

    render(<FormStudio store={createMemoryStore()} generate={generate} />);
    await userEvent.click(screen.getByRole('tab', { name: 'Generate with AI' }));
    await userEvent.type(screen.getByLabelText('Describe the form you want'), 'a contact form');
    await userEvent.click(screen.getByRole('button', { name: 'Generate form' }));

    await waitFor(() => {
      expect(generate).toHaveBeenCalledWith('a contact form');
    });
    expect(await screen.findByRole('button', { name: /Create form from the draft/ })).toBeDefined();
  });

  it('reports a draft that fails validation', async () => {
    const generate = vi.fn(async () => ({
      title: 'Broken',
      fields: [{ label: 'Fancy', type: 'signature-pad' }],
    }));

    render(<FormStudio store={createMemoryStore()} generate={generate} />);
    await userEvent.click(screen.getByRole('tab', { name: 'Generate with AI' }));
    await userEvent.type(screen.getByLabelText('Describe the form you want'), 'a broken form');
    await userEvent.click(screen.getByRole('button', { name: 'Generate form' }));

    expect(await screen.findByText(/Problems with the generated form/)).toBeDefined();
    expect(screen.getByText(/does not support/)).toBeDefined();
  });

  it('surfaces an error from the generator', async () => {
    const generate = vi.fn(async () => {
      throw new Error('The model is unavailable.');
    });

    render(<FormStudio store={createMemoryStore()} generate={generate} />);
    await userEvent.click(screen.getByRole('tab', { name: 'Generate with AI' }));
    await userEvent.type(screen.getByLabelText('Describe the form you want'), 'a form');
    await userEvent.click(screen.getByRole('button', { name: 'Generate form' }));

    expect(await screen.findByRole('alert')).toBeDefined();
    expect(screen.getByText('The model is unavailable.')).toBeDefined();
  });
});
