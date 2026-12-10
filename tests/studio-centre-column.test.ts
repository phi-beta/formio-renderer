/**
 * The CENTRE column's shape - the source-level contract.
 *
 * The browser gate (`scripts/studio-centre-column.py`) measures WHERE
 * things are. These tests pin the STRUCTURE that puts them there, so
 * a change that keeps the markup but moves the preview out of the
 * focal area is caught without a browser.
 *
 * The defect they guard against, measured on 2026-12-10:
 *
 *   The centre column was a side-by-side split - 616 px of editor
 *   beside a 288 px preview - so the studio's PRIMARY surface was its
 *   smaller one. The Layout panel carried a SECOND page preview at
 *   346 px, which was WIDER than the primary preview it sat beneath.
 *   And the mode switcher was a permanent full-width band above the
 *   centre column.
 */

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();

function readSource(rel: string): string {
  return readFileSync(join(ROOT, rel), 'utf-8');
}

/**
 * Strip the comments, so a check can never be satisfied by the file
 * explaining itself. A check of the form "X is NOT in this file" is
 * satisfied by X appearing in a comment; a check of the form "X IS in
 * this file" is satisfied by a comment too.
 */
function stripComments(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

describe('the centre column', () => {
  const studio = stripComments(readSource('src/studio/FormStudio.tsx'));
  const css = stripComments(readSource('src/studio/studio.css'));

  it('stacks the centre column: the preview first, the editor beneath', () => {
    // The work column is a grid whose rows are the preview and then
    // the panel. The source order is the visual order.
    const previewAt = studio.indexOf('className="fx-studio__preview"');
    const panelAt = studio.indexOf('className="fx-studio__panel"');
    expect(previewAt).toBeGreaterThan(-1);
    expect(panelAt).toBeGreaterThan(-1);
    expect(previewAt).toBeLessThan(panelAt);
  });

  it('gives the centre column TWO ROWS, not two columns', () => {
    // A two-column split is what made the preview the smaller of the
    // two. The work column must name ROWS, and must not name columns.
    const rule = css.match(/\.fx-studio__work\s*\{([^}]*)\}/);
    expect(rule).not.toBeNull();
    const body = rule?.[1] ?? '';
    const rows = body.match(/grid-template-rows:\s*([^;]+);/);
    expect(rows).not.toBeNull();
    // preview on top, editor beneath - TWO tracks.
    //
    // A track can be a `minmax(a, b)` function, which contains a
    // space, so counting whitespace-separated tokens counts the
    // arguments too. Count the TRACKS by counting the top-level
    // functions instead.
    const rowText = (rows?.[1] ?? '').trim();
    // Count the TRACKS, not the words: a track can be a `minmax(a, b)`
    // function, whose arguments contain a space. Split at the top
    // level only - a space inside brackets does not end a track.
    const tracks: string[] = [];
    let depth = 0;
    let current = '';
    for (const ch of rowText) {
      if (ch === '(') depth += 1;
      if (ch === ')') depth -= 1;
      if (ch === ' ' && depth === 0) {
        if (current) tracks.push(current);
        current = '';
      } else {
        current += ch;
      }
    }
    if (current) tracks.push(current);
    expect(tracks.length).toBe(2);
    expect(body).not.toContain('grid-template-columns');
    // The editor's row must be able to SHRINK (`1fr` with a `0`
    // minimum), or the editor is sized by its content and does not
    // scroll - and its banner and Save button fall below the fold.
    expect(rows?.[1] ?? '').toContain('1fr');
    expect(rows?.[1] ?? '').toContain('0');
  });

  it('puts the mode switcher INSIDE the editor panel, not above the column', () => {
    // The switcher is a header control of the editor. It used to be a
    // full-width band above the centre column, so choosing between
    // three ways of doing one thing permanently occupied the top of
    // the focal area.
    const headAt = studio.indexOf('fx-studio__panel-head');
    const modesAt = studio.indexOf('fx-studio__modes');
    expect(headAt).toBeGreaterThan(-1);
    expect(modesAt).toBeGreaterThan(-1);
    expect(modesAt).toBeGreaterThan(headAt);
  });

  it('no longer renders a page preview inside the Layout panel', () => {
    const editor = stripComments(readSource('src/studio/PageTemplateEditor.tsx'));
    expect(editor).not.toContain('fx-page-template__preview-frame');
    expect(editor).not.toContain('PageLayoutPreview');
  });

  it('renders the page layout preview in the CENTRE column instead', () => {
    expect(studio).toContain('PageLayoutPreview');
    expect(studio).toContain('fx-studio__page-preview');
    // It appears when the person is working on the layout.
    expect(studio).toContain("inspectorSection === 'layout'");
  });

  it('the page preview says what it is', () => {
    // A bare "Preview" heading would be ambiguous with the live
    // preview directly above it.
    expect(studio).toMatch(
      /<h2 className="fx-studio__page-preview-title">Page layout</,
    );
    expect(studio).not.toMatch(/<h[1-6]\b[^>]*>\s*Preview\s*</);
  });

  it('the page layout preview lives in its own component', () => {
    // One implementation of the page preview, used by the centre
    // pane. Two copies is how the copy in the inspector column came
    // to ignore the theme.
    const component = stripComments(readSource('src/studio/PageLayoutPreview.tsx'));
    expect(component).toContain('fx-page-template__preview-frame');
    expect(component).toContain('renderPageLayout');
  });
});
