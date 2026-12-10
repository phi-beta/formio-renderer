
import json, sys, time
from playwright.sync_api import sync_playwright

CHROME = r"C:/Users/phili/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe"
URL = "http://127.0.0.1:5196/studio.html"

PUBLISHED_PROBE = r"""
async () => {
  const mod = await import('/src/core/publish/publish.ts');
  const ptpl = await import('/src/core/template/page-templates.ts');
  const schema = await (await fetch('/examples/citizenone-onboarding-wizard.form.json')).json();
  const tpl = ptpl.resolvePageTemplateForForm(undefined, mod.isWizardSchema(schema));
  const out = mod.publishDocument({
    schema, template: tpl, title: 'CitizenOne Onboarding', formId: 'citizenone',
  });
  const doc = out.html;
  const h1 = [];
  const re = /<h1[^>]*>([^<]*)<\/h1>/g;
  let m;
  while ((m = re.exec(doc)) !== null) h1.push(m[1]);
  return {
    sections: (doc.match(/class="fx-page__section"/g) || []).length,
    slots: (doc.match(/class="fx-page__slot"/g) || []).length,
    h1: h1,
    h2: (doc.match(/<h2/g) || []).length,
    legends: (doc.match(/<legend/g) || []).length,
  };
}
"""

checks = []
def check(ok, name, detail=""):
    checks.append((ok, name, detail))
    print(("[PASS] " if ok else "[FAIL] ") + name + ((" | " + detail) if detail else ""))

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=CHROME, headless=True)
    ctx = b.new_context(viewport={"width":1600,"height":1000})
    pg = ctx.new_page()
    errs = []
    pg.on("console", lambda m: errs.append(f"{m.type}: {m.text}") if m.type == "error" else None)
    pg.on("pageerror", lambda e: errs.append("pageerror: %s" % e))
    pg.goto(URL, wait_until="networkidle")
    pg.wait_for_timeout(2000)

    list_ = pg.locator("nav[aria-label='Forms']")

    # 1. The New form button exists.
    btn = list_.get_by_role("button", name="New form")
    check(btn.count() == 1, "the form list offers a New form button", "count=%d" % btn.count())

    # 2. It is visible, not just present.
    check(btn.is_visible(), "the New form button is visible")

    # 3. Clicking it reaches the empty editor.
    btn.click()
    pg.wait_for_timeout(800)
    h1 = pg.locator("h1").first.inner_text()
    check(h1.strip() == "New form", "the studio title becomes 'New form'", repr(h1))
    check(pg.locator("textarea").count() >= 1, "the paste editor is reachable",
          "textareas=%d" % pg.locator("textarea").count())
    body = pg.locator("body").inner_text()
    check("Start a form" in body, "the empty editor invites the author to start",
          "found 'Start a form'" if "Start a form" in body else "not found")

    # 4. The empty state STAYS empty (the auto-select does not snatch it back).
    pg.wait_for_timeout(1200)
    h1b = pg.locator("h1").first.inner_text()
    check(h1b.strip() == "New form", "the empty state survives the auto-select effect", repr(h1b))

    # 5. Picking a form returns to it.
    list_.locator("button.fx-form-list__button", has_text="Race Registration").first.click()
    pg.wait_for_timeout(800)
    h1c = pg.locator("h1").first.inner_text()
    check(h1c.strip() == "Race Registration", "picking a form returns to it", repr(h1c))

    # 6. The CitizenOne wizard is in the list.
    names = pg.eval_on_selector_all("nav[aria-label='Forms'] button",
                                    "els => els.map(e => e.textContent.trim())")
    check(any("CitizenOne" in n for n in names),
          "the CitizenOne wizard is listed", json.dumps(names))

    # 7. Open it and confirm it renders fields.
    list_.locator("button.fx-form-list__button", has_text="CitizenOne").first.click()
    pg.wait_for_timeout(2000)
    inputs = pg.locator(".fx-field").count()
    check(inputs > 0, "the wizard renders fields", "fields=%d" % inputs)
    h1d = pg.locator("h1").first.inner_text()
    check("CitizenOne" in h1d, "the wizard's name is the title", repr(h1d))

    # 8. No console errors.
    real = [e for e in errs if "favicon" not in e.lower()]
    check(not real, "no console errors", "; ".join(real[:3]))

    # The published document. A wizard publishes ONE section per page,
    # each with the page's own title, and every question appears once.
    published = pg.evaluate(PUBLISHED_PROBE)
    check(published["sections"] == 7, "the published wizard has a section per page",
          "sections=%d" % published["sections"])
    check(published["slots"] == 42, "the published wizard has a slot per field",
          "slots=%d" % published["slots"])
    check(len(published["h1"]) == 7, "each page carries its own title",
          "h1=%r" % published["h1"][:2])
    check(published["h2"] == 0, "no duplicate subtitle above each page title",
          "h2=%d" % published["h2"])
    check(published["legends"] == 17, "each choice group carries a legend",
          "legends=%d" % published["legends"])
    check(len(set(published["h1"])) == 7, "the page titles are distinct",
          "h1=%r" % published["h1"][:2])

    b.close()

passed = sum(1 for ok,_,_ in checks if ok)
print("\n%d/%d checks passed" % (passed, len(checks)))
sys.exit(0 if passed == len(checks) else 1)
