"""
The studio APPEARANCE gate.

A form's THEME and a form's TEMPLATE are two different things, and
before Phase 9 they shared one field. The theme picker and the
template picker both wrote `templateId`, so:

  * whichever was clicked last silently replaced the other;
  * the publish panel looked the template up in the USER's list only,
    so a catalogue theme produced an UNTHEMED published document;
  * the Layout section's own page preview called `previewDocument`
    with no theme, so it always rendered the library's default light
    tokens while the centre preview rendered the chosen theme.

This gate drives the real studio in a browser and proves the three
things that must now be true:

  1. the theme survives a template change, in BOTH orders;
  2. the template's LAYOUT survives a theme change;
  3. the live preview, the Layout page preview and the published
     document all render the SAME colours.

Every check must fail for the RIGHT reason: the assertions are on
COMPUTED styles inside the frames, not on the presence of an element.

Usage:
    python scripts/studio-appearance.py

Exit codes:
    0  every check passed
    1  a check failed (the work under test is wrong)
    2  blocked (the environment is not ready - NOT a work failure)
"""

import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PORT = 5196
BASE = f"http://127.0.0.1:{PORT}"

EXIT_BLOCKED = 2

# The Chromium build on this host. The forward-slash form is required:
# a generated script with single backslashes misses it.
CHROMIUM = (
    "C:/Users/phili/AppData/Local/ms-playwright/chromium-1243/"
    "chrome-win64/chrome.exe"
)

# The catalogue theme the gate applies - a dark one, because that is
# where the defect was visible: a light theme's default tokens are the
# library's default tokens, so the bug hides itself.
THEME_SEARCH = "arctic"
THEME_NAME = "Arctic"

# The library's default light background. A surface that has lost the
# theme falls back to exactly this - so "is it NOT this?" is the
# robust assertion, and it does not depend on the exact shade of the
# theme.
DEFAULT_LIGHT_BG = "rgb(247, 248, 250)"

CHECKS = []


def check(name, ok, detail=""):
    CHECKS.append((name, bool(ok), str(detail) if detail else ""))
    return ok


def _port_open(port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.4)
        return s.connect_ex(("127.0.0.1", port)) == 0


def _http_ok(url: str, timeout: float = 2.0) -> bool:
    try:
        with urllib.request.urlopen(url, timeout=timeout) as r:
            return r.status < 500
    except urllib.error.HTTPError:
        return True
    except Exception:
        return False


