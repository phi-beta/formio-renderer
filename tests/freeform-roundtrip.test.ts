/**
 * A form authored in the freeform editor must survive a round trip.
 *
 * The editor is a different view of the same schema, so opening a
 * form in the editor and saving it again must not lose anything the
 * editor can express. It used to: the editor read a form's fields
 * back without their sections, so a form with sections came back as
 * one flat list, and saving it flattened the form.
 */

import { describe, expect, it } from 'vitest';

import { readFieldsFrom } from '../src/studio/FreeformEditor.js';
import { buildSchemaFromSpec } from '../src/core/authoring/authoring.js';
import type { FormDefinition } from '../src/core/registry/registry.js';

function formWith(schema: unknown): FormDefinition {
  return {
    id: 'f1',
    name: 'A form',
    schema,
    templateId: 'noetroniq-light',
  } as unknown as FormDefinition;
}

describe('reading a form back into the editor', () => {
  it('reads a field\'s section from the panel it sits in', () => {
    const schema = buildSchemaFromSpec({
      title: 'A form',
      fields: [
        { label: 'Full name', section: 'Contact details' },
        { label: 'Email', section: 'Contact details' },
        { label: 'Notes', section: 'Anything else' },
      ],
    }).schema;

    const fields = readFieldsFrom(formWith(schema));
    expect(fields.map((field) => field.label)).toEqual([
      'Full name',
      'Email',
      'Notes',
    ]);
    expect(fields[0]?.section).toBe('Contact details');
    expect(fields[2]?.section).toBe('Anything else');
  });

  it('reads the properties a field carries', () => {
    const schema = buildSchemaFromSpec({
      title: 'A form',
      fields: [
        {
          label: 'Notes',
          type: 'textarea',
          description: 'Anything to add',
          placeholder: 'Optional',
          rows: 6,
          defaultValue: '',
        },
        { label: 'Amount', type: 'number', prefix: '$', suffix: 'CAD', min: 0, max: 100 },
        { label: 'Choices', type: 'selectboxes', options: ['A', 'B'], multiple: true },
        { label: 'Secret', type: 'password', hidden: true, readOnly: true },
      ],
    }).schema;

    const fields = readFieldsFrom(formWith(schema));

    expect(fields[0]?.description).toBe('Anything to add');
    expect(fields[0]?.placeholder).toBe('Optional');
    expect(fields[0]?.rows).toBe(6);

    expect(fields[1]?.prefix).toBe('$');
    expect(fields[1]?.suffix).toBe('CAD');
    expect(fields[1]?.min).toBe(0);
    expect(fields[1]?.max).toBe(100);

    expect(fields[2]?.options).toEqual(['A', 'B']);
    expect(fields[2]?.multiple).toBe(true);

    expect(fields[3]?.hidden).toBe(true);
    expect(fields[3]?.readOnly).toBe(true);
  });

  it('ROUND TRIPS: a form with sections comes back with its sections', () => {
    // REGRESSION. The editor used to drop the sections, so saving a
    // form that had them flattened it into one panel.
    const original = buildSchemaFromSpec({
      title: 'A form',
      fields: [
        { label: 'Full name', section: 'Contact details' },
        { label: 'Email', section: 'Contact details' },
        { label: 'Notes', section: 'Anything else' },
      ],
    }).schema;

    // Read it back, then build it again - the shape a person gets
    // when they open a form and save it.
    const fields = readFieldsFrom(formWith(original));
    const rebuilt = buildSchemaFromSpec({
      title: 'A form',
      fields,
    }).schema;

    const panelsOf = (schema: unknown): Array<Record<string, unknown>> =>
      (schema as { components: Array<Record<string, unknown>> }).components.filter(
        (component) => component.type === 'panel',
      );

    expect(panelsOf(rebuilt).map((panel) => panel.title)).toEqual(
      panelsOf(original).map((panel) => panel.title),
    );
  });

  it('ROUND TRIPS: the number of fields is unchanged', () => {
    const original = buildSchemaFromSpec({
      title: 'A form',
      fields: [
        { label: 'A', type: 'textfield' },
        { label: 'B', type: 'textarea' },
        { label: 'C', type: 'select', options: ['X', 'Y'] },
      ],
    }).schema;

    const fields = readFieldsFrom(formWith(original));
    expect(fields).toHaveLength(3);
  });

  it('does NOT read the submit button as a field', () => {
    const schema = buildSchemaFromSpec({
      title: 'A form',
      fields: [{ label: 'A' }],
    }).schema;

    const fields = readFieldsFrom(formWith(schema));
    expect(fields.some((field) => field.type === 'button')).toBe(false);
  });
});
