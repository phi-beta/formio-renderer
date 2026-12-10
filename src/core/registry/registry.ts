/**
 * The form registry — the model behind "manage multiple forms".
 *
 * A registry holds a collection of form definitions, each with its own
 * schema, metadata and presentation settings. It is deliberately storage-
 * agnostic: the registry is an in-memory model with a serialisable shape, so
 * the same model can back localStorage, a REST API, or a database.
 *
 * Two things are deliberately NOT here:
 *
 *   - Persistence. The registry does not know where forms are stored; the
 *     consumer supplies a `FormStore` (see `store.ts`).
 *   - Rendering concerns. A registry entry holds a schema and metadata; how
 *     it is rendered is the renderer's business.
 *
 * The registry is a plain data structure with pure functions over it, so it
 * is testable without React and usable on a server.
 */

import type { FormTemplate } from '../theme/theme.js';
import type { SubmissionTarget } from '../submission/submission.js';

/** The identity and metadata of one form in a registry. */
export interface FormDefinition {
  /** The form's stable identifier, unique within its registry. */
  id: string;
  /** The form's display name. */
  name: string;
  /** The form's description. */
  description: string;
  /** The raw Form.io schema. */
  schema: unknown;
  /** The template id used to render this form. */
  templateId: string;
  /**
   * The catalogue theme id this form uses, if any.
   *
   * This is a DIFFERENT thing from `templateId`, and the two used to
   * be the same field - which meant the theme picker and the template
   * picker were two writers of one value, and whichever was clicked
   * last silently discarded the other.
   *
   * `themeId` names the catalogue THEME - the colours.
   * `templateId` names the TEMPLATE - the layout options, and the
   * base the theme's colours are applied over.
   *
   * `undefined` means "no catalogue theme"; the template's own
   * colours are then used as they are.
   */
  themeId?: string | undefined;
  /**
   * The page template that lays the form out.
   *
   * This is a DIFFERENT thing from `templateId`. `templateId` selects
   * the visual theme (the resolved design tokens); the page template
   * selects the LAYOUT - the page around the form, the navigation,
   * where each field sits.
   *
   * `undefined` means "use the library's default page template".
   */
  pageTemplate?: string | undefined;
  /**
   * Where this form's submitted data goes.
   *
   * Part of the form's definition, not of the template: a template
   * lays out a page, it does not decide where data goes. Keeping it
   * here is what lets the same form be published server-side and
   * exported standalone without a schema change.
   */
  submission?: SubmissionTarget | undefined;
  /** Free-form tags, for filtering. */
  tags: string[];
  /** ISO-8601 creation timestamp. */
  createdAt: string;
  /** ISO-8601 last-modified timestamp. */
  updatedAt: string;
}

/** A registry of form definitions. */
export interface FormRegistry {
  /** The registry's name. */
  name: string;
  /** The forms in the registry, in display order. */
  forms: FormDefinition[];
  /** ISO-8601 last-modified timestamp for the registry itself. */
  updatedAt: string;
}

/** The options for creating a form definition. */
export interface CreateFormOptions {
  /** The form's display name. */
  name: string;
  /** The raw Form.io schema. */
  schema: unknown;
  /** A description. */
  description?: string | undefined;
  /** The template id. Defaults to the library default. */
  templateId?: string | undefined;
  /** The page template source. Defaults to the library default. */
  pageTemplate?: string | undefined;
  /** Where the form's submitted data goes. */
  submission?: SubmissionTarget | undefined;
  /** Free-form tags. */
  tags?: string[] | undefined;
  /** The form's id. Generated when omitted. */
  id?: string | undefined;
  /** The current time, for testing. */
  now?: string | undefined;
}

/**
 * A slug for a form name.
 *
 * Slugs are URL-safe and stable. An empty or non-alphanumeric name yields
 * `form`, so a slug is always usable.
 */
export function slugify(name: string): string {
  const slug = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'form';
}

/**
 * Generates an id for a new form.
 *
 * The id is a slug with a short random suffix, so two forms with the same
 * name do not collide and the id remains readable.
 */
export function generateFormId(name: string, existing: readonly string[] = []): string {
  const base = slugify(name);
  let candidate = base;
  let counter = 2;
  while (existing.includes(candidate)) {
    candidate = `${base}-${counter}`;
    counter += 1;
  }
  return candidate;
}

/** Creates a form definition. */
export function createForm(options: CreateFormOptions, existingIds: readonly string[] = []): FormDefinition {
  const now = options.now ?? new Date().toISOString();
  return {
    id: options.id ?? generateFormId(options.name, existingIds),
    name: options.name,
    description: options.description ?? '',
    schema: options.schema,
    templateId: options.templateId ?? 'noetroniq-light',
    pageTemplate: options.pageTemplate,
    submission: options.submission,
    tags: options.tags ?? [],
    createdAt: now,
    updatedAt: now,
  };
}

/** Creates an empty registry. */
export function createRegistry(name = 'Forms', now?: string): FormRegistry {
  return {
    name,
    forms: [],
    updatedAt: now ?? new Date().toISOString(),
  };
}

