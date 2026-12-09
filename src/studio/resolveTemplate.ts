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
 * The template a form renders with.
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
    return userTemplate;
  }

  // A catalogue template is a library built-in, so it is resolved
  // from the catalogue rather than looked for in the user's list.
  const catalogueTheme = catalogueThemeForId(form.templateId);
  if (catalogueTheme) {
    return catalogueThemeToTemplate(catalogueTheme, NEUTRAL);
  }

  return resolveFromList(form, templates, DEFAULT_TEMPLATE_ID);
}
