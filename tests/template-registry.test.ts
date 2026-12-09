/**
 * The template registry — the studio's second kind of managed record.
 *
 * These tests cover the model: seeding, CRUD, duplication, and the
 * resolution chain that stops a form whose template has been deleted
 * from rendering with nothing.
 */

import { describe, expect, it } from 'vitest';

import {
  addTemplate,
  createTemplate,
  createTemplateRegistry,
  duplicateTemplate,
  findTemplate,
  removeTemplate,
  resolveManagedTemplate,
  seedTemplateRegistry,
  slugifyTemplate,
  toFormTemplate,
  toFormTemplates,
  updateTemplate,
  type TemplateDefinition,
} from '../src/core/registry/templates.js';
import {
  createMemoryTemplateStore,
  createLocalStorageTemplateStore,
} from '../src/core/registry/template-store.js';
import { BUILT_IN_TEMPLATES, DEFAULT_TEMPLATE_ID, NEUTRAL } from '../src/core/theme/templates.js';
import type { FormTemplate } from '../src/core/theme/theme.js';

const OPTIONS = {
  surface: 'card',
  borderWeight: 'thin',
  density: 'comfortable',
  labelPlacement: 'above',
  actionPlacement: 'right',
} as const;

describe('the template registry', () => {
  it('creates a template with a stable id derived from its name', () => {
    const template = createTemplate(
      { name: 'Corporate Blue', tokens: NEUTRAL, options: OPTIONS },
      [],
    );
    expect(template.id).toBe('corporate-blue');
    expect(template.name).toBe('Corporate Blue');
    expect(template.builtIn).toBe(false);
  });

  it('gives a colliding name a numbered id rather than overwriting', () => {
    const first = createTemplate({ name: 'Brand', tokens: NEUTRAL, options: OPTIONS }, []);
    const second = createTemplate({ name: 'Brand', tokens: NEUTRAL, options: OPTIONS }, [
      first.id,
    ]);
    const third = createTemplate({ name: 'Brand', tokens: NEUTRAL, options: OPTIONS }, [
      first.id,
      second.id,
    ]);
    expect(second.id).toBe('brand-2');
    expect(third.id).toBe('brand-3');
  });

  it('slugs a name that has nothing sluggable in it', () => {
    expect(slugifyTemplate('!!!')).toBe('template');
    expect(slugifyTemplate('')).toBe('template');
  });

  it('adds, updates and removes a template', () => {
    let registry = createTemplateRegistry('Templates');
    const template = createTemplate({ name: 'Ochre', tokens: NEUTRAL, options: OPTIONS }, []);

    registry = addTemplate(registry, template);
    expect(registry.templates).toHaveLength(1);

    registry = updateTemplate(registry, template.id, { name: 'Ochre Light' });
    expect(findTemplate(registry, template.id)?.name).toBe('Ochre Light');

    registry = removeTemplate(registry, template.id);
    expect(registry.templates).toHaveLength(0);
  });

  it('duplicates a template as a copy that is not built-in', () => {
    let registry = seedTemplateRegistry(createTemplateRegistry('Templates'));
    const source = registry.templates[0]!;

    const result = duplicateTemplate(registry, source.id);
    expect(result).toBeDefined();

    registry = result!.registry;
    const copy = result!.template;

    // The copy has a new id, a distinct name, and the same presentation.
    expect(copy.id).not.toBe(source.id);
    expect(copy.name).toBe(`Copy of ${source.name}`);
    expect(copy.tokens).toEqual(source.tokens);
    expect(copy.options).toEqual(source.options);

    // And it is NOT built-in: it is the person's, and they can delete it
    // without touching the original.
    expect(copy.builtIn).toBe(false);
    expect(source.builtIn).toBe(true);
    expect(registry.templates).toHaveLength(BUILT_IN_TEMPLATES.length + 1);
  });

  it('refuses to duplicate a template that does not exist', () => {
    const registry = createTemplateRegistry('Templates');
    expect(duplicateTemplate(registry, 'nope')).toBeUndefined();
  });

  it('seeds the built-in templates as real records', () => {
    const registry = seedTemplateRegistry(createTemplateRegistry('Templates'));

    expect(registry.templates).toHaveLength(BUILT_IN_TEMPLATES.length);
    expect(registry.templates.every((template) => template.builtIn)).toBe(true);

    // The seeded records carry the SAME presentation data as the
    // constants, so a seeded template renders identically to the
    // built-in it came from.
    for (const builtIn of BUILT_IN_TEMPLATES) {
      const seeded = findTemplate(registry, builtIn.id);
      expect(seeded).toBeDefined();
      expect(seeded!.tokens).toEqual(builtIn.tokens);
      expect(seeded!.options).toEqual(builtIn.options);
    }
  });

  it('resolves a form to its own template, then the default, then the first', () => {
    const registry = seedTemplateRegistry(createTemplateRegistry('Templates'));
    const defaultTemplate = findTemplate(registry, DEFAULT_TEMPLATE_ID)!;

    // The form's own template.
    const own = registry.templates[2]!;
    expect(resolveManagedTemplate(own.id, registry)?.id).toBe(own.id);

    // A template that has been deleted falls back to the default.
    expect(resolveManagedTemplate('deleted-template', registry)?.id).toBe(defaultTemplate.id);

    // No template named at all falls back to the default too.
    expect(resolveManagedTemplate(undefined, registry)?.id).toBe(defaultTemplate.id);
  });

  it('falls back to the first template when the default has been deleted', () => {
    // A person who deletes the DEFAULT template has not broken the
    // studio: the remaining templates still render.
    let registry = seedTemplateRegistry(createTemplateRegistry('Templates'));
    registry = removeTemplate(registry, DEFAULT_TEMPLATE_ID);

    const resolved = resolveManagedTemplate(undefined, registry);
    expect(resolved).toBeDefined();
    expect(resolved!.id).toBe(registry.templates[0]!.id);
  });

  it('narrows a managed template to the presentation the renderer takes', () => {
    const registry = seedTemplateRegistry(createTemplateRegistry('Templates'));
    const managed = registry.templates[0]!;

    const formTemplate: FormTemplate = toFormTemplate(managed);
    expect(formTemplate.id).toBe(managed.id);
    expect(formTemplate.name).toBe(managed.name);
    expect(formTemplate.tokens).toBe(managed.tokens);

    // The management metadata is NOT carried into the renderer - the
    // renderer has no notion of "built in".
    expect('builtIn' in formTemplate).toBe(false);
  });

  it('exposes every managed template as a flat list for the renderer', () => {
    const registry = seedTemplateRegistry(createTemplateRegistry('Templates'));
    const list = toFormTemplates(registry);
    expect(list).toHaveLength(BUILT_IN_TEMPLATES.length);
    expect(list.map((template) => template.id)).toEqual(
      BUILT_IN_TEMPLATES.map((template) => template.id),
    );
  });
});

