/**
 * Tests for the registry and the authoring layer.
 *
 * These are the parts that must behave correctly without a browser: the
 * registry is a data model, and the authoring layer is a set of pure
 * functions. Both are testable in plain Node, which is what makes them
 * reusable on a server.
 */

import { describe, expect, it } from 'vitest';
import {
  addForm,
  createForm,
  createRegistry,
  exportForm,
  findForm,
  generateFormId,
  importForm,
  listForms,
  removeForm,
  resolveTemplate,
  slugify,
  updateForm,
} from '../src/core/registry/registry.js';
import { createMemoryStore } from '../src/core/registry/store.js';
import {
  buildSchemaFromSpec,
  schemaFromLlmDraft,
  validatePastedSchema,
} from '../src/core/authoring/authoring.js';
import { BUILT_IN_TEMPLATES, DEFAULT_TEMPLATE_ID } from '../src/core/theme/templates.js';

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
        { label: 'First Name', key: 'firstName', type: 'textfield', input: true },
      ],
    },
  ],
};

describe('registry', () => {
  it('creates a registry with no forms', () => {
    const registry = createRegistry('Test');
    expect(registry.forms).toHaveLength(0);
    expect(registry.name).toBe('Test');
  });

  it('slugs a name', () => {
    expect(slugify('Race Registration')).toBe('race-registration');
    expect(slugify('  Hello World!  ')).toBe('hello-world');
    expect(slugify('!!!')).toBe('form');
  });

  it('generates a unique id', () => {
    expect(generateFormId('Race Registration')).toBe('race-registration');
    expect(generateFormId('Race Registration', ['race-registration'])).toBe('race-registration-2');
  });

  it('adds, finds, updates and removes a form', () => {
    let registry = createRegistry();
    const form = createForm({ name: 'Race Registration', schema: SCHEMA }, []);
    registry = addForm(registry, form);

    expect(registry.forms).toHaveLength(1);
    expect(findForm(registry, form.id)?.name).toBe('Race Registration');

    registry = updateForm(registry, form.id, { name: 'Renamed' });
    expect(findForm(registry, form.id)?.name).toBe('Renamed');

    registry = removeForm(registry, form.id);
    expect(registry.forms).toHaveLength(0);
  });

  it('preserves createdAt across an update', () => {
    const form = createForm(
      { name: 'A', schema: SCHEMA, now: '2026-01-01T00:00:00.000Z' },
      [],
    );
    let registry = addForm(createRegistry(), form);
    registry = updateForm(registry, form.id, { name: 'B' }, '2026-02-01T00:00:00.000Z');
    const updated = findForm(registry, form.id)!;
    expect(updated.createdAt).toBe('2026-01-01T00:00:00.000Z');
    expect(updated.updatedAt).toBe('2026-02-01T00:00:00.000Z');
  });

  it('refuses to add a duplicate id', () => {
    const form = createForm({ name: 'A', schema: SCHEMA }, []);
    const registry = addForm(createRegistry(), form);
    expect(() => addForm(registry, form)).toThrow(/already exists/);
  });

  it('refuses to remove or update a missing form', () => {
    const registry = createRegistry();
    expect(() => removeForm(registry, 'nope')).toThrow(/No form with the id/);
    expect(() => updateForm(registry, 'nope', { name: 'x' })).toThrow(/No form with the id/);
  });

  it('lists and filters forms', () => {
    let registry = createRegistry();
    registry = addForm(registry, createForm({ name: 'Race', schema: SCHEMA, tags: ['sport'] }, []));
    registry = addForm(registry, createForm({ name: 'Survey', schema: SCHEMA, tags: ['research'] }, []));

    expect(listForms(registry)).toHaveLength(2);
    expect(listForms(registry, { search: 'race' })).toHaveLength(1);
    expect(listForms(registry, { tags: ['sport'] })).toHaveLength(1);
    expect(listForms(registry, { templateId: 'noetroniq-light' })).toHaveLength(2);
  });

  it('resolves a template, falling back to the default', () => {
    const form = createForm({ name: 'A', schema: SCHEMA, templateId: 'does-not-exist' }, []);
    const resolved = resolveTemplate(form, BUILT_IN_TEMPLATES, DEFAULT_TEMPLATE_ID);
    expect(resolved.id).toBe(DEFAULT_TEMPLATE_ID);
  });

  it('round-trips an export', () => {
    const form = createForm({ name: 'Race', schema: SCHEMA }, []);
    const restored = importForm(JSON.parse(JSON.stringify(exportForm(form))));
    expect(restored.id).toBe(form.id);
    expect(restored.name).toBe(form.name);
    expect(restored.schema).toEqual(form.schema);
  });

  it('rejects a malformed export', () => {
    expect(() => importForm(null)).toThrow(/expected an object/);
    expect(() => importForm({ format: 'something-else' })).toThrow(/unexpected format/);
    expect(() => importForm({ format: 'formio-renderer.form' })).toThrow(/missing/);
  });
});

describe('memory store', () => {
  it('starts empty and round-trips a registry', async () => {
    const store = createMemoryStore();
    const loaded = await store.load();
    expect(loaded.forms).toHaveLength(0);

    const registry = addForm(loaded, createForm({ name: 'A', schema: SCHEMA }, []));
    await store.save(registry);

    const reloaded = await store.load();
    expect(reloaded.forms).toHaveLength(1);
  });

  it('does not share state with the caller', async () => {
    const store = createMemoryStore();
    const registry = addForm(await store.load(), createForm({ name: 'A', schema: SCHEMA }, []));
    await store.save(registry);
    registry.forms[0]!.name = 'Mutated';
    const reloaded = await store.load();
    expect(reloaded.forms[0]!.name).toBe('A');
  });
});

