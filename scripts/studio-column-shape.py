"""
The right column's shape.

THE DEFECT THIS GUARDS (measured on 2026-12-09, before the fix):

  The right column stacked five unrelated things with no hierarchy,
  under one heading - "Presentation" - which named one of the five
  rather than the group. The outline claimed that publishing was a
  SUB-TOPIC of the page template ("Publish" was an h4 under the
  page template's h3), and the form being edited had its name as an
  h2 at the very bottom of the column.

  The live preview - the thing that shows you what you are making -
  was LAST: measured at y = 5,701 on a 6,142 px column, under 3,190 px
  of theme catalogue.

WHAT THIS CHECKS

  1. The column's groups are Preview, Theme, Layout, Publish and
     Templates, in that order - the preview first.
  2. The preview is ABOVE THE FOLD: it starts near the top of the
     column, not 5,600 px down.
  3. The outline's shape: the group headings are peers at one level,
     and no heading nests "Publish" under "Page template".

The outline's STRUCTURE is checked in tests/studio-column-shape.test.ts,
which needs no browser. This gate checks the thing only a browser can
see: WHERE the preview is.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

CHROMIUM = Path(
    r"C:\Users\phili\AppData\Local\ms-playwright\chromium-1243\chrome-win64\chrome.exe"
)

STUDIO_URL = "http://127.0.0.1:5196/studio.html"

# The groups the column is expected to have, in order.
#
# "Service" arrived in Phase 6: the operator's two token fields left
# the publish panel and became a group of their own. It sits after
# "Publish" because it is the group a person uses least.
# Phase 8: the preview moved to the centre column, beside the editor,
# and the column's groups are now behind a tab strip. The column
# holds five groups, and only one of them is on screen at a time.
EXPECTED_GROUPS = ["Theme", "Layout", "Publish", "Service", "Templates"]
EXPECTED_TABS = ["Design", "Layout", "Publish", "Service", "Templates"]


def main() -> int:
    parser = argparse.ArgumentParser(description="The right column's shape.")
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
        page.wait_for_timeout(2500)

        # Select a form so every panel is present.
        #
        # NOT "the first button in the nav": the form list now opens
        # with a "New form" button above the forms, so the first button
        # is that one, and clicking it puts the studio in its EMPTY
        # state - where there is no form to inspect. The selector has
        # to name a FORM.
        nav = page.locator("nav.fx-studio__nav button.fx-form-list__button, nav button.fx-form-list__button").first
        if nav.count() > 0:
            nav.click()
            page.wait_for_timeout(1200)

        print("=== the column's sections ===")
        # Phase 8: the column shows ONE section at a time, chosen from a
        # tab strip. So the TABS are what say what the column can hold,
        # and each tab is opened to check the group behind it.
        tabs = page.evaluate(
            """() => {
              const aside = document.querySelector('aside.fx-studio__aside');
              if (!aside) return null;
              return [...aside.querySelectorAll('[role=\"tab\"]')].map((s) => {
                const r = s.getBoundingClientRect();
                return {
                  label: s.textContent.trim(),
                  selected: s.getAttribute('aria-selected') === 'true',
                  top: Math.round(r.top),
                  height: Math.round(r.height),
                };
              });
            }"""
        )

        if tabs is None:
            check(False, "the right column has its sections")
            browser.close()
            print()
            print("RESULT: FAIL")
            return 1

        labels = [tab["label"] for tab in tabs]
        check(
            labels == EXPECTED_TABS,
            "the column is split into five tabs",
            f"got {labels}",
        )

        check(
            sum(1 for tab in tabs if tab["selected"]) == 1,
            "exactly one section is selected",
            f"selected {[t['label'] for t in tabs if t['selected']]}",
        )

        # Open each tab in turn and read the group behind it.
        titles = []
        levels = set()
        for label in labels:
            page.evaluate(
                """(label) => {
  const tab = Array.from(document.querySelectorAll('aside.fx-studio__aside [role=\"tab\"]'))
    .find(t => t.textContent.trim() === label);
  if (tab) tab.click();
}""",
                label,
            )
            page.wait_for_timeout(250)
            group = page.evaluate(
                """() => {
  // Only the panel that is on screen. A hidden panel's groups are in
  // the DOM but not on the page.
  const panel = document.querySelector('aside.fx-studio__aside [role=\"tabpanel\"]:not([hidden])');
  const section = panel ? panel.querySelector('section.fx-studio-group') : null;
  if (!section) return null;
  const h = section.querySelector('h1,h2,h3,h4,h5,h6');
  return { title: h ? h.textContent.trim() : null, level: h ? h.tagName : null };
}"""
            )
            if group and group["title"]:
                titles.append(group["title"])
                levels.add(group["level"])

        check(
            titles == EXPECTED_GROUPS,
            "each tab holds the group it names",
            f"got {titles}",
        )

        check(
            len(levels) == 1,
            "every group heading is at the same level - they are peers",
            f"levels {sorted(levels)}",
        )

        print()
        print("=== the preview is in the CENTRE, beside the editor ===")
        # Phase 8. The preview was the last thing in the right column,
        # so seeing the effect of an edit meant scrolling past 3,000 px
        # of settings. It is now beside the work.
        preview_place = page.evaluate(
            """() => {
  const preview = document.querySelector('#fx-studio-preview');
  if (!preview) return null;
  const aside = document.querySelector('aside.fx-studio__aside');
  const main = document.querySelector('.fx-studio__main');
  const work = document.querySelector('.fx-studio__work');
  return {
    inAside: !!(aside && aside.contains(preview)),
    inMain: !!(main && main.contains(preview)),
    inWork: !!(work && work.contains(preview)),
    top: Math.round(preview.getBoundingClientRect().top),
  };
}"""
        )
        check(
            preview_place is not None,
            "there is a preview",
            "not found" if preview_place is None else "",
        )
        if preview_place is not None:
            check(
                not preview_place["inAside"],
                "the preview is NOT in the right column",
                f"inAside={preview_place['inAside']}",
            )
            check(
                preview_place["inMain"] and preview_place["inWork"],
                "the preview is in the centre, in the work surface",
                f"inMain={preview_place['inMain']} inWork={preview_place['inWork']}",
            )
            check(
                preview_place["top"] < 600,
                "the preview is visible without scrolling",
                f"the preview starts at y = {preview_place['top']}",
            )

        print()
        print("=== the outline's shape ===")
        # Open the Publish section so its group is the one on screen -
        # the outline is measured against the VISIBLE section.
        page.evaluate(
            """() => {
  const tab = Array.from(document.querySelectorAll('aside.fx-studio__aside [role=\"tab\"]'))
    .find(t => t.textContent.trim() === 'Publish');
  if (tab) tab.click();
}"""
        )
        page.wait_for_timeout(250)
        outline = page.evaluate(
            """() => {
              const aside = document.querySelector('aside.fx-studio__aside');
              // Phase 8: only the SELECTED section is on screen, and a
              // hidden panel's headings are not in the accessibility
              // tree - so they are not in the outline either.
              return [...aside.querySelectorAll('h1,h2,h3,h4,h5,h6')]
                .filter((h) => h.offsetParent !== null || h.getClientRects().length > 0)
                .map((h) => ({
                level: h.tagName,
                text: h.textContent.trim().slice(0, 40),
                top: Math.round(h.getBoundingClientRect().top),
              }));
            }"""
        )
        for h in outline:
            print(f"      {h['level']} {h['text']!r} at y = {h['top']}")

        # The page template is in the Layout section, so open it to
        # read its heading.
        page.evaluate(
            """() => {
  const tab = Array.from(document.querySelectorAll('aside.fx-studio__aside [role=\"tab\"]'))
    .find(t => t.textContent.trim() === 'Layout');
  if (tab) tab.click();
}"""
        )
        page.wait_for_timeout(250)
        layout_outline = page.evaluate(
            """() => {
  const aside = document.querySelector('aside.fx-studio__aside');
  return [...aside.querySelectorAll('h1,h2,h3,h4,h5,h6')]
    .filter((h) => h.offsetParent !== null || h.getClientRects().length > 0)
    .map((h) => ({
      level: h.tagName,
      text: h.textContent.trim().slice(0, 40),
      top: Math.round(h.getBoundingClientRect().top),
    }));
}"""
        )

        publish_level = next(
            (h["level"] for h in outline if h["text"] == "Publish"), None
        )
        page_template_level = next(
            (h["level"] for h in layout_outline if h["text"] == "Page template"), None
        )
        page_preview = next(
            (h for h in layout_outline if h["text"] == "Page preview"), None
        )
        check(
            page_preview is None,
            "the Layout panel carries no preview of its own",
            f"found {page_preview}" if page_preview else "not found - it moved to the centre",
        )
        check(
            publish_level == "H3",
            "'Publish' is a group under its tab, not a sub-topic of the page template",
            f"Publish is an {publish_level}",
        )
        check(
            page_template_level is None,
            "'Page template' is not a heading of its own - the Layout group names it",
            f"found an {page_template_level}" if page_template_level else "not found",
        )

        # No heading in the column may skip a level.
        levels_in_order = [int(h["level"][1]) for h in outline]
        skips = [
            (a, b)
            for a, b in zip(levels_in_order, levels_in_order[1:])
            if b > a + 1
        ]
        check(
            not skips,
            "no heading in the column skips a level",
            f"skips: {skips}" if skips else "",
        )

        print()
        print("=== the form's name is said once, as the h1 ===")
        # The studio's h1 is the form's name. The preview used to
        # carry it as a heading too, so the name was said twice on the
        # page - and a heading that names the same thing as another
        # heading is an outline that lies about the structure.
        name_headings = [h for h in outline if h["text"] == "Race Registration"]
        check(
            len(name_headings) == 0,
            "the right column does not repeat the form's name",
            f"found {len(name_headings)}: {name_headings}",
        )

        print()
        print("=== the form's name is the document's title ===")
        page_outline = page.evaluate(
            """() => [...document.querySelectorAll('h1')].map((h) => ({
                text: h.textContent.trim().slice(0, 60),
                top: Math.round(h.getBoundingClientRect().top),
            }))"""
        )
        check(
            len(page_outline) == 1,
            "the page has exactly one h1",
            f"got {len(page_outline)}: {[h['text'] for h in page_outline]}",
        )
        if page_outline:
            check(
                page_outline[0]["top"] < 200,
                "the h1 is at the top of the page",
                f"the h1 is at y = {page_outline[0]['top']}",
            )

        browser.close()

    print()
    print(f"{checks - len(failures)}/{checks} checks passed")
    if failures:
        print("RESULT: FAIL")
        return 1
    print("RESULT: ALL PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
