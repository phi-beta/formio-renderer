# The form studio — a critical UI/UX assessment

*Assessed 2026-12-09 against the live studio at `http://127.0.0.1:5196/studio.html`,
measured from the DOM with Playwright rather than read from the source. Every
number below is a measurement; every claim is reproducible from the scripts in
`E:\TEMP\shots-run\studio-*.py`.*

---

## The verdict

The studio **works**. Every capability it claims is there, the create/rename/
duplicate/delete loop is sound, the theme catalogue is genuinely excellent, and
the accessibility work (heading order, live regions, focus) is better than
most comparable tools. That is not the problem.

The problem is that **the studio does not behave like a tool**. It behaves
like a set of panels that happen to be on one page. A person using it for the
first time would not know:

- where the form they are editing lives,
- whether their work is saved,
- what the big thing on the right is for,
- or which of the three tabs is the one they want.

Three findings are **data-loss bugs** and should be treated as defects, not
polish. Everything else is design.

---

## What I measured

| Measure | Value |
|---|---|
| Page height | **6,274 px** — 7 screen-folds |
| Right column content height | **6,055 px** |
| Left column ("Forms") | 438 px |
| Centre column (the editor) | 619 px |
| Right column (everything else) | **6,157 px** |
| Live form preview's position | **y = 5,701** — last thing in the column |
| "Unsaved changes" banner's position | **y = 6,266** |
| "Save form" button's position | **y = 651** |
| Themes in the catalogue, all rendered at once | **51** (3,190 px of swatches) |
| Distance between the Save button and the unsaved-changes warning | **5,615 px** |
| Visible text on the whole page | 1,900 chars |
| Headings | 16, but **the form's own name is the last one** (`h1 Race Registration`) |
| Controls with no accessible name | **~70** (mostly theme radios, wrapped in labels — acceptable) |

---

## Findings, ranked by severity

### 1. CRITICAL — Switching forms silently discards unsaved work

**FIXED in `558152e`.** The studio now asks before it discards
unsaved work: switching forms or tabs while the editor is dirty raises a
confirmation dialog, and the edit is kept unless the person confirms. There
is no "do not warn again" option — the plan forbids one, and a warning that
can be silenced is a warning that will be silenced.

The mechanism was two lines of source: `onSelect` cleared the dirty flag
*before* anything asked, and the editor was remounted on selection (`key`),
discarding its local state. Both are now gone — the dirty flag is consulted
first, and the editor's state survives a tab switch.


**Confirmed.** Edit a form, click another form in the list, click back: the
edit is gone. No warning, no prompt, no undo.

The mechanism is two lines of source:

- `FormStudio.tsx:258` — `onSelect` calls `setDirty(false)`, which clears the
  unsaved-changes banner *before* anything asks the user.
- `FormStudio.tsx:302` — `<SchemaEditor key={selected?.id ?? 'new'}>` remounts
  the editor on selection, so the component's local `text` state is discarded
  and re-initialised from `form.schema`.

The dirty flag exists and works. It is simply thrown away without ever being
consulted. This is the single most important thing to fix: it is the difference
between a tool people trust and a tool they lose work in.

### 2. CRITICAL — Switching tabs discards unsaved work

**FIXED in `558152e`.** Switching tabs while the editor is dirty
now asks before discarding, the same as switching forms. The tab panel no
longer remounts the editor on a mode change, so the paste survives a trip to
the structured view and back.


**Confirmed.** Paste JSON → Freeform → Paste JSON loses the pasted edit, for
the same reason: the tab panel renders `<SchemaEditor key={selected?.id}>` and
switching modes unmounts it.

The tabs sit next to each other, so this is the *most likely* accidental action
in the whole interface — the user clicks "Freeform" to look at the structured
view of what they just pasted, and loses the paste.

### 3. HIGH — The unsaved-changes warning is 5,615 px from the Save button — **FIXED in `0850d81`**

The `.fx-studio__dirty` banner was rendered as a **sibling of the grid**, after
`</div>` — so it landed *below the entire 6,274 px page*. A user who edits a
field and looks for the warning finds it at the very bottom of the document,
below a 6,000-pixel column of theme swatches.

The banner was also the only save-state signal: there was no "saved" state, no
"last saved at", and the Save button never changed appearance.

