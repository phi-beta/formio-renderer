import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * THE LAYOUT TAB'S PAGE-LAYOUT PREVIEW.
 *
 * The Layout tab showed NO page-layout preview, and changing the
 * layout appeared to change nothing. Three separate causes:
 *
 * 1. The preview was a CHILD of the live preview's row, which is
 *    capped at 42vh. It overflowed the row and the editor's panel
 *    painted over 309 px of it.
 * 2. The page-template classes carried no CSS, so the layouts
 *    differed only in invisible DOM.
 * 3. The navigation rendered empty, because the studio has no site
 *    pages to list.
 *
 * The BROWSER gate (scripts/studio-layout-preview.py) proves the
 * behaviour. These assertions pin the SOURCE so the shape cannot
 * silently regress between gates.
 */

const ROOT = process.cwd();
const read = (rel: string): string => readFileSync(join(ROOT, rel), 'utf8');

const stripComments = (text: string): string =>
  text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

describe("the Layout tab's page-layout preview", () => {
  const studio = read('src/studio/FormStudio.tsx');
  const css = read('src/studio/studio.css');
  const publish = read('src/core/publish/publish.ts');
  const preview = read('src/studio/PageLayoutPreview.tsx');

  it('replaces the live preview on the Layout tab rather than sitting under it', () => {
    // The page preview must be the ELSE branch of a conditional on the
    // inspector section, not a sibling of the live preview. A sibling
    // puts it back inside the live preview's 42vh row, where it is
    // painted over.
    expect(studio).toMatch(/inspectorSection === 'layout'\s*\?\s*\(/);
    expect(studio).toMatch(/\)\s*:\s*\(\s*<PreviewPane/);
  });

  it('does not render the live preview alongside the page preview', () => {
    const bare = stripComments(studio);
    // The page preview must be a conditional, not an unconditional
    // sibling of <PreviewPane>.
    const previewIdx = bare.indexOf('<PreviewPane');
    const layoutIdx = bare.indexOf("inspectorSection === 'layout'");
    expect(previewIdx).toBeGreaterThan(-1);
    expect(layoutIdx).toBeGreaterThan(-1);
    // The conditional comes BEFORE the live preview, so the live
    // preview is the else branch.
    expect(layoutIdx).toBeLessThan(previewIdx);
  });

  it('gives the scrollable preview section keyboard access', () => {
    // A scrollable region that cannot take focus fails the
    // `scrollable-region-focusable` a11y rule.
    expect(studio).toMatch(/id="fx-studio-preview"[^>]*tabIndex=\{0\}/s);
    expect(css).toMatch(/\.fx-studio__preview\s*\{[^}]*overflow-y:\s*auto/s);
  });

  it('gives the page template its own layout rules', () => {
    // Without these the layouts differ only in invisible DOM.
    expect(publish).toContain('.fx-page--sectioned .fx-page__section');
    expect(publish).toContain('.fx-site__nav {');
  });

  it('supplies sample navigation to the preview so the choice is visible', () => {
    // `nav` is tenant-supplied; the studio has no site pages, so the
    // region rendered as an empty 0px strip.
    expect(preview).toMatch(/globals:\s*\{\s*nav:\s*SAMPLE_NAV\s*\}/);
    expect(preview).toContain('SAMPLE_NAV');
  });

  it('does not put the sample navigation into the published document', () => {
    // The sample is a PREVIEW aid. A tenant's published document must
    // carry its own nav, or none.
    expect(publish).not.toContain('SAMPLE_NAV');
  });
});