PROBE = r'''
from playwright.sync_api import sync_playwright
import json, os, sys

CHROMIUM = os.environ["GATE_CHROMIUM"]
BASE = os.environ["GATE_BASE"]
THEME_SEARCH = os.environ["GATE_THEME_SEARCH"]
THEME_NAME = os.environ["GATE_THEME_NAME"]
DEFAULT_LIGHT_BG = os.environ["GATE_DEFAULT_LIGHT_BG"]

TOKENS = """() => {
  const f = document.querySelector('.fx-form');
  if (!f) return { err: 'no .fx-form in the document' };
  const cs = getComputedStyle(f);
  return {
    bg: cs.getPropertyValue('--fx-background').trim(),
    text: cs.getPropertyValue('--fx-text').trim(),
    accent: cs.getPropertyValue('--fx-accent').trim(),
    cls: f.className,
  };
}"""

results = []
def check(name, ok, detail=""):
    results.append({"name": name, "ok": bool(ok), "detail": str(detail)})

def pick_radio(pg, selector, prefix):
    radios = pg.locator(selector)
    n = radios.count()
    for i in range(n):
        el = radios.nth(i)
        if not el.is_visible():
            continue
        label = el.evaluate("e => e.closest('label').innerText.trim().split('\\n')[0]")
        if prefix in label:
            try:
                el.check(force=True)
            except Exception:
                # A radio that is ALREADY checked refuses check(); a
                # click is the equivalent action.
                el.evaluate("e => e.click()")
            return label
    return None

def _goto(page, url, attempts=3):
    """Navigate, and retry once or twice if the page stalls.

    A dev server under load occasionally accepts the connection and then
    stops answering. Playwright's 30s timeout then fails the whole gate,
    even though the page is fine. Retry rather than report a defect that
    is not there.
    """
    last = None
    for attempt in range(attempts):
        try:
            page.goto(url, wait_until="domcontentloaded")
            return
        except Exception as exc:
            last = exc
            print("goto attempt %d failed (%s)" % (attempt + 1, exc.__class__.__name__))
    raise last

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=CHROMIUM)
    page = browser.new_page(viewport={"width": 1600, "height": 1000})
    _goto(page, BASE + "/studio.html")
    page.wait_for_timeout(900)

    first = page.locator(".fx-form-list__item").first
    check("a form is listed", first.count() > 0)
    first.click()
    page.wait_for_timeout(700)

    def open_design():
        page.locator("button[role=tab]", has_text="Design").click()
        page.wait_for_timeout(500)

    def apply_theme():
        page.fill("#fx-catalogue-search", THEME_SEARCH)
        page.wait_for_timeout(800)
        modes = page.locator("input[name='fx-catalogue-mode']")
        for i in range(modes.count()):
            if modes.nth(i).get_attribute("value") == "dark":
                try:
                    modes.nth(i).check(force=True)
                except Exception:
                    modes.nth(i).evaluate("e => e.click()")
                break
        page.wait_for_timeout(800)
        picked = pick_radio(page, "input[name='fx-catalogue-theme']", THEME_NAME)
        check("a dark catalogue theme is reachable from the picker", picked is not None, str(picked))
        page.wait_for_timeout(1100)
        return picked

    def pick_template(prefix):
        picked = pick_radio(page, "input[name='fx-template']", prefix)
        check("the template " + prefix + " is selectable", picked is not None, str(picked))
        page.wait_for_timeout(1100)
        return picked

    def frame_tokens(frame_selector):
        fl = page.frame_locator(frame_selector)
        html = fl.locator("html")
        return {
            "bg": html.evaluate(
                "e => getComputedStyle(e).getPropertyValue('--fx-background').trim()"),
            "accent": html.evaluate(
                "e => getComputedStyle(e).getPropertyValue('--fx-accent').trim()"),
        }

    # ---------------------------------------------------------------
    # ORDER 1: template first, then theme.
    # ---------------------------------------------------------------
    open_design()
    pick_template("NOETRONIQ Light")
    after_template = page.evaluate(TOKENS)
    check(
        "the template applies its own colours",
        after_template.get("bg", "") not in ("", DEFAULT_LIGHT_BG),
        json.dumps(after_template),
    )
    template_layout = after_template.get("cls", "")

    apply_theme()
    after_theme = page.evaluate(TOKENS)
    check(
        "the theme applies over the template (order: template, theme)",
        after_theme.get("bg", "") != DEFAULT_LIGHT_BG,
        json.dumps(after_theme),
    )
    check(
        "the theme replaces the template's colours",
        after_theme.get("bg", "") != after_template.get("bg", ""),
        "template=" + str(after_template.get("bg")) + " theme=" + str(after_theme.get("bg")),
    )
    check(
        "the theme does NOT change the template layout",
        after_theme.get("cls", "") == template_layout,
        "before=" + template_layout + " after=" + str(after_theme.get("cls")),
    )

    # ---------------------------------------------------------------
    # ORDER 2: theme first, then template. The theme must SURVIVE.
    # ---------------------------------------------------------------
    open_design()
    pick_template("Neutral Compact")
    after_compact = page.evaluate(TOKENS)
    check(
        "a different template changes the layout",
        after_compact.get("cls", "") != template_layout,
        "before=" + template_layout + " after=" + str(after_compact.get("cls")),
    )
    check(
        "the theme survives a template change (order: theme, template)",
        after_compact.get("bg", "") != DEFAULT_LIGHT_BG,
        json.dumps(after_compact),
    )
    check(
        "the theme survives AND the layout follows the template",
        after_compact.get("bg", "") == after_theme.get("bg", "")
        and after_compact.get("cls", "") != template_layout,
        "theme=" + str(after_compact.get("bg")) + " cls=" + str(after_compact.get("cls")),
    )

    # ---------------------------------------------------------------
    # THE THREE SURFACES MUST AGREE.
    # ---------------------------------------------------------------
    page.locator("button[role=tab]", has_text="Publish").click()
    page.wait_for_timeout(1600)
    published = frame_tokens(".fx-publish__frame")
    check(
        "the PUBLISHED document carries the theme",
        published.get("bg", "") not in ("", DEFAULT_LIGHT_BG),
        json.dumps(published),
    )
    check(
        "the published document and the live preview agree",
        published.get("bg", "") == after_theme.get("bg", ""),
        "live=" + str(after_theme.get("bg")) + " published=" + str(published.get("bg")),
    )

    page.locator("button[role=tab]", has_text="Layout").click()
    page.wait_for_timeout(1600)
    layout = frame_tokens(".fx-page-template__preview-frame")
    check(
        "the LAYOUT page preview carries the theme",
        layout.get("bg", "") not in ("", DEFAULT_LIGHT_BG),
        json.dumps(layout),
    )
    check(
        "the layout page preview and the live preview agree",
        layout.get("bg", "") == after_theme.get("bg", ""),
        "live=" + str(after_theme.get("bg")) + " layout=" + str(layout.get("bg")),
    )
    check(
        "all three surfaces agree on the accent too",
        published.get("accent", "") == layout.get("accent", "")
        and layout.get("accent", "") == after_theme.get("accent", ""),
        "live=" + str(after_theme.get("accent"))
        + " published=" + str(published.get("accent"))
        + " layout=" + str(layout.get("accent")),
    )

    browser.close()

# PRINT the results rather than re-checking them: calling check() here
# would append to the very list being walked.
for r in results:
    print("  [%s] %s%s" % (
        "PASS" if r["ok"] else "FAIL",
        r["name"],
        ("  -- " + r["detail"]) if (not r["ok"] and r["detail"]) else "",
    ))

passed = sum(1 for r in results if r["ok"])
print("GATE_RESULT " + str(passed) + "/" + str(len(results)))
sys.exit(0 if passed == len(results) else 1)
'''


