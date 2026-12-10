/**
 * The editor says what it is.
 *
 * Phase 5 of the studio UX plan. Four parts:
 *
 *   5.1 the editor names the form being edited
 *   5.2 the two editors and the generator are not peers
 *   5.3 the type dropdown says what a type does
 *   5.4 the generator's empty state is user-facing
 *
 * THE DEFECTS
 *
 * 5.1 The centre column is where the work happens - the widest
 *     column, the only one with an input in it - and it had no
 *     heading of its own. The form's name was in the studio's
 *     header, above the three columns, and in the preview, at the
 *     bottom of a 3,190-px right column. A person editing a form
 *     could not see which one. The outline had a hole in it too:
 *     the studio's h1 was followed by the right column's h2
 *     groups, and the editors started at h3.
 *
 * 5.2 "Paste JSON", "Freeform" and "Generate with AI" sat in one
 *     strip of three tabs. But the first two are two editors for the
 *     SAME form, and the third is a way to START a form - not an
 *     editor at all. The strip said they were three peers.
 *
 * 5.3 The type dropdown listed form.io's own keys - "textfield",
 *     "selectboxes", "phoneNumber". Those are the right identifiers
 *     and the wrong labels for a person.
 *
 * 5.4 The generator's empty state read "No generator is configured.
 *     Pass a `generate` function to the studio to enable this path" -
 *     developer-facing prose, naming a function and a parameter, in
 *     a user-facing surface.
 *
 * THE ONE THING THAT MUST NOT CHANGE
 *
 * The component TYPE VALUES stay exactly form.io's keys. A form
 * authored here has to be a form form.io can open, and that means
 * the schema carries "textfield", not "Text field". Only the label
 * a person reads changes.
 */

import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { FormStudio } from '../src/studio/FormStudio.js';
import { FreeformEditor } from '../src/studio/FreeformEditor.js';
import { GeneratePanel } from '../src/studio/GeneratePanel.js';
import { SchemaEditor } from '../src/studio/SchemaEditor.js';
import {
  COMPONENT_TYPE_LABELS,
  componentTypeLabel,
} from '../src/studio/component-type-labels.js';
import { createMemoryStore } from '../src/core/registry/store.js';
import { addForm, createForm, createRegistry } from '../src/core/registry/registry.js';

const SRC = join(process.cwd(), 'src', 'studio');

/**
 * The component types the freeform editor offers, read from its
 * source.
 *
 * Read from the source rather than repeated here, so this test
 * cannot drift from the list it is about.
 */
function offeredTypes(): string[] {
  const source = readFileSync(join(SRC, 'FreeformEditor.tsx'), 'utf8');
  const start = source.indexOf('const OFFERED_TYPES');
  const end = source.indexOf('];', start);
  const block = source.slice(start, end);
  return [...block.matchAll(/'([a-zA-Z]+)'/g)].map((m) => m[1] as string);
}

/** A form as the registry holds it. */
const FORM = {
  id: 'race-registration',
  name: 'Race Registration',
  description: 'Entrant details.',
  schema: { display: 'form', components: [{ type: 'textfield', key: 'name', label: 'Name' }] },
  templateId: 'catalogue:nq:arctic:light',
  tags: [],
  createdAt: '2026-12-09T12:00:00.000Z',
  updatedAt: '2026-12-09T12:00:00.000Z',
};

/** A registry holding one form, as the studio seeds it. */
function registryWithOneForm() {
  const form = createForm(
    { name: 'Race Registration', schema: { display: 'form', components: [] } },
    [],
  );
  return addForm(createRegistry('Test'), form);
}

/** The templates the editors expect. */
const TEMPLATES = [{ id: 'catalogue:nq:arctic:light', name: 'Arctic' }] as never;

