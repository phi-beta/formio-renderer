/**
 * The template registry.
 *
 * Templates are the second kind of thing the studio manages. A FORM is
 * something a person fills in; a TEMPLATE is how that form is
 * presented - the design tokens and the layout choices.
 *
 * Until now the templates were compile-time constants (`BUILT_IN_TEMPLATES`)
 * and a form's `templateId` selected one of them. That is a fine model
 * for a library with five presets and a poor one for a management
 * interface: there was no way to add a template, rename one, duplicate
 * one, or delete one that was no longer wanted. The studio could SET a
 * template; it could not MANAGE templates.
 *
 * So templates become records in their own registry, with the same
 * shape as the form registry:
 *
 *   - a stable id, a name, a description;
 *   - the tokens and the layout options;
 *   - a `builtIn` flag, so a built-in can be told apart from one a
 *     person made;
 *   - timestamps.
 *
 * The built-in templates are SEEDED into the registry, the same way the
 * sample forms are. That means the studio's template list and the
 * library's presets are the same list - a person who deletes a
 * built-in template in the studio has really deleted it, and the
 * renderer resolves against what the registry holds rather than against
 * a constant.
 *
 * This module is pure: it holds no state and touches no storage. The
 * persistence seam is the same `FormStore` shape the forms use, so a
 * consumer can back templates with the same place as forms.
 *
 * A TEMPLATE ID IS NOT A COLOUR. Two templates can share every colour
 * and differ only in their layout options, and two can share their
 * layout and differ only in colour. The registry stores the whole
 * template, so nothing is lost either way.
 */

import { BUILT_IN_TEMPLATES, DEFAULT_TEMPLATE_ID } from '../theme/templates.js';
import type { FormTemplate, TemplateOptions, ThemeTokens } from '../theme/theme.js';

/**
 * A managed template.
 *
 * A superset of `FormTemplate`: the presentation data plus the
 * management metadata.
 */
export interface TemplateDefinition {
  /** The template's stable identifier, unique within its registry. */
  id: string;
  /** The template's display name. */
  name: string;
  /** What the template is for. */
  description: string;
  /** The colour and type tokens. */
  tokens: ThemeTokens;
  /** The layout options. */
  options: TemplateOptions;
  /**
   * The catalogue theme this template overrides, if any.
   *
   * A template made FROM a catalogue theme is an OVERRIDE of it, not
   * a copy of it. The copy would drift: the catalogue theme changes,
   * the copy does not, and the two silently diverge. Naming the
   * theme instead means the template's COLOURS are resolved from the
   * catalogue at read time, so they follow it.
   *
   * The tokens on the template are still there - they are what a
   * consumer without the catalogue sees, and what the editor shows.
   * When the catalogue is available, its colours win.
   */
  overridesCatalogueTheme?: string | undefined;
  /**
   * Whether this template came with the library.
   *
   * A built-in template is one the renderer knows about by name - the
   * default, in particular, because a form with no usable template
   * needs somewhere to fall back to. A template a person made is not.
   */
  builtIn: boolean;
  /** ISO-8601 creation timestamp. */
  createdAt: string;
  /** ISO-8601 last-modified timestamp. */
  updatedAt: string;
}

/** A registry of managed templates. */
export interface TemplateRegistry {
  /** The registry's name. */
  name: string;
  /** The templates in the registry, in display order. */
  templates: TemplateDefinition[];
  /** ISO-8601 last-modified timestamp for the registry itself. */
  updatedAt: string;
}

/** The options for creating a template. */
export interface CreateTemplateOptions {
  /** The template's display name. */
  name: string;
  /** The colour and type tokens. */
  tokens: ThemeTokens;
  /** The layout options. */
  options: TemplateOptions;
  /** A description. */
  description?: string | undefined;
  /**
   * The catalogue theme this template overrides.
   *
   * Set it when the template was made from a catalogue theme. The
   * template then FOLLOWS that theme's colours rather than freezing
   * a copy of them.
   */
  overridesCatalogueTheme?: string | undefined;
  /** Whether this is a library template. False by default. */
  builtIn?: boolean | undefined;
  /** The template's id. Generated when omitted. */
  id?: string | undefined;
  /** The current time, for testing. */
  now?: string | undefined;
}

/**
 * A slug for a template name.
 *
 * URL-safe and stable. An empty or non-alphanumeric name yields
 * `template`, so a slug is always usable.
 */
export function slugifyTemplate(name: string): string {
  const slug = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'template';
}

/**
 * Generates a template id that does not collide with an existing one.
 *
 * The suffix is a counter, not a random string, so the same sequence of
 * operations always produces the same ids - which makes the registry
 * reproducible and its tests readable.
 */
export function generateTemplateId(name: string, taken: readonly string[]): string {
  const base = slugifyTemplate(name);
  if (!taken.includes(base)) return base;

  let counter = 2;
  while (taken.includes(`${base}-${counter}`)) counter += 1;
  return `${base}-${counter}`;
}

/**
 * Creates a template definition.
 *
 * @param options - The template's name, tokens and options.
 * @param taken - The ids already in use.
 */
