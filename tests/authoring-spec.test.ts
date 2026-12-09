/**
 * The builder turns a spec into form.io's JSON.
 *
 * Three things changed when the spec model was extended, and each is
 * a behaviour a person relies on:
 *
 *   - SECTIONS. A field names the section it sits in. The old model
 *     had a flat list plus a `groups` array and assigned fields to
 *     groups by round-robin, so the author's grouping was honoured
 *     only by accident.
 *   - CAPABILITY. The properties a field carries are emitted only
 *     when they apply to its type.
 *   - CONDITIONS. A field's conditions become form.io's own
 *     conditional - the simple form for one comparison, JSON Logic
 *     for more.
 */

import { describe, expect, it } from 'vitest';

import { buildSchemaFromSpec } from '../src/core/authoring/authoring.js';
import { resolveSections, type FormSpec } from '../src/core/authoring/spec.js';

function spec(overrides: Partial<FormSpec> = {}): FormSpec {
  return {
    title: 'A form',
    fields: [],
    ...overrides,
  };
}

/** The components of the form, with the submit button removed. */
function panelsOf(schema: unknown): Array<Record<string, unknown>> {
  const components = (schema as { components: Array<Record<string, unknown>> }).components;
  return components.filter((component) => component.type === 'panel');
}

/** The fields of the first panel. */
function fieldsOf(schema: unknown): Array<Record<string, unknown>> {
  const panel = panelsOf(schema)[0];
  return (panel?.components ?? []) as Array<Record<string, unknown>>;
}

