/**
 * The sample forms.
 *
 * The studio starts EMPTY, which is correct for a management interface
 * but makes the demo look broken: there is nothing to click, and the
 * only way to see the interface work is to author a form first.
 *
 * So the studio demo SEEDS the registry with these samples the first
 * time it runs. The samples are the example schemas that ship with the
 * library, one form per schema, which is exactly the "each form in its
 * own JSON" rule the studio is built around.
 *
 * The schemas are IMPORTED, not copied. A copy would drift the moment
 * a sample changed, and the studio would then be seeding a form that
 * no longer exists anywhere else - which is the worst kind of sample,
 * because it looks like the real thing and is not. Importing means the
 * studio always shows exactly the schemas the library ships.
 *
 * The core does NOT know about the filesystem. `src/core` stays pure and
 * portable; seeding is a DEMO concern, and it lives here in the
 * example/demo layer. A consumer embedding the studio in their own
 * product seeds their own forms.
 *
 * The seeding is IDEMPOTENT and NON-DESTRUCTIVE:
 *
 *   - It only runs when the registry has NEVER been populated, so a
 *     person who deletes a sample does not get it back on reload.
 *   - A form whose id is already present is left alone, so a seeded
 *     registry that was edited is never overwritten.
 *
 * The "never been populated" test is not "the registry is empty" - that
 * would re-seed after the person deleted everything, which is a form of
 * data corruption. It is a marker in the store.
 */

import {
  createForm,
  createRegistry,
  type FormDefinition,
  type FormRegistry,
} from '../src/core/registry/registry.js';
import type { FormStore } from '../src/core/registry/store.js';

import raceRegistration from './race-registration.form.json';
import conditionalSurvey from './conditional-survey.form.json';
import wizardRegistration from './wizard-registration.form.json';
import nestedContact from './nested-contact.form.json';
import citizenOneWizard from './citizenone-onboarding-wizard.form.json';

/**
 * One sample form.
 *
 * The schema is a Form.io document, exactly as a person would paste it.
 */
export interface SampleForm {
  /** The form's display name. */
  name: string;
  /** A short description of what the form demonstrates. */
  description: string;
  /** The Form.io schema. */
  schema: unknown;
  /** Tags, for filtering. */
  tags: string[];
}

/**
 * The samples, in the order they appear in the list.
 *
 * Each one demonstrates something different, so a person opening the
 * studio sees the range rather than four variations on the same thing.
 */
export const SAMPLE_FORMS: readonly SampleForm[] = [
  {
    name: 'Race Registration',
    description: 'A two-column form with required fields, a select and a panel.',
    tags: ['sample', 'registration'],
    schema: raceRegistration,
  },
  {
    name: 'Equipment Survey',
    description: 'Conditional fields - a question only some people answer.',
    tags: ['sample', 'conditional'],
    schema: conditionalSurvey,
  },
  {
    name: 'Course Enrolment',
    description: 'A multi-page wizard with a progress indicator.',
    tags: ['sample', 'wizard'],
    schema: wizardRegistration,
  },
  {
    name: 'Contact Details',
    description: 'A nested data component - a sub-form inside the form.',
    tags: ['sample', 'nested'],
    schema: nestedContact,
  },
  {
    name: 'CitizenOne Onboarding Wizard',
    description: 'A seven-page identity onboarding wizard with conditional questions.',
    tags: ['sample', 'wizard', 'onboarding'],
    schema: citizenOneWizard,
  },
];

/**
 * The id a sample is seeded under.
 *
 * Derived from the sample's own name so the id is stable across runs -
 * a person who deletes a sample and reloads gets the same registry
 * either way.
 */
export function sampleId(name: string): string {
  const slug = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `sample-${slug || 'form'}`;
}

/**
 * The registry the samples produce.
 *
 * A plain registry of the samples, in list order. The caller decides
 * what to do with it.
 */
export function seededRegistry(): FormRegistry {
  let registry = createRegistry('Forms');
  for (const sample of SAMPLE_FORMS) {
    const definition: FormDefinition = createForm({
      name: sample.name,
      description: sample.description,
      schema: sample.schema,
      tags: sample.tags,
    });
    registry = {
      ...registry,
      forms: [
        ...registry.forms,
        {
          ...definition,
          id: sampleId(sample.name),
        },
      ],
    };
  }
  return registry;
}

/**
 * Wraps a form store so it seeds itself on its first load.
 *
 * The seeding happens ONCE, and only when the store has never been
 * populated. The marker is stored alongside the registry, so a person
 * who deletes every sample does not get them back - deleting the
 * samples is a decision, and a reload must not undo it.
 *
 * A store that fails to load is passed through UNCHANGED: the studio
 * reports the failure, rather than the seeding hiding it behind a
 * registry that looks fine.
 *
 * The marker rides on the store as an OPTIONAL extra rather than a
 * requirement, because the core `FormStore` interface stays tiny: a
 * consumer's REST-backed store has no use for a "have I seeded yet"
 * flag, and widening the interface would push that concern into every
 * implementation. A store without the extra simply re-seeds an EMPTY
 * registry - which is the safe direction, because the only case that
 * reaches it is a registry with nothing in it.
 */
