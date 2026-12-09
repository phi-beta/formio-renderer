/**
 * Generates the bundled theme catalogue from the workspace theme
 * registry.
 *
 * The source of truth is `E:\GitHub\noetroniq-ux-registry` - two
 * brands (NOETRONIQ, Treasury Board Secretariat), 51 themes each, in
 * three modes (light, dark, high-contrast). Its `build` command writes
 * one JSON file per theme-mode into
 * `brands/<brand>/artifacts/theme-json/`.
 *
 * This script reads those files and emits ONE catalogue file into this
 * package, at `src/catalogue/themes.generated.json`. It is a GENERATED
 * ARTEFACT: regenerate it when the registry changes, and let
 * `tests/theme-catalogue.test.ts` fail if it is stale.
 *
 * The catalogue lives OUTSIDE `src/core` on purpose. The core barrel is
 * what every consumer of this package imports, and a 600 KB JSON in it
 * would be loaded eagerly by anyone who wants a field renderer. The
 * catalogue is reachable through the `formio-renderer/catalogue`
 * subpath instead, so only a consumer that asks for the themes pays
 * for them.
 *
 * Why a generated file rather than a `file:` dependency: this package
 * is published to npm, and a `file:` dependency does not survive
 * publishing. The generated catalogue is also one file to read rather
 * than 306, and it can be inspected without running the registry.
 *
 * Usage:
 *   node scripts/generate-theme-catalogue.mjs [--registry <path>] [--out <path>]
 */

import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');

const DEFAULT_REGISTRY = 'E:/GitHub/noetroniq-ux-registry';
const DEFAULT_OUT = join(REPO, 'src/catalogue/themes.generated.json');

/** The brands in the registry, in the order they should appear. */
const BRANDS = [
  { slug: 'nq', name: 'NOETRONIQ' },
  { slug: 'tbs', name: 'Treasury Board Secretariat' },
];

/** The three modes, in the order they should appear. */
const MODES = ['light', 'dark', 'high-contrast'];

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : fallback;
}

const registryPath = resolve(arg('--registry', DEFAULT_REGISTRY));
const outPath = resolve(arg('--out', DEFAULT_OUT));

if (!existsSync(registryPath)) {
  console.error(`The theme registry was not found at ${registryPath}.`);
  console.error('Build it first:  node src/cli/index.mjs build --brand <brand>');
  console.error('Then re-run:      node scripts/generate-theme-catalogue.mjs');
  process.exit(2);
}

const themes = [];

/*
 * The canonical family of each theme.
 *
 * The registry derives a BRAND's theme-to-hue mapping by nearest-colour
 * match, so a brand whose palette has no true burgundy folds its
 * burgundy themes into orange, and so on. The brand's own naming is
 * what the artefact carries, and it is what the brand's CSS is built
 * from - so that is what we read.
 *
 * But the CANONICAL family is the theme's identity. "Cardinal" is a
 * burgundy theme whatever the brand calls it, and a picker that
 * groups by the brand's naming would show the same family under a
 * different name in each brand. So the canonical catalogue is read
 * too, and both are recorded.
 */
function readCanonicalFamilies(registryRoot) {
  const catPath = join(registryRoot, 'core', 'spectrum-default-catalogue.json');
  if (!existsSync(catPath)) return new Map();
  const cat = JSON.parse(readFileSync(catPath, 'utf8'));
  const families = new Map();
  for (const [family, entries] of Object.entries(cat.families ?? {})) {
    for (const entry of entries) {
      const slug = typeof entry === 'string' ? entry : entry.slug;
      if (typeof slug === 'string') families.set(slug, family);
    }
  }
  return families;
}

const canonicalFamilies = readCanonicalFamilies(registryPath);

for (const brand of BRANDS) {
  const dir = join(registryPath, 'brands', brand.slug, 'artifacts', 'theme-json');
  if (!existsSync(dir)) {
    console.error(`No built artefacts for brand "${brand.slug}" at ${dir}.`);
    console.error(`Build it first:  node src/cli/index.mjs build --brand ${brand.slug}`);
    process.exit(2);
  }

  // The registry also writes index and override files into that
  // directory. Only the `<slug>.<mode>.json` files are themes.
  const files = readdirSync(dir).filter((f) => f.endsWith('.json') && !f.startsWith('_'));

  for (const mode of MODES) {
    for (const file of files) {
      const parsed = JSON.parse(readFileSync(join(dir, file), 'utf8'));
      if (!parsed || typeof parsed !== 'object') continue;
      if (parsed.mode !== mode) continue;
      if (typeof parsed.slug !== 'string' || typeof parsed.name !== 'string') continue;
      if (!parsed.tokens || typeof parsed.tokens !== 'object') continue;

      themes.push({
        brand: brand.slug,
        brandName: brand.name,
        slug: parsed.slug,
        name: parsed.name,
        hue: typeof parsed.hue === 'string' ? parsed.hue : 'grey',
        canonicalHue: canonicalFamilies.get(parsed.slug) ?? (typeof parsed.hue === 'string' ? parsed.hue : 'grey'),
        mode: parsed.mode,
        tokens: parsed.tokens,
      });
    }
  }
}



// A stable order: brand, then hue, then slug, then mode. The file is
// regenerated on every run, so a stable order keeps the diff readable.
//
// The hue order is the CANONICAL catalogue's family order. The
// registry owns it, so it is read from there rather than restated
// here - a second copy of the family order is a second thing to
// forget to update.
const HUE_ORDER = (() => {
  const catPath = join(registryPath, 'core', 'spectrum-default-catalogue.json');
  if (!existsSync(catPath)) {
    throw new Error(
      `the canonical catalogue is missing at ${catPath} - the registry owns the family order`,
    );
  }
  const cat = JSON.parse(readFileSync(catPath, 'utf8'));
  return Object.keys(cat.families ?? {});
})();
themes.sort((a, b) => {
  if (a.brand !== b.brand) return a.brand < b.brand ? -1 : 1;
  const ha = HUE_ORDER.indexOf(a.canonicalHue);
  const hb = HUE_ORDER.indexOf(b.canonicalHue);
  if (ha !== hb) return (ha === -1 ? 99 : ha) - (hb === -1 ? 99 : hb);
  if (a.slug !== b.slug) return a.slug < b.slug ? -1 : 1;
  return MODES.indexOf(a.mode) - MODES.indexOf(b.mode);
});

// The fingerprint is over the CONTENT, not the file list, so a token
// change in the registry changes the fingerprint even though the file
// names are the same. The freshness test compares this against a fresh
// read of the registry.
function fingerprint(entries) {
  const parts = entries.map((t) => `${t.brand}|${t.slug}|${t.mode}|${JSON.stringify(t.tokens)}`);
  let h = 0x811c9dc5;
  const text = parts.join('\n');
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

const catalogue = {
  $generated: 'scripts/generate-theme-catalogue.mjs',
  source: 'noetroniq-ux-registry',
  brands: BRANDS.map((b) => ({ slug: b.slug, name: b.name })),
  modes: MODES,
  hueOrder: HUE_ORDER,
  fingerprint: fingerprint(themes),
  themes,
};

writeFileSync(outPath, `${JSON.stringify(catalogue, null, 2)}\n`, 'utf8');

const perBrand = {};
for (const t of themes) {
  perBrand[t.brand] = (perBrand[t.brand] ?? 0) + 1;
}

console.log(`Wrote ${themes.length} theme-modes to ${outPath}`);
console.log(`  per brand: ${JSON.stringify(perBrand)}`);
console.log(`  fingerprint: ${catalogue.fingerprint}`);
