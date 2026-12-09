"""
Accessibility gate for the PUBLISHED document.

The published document is the surface a person actually meets: a link
someone sent them. It is static - no React, no runtime, no JavaScript
- and it is the surface most likely to lose an accessibility guarantee
that the React renderer has, because the theme's CSS variables have to
survive the trip through the publisher's own stylesheet.

The standalone export and the live surfaces have their own gates.
This one covers the document the service SERVES, because it is a
different artefact: the export carries the runtime, the published
document carries the server-rendered markup and the publisher's
stylesheet.

Two modes, following the a11y-axe-core-scan-pattern skill:

  - broad:      every violation with impact serious or critical
  - contrast:   every colour-contrast issue, at any impact

The document is fetched from the SERVICE, not from disk, because
serving it is how a person reaches it - and the service's own routing
is part of the surface.

Usage:
    python scripts/a11y-published-scan.py [--base http://127.0.0.1:8080]
                                            [--form examples/race-registration.form.json]
"""

import argparse
import json
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright
from axe_core_python.sync_playwright import Axe

CHROMIUM = Path(
    r"C:\Users\phili\AppData\Local\ms-playwright\chromium-1243\chrome-win64\chrome.exe"
)

REPO = Path(__file__).resolve().parent.parent

BROAD = "broad"
CONTRAST = "contrast"


def scan(page, mode):
    """
    Runs axe-core on the page in the given mode.

    Two things axe does that a naive scan misses, and both matter:

    1. A violation it is CERTAIN about goes in `violations`. A
       violation it could not decide goes in `incomplete` - and
       `incomplete` is where a 1:1 contrast lands, because axe could
       not determine the background. A gate that reads only
       `violations` therefore passes a page whose text is the same
       colour as its background.

    2. The broad mode filters to serious and critical. A `moderate`
       violation - a heading level that skips - is a real defect, so
       the broad mode keeps it too.
    """
    axe = Axe()
    if mode == CONTRAST:
        options = {"runOnly": {"type": "rule", "values": ["color-contrast"]}}
        result = axe.run(page, options=options)
        violations = list(result.get("violations", []))
        # A contrast ratio of 1:1 is a certain failure - axe could not
        # determine the background colour, but it knows the text and
        # the background are the same colour.
        for entry in result.get("incomplete", []):
            if entry.get("id") != "color-contrast":
                continue
            for node in entry.get("nodes", []):
                summary = node.get("failureSummary") or ""
                if "1:1 contrast ratio" in summary:
                    violations.append(
                        {
                            "id": "color-contrast",
                            "help": "Element has a 1:1 contrast ratio with the background",
                            "impact": "serious",
                            "nodes": [node],
                        }
                    )
        return violations

    result = axe.run(page)
    return [
        v
        for v in result.get("violations", [])
        if v.get("impact") in ("serious", "critical", "moderate")
    ]


