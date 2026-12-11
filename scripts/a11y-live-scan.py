"""
Accessibility gate for the LIVE surfaces.

The standalone export is one surface. The React renderer and the
studio are the other two, and they are the surfaces a person spends
their time in - so a guarantee that holds for the export and not for
the studio is a guarantee nobody benefits from.

This scans both, in the two modes the a11y-axe-core-scan-pattern
skill describes:

  - broad:      every violation with impact serious or critical
  - contrast:   every colour-contrast issue, at any impact

The surfaces are LIVE, so each one needs a way to be reached. A
surface that is behind a click is reached by clicking - and the
click is part of what is scanned, because a control that opens an
inaccessible panel is itself an accessibility problem.

Usage:
    python scripts/a11y-live-scan.py [--base http://127.0.0.1:5196]
"""

import argparse
import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright
from axe_core_python.sync_playwright import Axe

CHROMIUM = Path(
    r"C:\Users\phili\AppData\Local\ms-playwright\chromium-1243\chrome-win64\chrome.exe"
)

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
       the broad mode keeps it too. The filter is `serious`,
       `critical` and `moderate`, and the strict contrast mode keeps
       everything.

    The `incomplete` list is reported separately and never fails the
    gate on its own, because "the background could not be
    determined" is usually an overlap, not a defect. But an
    `incomplete` entry whose message says the contrast RATIO is 1:1
    IS a defect, so that one fails.
    """
    axe = Axe()
    if mode == CONTRAST:
        options = {"runOnly": {"type": "rule", "values": ["color-contrast"]}}
        result = axe.run(page, options=options)
        violations = result.get("violations", [])
        # A contrast ratio of 1:1 is a certain failure - axe could
        # not determine the background colour, but it knows the text
        # and the background are the same colour.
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


# --- the surfaces ------------------------------------------------------
#
# Each is a name, a path, and what to do before the scan. The
# "prepare" step is a click on a control that reveals more of the
# surface, so the revealed part is scanned too.


def _goto(page, url, attempts=3):
    """Navigate, and retry once or twice if the page stalls.

    A dev server under load occasionally accepts the connection and then
    stops answering. Playwright raises a TimeoutError for that, and an
    uncaught one aborts the whole scan - so one slow response would take
    every surface down. The retry turns a transient stall into a slower
    run rather than a false failure.
    """
    last = None
    for attempt in range(1, attempts + 1):
        try:
            page.goto(url, wait_until="domcontentloaded")
            return True
        except Exception as exc:  # noqa: BLE001 - a stall is not a defect
            last = exc
            print(f"  (navigation to {url} stalled on attempt {attempt})")
            page.wait_for_timeout(1000)
    print(f"  (could not reach {url}: {type(last).__name__})")
    return False


def _click(page, selector):
    """Prepare a surface.

    Most prepare steps are a click on a control. Two of them are not,
    and they are named so rather than hidden behind a clever selector:

      __type_edit__           type into the JSON editor, so the guard
                              has something to protect
      __select_other_form__   click a different form in the list, which
                              is what raises the discard dialog

    Every click is guarded. Playwright raises a TimeoutError when the
    element is not visible or not stable, and an uncaught one aborts
    the WHOLE scan - so a surface that cannot be reached takes every
    other surface down with it. A surface that cannot be reached is
    reported as unreachable, and the scan carries on.
    """
    try:
        return _click_inner(page, selector)
    except Exception as exc:  # noqa: BLE001 - any Playwright failure is "unreachable"
        print(f"  (prepare {selector!r} failed: {type(exc).__name__})")
        return False


def _click_inner(page, selector):
    """The body of _click. See _click for why it is wrapped."""
    if selector == "__type_edit__":
        ta = page.locator(".fx-studio__panel textarea").first
        if ta.count() == 0:
            return False
        # The edit must keep the JSON VALID. An invalid JSON makes the
        # paste editor render its Problems panel, and then the scan
        # measures that panel rather than the dialog - which is how a
        # pre-existing heading bug in the Issues panel got attributed
        # to the dialog.
        original = ta.input_value() or ""
        try:
            data = json.loads(original)
            data["title"] = f"{data.get('title', 'Form')} (edited)"
            ta.fill(json.dumps(data, indent=2))
        except Exception:
            return False
        page.wait_for_timeout(500)
        return True

    if selector.startswith("__section__:"):
        # Phase 8. The right column's sections are behind a tab strip,
        # so a surface that lives in one of them has to be opened
        # before the scan reaches it.
        label = selector.split(":", 1)[1]
        tab = page.locator(f'aside [role="tab"]:has-text("{label}")').first
        if tab.count() == 0:
            return False
        tab.click()
        page.wait_for_timeout(400)
        return True

    if selector == "__select_other_form__":
        page.evaluate(
            """() => {
              const btns = Array.from(document.querySelectorAll('.fx-form-list__button'));
              if (btns[1]) btns[1].click();
            }"""
        )
        page.wait_for_timeout(800)
        return page.locator('[data-testid="discard-keep"]').count() > 0

    locator = page.locator(selector).first
    if locator.count() == 0:
        return False
    locator.click()
    page.wait_for_timeout(500)
    return True


SURFACES = [
    {
        "name": "the React renderer",
        "path": "/",
        "prepare": [],
    },
    {
        "name": "the studio",
        "path": "/studio.html",
        "prepare": [],
    },
    {
        "name": "the studio's catalogue picker",
        "path": "/studio.html",
        "prepare": [
            ("__section__:Templates", "the templates section"),
            ("aside button:has-text('New template')", "the new-template dialog"),
        ],
    },
    {
        "name": "the studio's freeform editor",
        "path": "/studio.html",
        "prepare": [
            ("__section__:Layout", "the layout section"),
            ("aside button:has-text('Write my own')", "the freeform editor"),
        ],
    },
    {
        # The discard guard's dialog. It is a NEW modal surface, and a
        # modal that is never scanned is a modal whose contrast,
        # labelling and focus behaviour are unverified.
        #
        # Reaching it needs an unsaved edit first - the guard only
        # appears when there is something to lose - so the prepare
        # sequence is: type into the editor, then click another form.
        "name": "the studio's discard-confirmation dialog",
        "path": "/studio.html",
        "prepare": [
            ("textarea", "the JSON editor"),
            ("__type_edit__", "an unsaved edit"),
            ("__select_other_form__", "the discard dialog"),
        ],
    },
]


def main(argv=None):
    parser = argparse.ArgumentParser()
    parser.add_argument("--base", default="http://127.0.0.1:5196")
    parser.add_argument("--json", default=None, help="write the report here")
    args = parser.parse_args(argv)

    base = args.base.rstrip("/")
    failures = 0
    checks = 0
    report = []

    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=str(CHROMIUM))
        context = browser.new_context()
        page = context.new_page()

        for surface in SURFACES:
            url = base + surface["path"]
            _goto(page, url)
            page.wait_for_timeout(2500)

            for selector, what in surface["prepare"]:
                if not _click(page, selector):
                    print(f"SKIP {surface['name']} -- could not find {what} ({selector})")
                    failures += 1
                    checks += 1
                    report.append(
                        {
                            "surface": surface["name"],
                            "mode": "prepare",
                            "violations": [{"id": "surface-unreachable", "help": what}],
                        }
                    )
                    break
            else:
                for mode in (BROAD, CONTRAST):
                    violations = scan(page, mode)
                    checks += 1
                    label = f"{surface['name']} [{mode}]"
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
                    report.append(
                        {
                            "surface": surface["name"],
                            "mode": mode,
                            "violations": [
                                {
                                    "id": v.get("id"),
                                    "help": v.get("help"),
                                    "impact": v.get("impact"),
                                    "nodes": len(v.get("nodes", [])),
                                }
                                for v in violations
                            ],
                        }
                    )

        browser.close()

    if args.json:
        Path(args.json).write_text(json.dumps(report, indent=2), encoding="utf-8")

    print()
    print(f"{checks - failures}/{checks} scans clean")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
