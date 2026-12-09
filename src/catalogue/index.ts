/**
 * The bundled theme catalogue.
 *
 * This is the accessor for `themes.generated.json` - a GENERATED
 * file, produced by `scripts/generate-theme-catalogue.mjs` from the
 * workspace theme registry (`noetroniq-ux-registry`).
 *
 * The catalogue holds 51 themes in two brands (NOETRONIQ, Treasury
 * Board Secretariat), each in three modes (light, dark,
 * high-contrast). Its tokens are the 51-token vocabulary the
 * catalogue uses; `applyCatalogueTokens` in `core/theme/catalogue-tokens`
 * is what maps them onto this renderer's own token names.
 *
 * The catalogue is NOT exported from the core barrel. It is reachable
 * through the `formio-renderer/catalogue` subpath, so a consumer that
 * only wants a field renderer does not pay for 600 KB of theme data.
 */

import raw from './themes.generated.json' with { type: 'json' };

import { applyCatalogueTokens } from '../core/theme/catalogue-tokens.js';
import type { ThemeTokens } from '../core/theme/theme.js';

/** The three rendering modes a theme can be shown in. */
export type ThemeMode = 'light' | 'dark' | 'high-contrast';

/** The brand a theme belongs to. */
export type CatalogueBrand = 'nq' | 'tbs';

/** A theme's identity within the catalogue. */
export interface CatalogueTheme {
  /** The brand. */
  readonly brand: CatalogueBrand;
  /** The brand's display name. */
  readonly brandName: string;
  /** The theme's slug, unique within its brand and mode. */
  readonly slug: string;
  /** The theme's display name. */
  readonly name: string;
  /**
   * The hue family the theme belongs to IN THIS BRAND.
   *
   * The registry derives a brand's theme-to-hue mapping by
   * nearest-colour match, so a brand whose palette has no true
   * burgundy folds its burgundy themes into orange. This is the
   * brand's own naming, and it is what the brand's CSS is built from.
   */
  readonly hue: string;
  /**
   * The theme's CANONICAL hue family - its identity, independent of
   * the brand. "Cardinal" is a burgundy theme whatever the brand
   * calls it, so a picker grouped by the brand's naming would show
   * the same family under a different name in each brand.
   */
  readonly canonicalHue: string;
  /** The mode this entry is the theme in. */
  readonly mode: ThemeMode;
  /** The catalogue's 51-token map for this theme-mode. */
  readonly tokens: Readonly<Record<string, string>>;
}

interface RawCatalogue {
  readonly brands: ReadonlyArray<{ readonly slug: string; readonly name: string }>;
  readonly modes: ReadonlyArray<string>;
  readonly hueOrder: ReadonlyArray<string>;
  readonly fingerprint: string;
  readonly themes: ReadonlyArray<{
    brand: string;
    brandName: string;
    slug: string;
    name: string;
    hue: string;
    canonicalHue: string;
    mode: string;
    tokens: Record<string, string>;
  }>;
}

const catalogue = raw as unknown as RawCatalogue;

/** Every theme-mode in the catalogue. */
export const CATALOGUE_THEMES: readonly CatalogueTheme[] = catalogue.themes.map((t) => ({
  brand: t.brand as CatalogueBrand,
  brandName: t.brandName,
  slug: t.slug,
  name: t.name,
  hue: t.hue,
  canonicalHue: t.canonicalHue,
  mode: t.mode as ThemeMode,
  tokens: t.tokens,
}));

/** The brands in the catalogue. */
export const CATALOGUE_BRANDS: ReadonlyArray<{ readonly slug: CatalogueBrand; readonly name: string }> =
  catalogue.brands as ReadonlyArray<{ readonly slug: CatalogueBrand; readonly name: string }>;

/** The modes, in display order. */
export const CATALOGUE_MODES = catalogue.modes as readonly ThemeMode[];

/**
 * The hue families, in display order.
 *
 * This is the CANONICAL order - the theme's identity, the same in
 * every brand. The brand's own naming is on each theme's `hue`.
 */
export const CATALOGUE_HUES = catalogue.hueOrder;

/**
 * The fingerprint of the catalogue's CONTENT.
 *
 * A consumer that caches a theme can key on this; more importantly, the
 * freshness test compares it against a fresh read of the registry, so a
 * catalogue that has drifted from its source is caught.
 */
export const CATALOGUE_FINGERPRINT = catalogue.fingerprint;

/**
 * Every theme of a brand, in display order.
 *
 * @param brand - the brand to list.
 * @returns the brand's themes, one entry per mode.
 */
export function themesForBrand(brand: CatalogueBrand): readonly CatalogueTheme[] {
  return CATALOGUE_THEMES.filter((t) => t.brand === brand);
}

/**
 * The themes of a brand in one mode.
 *
 * @param brand - the brand.
 * @param mode - the mode.
 * @returns the brand's themes in that mode.
 */
export function themesForBrandAndMode(
  brand: CatalogueBrand,
  mode: ThemeMode,
): readonly CatalogueTheme[] {
  return CATALOGUE_THEMES.filter((t) => t.brand === brand && t.mode === mode);
}

/**
 * Finds one theme.
 *
 * @param brand - the brand.
 * @param slug - the theme's slug.
 * @param mode - the mode.
 * @returns the theme, or undefined if there is no such theme.
 */
export function findCatalogueTheme(
  brand: CatalogueBrand,
  slug: string,
  mode: ThemeMode,
): CatalogueTheme | undefined {
  return CATALOGUE_THEMES.find((t) => t.brand === brand && t.slug === slug && t.mode === mode);
}

/**
 * The themes of a brand in one mode, grouped by hue family.
 *
 * @param brand - the brand.
 * @param mode - the mode.
 * @returns a map of hue family to that family's themes.
 */
export function themesByHue(
  brand: CatalogueBrand,
  mode: ThemeMode,
): Map<string, readonly CatalogueTheme[]> {
  const grouped = new Map<string, CatalogueTheme[]>();
  for (const hue of CATALOGUE_HUES) {
    grouped.set(hue, []);
  }
  for (const theme of themesForBrandAndMode(brand, mode)) {
    const bucket = grouped.get(theme.canonicalHue);
    if (bucket) {
      bucket.push(theme);
    }
  }
  return grouped;
}

/**
 * Turns a catalogue theme into a renderer theme.
 *
 * The catalogue's tokens are mapped onto the renderer's own vocabulary;
 * the tokens the catalogue does not supply - the focus ring and the
 * layout tokens - keep the base theme's values.
 *
 * @param theme - the catalogue theme.
 * @param base - the renderer theme to start from.
 * @returns a renderer theme carrying the catalogue's colours.
 */
export function catalogueThemeToRendererTheme(
  theme: CatalogueTheme,
  base: ThemeTokens,
): ThemeTokens {
  return applyCatalogueTokens(base, theme.tokens as Record<string, string>);
}

/**
 * The catalogue's own accent colour for a theme, for a swatch.
 *
 * @param theme - the catalogue theme.
 * @returns the accent hex, or undefined if the theme has none.
 */
export function themeAccent(theme: CatalogueTheme): string | undefined {
  return theme.tokens['accentPrimary'];
}

export {
  CATALOGUE_TEMPLATE_OPTIONS,
  catalogueTemplateDescription,
  catalogueTemplateId,
  catalogueTemplateName,
  catalogueTemplates,
  catalogueTemplatesFor,
  catalogueThemeForId,
  catalogueThemeToTemplate,
  isCatalogueTemplateId,
} from './catalogue-templates.js';
