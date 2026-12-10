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

      // Already seeded: the samples are the person's now, and any
      // change they made to them stands.
      if (withMarker.marker) {
        try {
          if (await withMarker.marker(markerKey)) return registry;
        } catch {
          // A store that cannot read its marker is treated as not
          // seeded, which re-seeds an empty registry - the safe
          // direction.
        }
      }

      // The person has their own forms. The samples are not ours to
      // add, but the registry has been populated, so the marker is
      // written to stop a later reload seeding over them.
      if (registry.forms.length > 0) {
        await writeMarker(withMarker, markerKey);
        return registry;
      }

      const seeded = seededRegistry();
      await inner.save(seeded);
      await writeMarker(withMarker, markerKey);
      return seeded;
    },
    async save(registry: FormRegistry): Promise<void> {
      await inner.save(registry);
    },
  };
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
