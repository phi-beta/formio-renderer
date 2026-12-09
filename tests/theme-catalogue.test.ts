/**
 * The bundled catalogue must match its source.
 *
 * `src/catalogue/themes.generated.json` is a GENERATED file, produced
 * by `scripts/generate-theme-catalogue.mjs` from the workspace theme
 * registry (`noetroniq-ux-registry`). A generated artefact that is
 * never checked against its generator goes stale, and a stale
 * catalogue serves old themes with no error anywhere.
 *
 * This test re-reads the registry and compares. When the registry is
 * not present on this machine the test SKIPS with a reason rather than
 * failing - a missing checkout is not a broken catalogue - but it says
 * so loudly, because a skipped freshness check is not a passing one.
 */

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  CATALOGUE_BRANDS,
  CATALOGUE_FINGERPRINT,
  CATALOGUE_HUES,
  CATALOGUE_MODES,
  CATALOGUE_THEMES,
  catalogueThemeToRendererTheme,
  findCatalogueTheme,
  themeAccent,
  themesByHue,
  themesForBrand,
  themesForBrandAndMode,
} from '../src/catalogue/index.js';
import { NEUTRAL } from '../src/core/theme/templates.js';

const REGISTRY = 'E:/GitHub/noetroniq-ux-registry';

const registryPresent = existsSync(join(REGISTRY, 'brands', 'nq', 'artifacts', 'theme-json'));