def publish(base, form_path, slug):
    """
    Publishes a form THROUGH THE SERVICE and returns the URL it is
    served at.

    The document is written by the service's own publish endpoint, not
    copied into its directory by hand. That matters for two reasons:

      - the service may be running in a CONTAINER, in which case its
        published directory is a volume inside the container and a
        file written on the host is not visible to it at all;

      - the endpoint is protected by the service's token, and going
        through it proves the route a person's form actually takes.

    The document itself is produced by the same script the studio's
    publish panel uses, so the gate scans the REAL artefact - the
    publisher's stylesheet and all.
    """
    import os

    token = os.environ.get("FORMIO_ADMIN_TOKEN", "")

    scratch = REPO / ".formio-data" / "a11y-published"
    scratch.mkdir(parents=True, exist_ok=True)
    document = scratch / f"{slug}.html"

    result = subprocess.run(
        [
            "node",
            str(REPO / "scripts" / "publish-form.mjs"),
            str(form_path),
            str(document),
            "--action",
            f"{base}/api/submissions?formId={slug}",
        ],
        cwd=str(REPO),
        capture_output=True,
        text=True,
    )
    if result.returncode != 0:
        raise RuntimeError(
            f"could not publish the form:\n{result.stdout}\n{result.stderr}"
        )

    headers = {"content-type": "application/json"}
    if token:
        headers["x-formio-token"] = token

    body = json.dumps(
        {
            "slug": slug,
            "html": document.read_text(encoding="utf-8"),
            "formId": slug,
            "formName": slug,
        }
    ).encode("utf-8")

    request = urllib.request.Request(
        f"{base}/api/publish", data=body, method="POST", headers=headers
    )
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            status = response.status
    except urllib.error.HTTPError as error:
        # The service refusing is a real answer - say what it said
        # rather than a generic failure.
        detail = error.read().decode(errors="replace")[:300]
        raise RuntimeError(
            f"the service refused the publish ({error.code}): {detail}\n"
            "The publish endpoint is protected by the service's token. Set "
            "FORMIO_ADMIN_TOKEN in the environment to match the service's."
        ) from error

    if status not in (200, 201):
        raise RuntimeError(f"the service returned {status}")

    return f"{base}/f/{slug}/"


def main(argv=None):
    parser = argparse.ArgumentParser()
    parser.add_argument("--base", default="http://127.0.0.1:8080")
    parser.add_argument(
        "--form",
        default=str(REPO / "examples" / "race-registration.form.json"),
    )
    parser.add_argument("--slug", default="a11y-published")
    parser.add_argument(
        "--no-publish",
        action="store_true",
        help=(
            "scan what is already published instead of publishing first. "
            "The gate normally publishes, because a document nobody has "
            "published is not a surface anybody reaches. This flag is "
            "for the gate's own mutation proof, where the document has "
            "to be the DEGRADED one."
        ),
    )
    args = parser.parse_args(argv)

    base = args.base.rstrip("/")
    form_path = Path(args.form).resolve()
    if not args.no_publish and not form_path.exists():
        print(f"ERROR: {form_path} does not exist")
        return 2

    if args.no_publish:
        url = f"{base}/f/{args.slug}/"
    else:
        try:
            url = publish(base, form_path, args.slug)
        except RuntimeError as error:
            print(f"ERROR: {error}")
            return 2

    print(f"The published document: {url}\n")

    failures = 0
    checks = 0

    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=str(CHROMIUM))
        context = browser.new_context()
        page = context.new_page()

        for mode in (BROAD, CONTRAST):
            page.goto(url, wait_until="domcontentloaded")
            page.wait_for_timeout(500)

            # Is this actually the DOCUMENT? The service answers a
            # missing form with a JSON error, and scanning an error
            # page is meaningless - it would report the error page's
            # own accessibility problems and say nothing about the
            # form. A gate that scans whatever came back is a gate
            # that measures the wrong thing.
            body_text = page.inner_text("body")[:200]
            looks_like_an_error = body_text.strip().startswith("{")
            if looks_like_an_error:
                failures += 1
                checks += 1
                print(f"FAIL the published document [{mode}]")
                print(f"  - surface-unreachable: the service did not serve a form")
                print(f"    the URL answered with an error document: {body_text[:120]}")
                continue

            violations = scan(page, mode)
            checks += 1
            label = f"the published document [{mode}]"
            if violations:
                failures += 1
                print(f"FAIL {label}")
                for v in violations:
                    nodes = v.get("nodes", [])
                    print(f"  - {v.get('id')}: {v.get('help')}")
                    print(f"    impact={v.get('impact')} nodes={len(nodes)}")
                    for node in nodes[:4]:
                        print(f"    target: {node.get('target')}")
                        summary = node.get("failureSummary") or ""
                        if summary:
                            print(f"    {summary.splitlines()[0]}")
            else:
                print(f"PASS {label}")

        browser.close()

    print()
    print(f"{checks - failures}/{checks} scans clean")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
