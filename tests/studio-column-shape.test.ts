/**
 * The right column's shape.
 *
 * THE DEFECT
 *
 * The right column stacked five unrelated things with no hierarchy:
 * the theme catalogue, the theme detail, the page template, the
 * publish panel, the template manager and the live preview. One
 * heading - "Presentation" - sat over the lot, and it named one of
 * the five rather than the group.
 *
 * Two things were wrong with it:
 *
 *   1. THE OUTLINE LIED. "Publish" was an h4 under "Page template", so
 *      the outline claimed that publishing was a sub-topic of the
 *      page template. And the form being edited had its name as an
 *      h2 at the very bottom of the column - 5,600 px down - so a
 *      screen-reader person navigating by heading reached the
 *      studio's chrome long before they reached the form they were
 *      editing.
 *
 *   2. THE PREVIEW WAS LAST. The live preview is the thing that
 *      shows you what you are making, and it sat under 3,190 px of
 *      theme catalogue.
 *
 * These tests check the SHAPE - the outline's structure and the
 * preview's position - because those are the two things that were
 * wrong, and both are checkable without a browser.
 */

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const SRC = join(process.cwd(), 'src');

function readSource(relative: string): string {
  return readFileSync(join(SRC, relative), 'utf8');
}

/**
 * Strip comments.
 *
 * The house pattern, and it is not optional: a comment explaining
 * the behaviour satisfies a naive grep for it, so a test that does
 * not strip comments asserts against its own documentation.
 */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

/**
 * The headings in the source, in order.
 *
 * Only headings rendered as JSX count - a heading in a comment or a
 * string is not in the outline.
 */
function headings(source: string): { level: number; text: string }[] {
  const stripped = stripComments(source);
  const found: { level: number; text: string }[] = [];
  const pattern = /<h([1-6])\b[^>]*>([^<]*)</g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(stripped)) !== null) {
    found.push({ level: Number(match[1]), text: match[2]!.trim() });
  }
  return found;
}

describe("the right column's groups", () => {
  const studio = readSource('studio/FormStudio.tsx');

  it('has a group component', () => {
    expect(studio).toMatch(/StudioGroup/);
    expect(readSource('studio/StudioGroup.tsx')).toMatch(/export function StudioGroup/);
  });

  it('groups the column into Theme, Layout, Publish, Service and Templates', () => {
    const stripped = stripComments(studio);
    const titles = [...stripped.matchAll(/<StudioGroup\s+title="([^"]+)"/g)].map((m) => m[1]!);

    // Phase 8 removes "Preview" from the column - the preview is now
    // in the centre, beside the editor, where it is the focal point
    // rather than the last thing in a stack of settings.
    //
    // The remaining five are the column's GROUPS, and they sit under
    // five TABS. "Design" holds Theme, and the other four tabs hold
    // one group each.
    expect(titles).toEqual(['Theme', 'Layout', 'Publish', 'Service', 'Templates']);
  });

  it('puts the preview in the CENTRE, beside the editor', () => {
    // Phase 8. The preview was last in the right column, so seeing
    // the effect of an edit meant scrolling past 3,000 px of settings.
    // It is now beside the work.
    const stripped = stripComments(studio);

    // The preview is rendered inside the work surface, in the centre.
    expect(stripped).toMatch(/fx-studio__work/);
    expect(stripped).toMatch(/fx-studio__preview/);

    // And the right column no longer carries a preview group.
    expect(stripped).not.toMatch(/<StudioGroup\s+title="Preview"/);
  });

  it('splits the column into five TABS, not one stack', () => {
    // Phase 8. The column was six groups in one stream - 104
    // controls over 3,717 px - and reaching any one of them meant
    // scrolling through all the others.
    const stripped = stripComments(studio);

    // The tab list, and the sections it chooses between.
    expect(stripped).toMatch(/INSPECTOR_SECTIONS/);
    expect(stripped).toMatch(/role="tablist"/);
    expect(stripped).toMatch(/role="tabpanel"/);

    // Exactly one section is shown at a time.
    expect(stripped).toMatch(/hidden=\{inspectorSection !== section\.id\}/);
  });

  it('gives every group the same heading level', () => {
    // The column's groups are peers. If one were an h3 and another an
    // h2, the outline would say one group was part of another.
    const stripped = stripComments(studio);
    const levels = [...stripped.matchAll(/<StudioGroup\s+title="[^"]+"\s+level=\{?(\d)/g)].map(
      (m) => Number(m[1]),
    );

    expect(levels.length).toBeGreaterThan(0);
    expect(new Set(levels).size).toBe(1);
  });

  it('nests the groups under the tabs, not beside them', () => {
    // Phase 8. The five groups sit under five tabs, so the outline
    // says "Design" contains "Theme" rather than making every group
    // a peer of the tab strip.
    const stripped = stripComments(studio);
    const levels = [...stripped.matchAll(/<StudioGroup\s+title="[^"]+"\s+level=\{?(\d)/g)].map(
      (m) => Number(m[1]),
    );

    // h3, not h2 - the tab strip owns the h2.
    expect(levels[0]).toBe(3);
  });
});

