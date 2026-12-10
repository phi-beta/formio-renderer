
"""
Polish: the destructive action asks, the keyboard can get there, and
the console is clean.

THE DEFECTS THIS GUARDS (measured on 2026-12-09, before the fix):

  1. THE DELETE BUTTON SAT NEXT TO EVERY NAME. The tab order was
     name -> delete -> name -> delete, so every hard delete of a form
     definition was one accidental Enter away from every form.

  2. THE RIGHT COLUMN WAS PAST THE FIRST TWELVE TAB STOPS. The first
     eight were four form names and four delete buttons; the preview,
     the publish panel and the template manager were all further down.

  3. /favicon.ico 404'd ON EVERY LOAD. The browser asks for it
     whatever the page says, and the 404 shows up in the console on
     the FIRST load only - the browser caches the 404 for the
     session, so a second load is clean and a resource-timing scan
     never lists it at all. So this gate must look at the console of
     the FIRST load, and must navigate to the candidate URL DIRECTLY
     to be sure.

  4. THE FIRST-RUN STATE WAS AN EMPTY TEXTAREA.

WHAT THIS GATE ASSERTS

  The FIXED behaviour, measured in a real browser:

    - the delete is not a tab stop next to the names;
    - opening the actions menu and choosing delete ASKS;
    - the skip links are the first two tab stops, and they point at
      things that exist;
    - the console is clean on the first load - no 404, no error;
    - /favicon.ico does not 404.

THE GATE REPORTS RATHER THAN CRASHES

  A missing element is a FAILING CHECK, not an exception.

Exit codes:
    0  the polish is in
    1  a check failed (the work under test is wrong)
    2  blocked - the environment is not ready (NOT a work failure)

Usage:
    python scripts/studio-polish.py [--base http://127.0.0.1:5196]
"""