export function createTemplate(
  options: CreateTemplateOptions,
  taken: readonly string[],
): TemplateDefinition {
  const now = options.now ?? new Date().toISOString();
  return {
    id: options.id ?? generateTemplateId(options.name, taken),
    name: options.name,
    description: options.description ?? '',
    tokens: options.tokens,
    options: options.options,
    ...(options.overridesCatalogueTheme
      ? { overridesCatalogueTheme: options.overridesCatalogueTheme }
      : {}),
    builtIn: options.builtIn ?? false,
    createdAt: now,
    updatedAt: now,
  };
}

/** Creates an empty template registry. */
export function createTemplateRegistry(name: string): TemplateRegistry {
  return { name, templates: [], updatedAt: new Date().toISOString() };
}

/** Adds a template to a registry. */
export function addTemplate(
  registry: TemplateRegistry,
  template: TemplateDefinition,
): TemplateRegistry {
  return {
    ...registry,
    templates: [...registry.templates, template],
    updatedAt: new Date().toISOString(),
  };
}

/** Removes a template from a registry. */
export function removeTemplate(
  registry: TemplateRegistry,
  id: string,
): TemplateRegistry {
  return {
    ...registry,
    templates: registry.templates.filter((template) => template.id !== id),
    updatedAt: new Date().toISOString(),
  };
}

/** Updates a template in a registry. */
export function updateTemplate(
  registry: TemplateRegistry,
  id: string,
  changes: Partial<Omit<TemplateDefinition, 'id' | 'createdAt'>>,
): TemplateRegistry {
  return {
    ...registry,
    templates: registry.templates.map((template) =>
      template.id === id
        ? { ...template, ...changes, updatedAt: new Date().toISOString() }
        : template,
    ),
    updatedAt: new Date().toISOString(),
  };
}

/** Finds a template by id. */
export function findTemplate(
  registry: TemplateRegistry,
  id: string,
): TemplateDefinition | undefined {
  return registry.templates.find((template) => template.id === id);
}

/**
 * Duplicates a template.
 *
 * The copy gets a new id and the name "Copy of X", so a person who
 * likes a built-in but wants to adjust it has an obvious path. The
 * copy is NOT built-in: it is theirs, and it can be deleted.
 */
export function duplicateTemplate(
  registry: TemplateRegistry,
  id: string,
): { registry: TemplateRegistry; template: TemplateDefinition } | undefined {
  const source = findTemplate(registry, id);
  if (!source) return undefined;

  const taken = registry.templates.map((template) => template.id);
  const copy = createTemplate(
    {
      name: `Copy of ${source.name}`,
      description: source.description,
      tokens: source.tokens,
      options: source.options,
      builtIn: false,
      // A copy of a template that overrides a catalogue theme
      // overrides the same theme. Otherwise the copy would silently
      // become a frozen snapshot of the colours.
      ...(source.overridesCatalogueTheme
        ? { overridesCatalogueTheme: source.overridesCatalogueTheme }
        : {}),
    },
    taken,
  );

  return { registry: addTemplate(registry, copy), template: copy };
}

/**
 * The presentation data of a managed template.
 *
 * A `TemplateDefinition` carries management metadata a renderer does
 * not want. This narrows it to the `FormTemplate` the renderer takes.
 */
export function toFormTemplate(template: TemplateDefinition): FormTemplate {
  return {
    id: template.id,
    name: template.name,
    description: template.description,
    tokens: template.tokens,
    options: template.options,
    // A template that overrides a catalogue theme says so here, so
    // the resolver can give it the catalogue's colours.
    ...(template.overridesCatalogueTheme
      ? { overridesCatalogueTheme: template.overridesCatalogueTheme }
      : {}),
  };
}

/**
 * The managed templates, as the renderer takes them.
 *
 * This is what the studio's preview and the pickers consume, so the
 * renderer sees one flat list of presentations however they are
 * stored.
 */
export function toFormTemplates(
  registry: TemplateRegistry,
): FormTemplate[] {
  return registry.templates.map(toFormTemplate);
}

/**
 * Resolves a template for a form.
 *
 * The order matters: the form's own template, then the library
 * default, then whatever is first. The fallback chain is what stops a
 * form whose template has been deleted from rendering with nothing.
 */
export function resolveManagedTemplate(
  templateId: string | undefined,
  registry: TemplateRegistry,
): TemplateDefinition | undefined {
  if (templateId) {
    const match = findTemplate(registry, templateId);
    if (match) return match;
  }
  const fallback = findTemplate(registry, DEFAULT_TEMPLATE_ID);
  if (fallback) return fallback;
  return registry.templates[0];
}

/**
 * Builds a registry seeded with the library's built-in templates.
 *
 * The same shape as the form registry's seeding: the built-ins are
 * real records, so the studio can rename one, delete one, or duplicate
 * one, and the renderer resolves against the registry rather than
 * against a constant.
 */
export function seedTemplateRegistry(
  base: TemplateRegistry,
  builtIns: readonly FormTemplate[] = BUILT_IN_TEMPLATES,
): TemplateRegistry {
  const now = new Date().toISOString();
  const templates: TemplateDefinition[] = builtIns.map((template) => ({
    id: template.id,
    name: template.name,
    description: template.description,
    tokens: template.tokens,
    options: template.options,
    builtIn: true,
    createdAt: now,
    updatedAt: now,
  }));

  return { ...base, templates, updatedAt: now };
}
