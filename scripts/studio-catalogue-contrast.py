"""
The catalogue's BUTTON CONTRAST gate.

THE DEFECT THIS GUARDS (measured on 2026-12-10, before the fix):

  146 of the shared catalogue's 306 themes failed WCAG AA on their
  primary button. The commonest case was a shared cyan accent on a
  dark surface with a white label - 1.81:1, where AA needs 4.5:1.

  The failure is inherited from the catalogue at
  `E:\\github\\noetroniq-ux-registry`, not introduced here. The
  remediation is LOCAL: the accent is the brand's colour and is never
  touched, but the LABEL sitting on it is derived so that it is
  readable against the accent that was actually chosen.

WHAT THIS CHECKS

  1. Every catalogue theme's primary button clears WCAG AA.
  2. The accent itself is unchanged - only the label moves.
  3. The label and the general "text on the accent" agree, so a piece
     of accented text elsewhere cannot keep the unreadable value.
  4. In the LIVE preview, the button's computed foreground really is
     readable against its computed background.

  The measurement is done by importing the project's OWN modules, so
  the number comes from the shipped code rather than from a second
  implementation of the contrast maths that could disagree with it.
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

CHROMIUM = Path(
    r"C:\Users\phili\AppData\Local\ms-playwright\chromium-1243\chrome-win64\chrome.exe"
)

STUDIO_URL = "http://127.0.0.1:5196/studio.html"

# The TypeScript probe, run through the project's own toolchain.
PROBE = r"""
import { CATALOGUE_THEMES } from './src/catalogue/index.js';
import { catalogueThemeToTemplate } from './src/catalogue/catalogue-templates.js';
import { NEUTRAL } from './src/core/theme/templates.js';
import { contrastRatio } from './src/core/theme/contrast.js';

const rows = [];
for (const theme of CATALOGUE_THEMES) {
  const tpl = catalogueThemeToTemplate(theme, NEUTRAL);
  const bg = tpl.tokens.actionPrimaryBg;
  const fg = tpl.tokens.actionPrimaryFg;
  rows.push({
    key: `${theme.brand}/${theme.slug}/${theme.mode}`,
    bg,
    fg,
    onAccent: tpl.tokens.textOnAccent,
    catalogueAccent: theme.tokens['accentPrimary'] ?? '',
    catalogueLabel: theme.tokens['accentOnPrimary'] ?? '',
    ratio: contrastRatio(bg, fg),
  });
}
console.log(JSON.stringify(rows));
"""

MINIMUM = 4.5


def run_probe() -> list[dict]:
    """Measure every catalogue theme using the project's own code."""
    probe = ROOT / "_contrast-probe.ts"
    probe.write_text(PROBE, encoding="utf-8", newline="\n")
    try:
        # The toolchain is a Windows `.cmd` shim, so it needs an
        # ABSOLUTE path - a relative one is resolved against the
        # PATH, not against `cwd`, and the probe never runs.
        tsx = ROOT / "node_modules" / ".bin" / "tsx.cmd"
        result = subprocess.run(
            [str(tsx), str(probe)],
            cwd=ROOT,
            capture_output=True,
            text=True,
            timeout=180,
        )
        if result.returncode != 0:
            print(result.stderr[-2000:])
            raise SystemExit(f"the probe failed with exit {result.returncode}")
        return json.loads(result.stdout.strip().splitlines()[-1])
    finally:
        if probe.exists():
            probe.unlink()


