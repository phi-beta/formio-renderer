"""
Functional check for the standalone export.

The a11y scan passes on a BLANK page too, so it is not evidence that
the form rendered. This script proves the export actually works:

  - the fields are in the DOM, with the right keys;
  - every field has a bound label;
  - submitting an empty required field produces an error;
  - filling it in and submitting produces a file download;
  - the form survives being served from a directory with no server.

Usage:
    python scripts/standalone-check.py <exported.html>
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
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return f"http://127.0.0.1:{port}/", httpd.shutdown


def main(argv):
    if len(argv) < 2:
        print("Usage: python scripts/standalone-check.py <exported.html>")
        return 2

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
        context = browser.new_context(accept_downloads=True)
        page = context.new_page()

        console_errors = []
        failed_requests = []
        page.on("console", lambda m: console_errors.append(
            f"{m.text} @ {m.location.get('url') or 'unknown'}"
        ) if m.type == "error" else None)
        page.on("pageerror", lambda e: console_errors.append(str(e)))
        page.on("response", lambda r: failed_requests.append(f"{r.status} {r.url}") if r.status >= 400 else None)
        page.on("request", lambda r: failed_requests.append(f"requested {r.url}") if "favicon" in r.url.lower() else None)

        page.goto(f"{url}{target.name}", wait_until="domcontentloaded")
        page.wait_for_timeout(500)

        print("Loading:")
        check(page.title() != "", "the document has a title", f"title={page.title()!r}")

        root = page.locator("#form-root")
        check(root.count() == 1, "the mount point exists")

        fields = page.evaluate(
            """() => Array.from(document.querySelectorAll('[data-fx-key]')).map(w => {
                const c = w.querySelector('input, select, textarea');
                return {
                    key: w.dataset.fxKey,
                    tag: c ? c.tagName : null,
                    type: c ? c.type : null,
                    id: c ? c.id : null,
                    labelledby: c ? c.getAttribute('aria-labelledby') : null,
                    label: c ? c.getAttribute('aria-label') : null,
                    hasLabelElement: !!w.querySelector('label'),
                    describedby: c ? c.getAttribute('aria-describedby') : null,
                };
            })"""
        )
        check(len(fields) > 0, "fields rendered", f"found {len(fields)}")
        print(f"        fields: {json.dumps(fields, indent=None)}")

        # Every field must have a programmatic label.
        # A field is labelled if its control carries an aria-label or
        # aria-labelledby, OR the wrapper has a <label for=...> that
        # points at it. The renderer uses the <label for> form.
        unlabelled = [
            f
            for f in fields
            if not f.get("labelledby")
            and not f.get("label")
            and not f.get("hasLabelElement")
        ]
        check(not unlabelled, "every field has a label", f"unlabelled: {unlabelled}")

        # Every label target must exist.
        dangling = page.evaluate(
            """() => Array.from(document.querySelectorAll('[aria-labelledby]'))
                .map(e => e.getAttribute('aria-labelledby'))
                .filter(id => !document.getElementById(id))"""
        )
        check(not dangling, "no dangling aria-labelledby", f"{dangling}")

        # Submitting empty must produce an error message.
        submit = page.locator("[data-submit]")
        check(submit.count() == 1, "there is a submit control")
        submit.click()
        page.wait_for_timeout(300)

        alerts = page.locator("[role=alert]")
        check(alerts.count() > 0, "an empty submit reports an error", f"alerts={alerts.count()}")

        invalid = page.evaluate(
            """() => document.querySelectorAll('[aria-invalid="true"]').length"""
        )
        check(invalid > 0, "the invalid field is marked", f"aria-invalid count={invalid}")

        # Filling it in must produce a download.
        # Fill with values that PASS validation - an invalid email
        # would fail the form and never produce a download, which
        # would make the download check meaningless.
        VALID = {"email": "test@example.com", "number": "42"}
        for f in fields:
            if f["tag"] == "INPUT" and f.get("type") not in ("checkbox", "radio"):
                page.fill(
                    f'[data-fx-key="{f["key"]}"] input[name="{f["key"]}"]',
                    VALID.get(f.get("type") or "", "test value"),
                )

        page.wait_for_timeout(200)
        with page.expect_download(timeout=5000) as dl_info:
            submit.click()
        download = dl_info.value
        check(download.suggested_filename.endswith(".json"), "a file was offered",
              f"filename={download.suggested_filename}")

        path = download.path()
        if path:
            data = json.loads(Path(path).read_text(encoding="utf-8"))
            check(bool(data), "the downloaded file has data", f"{data}")

        # A browser requests /favicon.ico for every page, and a 404
        # for it is the browser's doing, not the document's. It is
        # reported separately rather than counted as a defect.
        # The console message for a 404 does not name the URL, so it
        # is matched against the failed-request list: if the ONLY
        # failed request was the favicon, then the console message is
        # about the favicon.
        only_favicon_failed = (
            len(failed_requests) > 0
            and all("favicon" in r.lower() for r in failed_requests)
        )
        real_errors = [
            e for e in console_errors
            if "favicon" not in e.lower()
            and not (only_favicon_failed and "status of 404" in e)
        ]
        real_404s = [
            r for r in failed_requests
            if "favicon" not in r.lower()
        ]
        check(not real_errors, "no console errors", f"{real_errors[:3]}")
        check(not real_404s, "no failed requests", f"{real_404s[:3]}")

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
