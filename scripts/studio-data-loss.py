"""
The data-loss gate.

THE DEFECT THIS GUARDS (confirmed by probe on 2026-12-09, before the fix):

  1. Editing a form and then clicking ANOTHER form in the list silently
     discards the edit. FormStudio's onSelect calls setDirty(false)
     before anything asks you, and SchemaEditor is keyed on
     selected?.id, so it remounts from the stored schema.

  2. Switching Paste JSON -> Freeform -> Paste JSON discards a pasted
     edit, for the same reason - the editor remounts from form.schema.

THIS GATE ASSERTS THE FIXED BEHAVIOUR, so it is RED on the current tree
and GREEN once Phase 1 lands. That is the point: a gate that passes
before the work proves nothing.

Exit codes:
    0  the editor does not lose work (the fix is in place)
    1  work IS lost (the defect is present)
    2  blocked - the environment is not ready (NOT a work failure)

Usage:
    python scripts/studio-data-loss.py [--base http://127.0.0.1:5196]
"""

import argparse
import json
import socket
import sys
import urllib.error
import urllib.request
from pathlib import Path

CHROME = Path(
    r"C:\Users\phili\AppData\Local\ms-playwright\chromium-1243\chrome-win64\chrome.exe"
)

EXIT_BLOCKED = 2

results = []


def check(label, ok, detail=""):
    results.append((label, ok))
    print(f"  [{'PASS' if ok else 'FAIL'}] {label}")
    if detail:
        print(f"      {detail}")


def port_open(port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.4)
        return s.connect_ex(("127.0.0.1", port)) == 0


def http_ok(url: str, timeout: float = 2.0) -> bool:
    try:
        with urllib.request.urlopen(url, timeout=timeout) as r:
            return r.status < 500
    except urllib.error.HTTPError:
        return True
    except Exception:
        return False


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--base", default="http://127.0.0.1:5196")
    args = parser.parse_args()
    base = args.base.rstrip("/")

    if not (port_open(5196) and http_ok(f"{base}/studio.html")):
        print("  [BLOCKED] the studio is not up on 5196.")
        print("  This is an ENVIRONMENT problem, not a work failure.")
        print("  Start it with start.bat, then re-run.")
        return EXIT_BLOCKED

    try:
        from playwright.sync_api import sync_playwright
    except ImportError as exc:
        print(f"  [BLOCKED] playwright is not available: {exc}")
        return EXIT_BLOCKED

    if not CHROME.exists():
        print(f"  [BLOCKED] Chromium is not at {CHROME}")
        return EXIT_BLOCKED

    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=str(CHROME), headless=True)
        page = browser.new_page(viewport={"width": 1600, "height": 1000})
        page.goto(f"{base}/studio.html", wait_until="domcontentloaded")
        page.wait_for_timeout(3000)

        # ---- 1. Switching forms must not silently discard the edit ----
        print("\n=== switching forms with unsaved work ===")
        ta = page.locator(".fx-studio__panel textarea").first
        original = ta.input_value()
        marker = "// MY EDIT"
        ta.fill(original + "\n" + marker)
        page.wait_for_timeout(600)

        # Click a DIFFERENT form in the list.
        page.evaluate(
            """() => {
              const btns = Array.from(document.querySelectorAll('.fx-form-list__button'));
              btns[1].click();
            }"""
        )
        page.wait_for_timeout(900)

        # A confirmation must be present. The dialog is the FIX; if the
        # studio discards silently, there is nothing to find.
        dialog = page.evaluate(
            """() => {
              const d = document.querySelector(
                '[role="dialog"], .fx-dialog, .fx-modal, .fx-confirm'
              );
              if (!d) return null;
              const text = (d.innerText || '').toLowerCase();
              return {
                visible: true,
                mentionsDiscard: text.includes('discard') || text.includes('unsaved'),
                text: (d.innerText || '').slice(0, 160),
              };
            }"""
        )
        check(
            "switching a dirty form asks before discarding",
            bool(dialog and dialog.get("mentionsDiscard")),
            "no confirmation dialog appeared - the edit was discarded silently"
            if not dialog
            else dialog.get("text", ""),
        )

        # Now go BACK to the edited form and confirm the edit is intact
        # (or, if the dialog appeared, that it is still recoverable).
        page.evaluate(
            """() => {
              const btns = Array.from(document.querySelectorAll('.fx-form-list__button'));
              btns[0].click();
            }"""
        )
        page.wait_for_timeout(900)
        back = page.evaluate(
            """() => {
              const ta = document.querySelector('.fx-studio__panel textarea');
              return ta ? ta.value : null;
            }"""
        )
        # The editor may still be behind a dialog. If the dialog is
        # open, the edit is NOT lost - it is protected.
        still_guarded = page.evaluate(
            """() => !!document.querySelector(
              '[role="dialog"], .fx-dialog, .fx-modal, .fx-confirm'
            )"""
        )
        survived = bool(back and marker in back)
        check(
            "the unsaved edit is not silently destroyed",
            survived or still_guarded,
            f"the edit survived: {back[:60]!r}"
            if survived
            else (
                "the dialog is still up - the edit is protected"
                if still_guarded
                else "the edit is GONE and there was no dialog"
            ),
        )

        # Dismiss any dialog so the next test starts clean.
        page.evaluate(
            """() => {
              const btns = Array.from(document.querySelectorAll(
                '[role="dialog"] button, .fx-dialog button, .fx-modal button'
              ));
              const discard = btns.find(b =>
                /discard/i.test(b.innerText || '')
              );
              if (discard) discard.click();
            }"""
        )
        page.wait_for_timeout(600)

        # ---- 2. Switching tabs must not discard a pasted edit ----
        print("\n=== switching tabs with unsaved work ===")
        ta = page.locator(".fx-studio__panel textarea").first
        base_text = ta.input_value()
        tab_marker = "// TAB EDIT"
        ta.fill(base_text + "\n" + tab_marker)
        page.wait_for_timeout(600)

        page.get_by_role("tab", name="Freeform").click()
        page.wait_for_timeout(700)
        page.get_by_role("tab", name="Paste JSON").click()
        page.wait_for_timeout(900)

        after_tabs = page.evaluate(
            """() => {
              const ta = document.querySelector('.fx-studio__panel textarea');
              return ta ? ta.value : null;
            }"""
        )
        tab_guarded = page.evaluate(
            """() => !!document.querySelector(
              '[role="dialog"], .fx-dialog, .fx-modal, .fx-confirm'
            )"""
        )
        tab_survived = bool(after_tabs and tab_marker in after_tabs)
        check(
            "switching tabs does not discard the pasted edit",
            tab_survived or tab_guarded,
            f"the edit survived: {after_tabs[:60]!r}"
            if tab_survived
            else (
                "the dialog is still up - the edit is protected"
                if tab_guarded
                else "the edit is GONE and there was no dialog"
            ),
        )

        browser.close()

    passed = sum(1 for _, ok in results if ok)
    total = len(results)
    print(f"\n{passed}/{total} checks passed")
    if passed != total:
        print("RESULT: FAILED")
        return 1
    print("RESULT: ALL PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