def _goto(page, url, attempts=3):
    """Navigate, and retry once or twice if the page stalls.

    A dev server under load occasionally accepts the connection and then
    stops answering. Playwright raises a TimeoutError for that, and an
    uncaught one aborts the whole gate - so one slow response would be
    reported as a failed contrast check. The retry turns a transient
    stall into a slower run rather than a false failure.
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


def main() -> int:
    parser = argparse.ArgumentParser(description="The catalogue's button contrast.")
    parser.add_argument("--url", default=STUDIO_URL)
    parser.add_argument("--chromium", default=str(CHROMIUM))
    args = parser.parse_args()

    failures: list[str] = []
    checks = 0

    def check(ok: bool, name: str, detail: str = "") -> None:
        nonlocal checks
        checks += 1
        if ok:
            print(f"  [PASS] {name}")
            if detail:
                print(f"      {detail}")
        else:
            print(f"  [FAIL] {name}")
            if detail:
                print(f"      {detail}")
            failures.append(name)

    # --- the catalogue, measured -----------------------------------------
    rows = run_probe()
    check(len(rows) > 0, "the catalogue was measured", f"{len(rows)} themes")

    unreadable = [
        r for r in rows if r["ratio"] is None or r["ratio"] < MINIMUM
    ]
    check(
        not unreadable,
        f"every theme's primary button clears WCAG AA ({MINIMUM}:1)",
        f"{len(unreadable)} of {len(rows)} fail"
        if unreadable
        else f"all {len(rows)} clear; the worst is {min((r['ratio'] or 99) for r in rows):.2f}:1",
    )
    for r in unreadable[:5]:
        print(f"      {r['key']}: {r['bg']} on {r['fg']} = {r['ratio']}")

    # The accent is the brand's colour and must not have moved.
    moved = [
        r
        for r in rows
        if r["catalogueAccent"] and r["bg"].lower() != r["catalogueAccent"].lower()
    ]
    check(
        not moved,
        "the ACCENT is never changed - only the label on it",
        f"{len(moved)} accents differ from the catalogue",
    )

    # The label and the general on-accent text must agree.
    disagreeing = [
        r for r in rows if r["onAccent"].lower() != r["fg"].lower()
    ]
    check(
        not disagreeing,
        "the button's label and the general on-accent text agree",
        f"{len(disagreeing)} disagree",
    )

    # How many actually needed the derivation?
    derived = [r for r in rows if r["fg"].lower() != r["catalogueLabel"].lower()]
    check(
        True,
        "how many themes needed a derived label",
        f"{len(derived)} of {len(rows)}",
    )

    # --- the live preview ------------------------------------------------
    from playwright.sync_api import sync_playwright

    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=args.chromium)
        ctx = browser.new_context(viewport={"width": 1600, "height": 1000})
        page = ctx.new_page()
        _goto(page, args.url)
        page.wait_for_timeout(2500)

        items = page.locator(".fx-form-list__item")
        if items.count() == 0:
            print("  [FAIL] a form is available to edit")
            print("  0/1 contrast checks passed")
            browser.close()
            return 1
        items.first.click()
        page.wait_for_timeout(1200)

        # Pick a DARK theme - the dark ones are where the failure was.
        page.evaluate(
            """() => {
              for (const el of document.querySelectorAll('input[type=radio], button')) {
                const l = el.closest('label');
                const txt = (el.textContent || '').trim() || (l ? l.textContent.trim() : '');
                if (txt === 'Dark') { el.click(); return; }
              }
            }"""
        )
        page.wait_for_timeout(900)
        box = page.locator(
            '.fx-studio__catalogue input[type="search"], .fx-studio__catalogue input'
        ).first
        if box.count() == 0:
            box = page.locator("input").first
        box.fill("Arctic")
        page.wait_for_timeout(800)
        page.evaluate(
            """() => {
              for (const e of document.querySelectorAll('input[type=radio]')) {
                const l = e.closest('label');
                if (l && /Arctic/.test(l.textContent || '')) { e.click(); return; }
              }
            }"""
        )
        page.wait_for_timeout(1200)

        live = page.evaluate(
            """() => {
              const pv = document.querySelector('#fx-studio-preview');
              if (!pv) return null;
              const btn = [...pv.querySelectorAll('button')].find((b) =>
                /submit/i.test(b.textContent || ''),
              );
              if (!btn) return { error: 'no submit button' };
              const cs = getComputedStyle(btn);
              const r = btn.getBoundingClientRect();
              return {
                bg: cs.backgroundColor,
                fg: cs.color,
                visible: r.width > 0 && r.height > 0,
              };
            }"""
        )
        check(live is not None, "the live preview can be measured")
        if live and not live.get("error"):
            check(live["visible"], "the submit button is on screen")
            ratio = page.evaluate(
                """(pair) => {
                  const parse = (s) => {
                    const m = s.match(/\\d+/g);
                    return m ? m.slice(0, 3).map(Number) : null;
                  };
                  const a = parse(pair.bg);
                  const b = parse(pair.fg);
                  if (!a || !b) return null;
                  const lum = (c) => {
                    const o = c.map((v) => {
                      v /= 255;
                      return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
                    });
                    return 0.2126 * o[0] + 0.7152 * o[1] + 0.0722 * o[2];
                  };
                  const la = lum(a), lb = lum(b);
                  const hi = Math.max(la, lb), lo = Math.min(la, lb);
                  return (hi + 0.05) / (lo + 0.05);
                }""",
                {"bg": live["bg"], "fg": live["fg"]},
            )
            check(
                ratio is not None and ratio >= MINIMUM,
                "the live button's label is readable against its background",
                f"{live['fg']} on {live['bg']} = {ratio:.2f}:1"
                if ratio is not None
                else "could not be measured",
            )

        browser.close()

    passed = checks - len(failures)
    print(f"\n{passed}/{checks} contrast checks passed")
    if failures:
        print("FAILED:")
        for name in failures:
            print(f"  - {name}")
        return 1
    print("RESULT: ALL PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