describe('5.1 the editor names the form being edited', () => {
  it('the paste editor says which form it is editing', () => {
    render(
      <SchemaEditor
        form={FORM}
        onSave={() => {}}
        onDirty={() => {}}
        templates={TEMPLATES}
      />,
    );

    // The name is IN the editor, not only in the studio's header.
    expect(screen.getByRole('heading', { name: 'Editing Race Registration' })).toBeDefined();
  });

  it('the structured editor says which form it is editing', () => {
    render(
      <FreeformEditor
        form={FORM}
        onSave={() => {}}
        onDirty={() => {}}
        templates={TEMPLATES}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Editing Race Registration' })).toBeDefined();
  });

  it('a new form says so, rather than naming nothing', () => {
    render(
      <SchemaEditor form={undefined} onSave={() => {}} onDirty={() => {}} templates={TEMPLATES} />,
    );

    expect(screen.getByRole('heading', { name: /Editing a new form/ })).toBeDefined();
  });

  it('the form\'s name is NOT repeated as a second heading', async () => {
    // The studio's h1 is the form's name. The editor's heading says
    // "Editing <name>" - a DIFFERENT accessible name - so a
    // screen-reader person hears two distinct headings, not the same
    // one twice.
    render(<FormStudio store={createMemoryStore(registryWithOneForm())} registryName="Test" />);

    // Select the form - the studio starts with nothing selected, so
    // there is no h1 and no editor until a form is chosen. The list
    // is populated from the store, so the button appears after the
    // first render.
    const list = screen.getByRole('navigation', { name: 'Forms' });
    const open = await within(list).findByRole('button', { name: 'Race Registration' });
    fireEvent.click(open);

    // An EXACT name: the editor's heading is "Editing Race
    // Registration", so an exact match finds only the h1.
    const headings = screen.getAllByRole('heading', { name: 'Race Registration' });
    expect(headings.length).toBe(1);
    expect(headings[0]!.tagName).toBe('H1');

    // And the editor's own heading is a different name.
    const editing = screen.getByRole('heading', { name: 'Editing Race Registration' });
    expect(editing.tagName).toBe('H2');
  });

  it('the generator says it starts a form, not that it edits one', () => {
    render(
      <GeneratePanel form={undefined} onSave={() => {}} onDirty={() => {}} templates={TEMPLATES} />,
    );

    expect(screen.getByRole('heading', { name: 'Start a new form' })).toBeDefined();
  });

  it('the heading is an h2, so the outline has no hole', () => {
    // The studio's h1 is followed by the right column's h2 groups.
    // The editors used to start at h3, which left a hole between
    // them and the h1 for a screen-reader person navigating by
    // heading.
    for (const file of ['SchemaEditor.tsx', 'FreeformEditor.tsx', 'GeneratePanel.tsx']) {
      const source = readFileSync(join(SRC, file), 'utf8');
      const heading = source.match(/<EditorFormHeading\b/);
      expect(heading).toBeTruthy();
    }

    const heading = readFileSync(join(SRC, 'EditorFormHeading.tsx'), 'utf8');
    expect(heading).toMatch(/<h2\b/);
    expect(heading).not.toMatch(/<h3\b/);
  });

  it('the editor heading is rendered by the editors, not only defined', () => {
    // A heading component nobody mounts fixes nothing.
    for (const file of ['SchemaEditor.tsx', 'FreeformEditor.tsx', 'GeneratePanel.tsx']) {
      const source = readFileSync(join(SRC, file), 'utf8');
      expect(source).toMatch(/<EditorFormHeading form=\{form\} mode="(editor|generator)" \/>/);
    }
  });
});

describe('5.2 the two editors and the generator are not peers', () => {
  it('the generator sits in its own tablist', () => {
    const source = readFileSync(join(SRC, 'FormStudio.tsx'), 'utf8');

    // Three tablists: one for the editors, one for the generator, and
    // one for the inspector's sections (Phase 8).
    expect(source.match(/role="tablist"/g)?.length).toBe(3);
  });

  it('the inspector has its own tablist, separate from the authoring modes', () => {
    const source = readFileSync(join(SRC, 'FormStudio.tsx'), 'utf8');

    // Phase 8. The right column's five sections are chosen from a tab
    // strip of their own, so choosing a setting is not choosing an
    // authoring method.
    expect(source).toMatch(/aria-label="Form settings"/);
  });

  it('the two editors share a tablist', () => {
    const source = readFileSync(join(SRC, 'FormStudio.tsx'), 'utf8');
    expect(source).toMatch(/aria-label="Authoring method"/);
    expect(source).toMatch(/aria-label="Start from a description"/);
  });

  it('a separator stands between the editors and the generator', () => {
    const source = readFileSync(join(SRC, 'FormStudio.tsx'), 'utf8');
    expect(source).toMatch(/fx-studio__modes-separator/);
  });

  it('the generator is still a tab, so the panel and keyboard still work', () => {
    render(<FormStudio store={createMemoryStore()} />);

    const generator = screen.getByRole('tab', { name: 'Generate with AI' });
    expect(generator.getAttribute('aria-controls')).toBe('fx-panel-generate');
  });

  it('the two editors are still tabs', () => {
    render(<FormStudio store={createMemoryStore()} />);

    expect(screen.getByRole('tab', { name: 'Paste JSON' })).toBeDefined();
    expect(screen.getByRole('tab', { name: 'Freeform' })).toBeDefined();
  });
});

describe('5.3 the type dropdown says what a type does', () => {
  it('every offered type has a human label', () => {
    const types = offeredTypes();
    expect(types.length).toBe(19);

    for (const type of types) {
      const label = componentTypeLabel(type);
      expect(label).not.toBe(type);
      // A human label starts with a capital; a form.io key never
      // does. (Not "it has a space" - "Password" does not.)
      expect(label[0]).toBe(label[0]!.toUpperCase());
      expect(label).not.toMatch(/[a-z][A-Z]/);
    }
  });

  it('every offered type has a description of what it does', () => {
    for (const type of offeredTypes()) {
      expect(COMPONENT_TYPE_LABELS[type]?.description).toBeTruthy();
    }
  });

  it('the plan\'s labels are the ones used', () => {
    expect(componentTypeLabel('textfield')).toBe('Text field');
    expect(componentTypeLabel('phoneNumber')).toBe('Phone number');
    expect(componentTypeLabel('datetime')).toBe('Date and time');
    expect(componentTypeLabel('hidden')).toBe('Hidden');
  });

  it('the VALUES are still form.io\'s keys', () => {
    // The compatibility contract. The option's value is the type
    // unchanged - only its text is human.
    render(
      <FreeformEditor
        form={FORM}
        onSave={() => {}}
        onDirty={() => {}}
        templates={TEMPLATES}
      />,
    );

    const select = screen.getByLabelText('Type') as HTMLSelectElement;
    const options = [...select.options];

    expect(options.length).toBe(19);
    expect(options.map((o) => o.value)).toContain('textfield');
    expect(options.map((o) => o.value)).toContain('selectboxes');
    expect(options.map((o) => o.value)).toContain('phoneNumber');

    // And the text a person reads is NOT the key.
    const textfield = options.find((o) => o.value === 'textfield');
    expect(textfield?.textContent).toBe('Text field');
    expect(textfield?.textContent).not.toBe('textfield');
  });

  it('choosing a type still writes the key', () => {
    const onSave = vi.fn();
    render(
      <FreeformEditor
        form={FORM}
        onSave={onSave}
        onDirty={() => {}}
        templates={TEMPLATES}
      />,
    );

    const select = screen.getByLabelText('Type') as HTMLSelectElement;
    fireEvent.change(select, { target: { value: 'textarea' } });

    // The form's schema still carries form.io's key.
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    expect(onSave).toHaveBeenCalled();
    const schema = onSave.mock.calls[0]![1] as { components: { type: string }[] };
    // The field is inside the panel the builder wraps the form in,
    // so the key is on the field, not on the top-level component.
    const panel = schema.components[0]!;
    const field = (panel as { components?: { type: string }[] }).components?.[0];
    expect(field?.type).toBe('textarea');
  });

  it('an unknown type still shows something rather than a blank', () => {
    expect(componentTypeLabel('somethingNew')).toBe('somethingNew');
  });
});

describe('5.4 the generator\'s empty state is user-facing', () => {
  it('does not name a function or a parameter', () => {
    render(<GeneratePanel form={undefined} onSave={() => {}} onDirty={() => {}} templates={TEMPLATES} />);

    const text = document.body.textContent ?? '';
    expect(text).not.toMatch(/generate\s*function/);
    expect(text).not.toMatch(/Pass a/);
    expect(text).not.toMatch(/<code>/);
  });

  it('says what the person can do instead', () => {
    render(<GeneratePanel form={undefined} onSave={() => {}} onDirty={() => {}} templates={TEMPLATES} />);

    const text = document.body.textContent ?? '';
    expect(text).toMatch(/model/i);
    expect(text).toMatch(/paste/i);
  });

  it('the developer-facing note is in the source, not the face', () => {
    const source = readFileSync(join(SRC, 'GeneratePanel.tsx'), 'utf8');
    // The explanation of WHY the studio has no model is a note for
    // whoever reads the source - it must not be rendered.
    expect(source).toMatch(/developer-facing/i);
  });
});
