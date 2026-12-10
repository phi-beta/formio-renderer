/**
 * The seed — proving the samples land and the seeding is idempotent.
 */
import { describe, expect, it } from 'vitest';

import {
  SAMPLE_FORMS,
  createSeededStore,
  sampleId,
  seededRegistry,
} from '../examples/studio-seed.js';
import { createForm, createRegistry } from '../src/core/registry/registry.js';
import type { FormRegistry } from '../src/core/registry/registry.js';
import type { FormStore } from '../src/core/registry/store.js';

/** A store that records what happened to it. */
function spyStore(inner: FormStore): FormStore & { saves: number } {
  const state = { saves: 0 };
  return {
    ...inner,
    async save(registry) {
      state.saves += 1;
      await inner.save(registry);
    },
    get saves() {
      return state.saves;
    },
  } as FormStore & { saves: number };
}

describe('the sample forms', () => {
  it('carries the schemas the library ships', () => {
    /*
      The COUNT is derived from the list, not written down.

      A literal count goes stale the moment a sample is added, and
      the failure it produces - "expected 5 to be 4" - reads as a
      broken seed rather than a new sample. The NAMES are asserted,
      because that is the real contract: which samples ship.
    */
    expect(SAMPLE_FORMS.length).toBeGreaterThan(0);
    expect(SAMPLE_FORMS.map((s) => s.name)).toEqual([
      'Race Registration',
      'Equipment Survey',
      'Course Enrolment',
      'Contact Details',
      'CitizenOne Onboarding Wizard',
    ]);
  });

  it('carries a real schema for each one, not a stub', () => {
    for (const sample of SAMPLE_FORMS) {
      const schema = sample.schema as { components?: unknown[] };
      expect(Array.isArray(schema.components)).toBe(true);
      expect(schema.components?.length ?? 0).toBeGreaterThan(0);
    }
  });

  it('seeds a registry with one form per sample', () => {
    const registry = seededRegistry();
    expect(registry.forms.length).toBe(SAMPLE_FORMS.length);
    expect(registry.forms.map((f) => f.name)).toEqual(SAMPLE_FORMS.map((s) => s.name));
  });

  it('gives each seeded form a stable id', () => {
    const registry = seededRegistry();
    const ids = registry.forms.map((f) => f.id);
    expect(new Set(ids).size).toBe(SAMPLE_FORMS.length);
    expect(ids[0]).toBe(sampleId('Race Registration'));
    expect(sampleId('Race Registration')).toBe('sample-race-registration');
  });

  it('keeps the schema it seeded, byte for byte', () => {
    const registry = seededRegistry();
    const race = registry.forms.find((f) => f.name === 'Race Registration');
    expect(race?.schema).toBe(SAMPLE_FORMS[0]?.schema);
  });
});