def main() -> int:
    if not _port_open(PORT) or not _http_ok(f"{BASE}/studio.html"):
        print(f"[BLOCKED] the studio dev server is not up on {PORT}.")
        print("  This is an ENVIRONMENT problem, not a work failure.")
        print("  Start it with start.bat, then run this gate again.")
        return EXIT_BLOCKED

    script = Path("E:/TEMP/studio-appearance-gate.py")
    script.parent.mkdir(parents=True, exist_ok=True)
    script.write_text(PROBE, encoding="utf-8")

    import os

    merged = {
        **os.environ,
        "GATE_CHROMIUM": CHROMIUM,
        "GATE_BASE": BASE,
        "GATE_THEME_SEARCH": THEME_SEARCH,
        "GATE_THEME_NAME": THEME_NAME,
        "GATE_DEFAULT_LIGHT_BG": DEFAULT_LIGHT_BG,
    }
    r = subprocess.run(
        [sys.executable, str(script)],
        cwd=str(ROOT),
        env=merged,
        capture_output=True,
        text=True,
        timeout=300,
    )
    out = (r.stdout or "") + (r.stderr or "")

    for line in out.splitlines():
        if line.startswith("GATE_RESULT"):
            continue
        if line.strip():
            print(line)

    # A probe that CRASHED must not read as a pass. The result line is
    # the last thing the probe prints, so a crash before it means the
    # gate did not run - which is a failure, not a partial success.
    tail = [l for l in out.splitlines() if l.startswith("GATE_RESULT")]
    if not tail:
        print("[FAIL] the appearance probe did not complete")
        for line in out.splitlines()[-25:]:
            print(f"      {line}")
        return 1
    if r.returncode != 0:
        print("[FAIL] the appearance probe exited non-zero")
        for line in out.splitlines()[-25:]:
            print(f"      {line}")
        return 1

    summary = tail[-1].replace("GATE_RESULT ", "")
    passed, total = summary.split("/")
    print(f"\n{passed}/{total} appearance checks passed")
    if passed != total:
        print("RESULT: FAILED")
        return 1
    print("RESULT: ALL PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
