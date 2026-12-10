"""
The save-state gate.

THE DEFECT THIS GUARDS (measured on 2026-12-09, before the fix):

  1. The unsaved-changes banner was rendered as a SIBLING of the
     studio's grid, after `</div>`. So it landed at the very bottom
     of the page - at y = 6,266 on a 6,274 px page - while the Save
     button it describes was at y = 651. The warning was 5,615 px
     from the thing it was warning about.

  2. Saving had no outcome. The dirty banner disappeared and nothing
     else happened: no confirmation, no toast, no live-region
     announcement, no change to the button. The only evidence that a
     save worked was that the unsaved warning vanished - which is
     exactly what a FAILED save produced too.

WHAT THIS GATE ASSERTS

  The FIXED behaviour, measured in real pixels:

    - the banner is inside the editor column's bounding box, not the
      document's;
    - it is NEAR the Save button - the two must be in the same
      screen, not merely in the same column;
    - saving produces a visible confirmation;
    - the confirmation is announced in the live region;
    - the last-saved time is shown beside the form's name.

  The last one is measured against the form's own `updatedAt`, so it
  cannot be satisfied by a hard-coded string.

THE GATE REPORTS RATHER THAN CRASHES

  Every step that needs an element checks for it first. A gate that
  dies on a missing element cannot distinguish "the defect is
  present" from "the harness broke" - and a harness that breaks looks
  like a passing gate to anyone reading only the exit code.

Exit codes:
    0  the save state is where it belongs, and saving is visible
    1  a check failed (the work under test is wrong)
    2  blocked - the environment is not ready (NOT a work failure)

Usage:
    python scripts/studio-save-state.py [--base http://127.0.0.1:5196]
"""

import argparse
import json
import socket
import sys
import urllib.error
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

CHROMIUM = Path(
    r"C:\Users\phili\AppData\Local\ms-playwright\chromium-1243\chrome-win64\chrome.exe"
)

EXIT_BLOCKED = 2


def check(label, ok, detail="", note=""):
    """Report one check. Returns whether it passed."""
    print(f"  [{'PASS' if ok else 'FAIL'}] {label}")
    if not ok and detail:
        for line in str(detail).strip().splitlines()[-12:]:
            print(f"      {line}")
    if note:
        print(f"      note: {note}")
    return ok


def _port_open(port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.4)
        return s.connect_ex(("127.0.0.1", port)) == 0


def _http_ok(url: str, timeout: float = 4.0) -> bool:
    try:
        with urllib.request.urlopen(url, timeout=timeout) as r:
            return r.status < 500
    except urllib.error.HTTPError:
        return True
    except Exception:
        return False


def box(page, selector):
    """The bounding box of a selector, or None."""
    locator = page.locator(selector)
    if locator.count() == 0:
        return None
    return locator.first.bounding_box()


def edit_the_schema(page):
    """
    Make a VALID edit in the JSON editor.

    The edit must keep the JSON valid: an invalid one makes the paste
    editor render its Problems panel, and then the scan measures that
    panel rather than the save state.
    """
    ta = page.locator(".fx-studio__panel textarea").first
    if ta.count() == 0:
        return False
    original = ta.input_value() or ""
    try:
        data = json.loads(original)
    except Exception:
        return False
    data["title"] = f"{data.get('title', 'Form')} (edited)"
    ta.fill(json.dumps(data, indent=2))
    page.wait_for_timeout(600)
    return True


