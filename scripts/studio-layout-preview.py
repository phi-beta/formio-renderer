#!/usr/bin/env python
"""The Layout tab's page-layout preview is real, visible, and distinct.

THE DEFECT THIS GATE GUARDS AGAINST

The Layout tab showed NO page-layout preview at all, and choosing a
different layout appeared to change nothing.

There were THREE separate causes, and each had to be fixed:

1. THE PREVIEW WAS PAINTED OVER.

   The page-layout preview was a CHILD of the live preview's row, and
   that row is capped at 42vh. The page preview is taller than that,
   so it overflowed the row and the editor's panel - the next grid
   row - painted straight over it. Measured: the preview's heading
   sat at y = 683, the editor's JSON textarea occupied the same
   place, and 309 px of the preview were unreachable.

   Fixed by making the page-layout preview REPLACE the live preview
   in the preview slot on the Layout tab. It is the thing being
   judged there; it gets the focal area; nothing can overlap it.

2. THE PAGE-TEMPLATE CLASSES HAD NO CSS.

   `fx-page__section`, `fx-site__nav` and friends carried no rules
   at all, so "Sectioned" and "With navigation" differed only in
   invisible DOM. The document changed; how it looked did not.

   Fixed by giving the page template's own classes real rules in the
   published document's stylesheet.

3. THE NAV RENDERED EMPTY.

   The "With navigation" template renders links from `nav`, which a
   TENANT supplies. The studio has no site pages, so the region was a
   0px strip with no links. Fixed by supplying sample navigation to
   the PREVIEW (never to the published document), so the choice reads
   as "this page has navigation".

WHAT THIS GATE ASSERTS

- The Layout tab shows a page-layout preview.
- It is INSIDE the preview section and does not overlap the editor.
- It is the topmost thing painted at its own position.
- The live preview is not shown alongside it.
- The scrollable preview is keyboard reachable.
- Each layout choice produces a VISIBLY different result.
"""

from playwright.sync_api import sync_playwright
CHROMIUM = "C:/Users/phili/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe"
BASE = "http://127.0.0.1:5196/studio.html"
fails = []
def check(ok, name, detail=""):
    print(("  PASS " if ok else "  FAIL ") + name + ((" :: " + str(detail)) if detail else ""))
    if not ok: fails.append(name)

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=CHROMIUM, headless=True)
    pg = b.new_page(viewport={"width": 1600, "height": 1000})
    pg.goto(BASE, wait_until="domcontentloaded"); pg.wait_for_timeout(2500)
    try:
        pg.locator(".fx-form-list__item").first.click(); pg.wait_for_timeout(1500)
    except Exception as e: print("pick:", e)
    pg.get_by_role("tab", name="Layout").click(); pg.wait_for_timeout(1200)

    g = pg.evaluate("""() => {
      const sec = document.querySelector('#fx-studio-preview');
      const panel = document.querySelector('.fx-studio__panel');
      const title = document.querySelector('.fx-studio__page-preview-title');
      const r = e => e ? e.getBoundingClientRect() : null;
      const t = r(title), s = r(sec), p = r(panel);
      const paint = (x,y) => { const el=document.elementFromPoint(x,y); return el ? el.className.toString().split(' ')[0] : null; };
      return {
        title: t, sec: s, panel: p,
        titlePaint: t ? paint(t.x+t.width/2, t.y+t.height/2) : null,
        secPaint:  s ? paint(s.x+s.width/2, s.y+20) : null,
        secScrollable: sec ? (sec.scrollHeight > sec.clientHeight + 1) : null,
        secTabIndex: sec ? sec.getAttribute('tabindex') : null,
        livePreview: !!document.querySelector('#fx-studio-preview .fx-renderer, #fx-studio-preview form'),
      };
    }""")

    check(g["title"] is not None, "the Layout tab shows a page-layout preview")
    check(g["title"]["bottom"] <= g["sec"]["bottom"] + 1, "the page preview's heading is inside the preview section",
          f"title.bottom={g['title']['bottom']} sec.bottom={g['sec']['bottom']}")
    check(g["sec"]["bottom"] <= g["panel"]["top"] + 1, "the page preview does not overlap the editor panel",
          f"sec.bottom={g['sec']['bottom']} panel.top={g['panel']['top']}")
    check(g["titlePaint"] == "fx-studio__page-preview-title",
          "the page preview's heading is the topmost thing painted there", g["titlePaint"])
    check(not g["livePreview"], "the live preview is NOT shown alongside the page preview on the Layout tab")
    check(g["secTabIndex"] is not None, "the scrollable preview section is keyboard reachable (tabindex)", g["secTabIndex"])

    # the four layouts must be VISIBLY different
    def measure():
        out = []
        for f in pg.frames:
            if not f.url.startswith("about:srcdoc"): continue
            try:
                out.append({
                    "nav": f.evaluate("() => document.querySelectorAll('nav').length"),
                    "navLinks": f.evaluate("() => document.querySelectorAll('.fx-site__nav-link').length"),
                    "navH": f.evaluate("() => { const n=document.querySelector('.fx-site__nav'); return n? Math.round(n.getBoundingClientRect().height):null; }"),
                    "sections": f.evaluate("() => document.querySelectorAll('.fx-page__section').length"),
                    "cardBorder": f.evaluate("() => { const s=document.querySelector('.fx-page__section'); return s? getComputedStyle(s).borderTopWidth : null; }"),
                })
            except Exception as e: out.append({"err": str(e)[:40]})
        return out

    res = {}
    for label in ["Default", "With navigation", "Sectioned", "Multi-page"]:
        try:
            pg.get_by_text(label, exact=True).first.click(); pg.wait_for_timeout(800)
        except Exception as e:
            check(False, f"the '{label}' choice can be selected", str(e)[:50]); continue
        m = measure()
        res[label] = m[0] if m else {}

    check(res.get("With navigation", {}).get("nav", 0) >= 1, "'With navigation' renders a nav element", res.get("With navigation"))
    check(res.get("With navigation", {}).get("navLinks", 0) >= 1, "'With navigation' renders visible nav LINKS", res.get("With navigation"))
    check(res.get("With navigation", {}).get("navH", 0) or 0 > 0, "'With navigation' nav has visible height", res.get("With navigation"))
    check(res.get("Sectioned", {}).get("sections", 0) >= 1, "'Sectioned' renders sections", res.get("Sectioned"))
    check((res.get("Sectioned", {}).get("cardBorder") or "0px") != "0px", "'Sectioned' sections are visibly bordered (cards)", res.get("Sectioned"))
    check(res.get("Default", {}).get("nav", 0) == 0, "'Default' has no nav", res.get("Default"))
    check(res.get("Default", {}).get("sections", 0) <= 1, "'Default' has no card sections", res.get("Default"))
    check(res.get("With navigation") != res.get("Default"), "'With navigation' differs from 'Default'")
    check(res.get("Sectioned") != res.get("Default"), "'Sectioned' differs from 'Default'")

    b.close()

print()
if fails:
    print(f"{len(fails)} check(s) FAILED: " + "; ".join(fails)); raise SystemExit(1)
print("ALL CHECKS PASS")
