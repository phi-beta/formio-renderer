/**
 * A form's APPEARANCE - the theme and the template, as one thing.
 *
 * The studio used to have a theme picker and a template picker that
 * both wrote `form.templateId`. That is one slot with two writers:
 * whichever was clicked last won, and the other choice was silently
 * discarded. Picking a dark theme and then a template left the form
 * light, and nothing said so.
 *
 * The model was already right and only the writers were wrong. A
 * `TemplateDefinition` carries `overridesCatalogueTheme` - "this
 * template is based on that catalogue theme, and its COLOURS follow
 * the catalogue rather than freezing a copy of them". So the two
 * things were always meant to be different fields.
 *
 * This module is that separation, made explicit:
 *
 *   - `themeId` names the catalogue THEME - the colours;
 *   - `templateId` names the TEMPLATE - the layout options and the
 *     starting point for the colours;
 *
 * and a single resolver turns the pair into the template a form
 * actually renders with. The rules are:
 *
 *   1. A template that names a catalogue theme is an OVERRIDE of it.
 *      The theme decides the colours; the template decides the layout.
 *   2. A template that names no catalogue theme is a BASE. The
 *      theme's colours are applied ON TOP of it, so choosing a theme
 *      does not destroy the layout the user chose.
 *   3. A catalogue theme used on its own is a template with the
 *      library's neutral layout options.
 *
 * The result is that the theme and the template compose, in either
 * order, and picking one never silently discards the other.
 */

import type { FormDefinition, FormTemplate } from '../core/index.js';
import { DEFAULT_TEMPLATE_ID, NEUTRAL } from '../core/theme/templates.js';

import {
  catalogueTemplateId,
  catalogueThemeForId,
  catalogueThemeToTemplate,
  CATALOGUE_TEMPLATE_OPTIONS,
} from '../catalogue/catalogue-templates.js';

/**
 * What a form's theme and template resolve to.
 */
export interface Appearance {
  /** The catalogue theme the form uses, if any. */
  readonly themeId: string | undefined;
  /** The template the form renders with. */
  readonly template: FormTemplate;
  /**
   * Whether the template's colours come from a catalogue theme.
   *
   * True when the template names a theme it overrides. False when the
   * theme is applied on top of the template instead.
   */
  readonly followsCatalogueTheme: boolean;
}

/**
 * The template the form renders with, given a theme and a template.
 *
 * This is the single place the two are combined. Every surface - the
 * live preview, the page preview, the publish panel, the command line -
 * resolves through it, so they cannot disagree.
 *
 * @param themeId - the catalogue theme id, if the form has one.
 * @param templateId - the template id.
 * @param templates - the user's templates.
 * @returns the resolved appearance.
 */
export function resolveAppearance(
  themeId: string | undefined,
  templateId: string | undefined,
  templates: readonly FormTemplate[],
): Appearance {
  const userTemplate = templates.find((template) => template.id === templateId);

  // CASE 1 - the template overrides a catalogue theme.
  //
  // The template's layout is the user's; its colours are the
  // catalogue's, resolved now so they follow it. The form's own
  // `themeId` is the same theme, and resolving it here would be
  // redundant, so the override wins.
  if (userTemplate?.overridesCatalogueTheme) {
    const theme = catalogueThemeForId(userTemplate.overridesCatalogueTheme);
    if (theme) {
      return {
        themeId: userTemplate.overridesCatalogueTheme,
        template: {
          ...userTemplate,
          tokens: catalogueThemeToTemplate(theme, userTemplate.tokens).tokens,
        },
        followsCatalogueTheme: true,
      };
    }
  }

  // CASE 2 - the template is a base, and the theme is applied on top.
  //
  // The theme decides the colours; the template decides the layout
  // and remains the fallback for anything the theme does not set.
  //
  // With no user template the catalogue theme carries the library's
  // neutral layout, which is what the catalogue's own templates use.
  const theme = catalogueThemeForId(themeId);
  if (theme) {
    // The base is the user's template when they have one - it is what
    // carries the LAYOUT. With no template of their own, the theme
    // carries the library's neutral layout.
    const base: FormTemplate =
      userTemplate ??
      catalogueThemeToTemplate(theme, NEUTRAL);
    return {
      themeId,
      template: {
        ...base,
        tokens: catalogueThemeToTemplate(theme, base.tokens).tokens,
      },
      followsCatalogueTheme: false,
    };
  }

  // CASE 4 - no theme. The template is the template.
  const template =
    userTemplate ??
    templates.find((candidate) => candidate.id === templateId) ??
    templates.find((candidate) => candidate.id === DEFAULT_TEMPLATE_ID) ??
    templates[0];

  if (!template) {
    // A form with no resolvable template still needs something to
    // render with. The library's neutral template is always
    // available, so this cannot happen in practice - but the type
    // demands it and a thrown error here would take the preview down
    // rather than showing a default.
    return {
      themeId: undefined,
      template: {
        id: DEFAULT_TEMPLATE_ID,
        name: 'Default',
        description: '',
        tokens: NEUTRAL,
        options: CATALOGUE_TEMPLATE_OPTIONS,
      },
      followsCatalogueTheme: false,
    };
  }

  return { themeId: undefined, template, followsCatalogueTheme: false };
}

/**
 * The appearance of a form, given the form and the user's templates.
 *
 * @param form - the form.
 * @param templates - the user's templates.
 * @returns the resolved appearance.
 */
export function resolveFormAppearance(
  form: FormDefinition,
  templates: readonly FormTemplate[],
): Appearance {
  return resolveAppearance(form.themeId, form.templateId, templates);
}

/**
 * The template id a catalogue theme implies for a form that has no
 * template of its own.
 *
 * The catalogue templates are real templates in the studio's list, so
 * a form whose template is a catalogue theme keeps resolving through
 * the same path whether the theme was named as a theme or as a
 * template.
 *
 * @param themeId - the catalogue theme id.
 * @returns the catalogue template id, or undefined when the id is not
 *   a catalogue theme's.
 */
export function templateIdForTheme(themeId: string | undefined): string | undefined {
  const theme = catalogueThemeForId(themeId);
  if (!theme) return undefined;
  return catalogueTemplateId(theme);
}