/** Adds a form to a registry, returning a NEW registry. */
export function addForm(registry: FormRegistry, form: FormDefinition, now?: string): FormRegistry {
  if (registry.forms.some((existing) => existing.id === form.id)) {
    throw new Error(`A form with the id "${form.id}" already exists in this registry.`);
  }
  const timestamp = now ?? new Date().toISOString();
  return {
    ...registry,
    forms: [...registry.forms, form],
    updatedAt: timestamp,
  };
}

/** Removes a form by id, returning a NEW registry. */
export function removeForm(registry: FormRegistry, id: string, now?: string): FormRegistry {
  const forms = registry.forms.filter((form) => form.id !== id);
  if (forms.length === registry.forms.length) {
    throw new Error(`No form with the id "${id}" in this registry.`);
  }
  return {
    ...registry,
    forms,
    updatedAt: now ?? new Date().toISOString(),
  };
}

/**
 * Replaces a form's definition, returning a NEW registry.
 *
 * The `createdAt` timestamp is preserved — replacing a form's schema does not
 * make it a new form.
 */
export function updateForm(
  registry: FormRegistry,
  id: string,
  changes: Partial<Omit<FormDefinition, 'id' | 'createdAt'>>,
  now?: string,
): FormRegistry {
  let found = false;
  const forms = registry.forms.map((form) => {
    if (form.id !== id) return form;
    found = true;
    return {
      ...form,
      ...changes,
      id: form.id,
      createdAt: form.createdAt,
      updatedAt: now ?? new Date().toISOString(),
    };
  });
  if (!found) {
    throw new Error(`No form with the id "${id}" in this registry.`);
  }
  return {
    ...registry,
    forms,
    updatedAt: now ?? new Date().toISOString(),
  };
}

/** Finds a form by id. */
export function findForm(registry: FormRegistry, id: string): FormDefinition | undefined {
  return registry.forms.find((form) => form.id === id);
}

/** The filter for listing forms. */
export interface FormFilter {
  /** Match forms whose name or description contains this text. */
  search?: string;
  /** Match forms carrying all of these tags. */
  tags?: string[];
  /** Match forms using this template. */
  templateId?: string;
}

/** Lists the forms matching a filter, in display order. */
export function listForms(registry: FormRegistry, filter: FormFilter = {}): FormDefinition[] {
  const search = filter.search?.trim().toLowerCase();
  return registry.forms.filter((form) => {
    if (search) {
      const haystack = `${form.name} ${form.description} ${form.tags.join(' ')}`.toLowerCase();
      if (!haystack.includes(search)) return false;
    }
    if (filter.tags && filter.tags.length > 0) {
      for (const tag of filter.tags) {
        if (!form.tags.includes(tag)) return false;
      }
    }
    if (filter.templateId && form.templateId !== filter.templateId) return false;
    return true;
  });
}

/** The template a form renders with, falling back to the default. */
export function resolveTemplate(
  form: FormDefinition,
  templates: readonly FormTemplate[],
  defaultTemplateId: string,
): FormTemplate {
  return (
    templates.find((template) => template.id === form.templateId) ??
    templates.find((template) => template.id === defaultTemplateId) ??
    templates[0]!
  );
}

/**
 * Exports one form's definition.
 *
 * The export is the form's schema plus the metadata needed to restore it —
 * it is NOT a registry. A consumer can import several exports into a
 * registry.
 */
export interface FormExport {
  /** The export format version. */
  format: 'formio-renderer.form';
  /** The exported form's version. */
  version: 1;
  /** The form's definition. */
  form: FormDefinition;
}

/** Builds an export for one form. */
export function exportForm(form: FormDefinition): FormExport {
  return { format: 'formio-renderer.form', version: 1, form };
}

/**
 * Reads an export back into a form definition.
 *
 * Throws on a malformed export — an import is an explicit act by a person,
 * so a clear error is better than a silently-ignored file.
 */
export function importForm(payload: unknown): FormDefinition {
  if (typeof payload !== 'object' || payload === null) {
    throw new Error('Not a form export: expected an object.');
  }
  const candidate = payload as Partial<FormExport>;
  if (candidate.format !== 'formio-renderer.form') {
    throw new Error(`Not a form export: unexpected format "${String(candidate.format)}".`);
  }
  if (!candidate.form || typeof candidate.form !== 'object') {
    throw new Error('Not a form export: the "form" property is missing.');
  }
  const form = candidate.form as Partial<FormDefinition>;
  if (typeof form.id !== 'string' || !form.id) {
    throw new Error('Not a form export: the form has no id.');
  }
  if (typeof form.name !== 'string' || !form.name) {
    throw new Error('Not a form export: the form has no name.');
  }
  return {
    id: form.id,
    name: form.name,
    description: form.description ?? '',
    schema: form.schema,
    templateId: form.templateId ?? 'noetroniq-light',
    tags: form.tags ?? [],
    createdAt: form.createdAt ?? new Date().toISOString(),
    updatedAt: form.updatedAt ?? new Date().toISOString(),
  };
}