describe('the template store', () => {
  it('starts empty and saves what it is given', async () => {
    const store = createMemoryTemplateStore();

    const loaded = await store.load();
    expect(loaded.templates).toHaveLength(0);

    const registry = seedTemplateRegistry(createTemplateRegistry('Templates'));
    await store.save(registry);

    const reloaded = await store.load();
    expect(reloaded.templates).toHaveLength(BUILT_IN_TEMPLATES.length);
  });

  it('does not hand out its own state to a caller that mutates it', async () => {
    const store = createMemoryTemplateStore();
    const registry = seedTemplateRegistry(createTemplateRegistry('Templates'));
    await store.save(registry);

    const loaded = await store.load();
    loaded.templates.push({
      id: 'intruder',
      name: 'Intruder',
      description: '',
      tokens: NEUTRAL,
      options: OPTIONS,
      builtIn: false,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });

    const reloaded = await store.load();
    expect(reloaded.templates).toHaveLength(BUILT_IN_TEMPLATES.length);
  });

  it('reports a corrupt store rather than silently starting empty', async () => {
    // A studio that loses its templates and says nothing is worse than
    // one that says it could not read them.
    const original = globalThis.localStorage;
    const fake = new Map<string, string>();
    fake.set('formio-renderer.templates', '{not json');
    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem: (key: string) => fake.get(key) ?? null,
        setItem: (key: string, value: string) => {
          fake.set(key, value);
        },
        removeItem: (key: string) => {
          fake.delete(key);
        },
        clear: () => fake.clear(),
      },
      configurable: true,
    });

    try {
      const store = createLocalStorageTemplateStore();
      await expect(store.load()).rejects.toThrow(/could not be read/);
    } finally {
      Object.defineProperty(globalThis, 'localStorage', {
        value: original,
        configurable: true,
      });
    }
  });
});

describe('a template definition', () => {
  it('carries the management metadata a renderer does not want', () => {
    const template: TemplateDefinition = createTemplate(
      { name: 'X', tokens: NEUTRAL, options: OPTIONS },
      [],
    );
    expect(template.builtIn).toBe(false);
    expect(template.createdAt).toBeTruthy();
    expect(template.updatedAt).toBeTruthy();
  });
});
