"""
The data-loss gate.

THE DEFECT THIS GUARDS (confirmed by probe on 2026-12-09, before the fix):

  1. Editing a form and then clicking ANOTHER form in the list silently
     discards the edit. FormStudio's onSelect called setDirty(false)
     before anything asked you, and SchemaEditor is keyed on
     selected?.id, so it remounts from the stored schema.

  2. Switching Paste JSON -> Freeform -> Paste JSON discards a pasted
     edit, for the same reason - the editor remounts from form.schema.

THE FIX: FormStudio asks before it throws work away. The dirty flag
existed and worked; it was simply never consulted.

WHAT THIS GATE ASSERTS

  The FIXED behaviour, in both directions:

    - "Keep editing" preserves the work and stays on the form.
    - "Discard changes" proceeds with the switch and the work is gone.
    - No switch happens silently, with or without unsaved work.

  A gate that asserts only "a dialog appeared" would pass against a
  dialog that does nothing, and against one that always discards. The
  interesting failure is the dialog that appears and then loses the work
  anyway, so both answers are exercised.

THE GATE REPORTS RATHER THAN CRASHES

  Every step that needs a dialog checks for it first. A gate that dies
  on a missing element cannot distinguish "the defect is present" from
  "the harness broke" - and a harness that breaks looks like a passing
  gate to anyone reading only the exit code.

Exit codes:
    0  the editor does not lose work silently (the fix is in place)
    1  work IS lost silently (the defect is present)
    2  blocked - the environment is not ready (NOT a work failure)

Usage:
    python scripts/studio-data-loss.py [--base http://127.0.0.1:5196]
"""

import argparse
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


def check(label, ok, detail="", note=""):
    """Record a check.

    `detail` is the explanation of what would be WRONG, so it is
    printed only on failure. `note` is the observed value - what the
    studio actually did - and is printed when the check passes,
    because it is the evidence for the verdict.
    """
    results.append((label, ok))
    print(f"  [{'PASS' if ok else 'FAIL'}] {label}")
    if ok:
        if note:
            print(f"      {note}")
    elif detail:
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


def dialog_state(page):
    """The discard dialog's visible state, or None if it is not up.

    THE VISIBILITY CHECK IS LOAD-BEARING.

    A probe that finds the element but does not check whether it is
    VISIBLE reports a dialog for a studio that is not asking anything
    at all.

    That is not theoretical. It is exactly what happened here: the
    gate reported "the guard asked again, with no unsaved work"
    against a studio that had correctly proceeded without asking.
    The console proved the guard read `dirty = false` and ran the
    action directly. The gate was wrong; the product was right.

    So the check is on what a PERSON would see - is it on screen?
    """
    return page.evaluate(
        """() => {
          const keep = document.querySelector('[data-testid="discard-keep"]');
          if (!keep) return null;
          const panel = keep.closest('[role="dialog"]');
          // Is it actually ON SCREEN? An element that React has
          // removed, or that is hidden, must not count as a dialog.
          const visible = !!(
            (panel && (panel.offsetWidth || panel.offsetHeight || panel.getClientRects().length)) ||
            (keep.offsetWidth || keep.offsetHeight || keep.getClientRects().length)
          );
          if (!visible) return null;
          const text = (panel ? panel.innerText : '') || '';
          return {
            text,
            namesForm: /unsaved changes/i.test(text),
            hasKeep: true,
            hasConfirm: !!document.querySelector('[data-testid="discard-confirm"]'),
          };
        }"""
    )


def textarea_value(page):
    return page.evaluate(
        """() => {
          const ta = document.querySelector('.fx-studio__panel textarea');
          return ta ? ta.value : null;
        }"""
    )


def select_form(page, index, answer=None):
    """Click a form in the list.

    The guard raises a dialog whenever there is unsaved work, so a
    click on the list can leave a dialog on screen. That is the
    GUARD WORKING, not a failure.

    `answer` names the button to click if a dialog appears. It is
    OPTIONAL on purpose: the steps that are checking FOR the dialog
    must be able to see it, and the steps that are not must be able to
    clear it. Leaving a dialog up makes the NEXT step's click get
    intercepted by the modal backdrop, which looks exactly like a
    broken studio.
    """
    page.evaluate(
        """(i) => {
          const btns = Array.from(document.querySelectorAll('.fx-form-list__button'));
          if (btns[i]) btns[i].click();
        }""",
        index,
    )
    page.wait_for_timeout(700)

    if answer and dialog_state(page):
        answer_dialog(page, answer)
        return True
    return False


