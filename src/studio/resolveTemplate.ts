/**
 * Resolving a form's template.
 *
 * A form names its template by id. There are three kinds of template
 * a form can name:
 *
 *   - a USER template, held in the studio's template registry;
 *   - a CATALOGUE template, one of the workspace catalogue's themes -
 *     a library built-in, available without being seeded into the
 *     registry, and not something a person can delete;
 *   - the default.
 *
 * The studio resolves all three. The library's own `resolveTemplate`
 * knows only the first and the last, because the catalogue lives
 * outside `core` and `core` must not depend on it.
 */

import { resolveTemplate as resolveFromList } from '../core/registry/registry.js';
import { DEFAULT_TEMPLATE_ID } from '../core/theme/templates.js';
import type { FormDefinition, FormTemplate } from '../core/index.js';

import { catalogueThemeToTemplate } from '../catalogue/catalogue-templates.js';
import { catalogueThemeForId } from '../catalogue/catalogue-templates.js';
import { NEUTRAL } from '../core/theme/templates.js';

/**
 * A template that OVERRIDES a catalogue theme.
 *
 * A user template made from a catalogue theme names it. Its LAYOUT is
 * the user's - that is what they changed. Its COLOURS are the
 * catalogue's, resolved now rather than copied then, so a change to
 * the catalogue theme reaches the template instead of diverging from
 * it.
 *
 * @param template - the user's template.
 * @returns the template with the catalogue's colours, if it names one.
 */
function applyCatalogueOverride(template: FormTemplate): FormTemplate {
  if (!template.overridesCatalogueTheme) return template;

  const theme = catalogueThemeForId(template.overridesCatalogueTheme);
  if (!theme) return template;

  return {
    ...template,
    tokens: catalogueThemeToTemplate(theme, template.tokens).tokens,
  };
}

/**
 * The template a form renders with.
 *
 * The theme and the template are combined by `resolveAppearance`, in
 * `appearance.ts` - the single place the two are reconciled, so the
 * live preview, the page preview, the publish panel and the command
 * line cannot disagree about what a form looks like.
 *
 * @param form - the form.
 * @param templates - the user templates.
 * @returns the resolved template.
 */
export function resolveStudioTemplate(
  form: FormDefinition,
  templates: readonly FormTemplate[],
): FormTemplate {
  // The USER's templates win. A person may name a template anything,
  // including something that looks like a catalogue id - and their
  // template is the one they chose. The catalogue is consulted only
  // for ids the user does not hold.
  const userTemplate = templates.find((template) => template.id === form.templateId);
  if (userTemplate) {
    return applyCatalogueOverride(userTemplate);
  }

  // A catalogue template is a library built-in, so it is resolved
  // from the catalogue rather than looked for in the user's list.
  const catalogueTheme = catalogueThemeForId(form.templateId);
  if (catalogueTheme) {
    return catalogueThemeToTemplate(catalogueTheme, NEUTRAL);
  }

  return resolveFromList(form, templates, DEFAULT_TEMPLATE_ID);
}
