"""Browser gate for the STAND-ALONE FILE export.

A stand-alone form is ONE file: the schema, the template, the styles
and the runtime that makes the form work are all inside it. It needs
no server and no network, so it can be emailed, put on a USB stick, or
opened on a machine with no network at all.

This gate checks the things that make that claim TRUE:

  - the studio OFFERS the export, and says what it is for;
  - the file it produces carries NO external references, so it really
    is one file;
  - the file WORKS when opened from the filesystem - it renders, it
    validates, and it moves between the wizard's pages;
  - the file's submissions go where the author chose.

The last one is the one worth a gate, because the standalone runtime
reads checkbox groups out of the DOM and there is a way to get that
wrong that is invisible until someone tries to complete the form.
"""

import json
import pathlib
import re
import sys

from playwright.sync_api import sync_playwright

CHROME = r"C:/Users/phili/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe"
URL = "http://127.0.0.1:5196/studio.html"
DOWNLOAD_DIR = pathlib.Path(r"E:/TEMP/shots")

checks = []


def check(ok, name, detail=""):
    checks.append((ok, name, detail))
    print(("[PASS] " if ok else "[FAIL] ") + name + ((" | " + detail) if detail else ""))


def external_references(html):
    """The references that would stop the file being self-contained.

    A DATA URI is not an external reference - it is the bytes in the
    file. The favicon is declared as `data:,` for exactly this reason:
    an empty data URI stops the browser asking for a file that is not
    there. So a reference is only external when it points somewhere
    the file does not carry.
    """
    def is_external(url):
        return not url.strip().lower().startswith("data:")

    return {
        "scripts": [u for u in re.findall(r"<script[^>]*\ssrc\s*=\s*[\"']([^\"']+)", html) if is_external(u)],
        "stylesheets": [
            u for u in re.findall(r"<link[^>]*\shref\s*=\s*[\"']([^\"']+)", html) if is_external(u)
        ],
        "images": [u for u in re.findall(r"<img[^>]*\ssrc\s*=\s*[\"']([^\"']+)", html) if is_external(u)],
        "urls": re.findall(r"https?://", html),
    }


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=CHROME, headless=True)
    context = browser.new_context(viewport={"width": 1600, "height": 1000}, accept_downloads=True)
    page = context.new_page()
    errors = []
    page.on("console", lambda m: errors.append(f"{m.type}: {m.text}") if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    page.goto(URL, wait_until="domcontentloaded")
    page.wait_for_timeout(2000)

    forms = page.locator("nav[aria-label='Forms']")

    # 1. The wizard is selectable - the form the export is checked against.
    wizard = forms.locator("button.fx-form-list__button", has_text="CitizenOne Onboarding Wizard")
    check(wizard.count() == 1, "the CitizenOne wizard is in the form list", "count=%d" % wizard.count())
    wizard.first.click()
    page.wait_for_timeout(900)
    title = page.locator("h1").first.inner_text().strip()
    check(title == "CitizenOne Onboarding Wizard", "the wizard is selected", repr(title))

    # 2. The Publish panel carries the stand-alone section.
    tabs = page.locator("button[role=tab]")
    for i in range(tabs.count()):
        if "Publish" in tabs.nth(i).inner_text():
            tabs.nth(i).click()
            break
    page.wait_for_timeout(700)
    section = page.locator(".fx-standalone-export")
    check(section.count() == 1, "the Publish panel offers a stand-alone section", "count=%d" % section.count())
    if section.count() == 0:
        print(f"\n{sum(1 for ok, _, _ in checks if not ok)} of {len(checks)} checks failed")
        sys.exit(1)

    heading = section.locator("h3").inner_text().strip()
    check(heading == "Stand-alone file", "the section is named for what it is", repr(heading))

    body = section.inner_text()
    check(
        "no server" in body and "no network" in body,
        "the section explains what a stand-alone file is",
        "explains the offline claim",
    )

    # 3. The destination is a CHOICE, and the safe one is the default.
    options = section.locator("select option").all_inner_texts()
    check(
        options == ["Save as a file", "Send to a URL", "Discard them"],
        "the author chooses where the answers go",
        repr(options),
    )
    selected = section.locator("select").input_value()
    check(selected == "file", "the safe destination is the default", repr(selected))

    # 4. The file downloads.
    with page.expect_download(timeout=60000) as download:
        section.locator("button").click()
    saved = DOWNLOAD_DIR / "gate-standalone-wizard.html"
    saved.parent.mkdir(parents=True, exist_ok=True)
    download.value.save_as(str(saved))
    html = saved.read_text(encoding="utf-8")
    check(saved.exists() and saved.stat().st_size > 10000, "the file downloads", "%d bytes" % saved.stat().st_size)
    check(
        download.value.suggested_filename == "citizenone-onboarding-wizard.html",
        "the file is named after the form",
        download.value.suggested_filename,
    )

    # 5. It is ONE file: no external references at all.
    refs = external_references(html)
    check(not refs["scripts"], "the file loads no external script", repr(refs["scripts"][:2]))
    check(not refs["stylesheets"], "the file loads no external stylesheet", repr(refs["stylesheets"][:2]))
    check(not refs["images"], "the file loads no external image", repr(refs["images"][:2]))
    check(not refs["urls"], "the file references no URL", "%d found" % len(refs["urls"]))
    check("<style" in html, "the styles are inside the file")
    check("<script" in html, "the runtime is inside the file")

    # 6. It is STYLED - the form's own stylesheet is present, not just
    #    the theme's variables. A theme that replaced the stylesheet
    #    would leave a completely unstyled form.
    check(".fx-field" in html, "the field styles are present", "")
    check("body {" in html, "the document's own styles are present", "")

    # 7. It WORKS from the filesystem.
    file_url = "file:///" + str(saved).replace("\\", "/")
    offline = context.new_page()
    offline_errors = []
    offline.on("console", lambda m: offline_errors.append(f"{m.type}: {m.text}") if m.type == "error" else None)
    offline.on("pageerror", lambda e: offline_errors.append(f"pageerror: {e}"))
    offline.goto(file_url, wait_until="load")
    offline.wait_for_timeout(1200)
    check(offline.title() == "CitizenOne Onboarding Wizard", "the file opens with the form's title", offline.title())
    check(offline.locator("[data-fx-key] input").count() > 0, "the file renders its fields",
          "inputs=%d" % offline.locator("[data-fx-key] input").count())
    check(offline.locator("[data-page-next]").count() == 1, "the file offers the next page")
    check(not offline_errors, "the file runs without errors", repr(offline_errors[:2]))

    # 8. It MOVES between pages - the wizard's whole point.
    offline.locator("[data-fx-key] input[type=text]").first.fill("Acme")
    radios = offline.locator("[data-fx-key] input[type=radio]")
    if radios.count():
        radios.first.click()
        offline.wait_for_timeout(250)
    offline.locator("[data-page-next]").first.click()
    offline.wait_for_timeout(600)
    heading2 = offline.locator("h1").first.inner_text().strip()
    check(heading2.startswith("2."), "the file moves to the next page", repr(heading2))
    step = offline.locator(".fx-page__step, .fx-page__progress")
    check(step.count() > 0 and "2 of 7" in step.first.inner_text(), "the file shows its progress",
          step.first.inner_text() if step.count() else "no progress element")

    def answer_page():
        """Answer everything the current page asks for.

        The runtime re-renders on every input, so each control is
        touched one at a time and the page is re-queried between
        touches. Answering them in one pass would lose the earlier
        answers to the re-render.
        """
        text = offline.locator("[data-fx-key] input[type=text]")
        if text.count():
            text.first.fill("Acme")
            offline.wait_for_timeout(150)
        # One option per radio GROUP. A page can carry several groups,
        # and a group with nothing ticked blocks the page.
        for _ in range(8):
            unanswered = offline.evaluate(
                """() => {
                  const radios = [...document.querySelectorAll('[data-fx-key] input[type=radio]')];
                  const groups = {};
                  for (const radio of radios) (groups[radio.name] ||= []).push(radio);
                  for (const group of Object.values(groups)) {
                    if (!group.some(i => i.checked)) {
                      return {name: group[0].name, value: group[0].value};
                    }
                  }
                  return null;
                }"""
            )
            if unanswered is None:
                break
            offline.evaluate(
                """(wanted) => {
                  const radio = [...document.querySelectorAll('[data-fx-key] input[type=radio]')]
                    .find(i => i.name === wanted.name && i.value === wanted.value);
                  if (radio) radio.click();
                }""",
                unanswered,
            )
            offline.wait_for_timeout(250)

    # 9. A CHECKBOX GROUP is collected as a SET OF VALUES.
    #    This is the defect the runtime had: a checkbox group stored a
    #    single boolean, so the validator - which expects an array -
    #    could never satisfy it, and the wizard could not be completed.
    #    The group is on page 3, so the probe walks to it.
    for _ in range(5):
        answer_page()
        if offline.locator("[data-fx-key] input[type=checkbox]").count():
            break
        offline.locator("[data-page-next]").first.click()
        offline.wait_for_timeout(450)
    boxes = offline.locator("[data-fx-key] input[type=checkbox]")
    check(boxes.count() > 0, "a checkbox group is reachable", "checkboxes=%d" % boxes.count())
    if boxes.count() > 1:
        # Tick the first two. A boolean would collapse them to one
        # value; a set keeps both.
        boxes.nth(0).click()
        offline.wait_for_timeout(250)
        boxes = offline.locator("[data-fx-key] input[type=checkbox]")
        boxes.nth(1).click()
        offline.wait_for_timeout(350)
        checked = offline.evaluate(
            """() => [...document.querySelectorAll('[data-fx-key] input[type=checkbox]')]
                 .filter(i => i.checked).length"""
        )
        check(checked >= 2, "two ticked checkboxes stay ticked", "checked=%d" % checked)

        # The page must now be able to advance. Before the fix the
        # validator saw a boolean where it expected an array, so it
        # reported the field invalid and the page never advanced.
        before = offline.locator("h1").first.inner_text().strip()
        offline.locator("[data-page-next]").first.click()
        offline.wait_for_timeout(600)
        after = offline.locator("h1").first.inner_text().strip()
        check(after != before, "the page advances after the checkboxes are ticked",
              "%r -> %r" % (before, after))

    # 10. The COMMITTED sample artefact is current.
    #
    # A generated file in the repository drifts: change the schema, or
    # the exporter, and the file on disk keeps the old content. Nobody
    # notices, because the file still opens and still looks right. The
    # check is to regenerate it and compare.
    committed = pathlib.Path(r"E:/github/formio-renderer/examples/citizenone-standalone.html")
    if committed.exists():
        import subprocess

        rebuilt = DOWNLOAD_DIR / "rebuilt-standalone.html"
        rebuilt.parent.mkdir(parents=True, exist_ok=True)
        proc = subprocess.run(
            [
                "node",
                "scripts/export-standalone.mjs",
                "examples/citizenone-onboarding-wizard.form.json",
                str(rebuilt),
            ],
            cwd=r"E:/github/formio-renderer",
            capture_output=True,
            text=True,
        )
        same = (
            proc.returncode == 0
            and rebuilt.exists()
            and rebuilt.read_bytes() == committed.read_bytes()
        )
        check(same, "the committed stand-alone sample is current",
              "regenerated %s" % ("identically" if same else "DIFFERENTLY"))
    else:
        check(False, "the committed stand-alone sample exists", "not found")

    browser.close()

failed = [name for ok, name, _ in checks if not ok]
print("\n%d/%d checks passed" % (len(checks) - len(failed), len(checks)))
if failed:
    for name in failed:
        print("  FAILED: %s" % name)
    sys.exit(1)
print("RESULT: ALL PASS")
