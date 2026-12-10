"""
The theme catalogue is findable.

THE DEFECT THIS GUARDS (measured on 2026-12-09, before the fix):

  The catalogue was a 3,190-px block of 51 swatches in eight family
  sections, all open. To find "Arctic" a person scrolled. There was
  no search, no filter, and no way to collapse a family - and the
  catalogue was the single largest contributor to the studio's right
  column's height.

WHAT THIS CHECKS

  1. The catalogue's height collapses: with the families closed it
     is a fraction of its open height.
  2. There is a search box, and typing a theme's name narrows the
     swatches to that theme.
  3. The count line follows the filter.
  4. A family is a disclosure - a button with aria-expanded - and
     clicking it opens and closes.
  5. The search HIDES, it does not remove: clearing it brings every
     theme back, and every theme is still choosable.

The filter's LOGIC is checked in
tests/studio-catalogue-findable.test.tsx, which needs no browser.
This gate checks the thing only a browser can see: how TALL the
catalogue is, and whether a person can reach a theme with a search
rather than a scroll.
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

# The catalogue's open height before the fix, measured on 2026-12-09.
OPEN_CATALOGUE_PX = 3190

# The eight families the catalogue is divided into.
FAMILIES = ["Blue", "Purple", "Burgundy", "Amber", "Orange", "Green", "Grey", "Chrome"]


def main() -> int:
    parser = argparse.ArgumentParser(description="The theme catalogue is findable.")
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
        # state - where the catalogue panel does not exist. The
        # selector has to name a FORM.
        nav = page.locator("nav.fx-studio__nav button.fx-form-list__button, nav button.fx-form-list__button").first
        if nav.count() > 0:
            nav.click()
            page.wait_for_timeout(1200)

        print("=== the catalogue has a search box ===")
        has_search = page.locator("input#fx-catalogue-search").count() > 0
        check(has_search, "there is a search box above the catalogue")

        print("=== the families are disclosures ===")
        toggles = page.evaluate(
            """() => {
              const buttons = [...document.querySelectorAll('.fx-catalogue-family-toggle')];
              return buttons.map((b) => ({
                name: (b.textContent || '').replace(/\\d+$/, '').trim(),
                expanded: b.getAttribute('aria-expanded'),
                controls: b.getAttribute('aria-controls'),
                isButton: b.tagName === 'BUTTON',
              }));
            }"""
        )
        check(
            len(toggles) == len(FAMILIES),
            f"all {len(FAMILIES)} families have a toggle",
            f"found {len(toggles)}",
        )
        check(
            all(t["isButton"] for t in toggles),
            "every family toggle is a button",
        )
        check(
            all(t["controls"] for t in toggles),
            "every family toggle names the panel it controls",
        )

        closed = [t["name"] for t in toggles if t["expanded"] == "false"]
        check(
            len(closed) >= len(FAMILIES) - 2,
            "the families are closed by default",
            f"{len(closed)} of {len(FAMILIES)} closed",
        )

        print("=== the catalogue's height ===")
        # Measure the swatches that are actually ON SCREEN, not the
        # container's height.
        #
        # The first version of this check measured the container, and
        # it reported 58 px - which was true and useless. The panel
        # was 58 px tall because the closed families were `hidden` and
        # therefore took no space, while their SWATCHES were still
        # painted on top of it: `display: grid` on `.fx-template-grid`
        # beats the UA stylesheet's `[hidden] { display: none }`, so
        # the panel was short and the swatches overflowed it.
        #
        # A person looking at the screen sees the swatches, so the
        # measurement has to be of the swatches.
        visible = page.evaluate(
            """() => {
              const swatches = [...document.querySelectorAll('input[name="fx-catalogue-theme"]')];
              let shown = 0;
              for (const s of swatches) {
                const r = s.getBoundingClientRect();
                if (r.width > 0 && r.height > 0) shown++;
              }
              return shown;
            }"""
        )
        # The studio's demo form wears a USER template, not a
        # catalogue theme, so no family holds the current theme and
        # every family is closed. What matters is that the swatches
        # ON SCREEN are few - a person sees a list of families, not a
        # wall of swatches.
        #
        # (This was the check that caught the `hidden` defect: the
        # first version measured the CONTAINER, which was 58 px
        # because the closed panels took no space - while their
        # swatches were still painted on top of it.)
        check(
            visible <= 10,
            "only a fraction of the swatches are on screen",
            f"{visible} of 51 swatches visible",
        )

        # The height of the whole catalogue, measured from the search
        # box down to the last VISIBLE swatch.
        #
        # Measuring the panels' bottom edge does not work: a closed
        # panel has a height of 0, so its bottom edge is its top edge,
        # and the maximum over the panels is the bottom of whichever
        # one is open - not where the catalogue ends.
        catalogue_height = page.evaluate(
            """() => {
              const search = document.querySelector('#fx-catalogue-search');
              if (!search) return null;
              const top = search.getBoundingClientRect().top;
              let bottom = top;
              for (const s of document.querySelectorAll('input[name="fx-catalogue-theme"]')) {
                const r = s.getBoundingClientRect();
                if (r.height > 0) bottom = Math.max(bottom, r.bottom);
              }
              return bottom - top;
            }"""
        )
        check(
            catalogue_height < OPEN_CATALOGUE_PX / 2,
            "the collapsed catalogue is much shorter than it was",
            f"{catalogue_height:.0f} px of swatches against {OPEN_CATALOGUE_PX} px open",
        )

        print("=== opening a family ===")
        before = page.evaluate(
            """() => {
              const panel = document.querySelector('[role="radiogroup"][aria-label="Purple themes"]');
              return panel ? panel.hasAttribute('hidden') : null;
            }"""
        )
        purple = page.locator(".fx-catalogue-family-toggle", has_text="Purple").first
        if purple.count() > 0:
            purple.click()
            page.wait_for_timeout(350)
            after = page.evaluate(
                """() => {
                  const panel = document.querySelector('[role="radiogroup"][aria-label="Purple themes"]');
                  return panel ? panel.hasAttribute('hidden') : null;
                }"""
            )
            check(before is True and after is False, "clicking a family opens it")
        else:
            check(False, "clicking a family opens it", "no Purple toggle found")

        print("=== the search narrows the swatches ===")
        count_before = page.evaluate(
            "() => document.querySelectorAll('input[name=\"fx-catalogue-theme\"]').length"
        )

        # The search box may not exist at all - against the pre-change
        # code it does not. A missing element must be a FAILING CHECK,
        # not an exception that kills the gate: a gate that dies on
        # the first missing element cannot report the other findings.
        if not has_search:
            check(False, "the search box can be typed into", "there is no search box")
        else:
            page.fill("#fx-catalogue-search", "arctic")
            page.wait_for_timeout(350)
            count_after = page.evaluate(
                "() => document.querySelectorAll('input[name=\"fx-catalogue-theme\"]').length"
            )
            check(
                count_after < count_before and count_after == 1,
                "searching a theme name narrows the swatches to it",
                f"{count_before} -> {count_after}",
            )

            count_line = page.evaluate(
                """() => {
                  const el = document.querySelector('.fx-catalogue-count');
                  return el ? (el.textContent || '').trim() : null;
                }"""
            )
            check(
                count_line is not None and "1 of" in count_line,
                "the count follows the filter",
                f"count line reads {count_line!r}",
            )

            print("=== clearing the search brings every theme back ===")
            page.fill("#fx-catalogue-search", "")
            page.wait_for_timeout(350)
            count_cleared = page.evaluate(
                "() => document.querySelectorAll('input[name=\"fx-catalogue-theme\"]').length"
            )
            check(
                count_cleared == count_before,
                "clearing the search restores every theme",
                f"{count_after} -> {count_cleared} (was {count_before})",
            )

            print("=== a theme is still choosable after a search ===")
            page.fill("#fx-catalogue-search", "arctic")
            page.wait_for_timeout(350)
            chose = page.evaluate(
                """() => {
                  const swatch = document.querySelector('input[name="fx-catalogue-theme"]');
                  if (!swatch) return null;
                  swatch.click();
                  return swatch.value;
                }"""
            )
            check(
                chose == "catalogue:nq:arctic:light",
                "the filtered theme is still selectable",
                f"chose {chose!r}",
            )
            page.fill("#fx-catalogue-search", "")
            page.wait_for_timeout(250)

        browser.close()

    print()
    passed = checks - len(failures)
    print(f"{passed}/{checks} checks passed")
    if failures:
        print("RESULT: FAIL")
        return 1
    print("RESULT: ALL PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
