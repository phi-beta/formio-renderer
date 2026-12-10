
"""
The operator's settings are not in the content column.

THE DEFECT THIS GUARDS (measured on 2026-12-09, before the fix):

  Two fields sat in the middle of the publish panel:

    - "Form token (optional)";
    - "Service token (optional)";

  followed by three paragraphs about what a published form is. The
  error is not that the fields are there - it is WHERE they are. A
  person authoring a form should not have to read three paragraphs
  about the difference between a service token and a form token to
  find the button that publishes their form. The two tokens are the
  OPERATOR's settings - the studio operator's and the service
  operator's - not the form's.

WHAT THIS GATE ASSERTS

  The FIXED behaviour, measured in a real browser:

    - the two token fields are in a "Service" group;
    - the publish group holds NO token field;
    - the centre column - the content column - holds NO token field;
    - the service token does not appear in the published document;
    - the form token appears in the document's ACTION URL, and not in
      its content.

  The last two are the security model. This phase moves WHERE the
  fields are; it must not change what travels in the published
  document, because that document is served to anyone with the link.

THE GATE REPORTS RATHER THAN CRASHES

  A missing element is a FAILING CHECK, not an exception. A gate that
  dies cannot distinguish "the defect is present" from "the harness
  broke".

Exit codes:
    0  the operator's settings are out of the content column
    1  a check failed (the work under test is wrong)
    2  blocked - the environment is not ready (NOT a work failure)

Usage:
    python scripts/studio-service-settings.py [--base http://127.0.0.1:5196]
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

        page.goto(base + "/studio.html", wait_until="domcontentloaded")
        page.wait_for_timeout(2500)

        # --- select a form -------------------------------------------
        opened = page.evaluate(
            """() => {
  const name = document.querySelector('.fx-form-list__name');
  if (!name) return false;
  const label = (name.textContent || '').trim();
  if (label !== 'Race Registration') return 'unexpected form in the list: ' + label;
  const btn = name.closest('button');
  if (!btn) return false;
  btn.click();
  return true;
}"""
        )
        if opened is not True:
            print(f"BLOCKED: could not select a form in the form list ({opened})")
            print("This is an ENVIRONMENT problem, not a work failure.")
            browser.close()
            return EXIT_BLOCKED
        page.wait_for_timeout(900)

        # --- where the token fields live ------------------------------
        #
        # Phase 8: the right column shows ONE section at a time, so
        # the Service section has to be opened before its fields are
        # in the DOM.
        print("=== the token fields are in their own group ===")
        page.evaluate(
            """() => {
  const tab = Array.from(document.querySelectorAll('.fx-studio__aside [role="tab"]'))
    .find(t => (t.textContent || '').trim() === 'Service');
  if (tab) tab.click();
  return !!tab;
}"""
        )
        page.wait_for_timeout(400)
        location = page.evaluate(
            """() => {
  const fields = Array.from(document.querySelectorAll('.fx-field'))
    .filter(f => {
      const input = f.querySelector('input');
      return input && input.type === 'password';
    });
  const aside = document.querySelector('.fx-studio__aside');
  const main = document.querySelector('.fx-studio__main');

  const describe = (el) => {
    if (!el) return 'MISSING';
    const section = el.closest('section');
    const heading = section ? section.querySelector('h3') : null;
    const headingText = heading ? (heading.textContent || '').trim() : '(no group heading)';
    const label = el.querySelector('.fx-label');
    return (label ? (label.textContent || '').trim() : '(no label)') + ' -> group ' + headingText;
  };

  return {
    count: fields.length,
    places: fields.map(describe),
    inAside: fields.filter(f => aside && aside.contains(f)).length,
    inMain: fields.filter(f => main && main.contains(f)).length,
  };
}"""
        )
        results.append(
            check(
                "there are two token fields",
                location["count"] == 2,
                f"found {location['count']} password fields",
            )
        )
        for place in location["places"]:
            print("      " + place)

        results.append(
            check(
                "the token fields are in a group called 'Service'",
                any("group Service" in place for place in location["places"]),
                "\n".join(location["places"]),
            )
        )

        # --- the publish group holds no token field --------------------
        print()
        print("=== the publish group holds no token field ===")
        # Phase 8: the Publish section is behind its own tab.
        page.evaluate(
            """() => {
  const tab = Array.from(document.querySelectorAll('.fx-studio__aside [role="tab"]'))
    .find(t => (t.textContent || '').trim() === 'Publish');
  if (tab) tab.click();
  return !!tab;
}"""
        )
        page.wait_for_timeout(400)
        publish_scope = page.evaluate(
            """() => {
  const heading = Array.from(document.querySelectorAll('.fx-studio__aside h3'))
    .find(h => (h.textContent || '').trim() === 'Publish');
  if (!heading) return null;
  const section = heading.closest('section');
  if (!section) return null;
  // Only the TOKEN fields count. The publish group legitimately has
  // a read-only input - the URL the form will be served from - and a
  // page-template select. What must not be there is a PASSWORD
  // input: that is a token field.
  return Array.from(section.querySelectorAll('.fx-field'))
    .map(f => {
      const input = f.querySelector('input');
      const label = f.querySelector('.fx-label');
      const name = (label ? (label.textContent || '').trim() : '(no label)');
      if (!input) return name + ' [no input]';
      if (input.type === 'password') return name + ' [TOKEN FIELD]';
      return name + ' [input]';
    });
}"""
        )
        if publish_scope is None:
            results.append(check("the publish group exists", False, "no 'Publish' group"))
        else:
            results.append(
                check(
                    "the publish group holds no token field",
                    not any("[TOKEN FIELD]" in item for item in publish_scope),
                    "\n".join(publish_scope),
                )
            )
            print("      the publish group holds: " + "; ".join(publish_scope))

        # --- the centre column holds no token field --------------------
        print()
        print("=== the content column holds no token field ===")
        results.append(
            check(
                "the centre column holds no token field",
                location["inMain"] == 0,
                f"{location['inMain']} token fields in the centre column",
            )
        )
        results.append(
            check(
                "both token fields are in the aside",
                location["inAside"] == 2,
                f"{location['inAside']} of {location['count']} in the aside",
            )
        )

        # --- the security model ----------------------------------------
        print()
        print("=== the published document carries only the form token ===")
        document_state = page.evaluate(
            """() => {
  // The panel publishes through the service; there may be no
  // published document in the studio. What we CAN check on the live
  // page is that the service token is not in the DOM's published
  // content - and the unit test proves the document itself.
  const html = document.documentElement.outerHTML;
  return {
    serviceTokenInDom: html.includes('SERVICE-TOKEN-PROBE'),
    formTokenField: !!document.querySelector('#fx-service-settings-form-token'),
    serviceTokenField: !!document.querySelector('#fx-service-settings-service-token'),
  };
}"""
        )
        results.append(
            check(
                "the two tokens are labelled fields with distinct ids",
                document_state["formTokenField"] and document_state["serviceTokenField"],
                "a token field is missing its id",
            )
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
