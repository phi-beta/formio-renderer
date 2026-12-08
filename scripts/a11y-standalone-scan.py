"""
Accessibility gate for the standalone export.

The standalone form is the surface with the FEWEST dependencies - no
React, no design system, no server - so it is the surface most likely
to lose an accessibility guarantee that the React renderer has. This
gate scans the exported file directly.

Two modes, following the a11y-axe-core-scan-pattern skill:

  - broad:      every violation with impact serious or critical
  - contrast:   every colour-contrast issue, at any impact

Usage:
    python scripts/a11y-standalone-scan.py <exported.html> [...]
"""

import json
import sys
import functools
import http.server
import socketserver
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright
from axe_core_python.sync_playwright import Axe

CHROMIUM = Path(
    r"C:\Users\phili\AppData\Local\ms-playwright\chromium-1243\chrome-win64\chrome.exe"
)

BROAD = "broad"
CONTRAST = "contrast"


class _QuietHandler(http.server.SimpleHTTPRequestHandler):
    """A file server that does not log every request."""

    def log_message(self, *args):
        pass


def _serve(directory):
    """Serves a directory on a free port and returns (url, shutdown)."""
    handler = functools.partial(_QuietHandler, directory=str(directory))
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    return f"http://127.0.0.1:{port}/", httpd.shutdown


def scan(page, mode):
    """Runs axe-core on the page in the given mode."""
    axe = Axe()
    if mode == CONTRAST:
        options = {"runOnly": {"type": "rule", "values": ["color-contrast"]}}
        result = axe.run(page, options=options)
        return result.get("violations", [])
    result = axe.run(page)
    return [
        v
        for v in result.get("violations", [])
        if v.get("impact") in ("serious", "critical")
    ]


def main(argv):
    if len(argv) < 2:
        print("Usage: python scripts/a11y-standalone-scan.py <exported.html> [...]")
        return 2

    targets = [Path(a).resolve() for a in argv[1:]]
    missing = [str(t) for t in targets if not t.exists()]
    if missing:
        print(f"ERROR: these files do not exist: {missing}")
        return 2

    failures = 0
    checks = 0

    # The exports are served over HTTP rather than opened as file://
    # URLs. A file:// navigation is blocked in some Chromium builds, and
    # serving them is how a user would actually consume an export.
    roots = {t.parent for t in targets}
    servers = []
    for root in roots:
        url, shutdown = _serve(root)
        servers.append((root, url, shutdown))

    def url_for(target):
        for root, url, _ in servers:
            if target.parent == root:
                return f"{url}{target.name}"
        raise RuntimeError(f"No server for {target}")

    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=str(CHROMIUM))
        context = browser.new_context()
        page = context.new_page()

        for target in targets:
            url = url_for(target)
            for mode in (BROAD, CONTRAST):
                page.goto(url, wait_until="domcontentloaded")
                page.wait_for_timeout(400)
                violations = scan(page, mode)
                checks += 1
                if violations:
                    failures += 1
                    print(f"FAIL [{mode}] {target.name}")
                    for v in violations:
                        nodes = v.get("nodes", [])
                        print(f"  - {v.get('id')}: {v.get('help')}")
                        print(f"    impact={v.get('impact')} nodes={len(nodes)}")
                        for node in nodes[:3]:
                            print(f"    target: {node.get('target')}")
                            print(f"    {node.get('failureSummary', '').splitlines()[0] if node.get('failureSummary') else ''}")
                else:
                    print(f"PASS [{mode}] {target.name}")

        browser.close()

    for _, _, shutdown in servers:
        shutdown()

    print()
    print(f"{checks - failures}/{checks} scans clean")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