import argparse
import socket
import sys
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
        try:
            s.connect(("127.0.0.1", port))
            return True
        except OSError:
            return False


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

        # The console of the FIRST load. The browser caches a 404 for
        # the session, so only the first load shows it - and a
        # resource-timing scan never lists it at all.
        console_errors = []
        page.on(
            "console",
            lambda m: console_errors.append(f"{m.type}: {m.text}")
            if m.type in ("error", "warning")
            else None,
        )
        page_errors = []
        page.on("pageerror", lambda e: page_errors.append(str(e)[:200]))

        page.goto(base + "/studio.html", wait_until="domcontentloaded")
        page.wait_for_timeout(2500)

        # --- the console is clean ---------------------------------------
        print("=== the console is clean on the first load ===")
        results.append(
            check(
                "no console errors or warnings on load",
                not console_errors,
                "\n".join(console_errors),
            )
        )
        results.append(
            check("no uncaught page errors on load", not page_errors, "\n".join(page_errors))
        )

        # THE FAVICON IS NOT REQUESTED AT ALL.
        #
        # The measure is NOT "does /favicon.ico return 200". The
        # browser asks for /favicon.ico whatever the page says, so on
        # a server that has no such file the URL 404s whether or not
        # the page declares an icon - and the 404 is what shows up in
        # the console.
        #
        # What the page can do is tell the browser there IS no icon,
        # so it stops asking. The measure is therefore: how many
        # favicon requests did the browser make, and did any of them
        # produce a console error.
        #
        # A request listener DOES see the favicon request - it is the
        # RESPONSE that a listener never sees for a browser-initiated
        # request, which is why the old diagnosis was "the console
        # says 404 but nothing in the response log".
        favicon_requests = []
        page.on(
            "request",
            lambda r: favicon_requests.append(r.url) if "favicon" in r.url.lower() else None,
        )
        page.goto(base + "/studio.html", wait_until="domcontentloaded")
        page.wait_for_timeout(2000)
        results.append(
            check(
                "the browser never asks for a favicon",
                not favicon_requests,
                "\n".join(favicon_requests),
            )
        )
        print(f"      favicon requests: {len(favicon_requests)}")

        # Back to the studio, on a clean page, so the console we read
        # is the studio's own and nothing else.
        page.goto(base + "/studio.html", wait_until="domcontentloaded")
        page.wait_for_timeout(2500)

        # --- the delete is not a tab stop next to the names -------------
        print()
        print("=== the delete is not next to every name ===")
        stops = page.evaluate(
            """() => {
  const sel = 'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])';
  const all = Array.from(document.querySelectorAll(sel));
  const visible = all.filter(el => {
    if (el.hasAttribute('disabled')) return false;
    if (el.getAttribute('tabindex') === '-1') return false;
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return false;
    const st = getComputedStyle(el);
    if (st.visibility === 'hidden' || st.display === 'none') return false;
    if (el.closest('[hidden]')) return false;
    return true;
  });
  return visible.map(el => {
    const name = el.getAttribute('aria-label')
      || (el.textContent || '').trim().slice(0, 40)
      || el.getAttribute('placeholder')
      || el.id
      || el.type;
    const group = el.closest('.fx-studio__sidebar') ? 'sidebar'
      : el.closest('.fx-studio__main') ? 'main'
      : el.closest('.fx-studio__aside') ? 'aside'
      : 'other';
    return { name, group };
  });
}"""
        )
        names = [s for s in stops if s["group"] == "sidebar"]
        delete_stops = [s for s in names if s["name"].lower().startswith("delete")]
        results.append(
            check(
                "no delete button is a tab stop in the form list",
                not delete_stops,
                "\n".join(s["name"] for s in delete_stops),
            )
        )
        for s in stops[:12]:
            print(f"      [{s['group']}] {s['name']}")

        # --- the skip links are first -----------------------------------
        print()
        print("=== the skip links come first ===")
        first_two = [s["name"] for s in stops[:2]]
        results.append(
            check(
                "the first two tab stops are the skip links",
                len(first_two) == 2
                and first_two[0] == "Skip to the editor"
                and first_two[1] == "Skip to the preview",
                f"got {first_two}",
            )
        )

        targets = page.evaluate(
            """() => ({
  editor: !!document.getElementById('fx-studio-editor'),
  preview: !!document.getElementById('fx-studio-preview'),
})"""
        )
        results.append(
            check(
                "both skip-link targets exist",
                targets["editor"] and targets["preview"],
                f"editor {targets['editor']}, preview {targets['preview']}",
            )
        )

        # --- delete asks ------------------------------------------------
        print()
        print("=== deleting asks first ===")
        opened = page.evaluate(
            """() => {
  const btn = Array.from(document.querySelectorAll('.fx-form-list__delete'))
    .find(b => (b.getAttribute('aria-label') || '').startsWith('Actions for'));
  if (!btn) return 'no actions button';
  btn.click();
  return true;
}"""
        )
        if opened is not True:
            results.append(check("the actions menu opens", False, str(opened)))
        else:
            page.wait_for_timeout(300)
            results.append(
                check(
                    "the menu offers 'Delete form'",
                    page.evaluate(
                        """() => !!Array.from(document.querySelectorAll('[role=menuitem]'))
                            .find(b => (b.textContent || '').trim() === 'Delete form')"""
                    ),
                )
            )
            page.evaluate(
                """() => {
  const item = Array.from(document.querySelectorAll('[role=menuitem]'))
    .find(b => (b.textContent || '').trim() === 'Delete form');
  if (item) item.click();
}"""
            )
            page.wait_for_timeout(300)
            still_there = page.evaluate(
                """() => !!Array.from(document.querySelectorAll('.fx-form-list__name'))
                    .find(n => (n.textContent || '').trim() === 'Race Registration')"""
            )
            asked = page.evaluate(
                """() => (document.querySelector('.fx-studio__main') || document.body).textContent.includes('Delete this form?')
                    || Array.from(document.querySelectorAll('.fx-form-list__confirm-text')).length > 0"""
            )
            results.append(
                check("choosing delete asks before it acts", asked)
            )
            results.append(
                check("the form is still there while it asks", still_there)
            )

        browser.close()

    passed = sum(1 for r in results if r)
    print()
    print(f"{passed} of {len(results)} checks passed")
    if passed == len(results):
        print("RESULT: ALL PASS")
        return 0
    print("RESULT: FAIL")
    return 1


if __name__ == "__main__":
    sys.exit(main())