describe('validatePastedSchema', () => {
  it('accepts a valid schema', () => {
    const result = validatePastedSchema(SCHEMA);
    expect(result.ok).toBe(true);
    expect(result.issues).toHaveLength(0);
  });

  it('accepts a JSON string', () => {
    const result = validatePastedSchema(JSON.stringify(SCHEMA));
    expect(result.ok).toBe(true);
  });

  it('rejects invalid JSON', () => {
    const result = validatePastedSchema('{ not json');
    expect(result.ok).toBe(false);
    expect(result.issues[0]?.code).toBe('invalid_json');
  });

  it('rejects a schema with no components', () => {
    const result = validatePastedSchema({ title: 'X', type: 'form' });
    expect(result.ok).toBe(false);
    expect(result.issues.some((issue) => issue.code === 'missing_components')).toBe(true);
  });

  it('reports an unsupported component type', () => {
    const result = validatePastedSchema({
      title: 'X',
      type: 'form',
      components: [{ type: 'fileupload', key: 'f', input: true }],
    });
    expect(result.ok).toBe(false);
    expect(result.issues.some((issue) => issue.code === 'unsupported_type')).toBe(true);
  });

  it('reports duplicate keys', () => {
    const result = validatePastedSchema({
      title: 'X',
      type: 'form',
      components: [
        { type: 'textfield', key: 'same', label: 'A', input: true },
        { type: 'textfield', key: 'same', label: 'B', input: true },
      ],
    });
    expect(result.ok).toBe(false);
    expect(result.issues.some((issue) => issue.code === 'duplicate_key')).toBe(true);
  });

  it('warns about a missing title but does not fail', () => {
    const result = validatePastedSchema({ type: 'form', components: [] });
    expect(result.ok).toBe(true);
    expect(result.issues.some((issue) => issue.code === 'missing_title')).toBe(true);
  });
});

describe('buildSchemaFromSpec', () => {
  it('builds a schema from a field list', () => {
    const result = buildSchemaFromSpec({
      title: 'Contact',
      fields: [
        { label: 'Name', required: true },
        { label: 'Email', type: 'email', validation: 'email' },
      ],
    });
    expect(result.ok).toBe(true);
    expect(result.schema).toBeDefined();

    const schema = result.schema as { components: { type: string; components?: { key: string }[] }[] };
    expect(schema.components[0]?.type).toBe('panel');
    expect(schema.components[1]?.type).toBe('button');
  });

  it('reports a duplicate key as an error', () => {
    const result = buildSchemaFromSpec({
      title: 'Contact',
      fields: [
        { label: 'Same', key: 'same' },
        { label: 'Same', key: 'same' },
      ],
    });
    expect(result.ok).toBe(false);
    expect(result.issues.some((issue) => issue.code === 'duplicate_key')).toBe(true);
  });

  it('rejects an empty form', () => {
    const result = buildSchemaFromSpec({ title: 'Empty', fields: [] });
    expect(result.ok).toBe(false);
  });

  it('builds a wizard when asked', () => {
    const result = buildSchemaFromSpec({
      title: 'Wizard',
      wizard: true,
      groups: ['One', 'Two'],
      fields: [{ label: 'A' }, { label: 'B' }],
    });
    const schema = result.schema as { display: string };
    expect(schema.display).toBe('wizard');
  });
});

describe('schemaFromLlmDraft', () => {
  it('builds a schema from a good draft', () => {
    const result = schemaFromLlmDraft({
      title: 'Contact',
      fields: [
        { label: 'Name', type: 'textfield', required: true },
        { label: 'Email', type: 'email', validation: 'email' },
      ],
    });
    expect(result.ok).toBe(true);
    expect(result.schema).toBeDefined();
  });

  it('drops an unsupported field type and reports it', () => {
    const result = schemaFromLlmDraft({
      title: 'Contact',
      fields: [
        { label: 'Name', type: 'textfield' },
        { label: 'Fancy', type: 'signature-pad' },
      ],
    });
    expect(result.ok).toBe(false);
    expect(result.issues.some((issue) => issue.code === 'unsupported_type')).toBe(true);
  });

  it('rejects a draft with no fields', () => {
    const result = schemaFromLlmDraft({ title: 'Contact' });
    expect(result.ok).toBe(false);
    expect(result.issues.some((issue) => issue.code === 'missing_fields')).toBe(true);
  });

  it('rejects a draft that is not an object', () => {
    const result = schemaFromLlmDraft('nope');
    expect(result.ok).toBe(false);
  });

  it('rejects a field with no label', () => {
    const result = schemaFromLlmDraft({ title: 'X', fields: [{ type: 'textfield' }] });
    expect(result.ok).toBe(false);
    expect(result.issues.some((issue) => issue.code === 'missing_label')).toBe(true);
  });

  it('validates the generated schema with the same checks as a paste', () => {
    const result = schemaFromLlmDraft({
      title: 'Contact',
      fields: [{ label: 'Name', type: 'textfield' }],
    });
    // The generated schema must pass the paste validation unchanged.
    const validated = validatePastedSchema(result.schema);
    expect(validated.ok).toBe(true);
  });
});
