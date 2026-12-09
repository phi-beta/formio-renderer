/**
 * Turning catalogue themes into templates the renderer can use.
 *
 * The catalogue holds 306 theme-modes - 51 themes, two brands, three
 * modes. The renderer understands a `FormTemplate`: a set of design
 * tokens plus a set of layout options.
 *
 * A catalogue theme is a SET OF COLOURS and nothing else. The layout
 * options are the form's business, not the brand's, so a catalogue
 * theme is built on top of a base template's options.
 *
 * The result is a plain `FormTemplate`, so it drops into the existing
 * template registry, the existing picker and the existing resolution
 * chain with nothing else changing.
 */

import { CATALOGUE_THEMES, type CatalogueBrand, type CatalogueTheme, type ThemeMode } from './index.js';
import { applyCatalogueTokens } from '../core/theme/catalogue-tokens.js';
import type { FormTemplate, TemplateOptions } from '../core/theme/theme.js';

/**
 * The layout options a catalogue theme uses.
 *
 * The catalogue says nothing about layout, so this is a deliberate
 * default: a plain surface, a thin border, comfortable density, labels
 * above their inputs, and a right-aligned action. A user template
 * created from a catalogue theme can change them.
 */
export const CATALOGUE_TEMPLATE_OPTIONS: TemplateOptions = {
  surface: 'plain',
  borderWeight: 'thin',
  density: 'comfortable',
  labelPlacement: 'above',
  actionPlacement: 'right',
};

/**
 * The identifier a catalogue theme gets in the template registry.
 *
 * The brand, the theme and the mode are all in it, because the same
 * theme in two brands, or in two modes, is two different templates.
 *
 * @param theme - the catalogue theme.
 * @returns the template id.
 */
export function catalogueTemplateId(theme: CatalogueTheme): string {
  return `catalogue:${theme.brand}:${theme.slug}:${theme.mode}`;
}

/**
 * The display name of a catalogue theme as a template.
 *
 * The mode is part of the name because a user choosing between
 * templates needs to see which is the dark one.
 *
 * @param theme - the catalogue theme.
 * @returns the display name.
 */
export function catalogueTemplateName(theme: CatalogueTheme): string {
  const mode = theme.mode === 'high-contrast' ? 'High contrast' : theme.mode === 'dark' ? 'Dark' : 'Light';
  return `${theme.name} — ${mode}`;
}

/**
 * The description of a catalogue theme as a template.
 *
 * @param theme - the catalogue theme.
 * @returns the description.
 */
export function catalogueTemplateDescription(theme: CatalogueTheme): string {
  return `${theme.brandName} · ${theme.hue}`;
}

/**
 * Builds one template from one catalogue theme.
 *
 * @param theme - the catalogue theme.
 * @param base - the renderer theme to start from; the catalogue
 *   overrides its colours and leaves its layout alone.
 * @param options - the layout options to use.
 * @returns a template the renderer can resolve.
 */
export function catalogueThemeToTemplate(
  theme: CatalogueTheme,
  base: FormTemplate['tokens'],
  options: TemplateOptions = CATALOGUE_TEMPLATE_OPTIONS,
): FormTemplate {
  return {
    id: catalogueTemplateId(theme),
    name: catalogueTemplateName(theme),
    description: catalogueTemplateDescription(theme),
    tokens: applyCatalogueTokens(base, theme.tokens as Record<string, string>),
    options,
  };
}

/**
 * Builds every template in the catalogue.
 *
 * @param base - the renderer theme to start from.
 * @param options - the layout options to use.
 * @returns one template per catalogue theme-mode.
 */
export function catalogueTemplates(
  base: FormTemplate['tokens'],
  options: TemplateOptions = CATALOGUE_TEMPLATE_OPTIONS,
): FormTemplate[] {
  return CATALOGUE_THEMES.map((theme) => catalogueThemeToTemplate(theme, base, options));
}

/**
 * The catalogue's templates for one brand, in one mode.
 *
 * This is what the studio's picker shows when a brand and a mode are
 * chosen - 51 templates rather than 306.
 *
 * @param brand - the brand.
 * @param mode - the mode.
 * @param base - the renderer theme to start from.
 * @param options - the layout options to use.
 * @returns the brand's templates in that mode.
 */
export function catalogueTemplatesFor(
  brand: CatalogueBrand,
  mode: ThemeMode,
  base: FormTemplate['tokens'],
  options: TemplateOptions = CATALOGUE_TEMPLATE_OPTIONS,
): FormTemplate[] {
  return CATALOGUE_THEMES.filter((t) => t.brand === brand && t.mode === mode).map((theme) =>
    catalogueThemeToTemplate(theme, base, options),
  );
}

/**
 * Whether a template id names a catalogue template.
 *
 * @param templateId - the template id.
 * @returns true when the id is a catalogue template's.
 */
export function isCatalogueTemplateId(templateId: string | undefined): templateId is string {
  return typeof templateId === 'string' && templateId.startsWith('catalogue:');
}

/**
 * The catalogue theme a template id names.
 *
 * @param templateId - the template id.
 * @returns the theme, or undefined when the id is not a catalogue one.
 */
export function catalogueThemeForId(templateId: string | undefined): CatalogueTheme | undefined {
  if (!isCatalogueTemplateId(templateId)) return undefined;
  const parts = templateId.split(':');
  const brand = parts[1] as CatalogueBrand | undefined;
  const slug = parts[2];
  const mode = parts[3] as ThemeMode | undefined;
  if (!brand || !slug || !mode) return undefined;
  return CATALOGUE_THEMES.find((t) => t.brand === brand && t.slug === slug && t.mode === mode);
}
