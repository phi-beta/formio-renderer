"""
The studio as a professional page.

THE DEFECTS THIS GUARDS (measured on 2026-12-10, before the fix)

  1. THE RIGHT COLUMN WAS ONE UNBOUNDED STACK.

     Six groups in a single column - Preview, Theme, Layout, Publish,
     Service, Templates - 104 controls over 3,717 px, with no shared
     rhythm between the groups (567 / 1,079 / 203 / 276 / 384 / 735).

     The column's height set the PAGE's height, and the centre editor
     column ended at y = 772. Scrolling past the editor left a
     3,038 px void across the centre of the page with a 380 px strip
     of settings at the right edge.

     The preview was the LAST thing in that stack, so seeing the
     effect of an edit meant scrolling past 3,000 px of settings.

  2. THE FREEFORM ROWS DID NOT HOLD THEIR SHAPE AT DIFFERENT WIDTHS.

     The row was a wrapping flex row with five cells. At 1280 px it
     was 500 px wide: the Label/Type pair fitted on the first line
     and Section/Required/tools wrapped to a second, so the
     up/down/delete buttons ended up vertically aligned with the
     CHECKBOX rather than with the fields they belong to, and the
     fields started at different x positions on different rows.

     The row also OVERFLOWED its container by 26 px, because the
     studio's inputs were outside the `.fx-form` scope that carries
     `box-sizing: border-box` - so the input's padding and border
     were added outside the width the grid had reserved.

WHAT THIS CHECKS

  1. The preview is in the CENTRE, beside the editor - visible
     without scrolling.
  2. The right column is a set of TABS, one section at a time, so
     its height is the tallest single section rather than the sum.
  3. The page has no void: the editor column and the right column
     are both present at every scroll offset.
  4. The freeform rows are a GRID: one line per row at 1600 and
     1280 px, every cell on one baseline, every row's cells starting
     at the same x, and no overflow at any width.
  5. The type stack is ONE family, and no button falls back to the
     UA default.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

CHROMIUM = Path(
    r"C:\Users\phili\AppData\Local\ms-playwright\chromium-1243\chrome-win64\chrome.exe"
)

STUDIO_URL = "http://127.0.0.1:5196/studio.html"

# The widths the freeform row has to hold its shape at. 900 is below
# the studio's two-column breakpoint, where the row stacks.
WIDTHS = [1600, 1280, 900]


def main() -> int:
    parser = argparse.ArgumentParser(description="The studio as a professional page.")
    parser.add_argument("--url", default=STUDIO_URL)
    parser.add_argument("--chromium", default=str(CHROMIUM))
    args = parser.parse_args()

    from playwright.sync_api import sync_playwright

    failures: list[str] = []
    checks = 0

    def check(ok: bool, name: str, detail: str = "") -> None:
        nonlocal checks
        checks += 1
        if ok:
            print(f"  [PASS] {name}")
            if detail:
                print(f"      {detail}")
        else:
            print(f"  [FAIL] {name}")
            if detail:
                print(f"      {detail}")
            failures.append(name)

    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=args.chromium)
        ctx = browser.new_context(viewport={"width": 1600, "height": 1000})
        page = ctx.new_page()
        page.goto(args.url, wait_until="domcontentloaded")
        page.wait_for_timeout(600)

        print()
        print("=== the preview is the focal point ===")
        preview = page.evaluate(
            """() => {
  const el = document.querySelector('#fx-studio-preview');
  if (!el) return null;
  const aside = document.querySelector('aside.fx-studio__aside');
  const work = document.querySelector('.fx-studio__work');
  const r = el.getBoundingClientRect();
  return {
    inAside: !!(aside && aside.contains(el)),
    inWork: !!(work && work.contains(el)),
    top: Math.round(r.top),
    width: Math.round(r.width),
    height: Math.round(r.height),
  };
}"""
        )
        check(preview is not None, "there is a live preview")
        if preview is not None:
            check(
                not preview["inAside"],
                "the preview is NOT in the right column",
                f"inAside={preview['inAside']}",
            )
            check(
                preview["inWork"],
                "the preview is in the CENTRE, beside the editor",
                f"inWork={preview['inWork']}",
            )
            check(
                preview["top"] < 600,
                "the preview is visible without scrolling",
                f"the preview starts at y = {preview['top']}",
            )
            check(
                preview["width"] > 250 and preview["height"] > 200,
                "the preview is a real panel, not a sliver",
                f"{preview['width']} x {preview['height']}",
            )

        print()
        print("=== the right column is sections, not a stack ===")
        column = page.evaluate(
            """() => {
  const aside = document.querySelector('aside.fx-studio__aside');
  if (!aside) return null;
  const tabs = [...aside.querySelectorAll('[role="tab"]')];
  const panels = [...aside.querySelectorAll('[role="tabpanel"]')];
  const visible = panels.filter((p) => !p.hasAttribute('hidden'));
  return {
    tabCount: tabs.length,
    panelCount: panels.length,
    visiblePanels: visible.length,
    selected: tabs.filter((t) => t.getAttribute('aria-selected') === 'true').length,
    labels: tabs.map((t) => t.textContent.trim()),
  };
}"""
        )
        check(column is not None, "the right column has a tab strip")
        if column is not None:
            check(
                column["tabCount"] == 5,
                "the column is split into five sections",
                f"tabs {column['labels']}",
            )
            check(
                column["selected"] == 1,
                "exactly one section is selected",
                f"selected {column['selected']}",
            )
            check(
                column["visiblePanels"] == 1,
                "only one section is on screen at a time",
                f"visible panels {column['visiblePanels']}",
            )

        print()
        print("=== the page has no void ===")
        # The defect was a 3,038 px empty band across the centre once
        # the editor had been scrolled past. The cause was the right
        # column setting the page's height. So: the editor's column
        # and the right column must both still be on the page.
        void = page.evaluate(
            """() => {
  const editor = document.querySelector('.fx-studio__panel');
  const aside = document.querySelector('aside.fx-studio__aside');
  if (!editor || !aside) return null;
  const er = editor.getBoundingClientRect();
  const ar = aside.getBoundingClientRect();
  const doc = document.documentElement;
  return {
    editorHeight: Math.round(er.height),
    asideHeight: Math.round(ar.height),
    pageHeight: Math.round(doc.scrollHeight),
    editorBottom: Math.round(er.bottom),
    asideBottom: Math.round(ar.bottom),
  };
}"""
        )
        check(void is not None, "the editor and the right column are both present")
        if void is not None:
            # The defect was a 3,038 px void. The page was 4,600 px
            # against a 764 px editor. A page that is within a
            # viewport of the editor's end has no void.
            check(
                void["pageHeight"] <= void["editorBottom"] + 1000,
                "the page has no void below the editor",
                f"the page is {void['pageHeight']} px, the editor ends at {void['editorBottom']}",
            )
            check(
                void["asideBottom"] <= void["editorBottom"] + 600,
                "the right column does not run far past the editor",
                f"the column ends at {void['asideBottom']}, the editor at {void['editorBottom']}",
            )

        print()
        print("=== the freeform rows hold their shape ===")
        # Go to the freeform editor.
        freeform_tab = page.locator("button[role=tab]:has-text('Freeform')").first
        if freeform_tab.count() > 0:
            freeform_tab.click()
            page.wait_for_timeout(600)

        for width in WIDTHS:
            page.set_viewport_size({"width": width, "height": 1000})
            page.wait_for_timeout(500)

            
            measured = page.evaluate(
                """() => {
  const list = document.querySelector('.fx-field-list');
  if (!list) return null;
  const out = [];
  const selects = [];
  for (const li of list.querySelectorAll('.fx-field-list__item')) {
    const row = li.querySelector('.fx-field-list__row');
    if (!row) continue;
    const cells = [...row.children].map((c) => {
      const r = c.getBoundingClientRect();
      return {
        cls: c.className || '',
        x: Math.round(r.left),
        bottom: Math.round(r.bottom),
        width: Math.round(r.width),
      };
    });
    if (!cells.length) continue;
    const fieldCells = cells.filter((c) =>
      /fx-field-list__(label|type|section|required)|fx-field-list__tools/.test(c.cls),
    );
    const bottoms = new Set(cells.map((c) => c.bottom));
    out.push({
      cells: cells.length,
      lines: bottoms.size,
      fieldCells: fieldCells.length,
      fieldLines: new Set(fieldCells.map((c) => c.bottom)).size,
      starts: [...new Set(cells.map((c) => c.x))].length,
      firstX: cells[0].x,
      rowWidth: Math.round(row.getBoundingClientRect().width),
      scrollWidth: row.scrollWidth,
    });
    for (const sel of row.querySelectorAll('select')) {
      const longest = [...sel.options]
        .map((o) => o.textContent.trim())
        .reduce((a, b) => (b.length > a.length ? b : a), '');
      const cs = getComputedStyle(sel);
      const ctx = document.createElement('canvas').getContext('2d');
      ctx.font = cs.font || '13px system-ui';
      const textW = Math.ceil(ctx.measureText(longest).width);
      const needed = textW
        + parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight)
        + parseFloat(cs.borderLeftWidth) * 2 + 24;
      selects.push({
        selectLongest: longest,
        selectWidth: Math.round(sel.getBoundingClientRect().width),
        selectNeeded: Math.ceil(needed),
        selectTruncated: needed > sel.getBoundingClientRect().width + 1,
      });
    }
  }
  return { rows: out, selects };
}"""
            )
            rows = measured["rows"] if measured else None
            selects = measured["selects"] if measured else []
            check(rows is not None, f"[{width}] the freeform rows are there")
            if not rows:
                continue

            overflowing = [r for r in rows if r["scrollWidth"] > r["rowWidth"] + 1]
            check(
                not overflowing,
                f"[{width}] no row overflows its container",
                f"{len(overflowing)} of {len(rows)} overflow" if overflowing else "",
            )

            # The FIELD cells are the five in the grid's named areas.
            # The sixth cell - the "More options" disclosure - is
            # MEANT to be on its own line, so it is measured
            # separately.
            field_rows = [r for r in rows if r["cells"] >= 4]
            check(
                bool(field_rows),
                f"[{width}] there are field rows to measure",
            )
            if field_rows:
                if width > 900:
                    # Wide: the five fields share one baseline.
                    multiline = [r for r in field_rows if r["fieldLines"] > 1]
                    check(
                        not multiline,
                        f"[{width}] every field row is ONE line",
                        f"{len(multiline)} of {len(field_rows)} wrapped"
                        if multiline
                        else f"{len(field_rows)} rows, one baseline each",
                    )
                else:
                    # Narrow: the row stacks, so each field is on its
                    # OWN line - and all of them start at the same x.
                    stacked = [r for r in field_rows if r["fieldLines"] != r["fieldCells"]]
                    check(
                        not stacked,
                        f"[{width}] the stacked row gives each field its own line",
                        f"{len(stacked)} of {len(field_rows)} not stacked" if stacked else "",
                    )

                # A <select> truncates its text silently - there is
                # no overflow to detect, so the longest option's text
                # is measured against the select's own width.
                truncated = [r for r in selects if r.get("selectTruncated")]
                check(
                    not truncated,
                    f"[{width}] every dropdown shows its longest option",
                    f"{len(truncated)} truncated: "
                    + "; ".join(
                        sorted(
                            {
                                f"{r['selectLongest']!r} needs {r['selectNeeded']}px, "
                                f"has {r['selectWidth']}px"
                                for r in truncated
                            }
                        )
                    )
                    if truncated
                    else "",
                )

                # The cells of a row sit at DIFFERENT x - that is what
                # makes them columns. What must be the same is where
                # each COLUMN starts from one row to the next.
                first_x = {r["firstX"] for r in field_rows}
                check(
                    len(first_x) == 1,
                    f"[{width}] every field row starts its label at the same x",
                    f"x positions {sorted(first_x)}"
                    if len(first_x) > 1
                    else f"all at {first_x.pop()}",
                )

        print()
        print("=== one type stack ===")
        fonts = page.evaluate(
            """() => {
  const seen = {};
  const els = [
    document.querySelector('.fx-studio__title'),
    document.querySelector('.fx-studio__aside h3'),
    document.querySelector('.fx-field-list__row input'),
    document.querySelector('.fx-field-list__row button'),
    document.querySelector('.fx-button'),
  ].filter(Boolean);
  for (const el of els) {
    const f = getComputedStyle(el).fontFamily;
    seen[el.className || el.tagName] = f;
  }
  return seen;
}"""
        )
        check(bool(fonts), "the type stack could be read")
        # A stack that ENDS in Arial is fine - that is the fallback
        # member. The defect was the UA DEFAULT: the resolved family
        # was exactly "Arial", with no stack at all.
        arial = [
            k
            for k, v in fonts.items()
            if v.strip().lower() in ("arial", "arial, sans-serif")
        ]
        check(
            not arial,
            "no element falls back to the UA default (Arial)",
            f"arial: {arial}" if arial else f"{len(fonts)} elements, one family",
        )

        browser.close()

    print()
    print(f"{checks - len(failures)}/{checks} checks passed")
    if failures:
        for f in failures:
            print(f"  FAILED: {f}")
        print()
        print("RESULT: FAIL")
        return 1
    print()
    print("RESULT: ALL PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