describe('the outline no longer lies', () => {
  it('"Publish" is not nested under "Page template"', () => {
    // It used to be an h4 under the page template's h3, so the outline
    // claimed publishing was a sub-topic of the page template. It is
    // a top-level task.
    const publish = readSource('studio/PublishPanel.tsx');

    expect(stripComments(publish)).not.toMatch(/<h4\b/);
    expect(stripComments(publish)).not.toMatch(/<h[1-6]\b[^>]*>\s*Publish\s*</);
  });

  it('the page template has no heading of its own', () => {
    // The editor sits inside a "Layout" group whose heading says
    // "Layout". A "Page template" heading underneath it describes a
    // level of nesting that does not exist.
    const pageTemplate = stripComments(readSource('studio/PageTemplateEditor.tsx'));

    expect(pageTemplate).not.toMatch(/<h[1-6]\b[^>]*>\s*Page template\s*</);
  });

  it('the template manager has no heading of its own', () => {
    const manager = stripComments(readSource('studio/TemplateManager.tsx'));

    expect(manager).not.toMatch(/<h[1-6]\b[^>]*>\s*Templates\s*</);
  });

  it('the preview does not repeat the form name', () => {
    // The studio's h1 IS the form's name. A second heading saying
    // the same thing - the one the preview used to carry - is the
    // name said twice, in two places, for a person who did not ask
    // for it.
    const preview = stripComments(readSource('studio/PreviewPane.tsx'));

    expect(preview).not.toMatch(/<h[1-6]\b[^>]*>\s*\{form\.name\}/);
  });

  it('the page template preview is not confused with the live preview', () => {
    // The page layout preview is a different thing from the live
    // preview, so it says which.
    //
    // It moved to the centre pane in Phase 9, so the heading lives
    // there now - in the same file that renders it.
    const studio = stripComments(readSource('studio/FormStudio.tsx'));

    expect(studio).toMatch(/<h2 className="fx-studio__page-preview-title">Page layout</);
    // A bare "Preview" heading would be ambiguous with the live
    // preview directly above it.
    expect(studio).not.toMatch(/<h[1-6]\b[^>]*>\s*Preview\s*</);
  });

  it('the group heading is written out, not built from a variable', () => {
    // A dynamic tag - `const Heading = `h${level}`` - is invisible to
    // the outline check that reads the source. Every heading-level
    // assertion would see no heading at all, and the outline would
    // drift with nothing to catch it.
    const group = stripComments(readSource('studio/StudioGroup.tsx'));

    expect(group).toMatch(/<h2 className="fx-studio-group__title">/);
    expect(group).toMatch(/<h3 className="fx-studio-group__title">/);
    expect(group).not.toMatch(/<Heading\b/);
  });

  it('the studio title is the form name when a form is selected', () => {
    // The form being edited had its name as an h2 at the very bottom
    // of the right column. The document now starts with the thing the
    // document is about.
    const studio = stripComments(readSource('studio/FormStudio.tsx'));

    // The title has THREE states now: the form being edited, the
    // studio's own name, and "New form" when the person is starting
    // one. The form's name is still the first case - it is the case
    // that matters, because it names the document's subject.
    expect(studio).toMatch(/<h1 className="fx-studio__title">/);
    expect(studio).toMatch(/startingNew \? 'New form' : selected \? selected\.name/);
  });

  it('no heading in the studio skips a level', () => {
    // The whole column's outline, read in source order.
    const levels = headings(readSource('studio/FormStudio.tsx')).map((h) => h.level);

    let previous: number | undefined;
    for (const level of levels) {
      if (previous !== undefined) {
        expect(
          level,
          `the studio jumps from h${previous} to h${level}, leaving a hole in the outline`,
        ).toBeLessThanOrEqual(previous + 1);
      }
      previous = level;
    }
  });
});

describe("the studio's separation from the renderer", () => {
  it('the published document carries no studio group markup', () => {
    // The studio's chrome is authoring-only. A published form must
    // carry none of it - the groups, the headings, the studio's own
    // title.
    const published = readSource('core/publish/publish.ts');
    const stripped = stripComments(published);

    expect(stripped).not.toMatch(/fx-studio-group/);
    expect(stripped).not.toMatch(/StudioGroup/);
  });

  it('the renderer does not import the studio group component', () => {
    // The dependency runs one way: the studio may use the renderer,
    // never the other way about.
    const renderer = stripComments(readSource('react/FormRenderer.tsx'));

    expect(renderer).not.toMatch(/StudioGroup/);
    expect(renderer).not.toMatch(/from '.*studio\//);
  });
});
