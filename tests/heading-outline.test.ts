/**
 * The heading outline must not skip a level.
 *
 * A screen-reader person navigates a page by its headings. A heading
 * that jumps from h2 to h4 tells them nothing about where they are -
 * the outline has a hole in it. axe-core catches this on a rendered
 * page, but it needs a browser, so it is not part of the test suite.
 *
 * This checks the same invariant statically: within each file, the
 * heading levels must never increase by more than one. A file is
 * treated as its own document, which is the conservative reading - a
 * component that starts at h3 is a defect wherever it is mounted.
 */

import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const SRC = join(process.cwd(), 'src');

/** Every .tsx file under src/. */
function tsxFiles(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      found.push(...tsxFiles(full));
    } else if (entry.endsWith('.tsx')) {
      found.push(full);
    }
  }
  return found;
}

/**
 * The heading levels in the file, in source order.
 *
 * Only headings that are rendered as JSX are counted - a heading in
 * a comment or a string is not in the outline.
 */
function headingLevels(source: string): number[] {
  // Strip block comments, then line comments.
  const withoutBlocks = source.replace(/\/\*[\s\S]*?\*\//g, '');
  const withoutComments = withoutBlocks.replace(/^\s*\/\/.*$/gm, '');

  const levels: number[] = [];
  const pattern = /<h([1-6])\b/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(withoutComments)) !== null) {
    levels.push(Number(match[1]));
  }
  return levels;
}

describe('the heading outline', () => {
  const files = tsxFiles(SRC);

  it('finds the source files', () => {
    expect(files.length).toBeGreaterThan(5);
  });

  for (const file of files) {
    const name = relative(SRC, file).replace(/\\/g, '/');

    it(`${name} does not skip a heading level`, () => {
      const source = readFileSync(file, 'utf8');
      const levels = headingLevels(source);

      let previous: number | undefined;
      for (const level of levels) {
        if (previous !== undefined && level > previous + 1) {
          throw new Error(
            `${name} jumps from h${previous} to h${level}. A heading that ` +
              `skips a level leaves a hole in the outline a screen-reader ` +
              `person navigates by.`,
          );
        }
        previous = level;
      }
    });
  }
});

describe('the headings in the studio', () => {
  it('the page title is an h1', () => {
    const source = readFileSync(join(SRC, 'studio', 'FormStudio.tsx'), 'utf8');
    expect(source).toMatch(/<h1\b/);
  });

  it('the right column is made of groups, and each group is headed', () => {
    // The column's headings live in StudioGroup, not in FormStudio,
    // because every group is the same component. The studio's own
    // source no longer carries an h2 of its own.
    const group = readFileSync(join(SRC, 'studio', 'StudioGroup.tsx'), 'utf8');
    expect(group).toMatch(/<h2\b/);
    expect(group).toMatch(/<h3\b/);

    // And the studio's own source uses the group component.
    const source = readFileSync(join(SRC, 'studio', 'FormStudio.tsx'), 'utf8');
    expect(source).toMatch(/<StudioGroup\b/);
  });

  it('the catalogue family titles are an h3 - they sit under the group h2', () => {
    const source = readFileSync(join(SRC, 'studio', 'CataloguePicker.tsx'), 'utf8');
    expect(source).toMatch(/<h3 className="fx-catalogue-family-title"/);
    expect(source).not.toMatch(/<h4 className="fx-catalogue-family-title"/);
  });

  it('the dialog title is an h2 - the page title is an h1', () => {
    const source = readFileSync(join(SRC, 'studio', 'NewTemplateDialog.tsx'), 'utf8');
    expect(source).toMatch(/<h2 className="fx-modal__title"/);
    expect(source).not.toMatch(/<h3 className="fx-modal__title"/);
  });
});