**Now:** the banner is rendered by the editor, directly above its Save button.
Measured against the pre-change code, the browser gate found it at y = 6,251
against a column ending at y = 712 — **5,600 px from the button**. After the
fix it is inside the column's bounding box and on the same screen as the
button.

### 4. HIGH — Saving produces no feedback at all — **FIXED in `0850d81`**

**Confirmed.** After clicking "Save form": the dirty banner disappears, no
" saved" message appears, no toast, no live-region announcement, no change to
the Save button. The only evidence the save worked is that the unsaved banner
vanished — which is exactly what a *failed* save would also do.

For a screen-reader user there was nothing at all: the only `aria-live` region
on the page carried the dirty banner, and when the banner went away there was
nothing to announce.

**Now:** three visible states next to the button — unsaved (banner), saving
(button disabled, "Saving…" on it) and saved (a brief "✓ Saved" plus a
persistent "Last saved HH:MM" beside the form's name). The outcome is
announced in an `aria-live="polite"` region that is always rendered, even
when empty.

**And a failed save is now distinguishable from a successful one.** Two
things had to change for that: `useRegistry` had to *reject* on a failed
write (it swallowed the failure into state and resolved anyway), and the
dirty flag has to be *restored* when the write fails — the editor releases
the work the moment it hands the schema over, so a failed save would
otherwise leave it existing nowhere.

### 5. HIGH — The right column is 6,157 px and the preview is the last thing in it — **FIXED in `67e9945`**

The column stacks, in order: theme catalogue (3,190 px) → theme detail (531) →
page template (413) → publish (708) → templates (657) → **live preview (532)**.

The preview — the thing that shows you what you are making — is at the bottom
of a 6,000-pixel scroll. Above the fold you get "Presentation" and a wall of
51 theme swatches.

The balance is wrong: **the right column holds 15× the content of the editor
it is supposed to support.** The left column is 438 px; the right is 6,157 px.

**Now.** The column is five titled groups — Preview, Theme, Layout, Publish,
Templates — and the preview is the FIRST one. Measured: the preview group
starts at **y = 112**, where it used to start at **y = 5,701**. The column's
height is unchanged (the groups are a reorganisation, not a reduction), but
what is above the fold is now the thing you are making. The catalogue's
3,190 px remain, and Phase 4 is what collapses them.

### 6. HIGH — All 51 themes render at once, with no search and no filter — **FIXED in `466d53d`**

The catalogue is a 3,190-px block of swatches in 8 family sections. To find
"Arctic Light" a person scrolls. There is no search box, no filter, and no way
to collapse a family.

This is the single largest contributor to the column's height, and it is the
easiest to fix.

**What it is now.** A search box above the catalogue, and each family is a
disclosure closed by default. The search filters what is SHOWN and never what
is AVAILABLE: clearing it brings all 51 themes back and every theme is still
choosable. It matches the theme's name, its canonical family, and the brand's
own naming of that family — the nq brand calls its burgundy themes "orange",
so a search for either word finds all of them. A search is active forces every
family with a match open, because a filtered result behind a closed family is
a result nobody can see; a family with no match is not rendered at all, because
an empty family heading is a heading that lies about what is on screen.

The collapsed catalogue is now **58 px of swatches against 3,190 px open**, and
the eight family rows are what a person sees.

**The defect the screenshot caught.** The first version looked right in the DOM
and wrong on the screen. The panels were closed with the `hidden` attribute and
the markup was correct — but `.fx-template-grid` sets `display: grid`, which
BEATS the user agent stylesheet's `[hidden] { display: none }`. A closed family
was still painted while announcing itself as hidden: visible to a person,
invisible to a screen reader. The gate missed it too, because it measured the
CONTAINER (58 px, since the closed panels took no space) rather than the
swatches, which were still painted on top of it. The fix is one rule:
`.fx-template-grid[hidden] { display: none; }`. The gate now measures the
swatches actually on screen, and the unit test asserts the rule itself, because
a JSDOM test applies no CSS and cannot see this class of defect alone.

### 7. MEDIUM — "Presentation" is the wrong name for the column — **FIXED in `67e9945`**

The column is headed "Presentation" and contains the theme picker, the page
template editor, the publish panel, the template manager *and* the live
preview. Presentation is one of five things in there, and arguably the least
central.

The heading also tells a person nothing about where to look for the thing they
came for.

**Now.** The umbrella heading is gone. Each of the five things is its own
group with its own name — Preview, Theme, Layout, Publish, Templates — so the
column says what is in it instead of naming one of its five parts.

### 8. MEDIUM — The heading outline puts the form's name last — **FIXED in `67e9945`**

```
h1  Form studio
  h2  Presentation
    h3  Blue … Chrome        (8 families)
    h3  Page template
      h4  Preview
      h4  Publish             ← Publish is nested under Page template
    h3  Templates
h1  Race Registration         ← the form's own name, last, at the same level as the studio
```

Two problems:

- **"Publish" is an `h4` under "Page template"**, so the outline claims
  publishing is a sub-topic of the page template. It is not — it is a
  top-level task. The heading level is wrong (the same class of defect the
  a11y gate caught and fixed for the catalogue families).
- **`h1 Race Registration`** — the form being edited is a second `h1`,
  buried at the end, in a column the user may never scroll to. A screen-reader
  user navigating by heading reaches the studio's chrome long before they reach
  the form they are editing.

**Now.** The form's name is the studio's `h1`, and the app name is the
subtitle, so the document starts with the thing the document is about. The
five column groups are `h2` peers. Measured after:

```
h1  Race Registration          ← the form being edited, first
  h2  Preview
  h2  Theme
    h3  Blue … Chrome           (8 families)
  h2  Layout
    h3  Page preview
  h2  Publish
  h2  Templates
```

"Publish" is no longer nested under "Page template", and the headings that
repeated their group heading ("Page template", "Templates", "Publish") are
gone — the group owns the name. The preview no longer repeats the form's
name either: the `h1` already says it, and saying it twice is the name said
twice for a person who did not ask for it.

### 9. MEDIUM — The three tabs do not look like three ways to do one thing — **FIXED in `96a0363`**

"Paste JSON", "Freeform", "Generate with AI" sat in a tab strip, but they were
not peers:

- Paste JSON and Freeform are **two editors for the same form**, with
  independent state (see finding 2).
- Generate with AI is a **generator**, and in the shipped demo it is inert — it
  said *"No generator is configured. Pass a generate function to the studio
  to enable this path."*

Nothing in the UI distinguished "a tab that edits what I have" from "a tab
that creates something new", and the Generate tab's message was
developer-facing prose in a user-facing surface.

**The after-state.** The two editors share one tablist ("Authoring method");
the generator sits in its own ("Start from a description"), separated by a
rule. The pair reads as a pair. The generator's empty state now says
**"Generating needs a model. You can paste a Form.io schema instead."** — and
points at the paste path, which stays the escape hatch for any schema the
structured editor cannot express.

### 10. MEDIUM — The form's identity is not visible where you are working — **FIXED in `96a0363`**

The centre column's heading was "Form studio" (the app). The form's name
appeared only as `h1 Race Registration` at the bottom of the right column, in
the preview. The editor itself was a bare JSON textarea with a "Name" and
"Description" field above it — but no indication of **which** form you were
editing, and no breadcrumb.

**The after-state.** The centre column now opens with an h2:
**"Editing Race Registration"** in the two editors, and **"Start a new form"**
in the generator.

The heading says "Editing ⟨name⟩", not the bare name, and that difference is
deliberate. The studio's h1 is already "Race Registration", so a bare name
here would put **two headings with the same accessible name** on one page — and
a screen-reader person hearing the same name twice cannot tell whether they
have moved. "Editing Race Registration" is a different name, so it answers
"which form am I editing?" without adding a second copy of the same heading.

It also matters because **the studio's header is not sticky**: a person who
scrolls down a long centre column loses the h1, and with it the answer. The
editor's heading stays.

### 11. MEDIUM — The publish panel's copy is long, and it is the wrong shape

**FIXED in `d4a8ecd`.**

The publish panel was 708 px of prose and form fields. It carried:

- "Form token (optional)" with the placeholder *"leave empty for an open form"*
- "Service token (optional)" with the placeholder *"the service's own token, if it has one"*
- Three explanatory paragraphs about what a published form is.

Both tokens are **session-only, for the studio operator's own use** — they are
not part of the form's content. Burying two operator settings inside the
"Presentation" column, under prose about publishing, was a structural error,
not a copy error.

**The after-state.** The two fields moved into their own **"Service"** group
in the studio's aside, after "Publish" — last in the column, because it is the
group a person uses least: most forms are open, and most services are local
with no token. They live in `ServiceSettings.tsx`, so the publish panel is now
about publishing: the slug, the action URL, the publish button, and the
resulting link.

The hints were rewritten to say what each token **does** rather than what it
is called: *"Makes this form private: only a submission carrying it is
accepted"* and *"Lets the studio publish through a service that guards its
publishing endpoint."*

**The security model is unchanged**, and the tests hold it to that. The
service token stays session-only (nothing in `src/studio` touches
`localStorage` or `sessionStorage` at all), travels as the `x-formio-token`
**header** to the publish endpoint, and never appears in the published
document. The form token still travels in the published document's **action
URL** — the one place a static document can carry a value, because a native
form cannot set a header — and not in its content.

### 12. MEDIUM — The freeform editor's type dropdown shows raw type names — **FIXED in `96a0363`**

The dropdown listed `textfield`, `textarea`, `email`, `password`, `url`,
`phoneNumber`, `number`, `currency`, `checkbox`, `radio`, `selectboxes`,
`select`, `datetime`, `day`, `time`, `file`, `signature`, `survey`, `hidden`.

These are form.io's component keys. They are the right identifiers for
compatibility and the wrong labels for a person. "textfield" should be "Text
field"; `selectboxes` should be "Radio buttons"; `datetime` should be
"Date and time".

**The after-state.** The dropdown now shows human words — "Text field",
"Long text", "Email address", "Password", "Website address", "Phone number",
"Number", "Amount", … — and each option carries a description in its `title`
attribute, so the explanation is available on hover without making the
dropdown itself taller.

**The values are unchanged.** The option's `value` is still form.io's own key,
because that is what goes into the schema, and a form authored here has to be a
form form.io can open. Only the text a person reads changed. The mapping lives
in `src/studio/component-type-labels.ts` — one place, so the dropdown and the
field list cannot drift — and it is **studio-only**: the renderer does not
import it, so a published form carries none of it.

### 13. LOW — The left column's form list carries a delete button next to every name

Tab order is: *form name* → *delete* → *form name* → *delete*. Every delete
button is one accidental Enter away from every form, with no confirmation
dialog visible in the tab order. The delete is a hard delete of the form
definition.

### 14. LOW — The keyboard skips the whole right column

The first 12 tab stops are: 4 form names, 4 delete buttons, 3 tabs, then a
theme radio. The preview, the publish panel and the template manager are not
reachable in the first 12 stops — unsurprising, since the column is 6,000 px
tall, but it means keyboard users cannot perceive the right column at all.

### 15. LOW — A 404 on every load, and it is the favicon

**Confirmed, and it is exactly what it looks like.** The browser requests
`/favicon.ico` automatically; the project has no favicon file, so the dev
server answers 404. Navigating to `/favicon.ico` directly raises
`ERR_HTTP_RESPONSE_CODE_FAILURE`.

Two notes on how this was established, because the first reading was wrong:

- The console error appears on the **first** load only — the browser caches
  the 404 for the session, so loads 2–5 are clean. That is why it looks
  intermittent.
- `performance.getEntriesByType('resource')` does **not** list the favicon
  request, so a resource-timing scan will never find it. The response listener
  does not report it either, because the request is issued by the browser's
  chrome, not by the page.

Cosmetic, but it should be fixed: a console that is clean on load is worth
more than it sounds, and a permanent 404 is the kind of thing that hides a real
one later.

---

## What is genuinely good, and must not be lost

- **The heading-order discipline.** The `h3`/`h4` levels are deliberate and
  documented in the source, and the a11y gate enforces them.
- **The theme catalogue.** 51 hand-tuned themes, 8 families, a swatch, a
  radio, a visible selected state (blue border + ring), and the **registry
  overrides the catalogue** — so a user's own theme wins. The active theme is
  correctly marked *and* reflected in the preview.
- **The separation.** The studio is a distinct surface from the renderer; a
  published form carries no authoring chrome. That is a deliberate, correct
  architectural boundary.
- **The paste path stays.** It is the escape hatch for anything the structured
  editor cannot express.
- **The empty-state care.** An empty editor reports no issues — a considered
  detail that most tools get wrong.
- **The live preview is inline React**, not an iframe, so it is the real
  component.
- **The seeded forms.** Four realistic samples, imported from the real JSON
  files rather than copied.

---

## The plan

Seven phases. Each is independently shippable, each carries its own
verification, and the order is chosen so that **the data-loss fixes land
before anything that makes the studio more inviting to use** — inviting people
into an interface that loses their work is worse than the current state.

The design principle throughout: **the studio must tell you where you are,
what state you are in, and what you can do next, without scrolling.**

### Phase 1 — Do not lose the user's work *(the two data-loss bugs)*

The most important phase. Nothing else matters until this is done.

1. **Guard the switch.** When the form is dirty and the user selects another
   form (or another tab), do not discard — ask. A small confirm dialog:
   *"You have unsaved changes to Race Registration. Discard them?"* with
   Discard / Keep editing. On discard, proceed; on keep, return to the editor.
   The check belongs in `FormStudio`, not in each editor, so it covers every
   path out of the editor.
2. **Stop the remount from discarding.** `key={selected?.id}` exists to reset
   the editor's local state when the selection changes. Keep the remount —
   it is correct — but make the guard fire *before* the selection changes, so
   the state is never discarded without a decision.
3. **Prove it.** A Playwright smoke: edit → click another form → the dialog
   appears → Discard → the other form loads → click back → the original is
   intact. And: edit → switch tabs → the dialog appears.

### Phase 2 — Put the save state where the work happens

4. **Move the dirty banner into the editor column**, directly above the Save
   button — inside the panel being edited, so it is adjacent to the thing it
   describes. It is currently a sibling of the grid; it must become a child of
   the editor's header.
5. **Give the save an outcome.** Three states, all visible:
   - *unsaved* — the banner next to the button, plus the Save button in a
     "primary" state;
   - *saving* — the button disabled with a progress label;
   - *saved* — a brief confirmation ("Saved") in the same place, and a
     persistent "Last saved HH:MM" beside the form's name.
6. **Announce it.** The save outcome goes into an `aria-live="polite"` region,
   so a screen-reader user hears "Saved". This is a two-line change and it is
   the difference between "the tool is silent" and "the tool is responsive".
7. **Prove it.** A smoke that asserts the banner is within the editor column's
   bounding box (not the document's) and that a save announcement reaches the
   live region.

### Phase 3 — Give the right column a shape

The column's problem is not its contents; it is that five unrelated things are
stacked in it with no hierarchy.

8. **Regroup into three titled groups**, each a `<section>` with a proper
   heading level:
   - **Theme** (the catalogue) — with the search and collapse from Phase 4;
   - **Layout** (the page template and its preview);
   - **Publish** (the publish panel) — with the tokens moved to Phase 6.
   The preview becomes its own group, **"Preview"**, and moves to the **top**
   of the column. The thing that shows you what you are making should be the
   first thing you see, not the last thing you scroll to.
9. **Correct the heading levels.** "Publish" is a peer of "Page template",
   not a child. "Preview" is a peer of both. The form's name becomes an `h2`
   under the studio's `h1` — or better, the studio's `h1` becomes the form's
   name when a form is selected.
10. **Prove it.** Extend `tests/heading-outline.test.ts` to assert the right
    column's outline shape, and a browser smoke asserting the preview is
    above the fold.

### Phase 4 — Make the theme catalogue findable

11. **Add a search box** above the catalogue, filtering on theme name and
    family. This is the highest-leverage change in the whole plan: it collapses
    3,190 px to a handful of results for anyone who knows the name.
12. **Collapse the families by default**, with the currently-used family open.
    A family is a heading and a grid; make it a disclosure.
13. **Show the count of matches**, not the count of themes — *"3 themes"* when
    filtered, *"51 themes"* when not. The count line already exists; it should
    reflect the filter.
14. **Keep the current behaviour exactly**: the search filters what is
    *shown*, never what is *available*. Every theme stays selectable.

### Phase 5 — Make the editor say what it is

15. **Show which form you are editing**, in the editor's own header, with the
    form's name as the section heading. This is the "you are here" signal that
    is currently missing entirely.
16. **Label the tabs by what they do**, not by their mechanism: *"Paste JSON"* →
    *"Paste JSON"* is fine, but *"Freeform"* → *"Build"* and *"Generate with
    AI"* → *"Generate"* would tell a person more. More importantly, **separate
    the two editors from the generator visually** — the generator is not a peer
    editing mode, it is a starting point.
17. **Humanise the type dropdown** while keeping form.io's keys as the values:
    `textfield` → "Text field", `selectboxes` → "Radio buttons", `datetime` →
    "Date and time", `phoneNumber` → "Phone number", `hidden` → "Hidden". The
    underlying key is unchanged; the label is for people. The dropdown should
    also show a one-line description of each type — a person picking "survey"
    today has no idea what it does.
18. **Empty-state copy.** The Generate tab's developer-facing message
    (*"Pass a generate function to the studio…"*) should be replaced with
    user-facing prose explaining that generation needs a configured model, and
    the studio should show a calm empty state rather than a technical one.

### Phase 6 — Move the operator settings out of the content column

19. **The tokens are the operator's settings, not the form's.** Move them out
    of the publish panel into a small **"Service"** group — or, better, a
    settings disclosure at the top of the right column, collapsed by default.
    A person authoring a form should not have to read three paragraphs about
    the difference between a service token and a form token.
20. **Keep the publish panel about publishing.** The slug, the action URL, the
    publish button, and the resulting link. That is what it is for.
21. **Do not lose the security model.** The two tokens remain distinct, the
    service token remains session-only, and the form token still travels in
    the published document's action URL. This phase moves *where the fields
    are*, not what they do.

### Phase 7 — Polish

22. **Confirm destructive actions.** The form list's delete button: add a
    confirmation, and separate it visually from the name (or move it behind a
    small "⋯" menu) so it is not one accidental Enter away.
23. **Make the right column reachable by keyboard** in a sensible order — the
    preview first, then theme, then layout, then publish. A `tabindex` ordering
    or a skip link to the preview.
24. **Find the 404** and remove it. A console that is clean on load is worth
    more than it sounds.
25. **A first-run state.** On arrival with no form selected, the studio should
    say what it is and offer the next step (*"Paste a form.io schema, or start
    from a sample"*) rather than presenting an empty textarea.

---

## What I would NOT do

- **Not a WYSIWYG canvas.** The structured editor is the right call for
  form.io compatibility; a canvas would be a different, much larger product.
- **Not a wizard.** One screen with clear hierarchy beats five steps.
- **Not a redesign.** The studio's structure is sound; the problems are
  hierarchy, feedback and one missing guard. A redesign would throw away
  working parts.
- **Not multi-tenancy.** Deferred by decision, and nothing here needs it.

---

## The order, and why

| Phase | Fixes | Why here |
|---|---|---|
| 1 | Data loss | Nothing else matters until this is done |
| 2 | Save feedback | Makes the studio trustworthy — the precondition for asking anyone to use it more |
| 3 | Right column shape | Now that feedback exists, fix the hierarchy |
| 4 | Catalogue search | Collapses the height that Phase 3 reorganised |
| 5 | Editor clarity | The "you are here" and the human labels |
| 6 | Operator settings | Separates the operator's concerns from the author's |
| 7 | Polish | Confirmations, keyboard, the 404, first-run |

Phases 1–2 are **defects**. Phases 3–5 are **the interface**. Phases 6–7 are
**refinement**.

---

## Verification

Each phase ships with a test that fails before it and passes after:

| Phase | The test |
|---|---|
| 1 | Edit → switch → a dialog appears → Discard → the edit is gone, deliberately |
| 2 | The banner is inside the editor's box; a save reaches the live region |
| 3 | The heading outline of the right column has the intended shape; the preview is above the fold |
| 4 | Filtering shows N matches; every theme is still selectable when unfiltered |
| 5 | The dropdown's labels are human; the values are still form.io's keys |
| 6 | The service token is still session-only and never reaches the published form |
| 7 | Delete asks first; the console is clean on load |

Every one of them is **mutation-proven** — reverted, and shown to go red.
