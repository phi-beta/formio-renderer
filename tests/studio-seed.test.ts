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
import { createRegistry } from '../src/core/registry/registry.js';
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
    const markers = new Set<string>();
    const inner = {
      name: 'test',
      async load() {
        return createRegistry('Forms');
      },
      async save() {
        /* nothing */
      },
      async marker(key: string) {
        return markers.has(key);
      },
      async setMarker(key: string) {
        markers.add(key);
      },
    };
    const seeded = createSeededStore(inner);
    await seeded.load();
    // The registry is empty again, but the marker says we have seeded.
    const second = await seeded.load();
    expect(second.forms.length).toBe(0);
    expect(markers.size).toBe(1);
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