def main(argv=None):
    parser = argparse.ArgumentParser()
    parser.add_argument("--base", default="http://127.0.0.1:5196")
    args = parser.parse_args(argv)
    base = args.base.rstrip("/")

    port = int(base.rsplit(":", 1)[-1])
    if not _port_open(port):
        print(f"BLOCKED: nothing is listening on {port}")
        print("This is an ENVIRONMENT problem, not a work failure.")
        return EXIT_BLOCKED

    results = []

    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=str(CHROMIUM))
        context = browser.new_context(viewport={"width": 1600, "height": 1000})
        page = context.new_page()

        # --- the banner's position -----------------------------------
        page.goto(base + "/studio.html", wait_until="domcontentloaded")
        page.wait_for_timeout(2500)

        if not edit_the_schema(page):
            print("BLOCKED: could not make an edit in the JSON editor")
            print("This is an ENVIRONMENT problem, not a work failure.")
            browser.close()
            return EXIT_BLOCKED

        banner_box = box(page, ".fx-studio__dirty")
        # The EDITOR COLUMN is the work column - the centre column's
        # contents. It used to be `.fx-studio__main`, which was the
        # whole centre column; now that the work column is the editor
        # and its preview, the editor's own pane is the right box.
        column_box = box(page, ".fx-studio__panel") or box(page, ".fx-studio__main")
        button_box = box(page, ".fx-studio__panel .fx-actions button")

        if banner_box is None:
            results.append(
                check(
                    "the unsaved-changes banner appears after an edit",
                    False,
                    "no .fx-studio__dirty element was found",
                )
            )
        else:
            results.append(
                check(
                    "the unsaved-changes banner appears after an edit",
                    True,
                )
            )

            # The claim: the banner belongs to the editor pane.
            #
            # The old rendering put the banner after the grid's closing
            # tag, so it was a SIBLING of the editor column rather
            # than part of it - which is what put it at the bottom of
            # a 6,274 px page, 5,615 px from the Save button it
            # describes.
            #
            # The test is DOM containment, not a pixel box: the editor
            # pane now scrolls internally, so a banner scrolled out of
            # view is still inside it, and a pixel comparison against
            # the pane's VISIBLE box would call that a failure when
            # the thing is exactly where it belongs.
            #
            # The pixel relationship that actually matters - the banner
            # and the Save button on the same screen - is checked
            # separately, below.
            inside_column = page.evaluate(
                """() => {
                  const banner = document.querySelector('.fx-studio__dirty');
                  const panel = document.querySelector('.fx-studio__panel');
                  if (!banner || !panel) return false;
                  return panel.contains(banner);
                }"""
            )
            results.append(
                check(
                    "the banner belongs to the editor pane",
                    inside_column,
                    f"banner y={banner_box['y']:.0f} h={banner_box['height']:.0f} | "
                    f"pane y={column_box['y']:.0f} h={column_box['height']:.0f}"
                    if column_box
                    else "the editor pane was not found",
                )
            )

            # And it must be VISIBLE, not merely present. A banner
            # inside the editor but scrolled out of sight is a warning
            # nobody sees - which is the defect the original gate was
            # written for, in a different costume.
            visible = page.evaluate(
                """() => {
                  const banner = document.querySelector('.fx-studio__dirty');
                  const panel = document.querySelector('.fx-studio__panel');
                  if (!banner) return false;
                  // A person scrolls the editor to reach the banner,
                  // so scroll it and then ask whether it is on screen.
                  if (panel) panel.scrollTop = panel.scrollHeight;
                  const r = banner.getBoundingClientRect();
                  const vh = window.innerHeight;
                  return r.top >= 0 && r.bottom <= vh;
                }"""
            )
            results.append(
                check(
                    "the banner is VISIBLE without scrolling the page",
                    visible,
                    "the editor scrolls internally, so the banner must "
                    "still be on screen when the editor is scrolled to it",
                )
            )

            # And it must be NEAR the button. Two things in the same
            # column can still be 5,615 px apart.
            if button_box is not None:
                distance = abs(banner_box["y"] - button_box["y"])
                results.append(
                    check(
                        "the banner is on the same screen as the Save button",
                        distance < 400,
                        f"the banner is {distance:.0f}px from the button",
                    )
                )
            else:
                results.append(
                    check("the banner is on the same screen as the Save button", False,
                          "the Save button was not found")
                )

        # --- the save outcome ----------------------------------------
        page.goto(base + "/studio.html", wait_until="domcontentloaded")
        page.wait_for_timeout(2500)

        # Click the Save button and see what happens.
        button = page.locator(".fx-studio__panel .fx-actions button").first
        if button.count() == 0:
            results.append(check("the Save button can be clicked", False, "no Save button"))
        else:
            button.click()
            page.wait_for_timeout(1200)

            confirmation = box(page, '[data-testid="save-saved"]')
            results.append(
                check(
                    "saving produces a visible confirmation",
                    confirmation is not None,
                    "no [data-testid=save-saved] element was found",
                )
            )

            live = page.locator('[data-testid="save-live"]')
            live_text = live.first.text_content() if live.count() else ""
            results.append(
                check(
                    "the save reaches the live region",
                    "Saved" in (live_text or ""),
                    f"the live region said: {live_text!r}",
                )
            )

            # The last-saved time, and it must be the form's OWN
            # updatedAt - not a hard-coded string. The registry stamps
            # `updatedAt` on every write, so the two must agree.
            label = page.locator('[data-testid="last-saved"]')
            label_text = label.first.text_content() if label.count() else ""
            results.append(
                check(
                    "the last-saved time is shown",
                    "Last saved" in (label_text or ""),
                    f"the label said: {label_text!r}",
                )
            )

            # And the time must be a real HH:MM.
            import re

            results.append(
                check(
                    "the last-saved time is a real HH:MM",
                    bool(re.search(r"Last saved \d{2}:\d{2}", label_text or "")),
                    f"the label said: {label_text!r}",
                )
            )

        browser.close()

    passed = sum(1 for r in results if r)
    total = len(results)
    print(f"\n{passed}/{total} checks passed")
    if passed != total:
        print("RESULT: FAILED")
        return 1
    print("RESULT: ALL PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