describe('seeding the store', () => {
  it('seeds an empty registry', async () => {
    const inner = spyStore({
      name: 'test',
      async load() {
        return createRegistry('Forms');
      },
      async save() {
        /* nothing */
      },
    });
    const seeded = createSeededStore(inner);
    const registry = await seeded.load();
    expect(registry.forms.length).toBe(SAMPLE_FORMS.length);
    expect(inner.saves).toBe(1);
  });

  it('does not seed a registry that already has forms', async () => {
    const existing = {
      name: 'Forms',
      forms: [
        {
          id: 'mine',
          name: 'My Form',
          description: '',
          schema: { title: 'Mine' },
          tags: [],
          templateId: 'default',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
          revision: 1,
        },
      ],
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    const inner = spyStore({
      name: 'test',
      async load() {
        return existing;
      },
      async save() {
        /* nothing */
      },
    });
    const seeded = createSeededStore(inner);
    const registry = await seeded.load();
    expect(registry.forms.length).toBe(1);
    expect(registry.forms[0]?.name).toBe('My Form');
    expect(inner.saves).toBe(0);
  });

  it('does not seed twice when the store can carry a marker', async () => {
    /*
      A store that PERSISTS what it is given. The old version of
      this test had a store that ignored `save()`, which cannot
      model the thing it was pretending to model: a person who
      deletes a sample and reloads.
    */
    const markers = new Set<string>();
    let stored = createRegistry('Forms');
    let saves = 0;
    const inner = {
      name: 'test',
      async load() {
        return stored;
      },
      async save(registry: FormRegistry) {
        saves += 1;
        stored = registry;
      },
      async marker(key: string) {
        return markers.has(key);
      },
      async setMarker(key: string) {
        markers.add(key);
      },
    };
    const seeded = createSeededStore(inner);

    const first = await seeded.load();
    expect(first.forms.length).toBe(SAMPLE_FORMS.length);

    // A second load changes nothing: the samples are there, and
    // the store is not written again.
    const savesAfterFirst = saves;
    const second = await seeded.load();
    expect(second.forms.length).toBe(SAMPLE_FORMS.length);
    expect(saves).toBe(savesAfterFirst);
  });

  it('adds a sample that shipped after the person first opened the studio', async () => {
    /*
      THE CASE THAT WAS BROKEN.

      The registry was seeded once, on the person's first visit. A
      sample that shipped in a later release was never added - so
      the CitizenOne wizard was in the code and invisible in every
      browser that had been to the studio before it.
    */
    const markers = new Set<string>();
    const wizardId = sampleId('CitizenOne Onboarding Wizard');
    let stored = createRegistry('Forms');

    // The person already has the studio, seeded with the samples
    // that existed when they first arrived - and NOT the wizard.
    for (const sample of SAMPLE_FORMS) {
      if (sampleId(sample.name) === wizardId) continue;
      stored = {
        ...stored,
        forms: [
          ...stored.forms,
          { ...createForm({ name: sample.name, schema: sample.schema }), id: sampleId(sample.name) },
        ],
      };
      markers.add('test.seeded');
      markers.add(`test.seeded.${sampleId(sample.name)}`);
    }

    const inner = {
      name: 'test',
      async load() {
        return stored;
      },
      async save(registry: FormRegistry) {
        stored = registry;
      },
      async marker(key: string) {
        return markers.has(key);
      },
      async setMarker(key: string) {
        markers.add(key);
      },
    };

    const seeded = createSeededStore(inner);
    const registry = await seeded.load();

    expect(registry.forms.map((f) => f.id)).toContain(wizardId);
    // The samples they already had are untouched.
    expect(registry.forms.length).toBe(SAMPLE_FORMS.length);
  });

  it('does not resurrect a sample the person deleted on purpose', async () => {
    /*
      The promise the seeded marker was making: deleting a sample
      is a decision, and a reload must not undo it.
    */
    const markers = new Set<string>();
    const wizardId = sampleId('CitizenOne Onboarding Wizard');
    let stored = createRegistry('Forms');

    for (const sample of SAMPLE_FORMS) {
      if (sampleId(sample.name) === wizardId) continue;
      stored = {
        ...stored,
        forms: [
          ...stored.forms,
          { ...createForm({ name: sample.name, schema: sample.schema }), id: sampleId(sample.name) },
        ],
      };
    }
    // They saw the wizard, and deleted it.
    markers.add('test.seeded');
    for (const sample of SAMPLE_FORMS) {
      markers.add(`test.seeded.${sampleId(sample.name)}`);
    }

    const inner = {
      name: 'test',
      async load() {
        return stored;
      },
      async save(registry: FormRegistry) {
        stored = registry;
      },
      async marker(key: string) {
        return markers.has(key);
      },
      async setMarker(key: string) {
        markers.add(key);
      },
    };

    const seeded = createSeededStore(inner);
    const registry = await seeded.load();

    expect(registry.forms.map((f) => f.id)).not.toContain(wizardId);
  });

  it('propagates a load failure rather than hiding it', async () => {
    const seeded = createSeededStore({
      name: 'test',
      async load() {
        throw new Error('the store is unreachable');
      },
      async save() {
        /* nothing */
      },
    });
    await expect(seeded.load()).rejects.toThrow('the store is unreachable');
  });
});
