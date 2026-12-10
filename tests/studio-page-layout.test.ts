/**
 * The studio's PAGE, as a source-level contract.
 *
 * The browser gate (`scripts/studio-page-layout.py`) proves the page
 * BEHAVES. This proves the SOURCE cannot drift back into the shape
 * that caused the defect:
 *
 *   - The right column is a set of TABS, not one unbounded stack.
 *   - The preview lives in the CENTRE, not in the settings column.
 *   - The freeform row is a GRID with named areas, not a wrapping
 *     flex row.
 *   - The inputs are inside a `border-box` scope, so a field's
 *     padding cannot push it past the width the grid reserved.
 *
 * jsdom applies no CSS, so these are source and CSS-source
 * assertions - the house pattern for the studio's own invariants.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();

const read = (rel: string): string =>
  readFileSync(join(ROOT, rel), "utf8");

const studio = read("src/studio/FormStudio.tsx");
const css = read("src/studio/studio.css");

describe("the studio's page", () => {
  it("puts the preview in the centre column, beside the editor", () => {
    const preview = studio.indexOf('id="fx-studio-preview"');
    const work = studio.indexOf('className="fx-studio__work"');
    const aside = studio.indexOf('<aside className="fx-studio__aside"');

    expect(preview).toBeGreaterThan(-1);
    // The work column comes before the aside, and the preview sits
    // between them - so the preview is in the centre.
    expect(work).toBeGreaterThan(-1);
    expect(preview).toBeGreaterThan(work);
    expect(preview).toBeLessThan(aside);
  });

  it("splits the right column into tabs rather than one stack", () => {
    // The tab strip exists.
    expect(studio).toContain('role="tablist"');
    expect(studio).toContain('role="tabpanel"');
    // Each panel is bound to a section id.
    expect(studio).toContain('aria-labelledby={`fx-inspector-tab-${section.id}`}');
  });

  it("keeps exactly one section on screen at a time", () => {
    // Every panel but the active one is hidden.
    expect(studio).toContain('hidden={inspectorSection !== section.id}');
  });

  it("gives the inspector's tabs a real tablist of its own", () => {
    expect(studio).toContain('className="fx-studio__inspector-tabs"');
    expect(studio).toContain('role="tablist"');
  });
});

describe("the freeform row", () => {
  it("is a grid with named areas, not a wrapping flex row", () => {
    // The OLD flex rule is still in the file; the grid rule comes
    // later and overrides it by cascade order. So the check finds
    // the rule that actually applies: the one that declares the
    // grid AND names the row.
    const gridAt = css.indexOf(".fx-field-list__row {\n  display: grid;");
    expect(gridAt).toBeGreaterThan(-1);
    const row = css.slice(gridAt, gridAt + 900);
    expect(row).toContain("display: grid");
    expect(row).toContain("grid-template-areas");
    expect(row).toContain("grid-template-columns");
  });

  it("names a column for each field so the cells line up", () => {
    const grid = css.slice(css.indexOf("grid-template-areas"));
    for (const area of [
      "label",
      "type",
      "section",
      "required",
      "tools",
      "advanced",
    ]) {
      expect(grid).toContain(area);
    }
  });

  it("stacks the row below 900px instead of squeezing it", () => {
    const block = css.slice(css.indexOf("@media (max-width: 900px)"));
    expect(block).toContain(".fx-field-list__row");
    expect(block).toContain("grid-template-columns");
  });

  it("puts the studio's inputs inside a border-box scope", () => {
    // The defect was an input's padding being added OUTSIDE the width
    // the grid reserved, because the `border-box` rule was scoped to
    // `.fx-form` - the PUBLISHED form's root, which the studio is
    // not inside.
    const scope = css.slice(
      css.indexOf(".fx-studio,"),
      css.indexOf(".fx-studio,") + 300,
    );
    expect(scope).toContain("box-sizing");
    expect(scope).toContain("border-box");
  });
});
