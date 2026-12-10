"""
The studio UX goal's gate.

A hermes goal's gate is a deterministic shell command that must pass
before the goal can be done. This is that command's entry point.

Two rules shaped it:

1. THE GATE MUST NOT FAIL FOR AN ENVIRONMENTAL REASON. The a11y gate
   needs the dev server on 5196; the studio's browser gates need it too.
   A gate that fails because a server was not started is a gate that
   gets disabled - so this script STARTS what it needs and waits for it.

   A server this script started is deliberately LEFT RUNNING when it
   finishes. The browser gates need it, and a goal runs several gates
   in sequence: stopping it between them would make each gate restart
   it, and the last one would leave the operator with a server nobody
   asked for. The dev server is the operator's to stop with stop.bat.

2. EVERY CHECK MUST FAIL FOR THE RIGHT REASON. The suite is the
   load-bearing check; the a11y gate is the studio's own invariant; the
   typecheck catches what vitest does not. If the dev server cannot
   start, that is reported as a BLOCKER with its own exit code, not as
   a failed accessibility scan - so a broken environment is never
   mistaken for broken work.

Usage:
    python scripts/studio-ux-gate.py [--skip-browser]

Exit codes:
    0  every check passed
    1  a check failed (the work under test is wrong)
    2  a blocker (the environment is not ready - NOT a work failure)
"""

import argparse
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

# The exit code for a blocker, so a broken environment is never read as
# broken work.
EXIT_BLOCKED = 2


class Blocker(Exception):
    """The environment is not ready. This is not a work failure."""


def _port_open(port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.4)
        return s.connect_ex(("127.0.0.1", port)) == 0


def _http_ok(url: str, timeout: float = 2.0) -> bool:
    try:
        with urllib.request.urlopen(url, timeout=timeout) as r:
            # Any answer means the server is up and answering. A 401 is
            # a REFUSAL, not an absence - treating it as "not up" is
            # the classic readiness-probe mistake.
            return r.status < 500
    except urllib.error.HTTPError:
        return True
    except Exception:
        return False


def _run(cmd, timeout=900):
    print(f"  $ {cmd}", flush=True)
    r = subprocess.run(
        cmd, cwd=str(ROOT), shell=True, capture_output=True, text=True, timeout=timeout
    )
    return r.returncode, (r.stdout or "") + (r.stderr or "")


class DevServer:
    """The dev server, started if it is not already up."""

    def __init__(self):
        self.proc = None
        self.started = False

    def __enter__(self):
        if _port_open(PORT) and _http_ok(f"{BASE}/studio.html"):
            print("  the dev server is already up")
            return self
        print(f"  starting the dev server on {PORT}", flush=True)
        # A detached process, so the server outlives this script and the
        # goal can keep using it. stdout goes to a file so a pipe is
        # never left half-read.
        log = Path("E:/TEMP/studio-ux-gate-server.log")
        log.parent.mkdir(parents=True, exist_ok=True)
        self.proc = subprocess.Popen(
            ["cmd.exe", "/c", "start.bat", "/background"],
            cwd=str(ROOT),
            stdout=open(log, "wb"),
            stderr=subprocess.STDOUT,
            creationflags=subprocess.CREATE_NEW_PROCESS_GROUP,
        )
        self.started = True
        deadline = time.time() + 120
        while time.time() < deadline:
            if _port_open(PORT) and _http_ok(f"{BASE}/studio.html"):
                print("  the dev server is up")
                return self
            time.sleep(1.0)
        raise Blocker(
            f"the dev server did not come up on {PORT} within 120s "
            f"(log: {log})"
        )

    def __exit__(self, *exc):
        # The server is deliberately LEFT RUNNING: the goal's browser
        # gates need it, and the dev server is the operator's to stop
        # with stop.bat. Stopping it here would break the next gate.
        if self.started:
            print("  leaving the dev server running (stop.bat stops it)")
        return False


def check(name, ok, detail=""):
    print(f"  [{'PASS' if ok else 'FAIL'}] {name}")
    if not ok and detail:
        for line in detail.strip().splitlines()[-25:]:
            print(f"      {line}")
    return ok


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--skip-browser",
        action="store_true",
        help="skip the browser gates (they need Chromium and a dev server)",
    )
    args = parser.parse_args()

    results = []

    # 1. The typecheck.
    print("\n[1/3] typecheck")
    rc, out = _run("npm run typecheck")
    results.append(check("the typecheck is clean", rc == 0, out))

    # 2. The test suite - the load-bearing check.
    print("\n[2/3] the test suite")
    rc, out = _run("npm run test")
    results.append(check("the test suite passes", rc == 0, out))

    # 3. The studio's own accessibility invariant, across four surfaces.
    print("\n[3/3] the studio's accessibility gate")
    try:
        with DevServer():
            rc, out = _run("npm run a11y:live")
            results.append(
                check(
                    "the a11y gate reports no violations and nothing incomplete",
                    rc == 0,
                    out,
                )
            )
            if not args.skip_browser:
                # The browser gates, once the server is confirmed up.
                gates = [
                    ("scripts/studio-data-loss.py", "the data-loss gate"),
                    ("scripts/studio-save-state.py", "the save-state gate"),
                    ("scripts/studio-column-shape.py", "the column-shape gate"),
                    ("scripts/studio-catalogue-findable.py", "the catalogue-findable gate"),
                    ("scripts/studio-editor-says-what-it-is.py", "the editor-says-what-it-is gate"),
                    ("scripts/studio-service-settings.py", "the service-settings gate"),
                    ("scripts/studio-polish.py", "the polish gate"),
                    ("scripts/studio-page-layout.py", "the page-layout gate"),
                    ("scripts/studio-appearance.py", "the appearance gate"),
                    ("scripts/studio-centre-column.py", "the centre-column gate"),
                    ("scripts/studio-catalogue-contrast.py", "the catalogue-contrast gate"),
                    ("scripts/studio-layout-preview.py", "the layout-preview gate"),
                    ("scripts/studio-new-form.py", "the new-form gate"),
                    ("scripts/studio-standalone-export.py", "the stand-alone-export gate"),
                ]
                for rel, label in gates:
                    p = ROOT / rel
                    if not p.exists():
                        print(f"  [{'SKIP'}] {label} - {rel} does not exist yet")
                        continue
                    rc2, out2 = _run(f'python "{p}"')
                    results.append(check(label, rc2 == 0, out2))
    except Blocker as exc:
        print(f"\n  [BLOCKED] {exc}")
        print("  This is an ENVIRONMENT problem, not a work failure.")
        return EXIT_BLOCKED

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
