"""
The CENTRE column's shape.

THE DEFECT THIS GUARDS (measured on 2026-12-10, before the fix):

  The centre column was a side-by-side split - 616 px of editor beside
  a 288 px preview. The preview, which is the thing the whole studio
  exists to show, was the SMALLER of the two.

  Worse, the Layout panel carried its OWN page preview at 346 px wide
  - WIDER than the primary live preview it sat beneath. The secondary
  surface was the bigger one. The hierarchy was inverted on screen.

  And the mode switcher (Paste JSON / Freeform / Generate with AI) was
  a permanent full-width band ABOVE the centre column, so choosing
  between three ways of doing one thing occupied the top of the focal
  area permanently.

WHAT THIS CHECKS

  1. The centre column is STACKED: the preview first, the editor
     beneath it.
  2. The preview is the WIDEST thing on the page - wider than the
     editor, wider than the inspector column, and wider than any
     secondary preview.
  3. The mode switcher lives INSIDE the editor's own header, not as
     a band above the column.
  4. The Layout section's page preview is in the CENTRE column, not
     in the inspector column.

The structure is checked in tests/studio-page-layout.test.ts, which
needs no browser. This gate checks the thing only a browser can see:
WHERE things are, and how big.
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

# The mode switcher's tabs. Their order is the author's frequency
# order - Freeform is the path an end user takes most.
EXPECTED_MODES = ["Paste JSON", "Freeform", "Generate with AI"]


def main() -> int:
    parser = argparse.ArgumentParser(description="The centre column's shape.")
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

        console_errors: list[str] = []
        page.on(
            "console",
            lambda m: console_errors.append(m.text) if m.type == "error" else None,
        )

        page.goto(args.url, wait_until="domcontentloaded")
        page.wait_for_timeout(1500)

        items = page.locator(".fx-form-list__item")
        if items.count() == 0:
            print("  [FAIL] a form is available to edit")
            print("  0/1 centre-column checks passed")
            browser.close()
            return 1
        items.first.click()
        page.wait_for_timeout(1200)

        # --- 1. the centre column is STACKED -------------------------------
        work = page.evaluate(
            """() => {
              const w = document.querySelector('.fx-studio__work');
              if (!w) return null;
              const kids = [...w.children].map((k) => {
                const r = k.getBoundingClientRect();
                return { cls: k.className, x: Math.round(r.x), y: Math.round(r.y),
                         w: Math.round(r.width), h: Math.round(r.height) };
              });
              return { kids };
            }"""
        )
        check(work is not None, "the centre column exists")
        kids = (work or {}).get("kids") or []

        preview = next((k for k in kids if "fx-studio__preview" in k["cls"]), None)
        panel = next((k for k in kids if "fx-studio__panel" in k["cls"]), None)

        check(preview is not None, "the preview is a child of the centre column")
        check(panel is not None, "the editor is a child of the centre column")

        if preview and panel:
            check(
                preview["y"] < panel["y"],
                "the preview is ABOVE the editor",
                f"preview y={preview['y']}, editor y={panel['y']}",
            )
            check(
                preview["x"] == panel["x"],
                "the preview and the editor share the column's left edge",
                f"preview x={preview['x']}, editor x={panel['x']}",
            )

            # --- 2. the preview is the widest thing ------------------------
            aside_width = page.evaluate(
                """() => {
                  const a = document.querySelector('.fx-studio__aside');
                  if (!a) return 0;
                  return Math.round(a.getBoundingClientRect().width);
                }"""
            )
            check(
                preview["w"] > panel["w"] or preview["w"] == panel["w"],
                "the preview is not narrower than the editor",
                f"preview {preview['w']}px, editor {panel['w']}px",
            )
            check(
                preview["w"] >= 700,
                "the preview is a full-width presence, not a sliver",
                f"preview {preview['w']}px (it was 288px before Phase 9)",
            )
            check(
                preview["w"] > aside_width,
                "the preview is wider than the inspector column",
                f"preview {preview['w']}px, inspector {aside_width}px",
            )

        # --- 3. the mode switcher is in the editor's header ----------------
        modes = page.evaluate(
            """() => {
              const m = document.querySelector('.fx-studio__modes');
              const head = document.querySelector('.fx-studio__panel-head');
              if (!m || !head) return null;
              const mr = m.getBoundingClientRect();
              const tabs = [...m.querySelectorAll('[role="tab"]')].map((t) =>
                t.textContent.trim(),
              );
              return {
                inPanelHead: head.contains(m),
                modesWidth: Math.round(mr.width),
                modesTop: Math.round(mr.y),
                headTop: Math.round(head.getBoundingClientRect().y),
                tabs,
              };
            }"""
        )
        check(modes is not None, "the mode switcher exists")
        if modes:
            check(
                modes["inPanelHead"],
                "the mode switcher is INSIDE the editor's header",
                "it used to be a permanent band above the centre column",
            )
            check(
                modes["modesTop"] >= modes["headTop"],
                "the mode switcher sits at the editor's top, not above it",
                f"switcher y={modes['modesTop']}, header y={modes['headTop']}",
            )
            check(
                modes["modesWidth"] < 600,
                "the mode switcher is compact, not a full-width band",
                f"{modes['modesWidth']}px",
            )
            check(
                modes["tabs"] == EXPECTED_MODES,
                "the mode switcher still offers the three modes",
                f"{modes['tabs']}",
            )

        # --- 4. the page preview is in the CENTRE --------------------------
        tabs = page.locator('.fx-studio__inspector-tabs button[role="tab"]')
        tab_names = [tabs.nth(i).inner_text().strip() for i in range(tabs.count())]
        layout_index = next(
            (i for i, n in enumerate(tab_names) if n.lower().startswith("layout")), None
        )
        check(layout_index is not None, "the inspector has a Layout section")
        if layout_index is not None:
            tabs.nth(layout_index).click()
            page.wait_for_timeout(1000)

            pages = page.evaluate(
                """() => {
                  const main = document.querySelector('.fx-studio__main');
                  const aside = document.querySelector('.fx-studio__aside');
                  const frames = [
                    ...document.querySelectorAll(
                      'iframe.fx-page-template__preview-frame',
                    ),
                  ];
                  const box = document.querySelector('.fx-studio__page-preview');
                  const r = box ? box.getBoundingClientRect() : null;
                  return {
                    inMain: frames.filter((f) => main && main.contains(f)).length,
                    inAside: frames.filter((f) => aside && aside.contains(f)).length,
                    width: r ? Math.round(r.width) : 0,
                    title: box
                      ? box.querySelector('h2')?.textContent?.trim() ?? null
                      : null,
                  };
                }"""
            )
            check(
                pages["inMain"] == 1,
                "the Layout page preview is in the CENTRE column",
                f"{pages['inMain']} in the centre, {pages['inAside']} in the inspector",
            )
            check(
                pages["inAside"] == 0,
                "the Layout panel carries NO preview of its own",
                "it used to carry one at 346px - wider than the primary preview",
            )
            check(
                pages["title"] == "Page layout",
                "the page preview says what it is",
                f"{pages['title']}",
            )
            check(
                pages["width"] >= 700,
                "the page preview is a full-width presence",
                f"{pages['width']}px",
            )

        # --- 5. the preview is CAPPED --------------------------------------
        # The preview takes the height it needs, up to a cap. Without
        # the cap it grows to fill the column, the editor is pushed
        # out of view, and the unsaved-changes banner - which warns
        # about work that is not saved - ends up below the fold.
        cap = page.evaluate(
            """() => {
              const p = document.querySelector('.fx-studio__preview');
              if (!p) return null;
              const cs = getComputedStyle(p);
              return { maxHeight: cs.maxHeight, overflowY: cs.overflowY };
            }"""
        )
        check(cap is not None, "the preview can be measured")
        if cap:
            check(
                cap["maxHeight"] not in ("none", "0px"),
                "the preview has a HEIGHT CAP",
                f"max-height: {cap['maxHeight']}",
            )
            check(
                cap["overflowY"] in ("auto", "scroll"),
                "the preview scrolls inside its own box",
                f"overflow-y: {cap['overflowY']}",
            )

        # --- 6. nothing broke ---------------------------------------------
        check(
            len(console_errors) == 0,
            "no console errors",
            "; ".join(console_errors[:3]),
        )

        browser.close()

    passed = checks - len(failures)
    print(f"\n{passed}/{checks} centre-column checks passed")
    if failures:
        print("FAILED:")
        for name in failures:
            print(f"  - {name}")
        return 1
    print("RESULT: ALL PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