describe('sections', () => {
  it('puts a field in the section it names', () => {
    const schema = buildSchemaFromSpec(
      spec({
        fields: [
          { label: 'Full name', section: 'Contact details' },
          { label: 'Email', section: 'Contact details' },
          { label: 'Notes', section: 'Anything else' },
        ],
      }),
    ).schema;

    const panels = panelsOf(schema);
    expect(panels.map((panel) => panel.title)).toEqual([
      'Contact details',
      'Anything else',
    ]);
    expect(panels[0]?.components).toHaveLength(2);
    expect(panels[1]?.components).toHaveLength(1);
  });

  it('puts a field with no section in the form\'s own section', () => {
    const schema = buildSchemaFromSpec(
      spec({
        title: 'A form',
        fields: [{ label: 'Unfiled' }],
      }),
    ).schema;
    expect(panelsOf(schema)[0]?.title).toBe('A form');
  });

  it('keeps the sections in the order they are first mentioned', () => {
    // The order the sections are mentioned, not the order the fields
    // happen to be in.
    const schema = buildSchemaFromSpec(
      spec({
        fields: [
          { label: 'One', section: 'Second' },
          { label: 'Two', section: 'First' },
          { label: 'Three', section: 'Second' },
        ],
      }),
    ).schema;
    expect(panelsOf(schema).map((panel) => panel.title)).toEqual(['Second', 'First']);
  });

  it('does NOT assign fields to sections round-robin', () => {
    // REGRESSION. The old builder did `index % groupCount`, so three
    // fields and two groups put fields 1 and 3 together regardless of
    // what the author meant.
    const schema = buildSchemaFromSpec(
      spec({
        fields: [
          { label: 'A', section: 'Alpha' },
          { label: 'B', section: 'Beta' },
          { label: 'C', section: 'Alpha' },
        ],
      }),
    ).schema;
    const panels = panelsOf(schema);
    expect((panels[0]?.components as unknown[]).length).toBe(2);
    expect((panels[1]?.components as unknown[]).length).toBe(1);
  });

  it('gives every section its own key', () => {
    const schema = buildSchemaFromSpec(
      spec({
        fields: [
          { label: 'A', section: 'Alpha' },
          { label: 'B', section: 'Beta' },
        ],
      }),
    ).schema;
    const keys = panelsOf(schema).map((panel) => panel.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('field capability', () => {
  it('carries a default value', () => {
    const schema = buildSchemaFromSpec(
      spec({ fields: [{ label: 'Country', defaultValue: 'Canada' }] }),
    ).schema;
    expect(fieldsOf(schema)[0]?.defaultValue).toBe('Canada');
  });

  it('carries rows on a textarea', () => {
    const schema = buildSchemaFromSpec(
      spec({ fields: [{ label: 'Notes', type: 'textarea', rows: 8 }] }),
    ).schema;
    expect(fieldsOf(schema)[0]?.rows).toBe(8);
  });

  it('does NOT carry rows on a textfield', () => {
    // The property does not apply to the type, so it is not emitted.
    // A schema that says only what it means is easier to compare with
    // one authored in form.io.
    const schema = buildSchemaFromSpec(
      spec({ fields: [{ label: 'Notes', type: 'textfield', rows: 8 }] }),
    ).schema;
    expect(fieldsOf(schema)[0]).not.toHaveProperty('rows');
  });

  it('carries a prefix and a suffix on a number', () => {
    const schema = buildSchemaFromSpec(
      spec({ fields: [{ label: 'Amount', type: 'number', prefix: '$', suffix: 'CAD' }] }),
    ).schema;
    const field = fieldsOf(schema)[0];
    expect(field?.prefix).toBe('$');
    expect(field?.suffix).toBe('CAD');
  });

  it('carries multiple on a selectboxes', () => {
    const schema = buildSchemaFromSpec(
      spec({
        fields: [{ label: 'Choices', type: 'selectboxes', options: ['A', 'B'], multiple: true }],
      }),
    ).schema;
    expect(fieldsOf(schema)[0]?.multiple).toBe(true);
  });

  it('carries hidden, readOnly and persistent', () => {
    const schema = buildSchemaFromSpec(
      spec({
        fields: [{ label: 'Ref', hidden: true, readOnly: true, persistent: false }],
      }),
    ).schema;
    const field = fieldsOf(schema)[0];
    expect(field?.hidden).toBe(true);
    expect(field?.readOnly).toBe(true);
    expect(field?.persistent).toBe(false);
  });
});

describe('conditions', () => {
  it('emits form.io\'s simple conditional for one comparison', () => {
    const schema = buildSchemaFromSpec(
      spec({
        fields: [
          { label: 'Role', key: 'role' },
          { label: 'Company', conditions: [{ field: 'role', operator: '==', value: 'business' }] },
        ],
      }),
    ).schema;

    const conditional = fieldsOf(schema)[1]?.conditional as Record<string, unknown>;
    expect(conditional).toEqual({ show: true, when: 'role', eq: 'business' });
  });

  it('emits JSON Logic for two conditions', () => {
    // The simple form can only express one comparison, so more than
    // one needs JSON Logic - which is what form.io\'s own builder
    // emits for anything beyond a single equality test.
    const schema = buildSchemaFromSpec(
      spec({
        fields: [
          { label: 'Role', key: 'role' },
          { label: 'Age', key: 'age' },
          {
            label: 'Company',
            conditions: [
              { field: 'role', operator: '==', value: 'business' },
              { field: 'age', operator: '>=', value: 18 },
            ],
          },
        ],
      }),
    ).schema;

    const conditional = fieldsOf(schema)[2]?.conditional as Record<string, unknown>;
    expect(conditional).toEqual({
      json: {
        and: [
          { '==': [{ var: 'data.role' }, 'business'] },
          { '>=': [{ var: 'data.age' }, 18] },
        ],
      },
    });
  });

  it('uses the SIMPLE form only for an equality', () => {
    // REGRESSION. The simple form expresses ONE thing - equality.
    // Writing it for a "greater than" silently downgrades the
    // condition to an equality, so the field appears exactly when
    // the comparison is false.
    const schema = buildSchemaFromSpec(
      spec({
        fields: [
          { label: 'Age', key: 'age' },
          { label: 'Adult', conditions: [{ field: 'age', operator: '>=', value: 18 }] },
        ],
      }),
    ).schema;

    const conditional = fieldsOf(schema)[1]?.conditional as Record<string, unknown>;
    expect(conditional).toHaveProperty('json');
    expect(conditional).not.toHaveProperty('when');
  });

  it('emits no conditional when there are no conditions', () => {
    const schema = buildSchemaFromSpec(spec({ fields: [{ label: 'Plain' }] })).schema;
    expect(fieldsOf(schema)[0]).not.toHaveProperty('conditional');
  });

  it('uses JSON Logic for "is set", which the simple form cannot express', () => {
    const schema = buildSchemaFromSpec(
      spec({
        fields: [
          { label: 'Email', key: 'email' },
          { label: 'Follow up', conditions: [{ field: 'email', operator: 'truthy' }] },
        ],
      }),
    ).schema;
    const conditional = fieldsOf(schema)[1]?.conditional as Record<string, unknown>;
    expect(conditional).toEqual({ json: { '!!': [{ var: 'data.email' }] } });
  });
});

describe('resolving sections', () => {
  it('derives the sections from the fields', () => {
    const sections = resolveSections(
      spec({
        fields: [
          { label: 'A', section: 'One' },
          { label: 'B', section: 'Two' },
        ],
      }),
    );
    expect(sections.map((section) => section.title)).toEqual(['One', 'Two']);
  });

  it('still honours the legacy group names when no field names a section', () => {
    // The LLM path produces a flat list plus group names. The
    // round-robin assignment stays for it, because changing it would
    // change what an LLM draft means.
    const sections = resolveSections(
      spec({
        fields: [{ label: 'A' }, { label: 'B' }],
        groups: ['First', 'Second'],
      }),
    );
    expect(sections.map((section) => section.title)).toEqual(['First', 'Second']);
    expect(sections[0]?.fields).toHaveLength(1);
  });
});