/** The same fingerprint the generator computes, so the two agree. */
function fingerprint(entries: ReadonlyArray<{ brand: string; slug: string; mode: string; tokens: Record<string, string> }>): string {
  const parts = entries.map((t) => `${t.brand}|${t.slug}|${t.mode}|${JSON.stringify(t.tokens)}`);
  let h = 0x811c9dc5;
  const text = parts.join('\n');
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

describe('the bundled catalogue', () => {
  it('holds both brands', () => {
    expect(CATALOGUE_BRANDS.map((b) => b.slug)).toEqual(['nq', 'tbs']);
  });

  it('holds the three modes', () => {
    expect([...CATALOGUE_MODES]).toEqual(['light', 'dark', 'high-contrast']);
  });

  it('holds the eight hue families', () => {
    expect(CATALOGUE_HUES.length).toBe(8);
  });

  it('holds 51 themes per brand per mode', () => {
    for (const brand of ['nq', 'tbs'] as const) {
      for (const mode of CATALOGUE_MODES) {
        expect(themesForBrandAndMode(brand, mode).length).toBe(51);
      }
    }
  });

  it('holds every theme-mode exactly once', () => {
    const keys = CATALOGUE_THEMES.map((t) => `${t.brand}|${t.slug}|${t.mode}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('gives every theme the full 51-token map', () => {
    for (const theme of CATALOGUE_THEMES) {
      expect(Object.keys(theme.tokens).length).toBe(51);
    }
  });

  it('gives every theme an accent', () => {
    for (const theme of CATALOGUE_THEMES) {
      expect(themeAccent(theme)).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it('lists a brand\'s themes grouped by hue, with no theme lost', () => {
    const grouped = themesByHue('nq', 'light');
    const total = [...grouped.values()].reduce((n, list) => n + list.length, 0);
    expect(total).toBe(51);
    // Every family is a key, even the ones with no themes in this mode.
    for (const hue of CATALOGUE_HUES) {
      expect(grouped.has(hue)).toBe(true);
    }
  });

  it('finds a theme by brand, slug and mode', () => {
    const found = findCatalogueTheme('nq', 'steel-blue', 'light');
    expect(found).toBeDefined();
    expect(found?.name).toBe('Steel Blue');
    expect(findCatalogueTheme('nq', 'steel-blue', 'dark')).toBeDefined();
    expect(findCatalogueTheme('tbs', 'steel-blue', 'light')).toBeDefined();
    expect(findCatalogueTheme('nq', 'no-such-theme', 'light')).toBeUndefined();
  });

  it('converts a catalogue theme into a renderer theme', () => {
    const theme = findCatalogueTheme('nq', 'steel-blue', 'light');
    expect(theme).toBeDefined();
    const converted = catalogueThemeToRendererTheme(theme!, NEUTRAL);
    expect(converted.background).toBe(theme!.tokens['bgPage']);
    expect(converted.actionPrimaryBg).toBe(theme!.tokens['accentPrimary']);
    // The layout tokens are the form's own.
    expect(converted.fontHeading).toBe(NEUTRAL.fontHeading);
  });

  it('lists a brand\'s themes in a stable order', () => {
    const first = themesForBrand('nq').map((t) => `${t.slug}|${t.mode}`);
    const second = themesForBrand('nq').map((t) => `${t.slug}|${t.mode}`);
    expect(first).toEqual(second);
  });
});

describe.skipIf(!registryPresent)('the catalogue is in step with the registry', () => {
  it('gives every theme its canonical family, in every brand', () => {
    // REGRESSION. The registry derives a BRAND's theme-to-hue mapping
    // by nearest-colour match, so a brand whose palette has no true
    // burgundy folds its burgundy themes into orange. The brand's
    // naming is kept on `hue` - that is what the brand's CSS is built
    // from - but the theme's IDENTITY is the canonical family, and it
    // must be the same in both brands. Otherwise "Cardinal" is a
    // different colour family in each brand, and a picker grouped by
    // the brand's naming shows the same family under two names.
    const canonicalFamilies = new Map<string, string>();
    const cataloguePath = join(REGISTRY, 'core', 'spectrum-default-catalogue.json');
    const canonical = JSON.parse(readFileSync(cataloguePath, 'utf8')) as {
      families?: Record<string, unknown[]>;
    };
    for (const [family, members] of Object.entries(canonical.families ?? {})) {
      for (const member of members) {
        const slug = typeof member === 'string' ? member : (member as { slug?: string }).slug;
        if (typeof slug === 'string') canonicalFamilies.set(slug, family);
      }
    }

    const mismatches = CATALOGUE_THEMES.filter(
      (theme) => theme.canonicalHue !== canonicalFamilies.get(theme.slug),
    );
    expect(mismatches.map((t) => `${t.brand}/${t.slug}`)).toEqual([]);
  });

  it('groups the themes by their canonical family', () => {
    // The picker groups by the canonical family, so each family must
    // hold the themes the canonical catalogue says it holds - in
    // every brand, and in every mode.
    for (const brand of CATALOGUE_BRANDS) {
      for (const mode of CATALOGUE_MODES) {
        const grouped = themesByHue(brand.slug, mode);
        const sizes = [...grouped.values()].map((v) => v.length);
        expect(sizes.reduce((a, b) => a + b, 0)).toBe(51);
      }
    }

    // And the families are the canonical ones, with the canonical
    // counts: blue 10, purple 10, burgundy 5, amber 5, orange 10,
    // green 5, grey 3, chrome 3.
    const grouped = themesByHue('nq', 'light');
    expect(grouped.get('blue')?.length).toBe(10);
    expect(grouped.get('burgundy')?.length).toBe(5);
    expect(grouped.get('chrome')?.length).toBe(3);
    expect(grouped.get('orange')?.length).toBe(10);
  });

  it('matches what the registry currently builds', () => {
    // Re-read the registry and rebuild the fingerprint. If the
    // registry has changed since the catalogue was generated, this
    // fails and names the regenerate command.
    // The fingerprint is order-sensitive, and the generator sorts the
    // catalogue. So the entries are re-read AND re-sorted here with
    // the same rule, rather than each side keeping its own order.
    const entries: Array<{ brand: string; slug: string; mode: string; hue: string; tokens: Record<string, string> }> = [];
    for (const brand of ['nq', 'tbs']) {
      const dir = join(REGISTRY, 'brands', brand, 'artifacts', 'theme-json');
      const files = readdirSync(dir).filter((f) => f.endsWith('.json') && !f.startsWith('_'));
      for (const file of files) {
        const parsed = JSON.parse(readFileSync(join(dir, file), 'utf8')) as {
          slug?: string;
          mode?: string;
          hue?: string;
          tokens?: Record<string, string>;
        };
        if (typeof parsed.slug !== 'string' || typeof parsed.mode !== 'string' || !parsed.tokens) continue;
        entries.push({
          brand,
          slug: parsed.slug,
          mode: parsed.mode,
          hue: typeof parsed.hue === 'string' ? parsed.hue : 'grey',
          tokens: parsed.tokens,
        });
      }
    }

    const MODES = ['light', 'dark', 'high-contrast'];

    // The generator sorts by the CANONICAL family - the theme's
    // identity, the same in every brand. The registry's own
    // theme-to-hue mapping is brand-specific (a brand whose palette
    // has no true burgundy folds its burgundy themes into orange),
    // so sorting by the brand's naming would produce a different
    // order and a different fingerprint.
    const canonicalFamilies = new Map<string, string>();
    const cataloguePath = join(REGISTRY, 'core', 'spectrum-default-catalogue.json');
    const canonical = JSON.parse(readFileSync(cataloguePath, 'utf8')) as {
      families?: Record<string, unknown[]>;
    };
    for (const [family, members] of Object.entries(canonical.families ?? {})) {
      for (const member of members) {
        const slug = typeof member === 'string' ? member : (member as { slug?: string }).slug;
        if (typeof slug === 'string') canonicalFamilies.set(slug, family);
      }
    }
    const HUES = Object.keys(canonical.families ?? {});

    entries.sort((a, b) => {
      if (a.brand !== b.brand) return a.brand < b.brand ? -1 : 1;
      const ha = HUES.indexOf(canonicalFamilies.get(a.slug) ?? a.hue);
      const hb = HUES.indexOf(canonicalFamilies.get(b.slug) ?? b.hue);
      if (ha !== hb) return (ha === -1 ? 99 : ha) - (hb === -1 ? 99 : hb);
      if (a.slug !== b.slug) return a.slug < b.slug ? -1 : 1;
      return MODES.indexOf(a.mode) - MODES.indexOf(b.mode);
    });

    expect(fingerprint(entries)).toBe(CATALOGUE_FINGERPRINT);
  });
});

describe.skipIf(registryPresent)('the catalogue freshness check', () => {
  it('could not run - the theme registry is not on this machine', () => {
    // Not a failure: a missing checkout is not a broken catalogue. But
    // it is also not a PASSING check, so it is stated rather than hidden.
    expect(CATALOGUE_THEMES.length).toBeGreaterThan(0);
  });
});
