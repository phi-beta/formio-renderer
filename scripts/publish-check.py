"""
Functional check for the published document.

The published document is STATIC - it carries no runtime, so it
cannot validate live or submit itself. What it must do is:

  - render the form's fields, with bound labels;
  - show the errors from a server-side round trip;
  - carry the theme's CSS variables;
  - stay accessible (the a11y gate covers the axe-core scan).

This script checks the first three. The a11y scan is a separate
script because it is a different kind of evidence.
"""

import json
import sys
import functools
import http.server
import socketserver
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

CHROMIUM = Path(
    r"C:\Users\phili\AppData\Local\ms-playwright\chromium-1243\chrome-win64\chrome.exe"
)


class _QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def _serve(directory):
    handler = functools.partial(_QuietHandler, directory=str(directory))
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    return f"http://127.0.0.1:{port}/", httpd.shutdown


def main(argv):
    if len(argv) < 2:
        print(
            "Usage: python scripts/publish-check.py <published.html> [--round-trip]"
        )
        return 2

    # A round trip is a document the server re-rendered AFTER receiving
    # a submission. It carries the errors; a freshly served document
    # does not.
    round_trip = "--round-trip" in argv

    target = Path(argv[1]).resolve()
    if not target.exists():
        print(f"ERROR: {target} does not exist")
        return 2

    url, shutdown = _serve(target.parent)
    failures = []
    checks = 0

    def check(ok, name, detail=""):
        nonlocal checks
        checks += 1
        if ok:
            print(f"  PASS  {name}")
        else:
            failures.append(name)
            print(f"  FAIL  {name} {detail}")

    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=str(CHROMIUM))
        page = browser.new_page()

        console_errors = []
        page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: console_errors.append(str(e)))

        page.goto(f"{url}{target.name}", wait_until="domcontentloaded")
        page.wait_for_timeout(400)

        print("Rendering:")
        check(page.title() != "", "the document has a title", f"title={page.title()!r}")

        fields = page.evaluate(
            """() => Array.from(document.querySelectorAll('[data-fx-key]')).map(w => {
                const c = w.querySelector('input, select, textarea');
                return {
                    key: w.dataset.fxKey,
                    tag: c ? c.tagName : null,
                    id: c ? c.id : null,
                    hasLabelElement: !!w.querySelector('label'),
                };
            })"""
        )
        check(len(fields) > 0, "fields rendered", f"found {len(fields)}")

        unlabelled = [f for f in fields if not f["hasLabelElement"]]
        check(not unlabelled, "every field has a label", f"unlabelled: {unlabelled}")

        # Every control must be the target of a label's `for`.
        dangling = page.evaluate(
            """() => Array.from(document.querySelectorAll('input, select, textarea'))
                .map(c => c.id)
                .filter(id => id && !document.querySelector(`label[for="${id}"]`))"""
        )
        check(not dangling, "every control is labelled by its id", f"dangling: {dangling}")

        # A published document has ONE of two shapes.
        #
        # A VIEW - no action. The fields are there and there is nowhere
        # to send them, so there is no form and no submit button.
        #
        # A POSTABLE form - an action. It is an ordinary HTML form, so
        # it has a submit button, and the browser's own validation runs.
        has_form = page.locator("form").count() == 1
        has_submit = page.locator("[data-submit]").count() == 1

        if has_form:
            check(has_submit, "the postable document has a submit button")
            method = page.evaluate("() => document.querySelector('form').getAttribute('method')")
            action = page.evaluate("() => document.querySelector('form').getAttribute('action')")
            check(method == "post", "the form posts", f"method={method}")
            check(bool(action), "the form has an action", f"action={action}")
        else:
            check(
                not has_submit,
                "the view has no submit button - there is nowhere to send it",
            )

        # The theme's variables must be present.
        vars_present = page.evaluate(
            """() => {
                const s = getComputedStyle(document.documentElement);
                return {
                    background: s.getPropertyValue('--fx-background').trim(),
                    text: s.getPropertyValue('--fx-text').trim(),
                    accent: s.getPropertyValue('--fx-accent').trim(),
                };
            }"""
        )
        check(
            all(vars_present.values()),
            "the theme's CSS variables are applied",
            f"vars: {vars_present}",
        )

        # The errors from the server-side round trip must be visible -
        # but only on a round trip. A document served for the first time
        # greets the visitor with its fields, not with complaints about
        # them.
        alerts = page.locator("[role=alert]")
        invalid = page.evaluate(
            """() => document.querySelectorAll('[aria-invalid="true"]').length"""
        )
        if round_trip:
            check(alerts.count() > 0, "the server's errors are shown", f"alerts={alerts.count()}")
            check(invalid > 0, "the invalid field is marked", f"aria-invalid count={invalid}")
        else:
            check(
                alerts.count() == 0,
                "a freshly served document shows no errors",
                f"alerts={alerts.count()}",
            )

        check(not console_errors, "no console errors", f"{console_errors[:3]}")

        browser.close()

    shutdown()

    print()
    print(f"{checks - len(failures)}/{checks} checks pass")
    if failures:
        print("FAILED: " + ", ".join(failures))
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