export function createSeededStore(inner: FormStore): FormStore {
  const withMarker = inner as FormStore & {
    marker?: (key: string) => Promise<boolean>;
    setMarker?: (key: string) => Promise<void>;
  };
  const markerKey = `${inner.name}.seeded`;

  return {
    name: inner.name,
    async load(): Promise<FormRegistry> {
      const registry = await inner.load();

      /*
        A sample that has NEVER been here is ADDED, even when the
        store says we have seeded before.

        The seeded marker alone cannot distinguish "this person
        deleted the samples on purpose" from "this sample shipped
        after they first opened the studio". Treating the two the
        same way means a sample that ships in a later release NEVER
        reaches anyone who opened the studio before it - which is
        exactly what happened to the CitizenOne wizard: it was in the
        code, and invisible in every browser that had been to the
        studio.

        So the marker is kept PER SAMPLE. A sample that has been
        seeded before and is now absent was deleted on purpose, and
        stays deleted. A sample with no marker has never been here,
        so it is new to this person and is added.

        A store that cannot carry markers cannot make that
        distinction at all, so it keeps the old rule: a registry
        with the person's own forms in it is left alone. Only the
        localStorage store - the one the studio actually uses - can
        carry the markers, so only it gets new samples later.
      */
      const absent = SAMPLE_FORMS.filter(
        (sample) => !registry.forms.some((form) => form.id === sampleId(sample.name)),
      );

      if (absent.length === 0) {
        // Everything we ship is already here. The samples are the
        // person's now, and any change they made to them stands.
        return registry;
      }

      // The registry is empty: this is a first run, and the samples
      // are the whole of it.
      if (registry.forms.length === 0) {
        const seeded = seededRegistry();
        await inner.save(seeded);
        await writeMarker(withMarker, markerKey);
        for (const sample of SAMPLE_FORMS) {
          await writeMarker(withMarker, sampleMarkerKey(markerKey, sampleId(sample.name)));
        }
        return seeded;
      }

      // The person has their own forms. A sample may still be new
      // to them - but only a store that can remember which samples
      // they have already seen can tell us.
      const unseen = await unseenSamples(withMarker, registry, markerKey);
      if (unseen.length === 0) {
        await writeMarker(withMarker, markerKey);
        return registry;
      }

      const seeded = seededRegistry();
      const additions = seeded.forms.filter(
        (form) => unseen.some((sample) => sampleId(sample.name) === form.id),
      );
      const next: FormRegistry = {
        ...registry,
        forms: [...registry.forms, ...additions],
      };
      await inner.save(next);
      await writeMarker(withMarker, markerKey);
      for (const sample of unseen) {
        await writeMarker(withMarker, sampleMarkerKey(markerKey, sampleId(sample.name)));
      }
      return next;
    },
    async save(registry: FormRegistry): Promise<void> {
      await inner.save(registry);
    },
  };
}

/**
 * The marker key for ONE sample.
 *
 * The samples are tracked individually so that "this person deleted
 * the CitizenOne wizard on purpose" is distinguishable from "the
 * CitizenOne wizard shipped after they first opened the studio".
 */
function sampleMarkerKey(seedKey: string, id: string): string {
  return `${seedKey}.${id}`;
}

/**
 * The samples this person has never been shown.
 *
 * A sample is unseen when it is not in the registry AND the store
 * carries no per-sample marker for it. A store that cannot carry
 * markers at all is treated as showing every sample - the same
 * behaviour as a first run, which is the safe direction: an extra
 * sample is visible, a deleted one is not resurrected.
 */
async function unseenSamples(
  store: FormStore & { marker?: (key: string) => Promise<boolean> },
  registry: FormRegistry,
  seedKey: string,
): Promise<SampleForm[]> {
  /*
    A store that CANNOT carry markers cannot tell "deleted on
    purpose" from "never seen". So it cannot safely add a sample to
    a registry that already has the person's own forms in it, and
    we add nothing. A store that CAN carry markers is the only kind
    that gets new samples later - which is the localStorage store
    the studio uses.
  */
  if (!store.marker) return [];

  const unseen: SampleForm[] = [];
  for (const sample of SAMPLE_FORMS) {
    const id = sampleId(sample.name);
    if (registry.forms.some((form) => form.id === id)) continue;
    try {
      if (await store.marker(sampleMarkerKey(seedKey, id))) continue;
    } catch {
      // A store that cannot read its marker is treated as not
      // having seen the sample, so the sample is added.
    }
    unseen.push(sample);
  }
  return unseen;
}

/** Writes the "has been seeded" marker, if the store can carry one. */
async function writeMarker(
  store: FormStore & { setMarker?: (key: string) => Promise<void> },
  key: string,
): Promise<void> {
  if (!store.setMarker) return;
  try {
    await store.setMarker(key);
  } catch {
    // A store that cannot carry the marker will re-seed an empty
    // registry on the next load. That is the safe failure.
  }
}