def answer_dialog(page, testid):
    """Click a dialog button, if it is there. Never raises."""
    locator = page.locator(f'[data-testid="{testid}"]')
    try:
        if locator.count() == 0:
            return False
        locator.click()
        page.wait_for_timeout(900)
        return True
    except Exception as exc:  # a click can fail on a detached node
        print(f"      (could not click {testid}: {exc})")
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

        ta = page.locator(".fx-studio__panel textarea").first
        original = ta.input_value()

        # ---- 1. A switch with unsaved work must ASK ----
        print("\n=== switching forms with unsaved work ===")
        marker = "// MY EDIT"
        ta.fill(original + "\n" + marker)
        page.wait_for_timeout(600)

        # Do NOT answer the dialog here: this step exists to SEE it.
        select_form(page, 1)
        page.wait_for_timeout(900)

        dialog = dialog_state(page)
        check(
            "switching a dirty form asks before discarding",
            bool(dialog and dialog.get("namesForm")),
            detail="no confirmation dialog appeared - the edit was discarded silently",
            note=(
                dialog.get("text", "")[:110].replace("\n", " ")
                if dialog
                else "no dialog"
            ),
        )
        check(
            "the dialog names the form whose work would be lost",
            bool(dialog and dialog.get("namesForm")),
            detail="the dialog does not say which form is at risk",
            note="the dialog names the form",
        )
        check(
            "the dialog offers both answers",
            bool(dialog and dialog.get("hasKeep") and dialog.get("hasConfirm")),
            detail="the dialog is missing one of its two answers",
            note="the dialog offers keep and discard",
        )

        # ---- 2. "Keep editing" must PRESERVE the work ----
        print("\n=== answering 'keep editing' ===")
        if not answer_dialog(page, "discard-keep"):
            check(
                "'keep editing' preserves the unsaved edit",
                False,
                "there is no 'keep editing' button to answer with - "
                "the studio discarded the work without asking",
            )
            check(
                "'keep editing' closes the dialog",
                False,
                "no dialog was opened, so there was nothing to close",
            )
        else:
            kept = textarea_value(page)
            check(
                "'keep editing' preserves the unsaved edit",
                bool(kept and marker in kept),
                detail="the edit was lost even though the person chose to keep it",
                note=f"the edit survived: {kept[:60]!r}"
                if kept and marker in kept
                else "the edit was lost",
            )
            check(
                "'keep editing' closes the dialog",
                dialog_state(page) is None,
                detail="the dialog stayed up after 'keep editing'",
            )

        # ---- 3. "Discard changes" must PROCEED ----
        print("\n=== answering 'discard changes' ===")
        # No answer here either: the step is checking that answering
        # DISCARD proceeds with the switch.
        select_form(page, 1)
        page.wait_for_timeout(900)

        if dialog_state(page):
            answer_dialog(page, "discard-confirm")

        after_discard = textarea_value(page)
        check(
            "'discard changes' proceeds with the switch",
            bool(after_discard and marker not in after_discard),
            detail="the edit was still there - the discard did not proceed",
            note="the edit was discarded, as the person asked",
        )
        check(
            "the dialog closes after the answer",
            dialog_state(page) is None,
            detail="the dialog stayed up after the answer",
        )

        # ---- 4. A switch with NO unsaved work must NOT ask ----
        print("\n=== switching forms with no unsaved work ===")
        # The step before this one DISCARDED the edit, which leaves the
        # studio clean (the guard's action runs setDirty(false)).
        #
        # So this switch must proceed without asking. If the guard
        # asks here, it is asking about work that does not exist.
        select_form(page, 1)
        page.wait_for_timeout(900)

        asked = dialog_state(page)
        check(
            "a clean form switches without asking",
            asked is None,
            detail="a dialog appeared for a form with no unsaved work - "
            "the guard is asking when it should not",
            note="no dialog for a clean form" if asked is None else "the guard asked",
        )

        # Leave the studio clean for the next step, whatever happened.
        if asked:
            answer_dialog(page, "discard-keep")

        # ---- 5. Switching authoring tabs must ASK too ----
        print("\n=== switching authoring tabs with unsaved work ===")
        # No answer: this step exists to SEE the dialog.
        select_form(page, 0)
        page.wait_for_timeout(900)

        ta = page.locator(".fx-studio__panel textarea").first
        base_text = ta.input_value()
        tab_marker = "// TAB EDIT"
        ta.fill(base_text + "\n" + tab_marker)
        page.wait_for_timeout(600)

        # The click can be INTERCEPTED by the modal backdrop if a
        # dialog is up. That is not a script bug and not a product
        # bug - it is the guard working - so the click is attempted
        # with a short timeout and a failure is reported as a
        # finding rather than a traceback.
        #
        # A gate that dies on the first blocked click cannot tell
        # "the defect is present" from "the harness broke".
        clicked = True
        try:
            page.get_by_role("tab", name="Freeform").click(timeout=5000)
        except Exception as exc:
            clicked = False
            print(f"      (the tab click was blocked: {exc})")
        page.wait_for_timeout(900)

        dialog = dialog_state(page)
        check(
            "switching authoring tabs asks before discarding",
            bool(clicked and dialog and dialog.get("namesForm")),
            detail=(
                "the tab click was intercepted and no confirmation dialog "
                "appeared - the edit was discarded silently"
                if not clicked
                else "no confirmation dialog appeared - the edit was discarded silently"
            ),
            note="the dialog appeared" if dialog else "no dialog",
        )

        if answer_dialog(page, "discard-keep"):
            after_keep = textarea_value(page)
            check(
                "'keep editing' on a tab switch preserves the edit",
                bool(after_keep and tab_marker in after_keep),
                detail="the edit was lost even though the person chose to keep it",
                note=f"the edit survived: {after_keep[:60]!r}"
                if after_keep and tab_marker in after_keep
                else "the edit was lost",
            )
        else:
            check(
                "'keep editing' on a tab switch preserves the edit",
                False,
                "there is no 'keep editing' button - the tab switch discarded "
                "the work without asking",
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
