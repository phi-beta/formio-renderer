
"""
The editor says what it is.

THE DEFECT THIS GUARDS (measured on 2026-12-09, before the fix):

  1. The CENTRE column - the widest column, and the only one with an
     input in it - had no heading of its own. The only headings in it
     were "Problems", an h3 that appears when something is wrong,
     under nothing. So the studio's outline went h1 (the form's
     name) straight to the RIGHT column's h2 groups, and the thing
     the person was typing in had no name at all.

  2. The three authoring tabs were peers. "Paste JSON", "Freeform"
     and "Generate with AI" sat in one row, equally weighted. But
     the first two are two WAYS OF WORKING ON A FORM, and the third
     is a way to START one. A person reading the strip could not tell
     which pair belonged together.

  3. The type dropdown offered form.io's raw keys - "textfield",
     "selectboxes", "datetime" - to a person who had never heard of
     form.io. The house already had OPERATOR_LABELS for exactly this
     reason; the dropdown had not been converted.

  4. The generator's empty state said "No generator is configured.
     Set `generate` to a function that returns a FormDefinition." -
     developer-facing prose, naming a parameter, in a user-facing
     surface.

WHAT THIS GATE ASSERTS

  The FIXED behaviour, measured in a real browser:

    - the centre column has an h2 that names what it is;
    - the outline has no skipped level anywhere;
    - the two editors are in one tablist and the generator is in
      another, so the pair reads as a pair;
    - the type dropdown shows human words, not form.io keys;
    - the generator's empty state says what a person can do.

  Every check is against the LIVE page - the studio serves the built
  bundle, so `npm run build:studio` must run before this gate, or it
  measures the previous build.

THE GATE REPORTS RATHER THAN CRASHES

  A missing element is a FAILING CHECK, not an exception. A gate that
  dies cannot distinguish "the defect is present" from "the harness
  broke".

Exit codes:
    0  the editor says what it is
    1  a check failed (the work under test is wrong)
    2  blocked - the environment is not ready (NOT a work failure)

Usage:
    python scripts/studio-editor-says-what-it-is.py [--base http://127.0.0.1:5196]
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


def headings(page):
    """Every heading on the page, as (level, text)."""
    return page.evaluate(
        """() => Array.from(document.querySelectorAll('h1,h2,h3,h4,h5,h6'))
            .map(h => ({ level: Number(h.tagName.slice(1)), text: (h.textContent || '').trim() }))
            .filter(h => h.text.length > 0)"""
    )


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
        # The studio starts with nothing selected, so there is no
        # editor and no heading to measure until a form is chosen.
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

        # --- 5.1 the centre column has a heading ----------------------
        print("=== the centre column has a heading of its own ===")
        centre_h2 = page.evaluate(
            """() => {
  const main = document.querySelector('.fx-studio__main');
  if (!main) return null;
  const h = main.querySelector('h2');
  return h ? (h.textContent || '').trim() : null;
}"""
        )
        results.append(
            check(
                "the centre column has an h2 naming what it is",
                bool(centre_h2),
                "no h2 inside .fx-studio__main" if not centre_h2 else "",
                f"it says {centre_h2!r}" if centre_h2 else "",
            )
        )

        # --- the outline has no skipped level --------------------------
        print()
        print("=== the outline has no skipped level ===")
        outline = headings(page)
        skipped = []
        previous = 0
        for h in outline:
            if previous and h["level"] > previous + 1:
                skipped.append(f"h{previous} -> h{h['level']} at {h['text']!r}")
            previous = h["level"]
        results.append(
            check(
                "the heading outline never skips a level",
                not skipped,
                "\n".join(skipped),
            )
        )
        print("      outline: " + ", ".join(f"h{h['level']} {h['text'][:28]!r}" for h in outline))

        # --- 5.2 the generator is not a peer of the editors ------------
        print()
        print("=== the two editors are a pair; the generator is apart ===")
        tablists = page.evaluate(
            """() => Array.from(document.querySelectorAll('[role=tablist]'))
            .map(g => ({
              label: g.getAttribute('aria-label') || '',
              tabs: Array.from(g.querySelectorAll('[role=tab]'))
                .map(t => (t.textContent || '').trim()),
            }))"""
        )
        editor_list = None
        generator_list = None
        for g in tablists:
            names = [n.lower() for n in g["tabs"]]
            if "generate with ai" in names:
                generator_list = g
            elif len(g["tabs"]) == 2 and "paste json" in names:
                editor_list = g

        results.append(
            check(
                "the two editors share ONE tablist",
                editor_list is not None,
                "no tablist holding both 'Paste JSON' and 'Freeform'",
            )
        )
        results.append(
            check(
                "the generator is in a SEPARATE tablist",
                generator_list is not None and generator_list is not editor_list,
                "the generator shares the editors' tablist",
            )
        )
        if editor_list and generator_list:
            print(f"      editors: {editor_list['tabs']} (labelled {editor_list['label']!r})")
            print(f"      generator: {generator_list['tabs']} (labelled {generator_list['label']!r})")

        # --- 5.3 the type dropdown shows human words -------------------
        print()
        print("=== the type dropdown shows human words ===")
        # The type dropdown is on the FREEFORM editor - the paste
        # editor takes raw JSON, so it has no type list at all.
        page.evaluate(
            """() => {
  const tab = document.getElementById('fx-tab-freeform');
  if (tab) tab.click();
}"""
        )
        page.wait_for_timeout(700)
        options = page.evaluate(
            """() => {
  const selects = Array.from(document.querySelectorAll('select'));
  for (const s of selects) {
    const vals = Array.from(s.options).map(o => o.value).filter(Boolean);
    if (vals.includes('textfield')) {
      return Array.from(s.options).map(o => ({ value: o.value, label: (o.textContent || '').trim() }));
    }
  }
  return null;
}"""
        )
        if options is None:
            results.append(
                check("the type dropdown shows human words", False, "no select offering 'textfield'")
            )
        else:
            raw = [o for o in options if o["label"] == o["value"]]
            results.append(
                check(
                    "no option shows its raw form.io key",
                    not raw,
                    ", ".join(o["value"] for o in raw),
                )
            )
            labelled = [o for o in options if o["label"] != o["value"]]
            results.append(
                check(
                    "the options are labelled in human words",
                    len(labelled) == len(options),
                    f"{len(labelled)} of {len(options)} are labelled",
                )
            )
            print("      " + ", ".join(f"{o['label']}" for o in options[:8]))

        # --- 5.4 the generator's empty state is user-facing ------------
        print()
        print("=== the generator's empty state is for a person ===")
        page.evaluate(
            """() => {
  const tab = document.getElementById('fx-tab-generate');
  if (tab) tab.click();
}"""
        )
        page.wait_for_timeout(700)
        generator_text = page.evaluate(
            """() => {
  const main = document.querySelector('.fx-studio__main');
  return main ? (main.textContent || '') : '';
}"""
        )
        results.append(
            check(
                "the generator's empty state does not name a function or a parameter",
                "generate`" not in generator_text and "FormDefinition" not in generator_text,
                "the empty state names developer-facing symbols",
            )
        )
        results.append(
            check(
                "the generator's empty state says what a person can do",
                "Generating needs a model" in generator_text,
                "the expected user-facing sentence is absent",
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
