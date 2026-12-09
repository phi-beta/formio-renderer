# The studio as an interface — a usability plan

**Status:** not started. The assessment is done; nothing is built.
**Date:** 2026-12-09
**Repo:** `E:\GitHub\formio-renderer`
**Assessment:** [`docs/studio-ui-assessment.md`](../../docs/studio-ui-assessment.md)

---

## What this is

The studio works. Every capability it claims is present, the create/rename/
duplicate/delete loop is sound, the theme catalogue is genuinely good, and the
accessibility work is better than most comparable tools.

What it does not do is **behave like a tool**. It behaves like a set of panels
that happen to share a page. A person arriving for the first time would not
know where the form they are editing lives, whether their work is saved, what
the large thing on the right is for, or which of the three tabs is the one
they want.

Two of the findings are **data-loss bugs**, not design preferences. They are
the first two phases.

This plan assumes **no WYSIWYG canvas** — the structured editor is the right
call for form.io compatibility, and a canvas would be a different, much larger
product. It assumes **no multi-tenancy** (deferred by decision). Everything
else is about hierarchy, feedback, and one missing guard.

---

## Progress

| Phase | What | State | Commit |
|---|---|---|---|
| — | The critical assessment | **done** | this commit |
| 1 | The two data-loss bugs | **not started** | — |
| 2 | The save state, next to the work | **not started** | — |
| 3 | The right column gets a shape | **not started** | — |
| 4 | The theme catalogue becomes findable | **not started** | — |
| 5 | The editor says what it is | **not started** | — |
| 6 | The operator settings move out of the content column | **not started** | — |
| 7 | Polish | **not started** | — |

---

## The measurements this plan is built on

Every number was measured from the live DOM, not read from the source.

| Measure | Value |
|---|---|
| Page height | **6,274 px** — seven screen-folds |
| Right column | **6,157 px** |
| Centre column (the editor) | 619 px |
| Left column (the form list) | 438 px |
| The live preview's position | **y = 5,701** — last in the column |
| The unsaved-changes banner's position | **y = 6,266** |
| The Save button's position | **y = 651** |
| Distance between them | **5,615 px** |
| Themes rendered at once, unfiltered | **51** (3,190 px of swatches) |

---

## Phase 1 — Do not lose the user's work

**The two findings that matter most.** Nothing else in this plan is worth
doing until these are done, because they are the difference between a tool
people trust and a tool they lose work in.

### 1.1 Guard the switch out of the editor

**The defect.** Edit a form, click another form in the list, click back: the
edit is gone. No warning, no prompt, no undo. The same happens if you switch
tabs — paste JSON → Freeform → Paste JSON loses the paste. The tab switch is
the *most likely* accidental action in the whole interface, because a person
clicks "Freeform" to see the structured view of what they just pasted.

**The mechanism** (two lines, in `src/studio/FormStudio.tsx`):

- line 258 — `onSelect` calls `setDirty(false)`, clearing the unsaved-changes
  banner *before* anything asks the user;
- line 302 — `<SchemaEditor key={selected?.id ?? 'new'}>` remounts the editor
  on selection, discarding the component's local `text` state.

The dirty flag exists and works. It is thrown away without ever being
consulted.

**The fix.** The guard belongs in `FormStudio`, not in each editor, so it
covers every path out of the editor:

- a single `confirmDiscard()` helper, called before any action that would
  unmount the editor — a selection change *and* a tab change;
- a small confirm dialog: *"You have unsaved changes to Race Registration.
  Discard them?"* with **Discard** and **Keep editing**;
- on Discard, proceed; on Keep editing, return to the editor with the state
  intact;
- the remount stays — it is correct — but the guard fires **before** the
  selection changes, so the state is never discarded without a decision.

**The test.** A Playwright smoke: edit → click another form → the dialog
appears → Discard → the other form loads → click back → the original is
intact. And: edit → switch tabs → the dialog appears.

**Mutation-proof it.** Remove the guard call → the smoke must go red.

---

## Phase 2 — Put the save state where the work happens

### 2.1 Move the dirty banner into the editor column

**The defect.** `.fx-studio__dirty` is rendered as a **sibling of the grid**,
after `</div>`, so it lands *below the entire 6,274 px page* — at y = 6,266,
while the Save button is at y = 651. A user who edits a field and looks for
the warning finds it at the very bottom of the document, below 6,000 pixels of
theme swatches.

**The fix.** Make the banner a child of the editor's own header, directly
above the Save button. It must be adjacent to the thing it describes.

**The test.** Assert the banner is inside the editor column's bounding box,
not the document's.

### 2.2 Give the save an outcome

**The defect.** After clicking "Save form": the dirty banner disappears, and
nothing else happens. No "saved", no toast, no live-region announcement, no
change to the button. The only evidence the save worked is that the unsaved
banner vanished — which is exactly what a *failed* save would also do.

**The fix.** Three visible states, in the same place as the Save button:

- **unsaved** — the banner, and the Save button in its primary state;
- **saving** — the button disabled with a progress label;
- **saved** — a brief "Saved" confirmation, plus a persistent *"Last saved
  HH:MM"* beside the form's name.

### 2.3 Announce the save

For a screen-reader user there is currently **nothing at all**: the only
`aria-live` region on the page carries the dirty banner, and when the banner
goes away there is nothing to announce. Put the save outcome in an
`aria-live="polite"` region.

This is a two-line change and it is the difference between "the tool is
silent" and "the tool is responsive".

**The test.** A save reaches the live region; the banner is inside the
editor's box.

---

## Phase 3 — Give the right column a shape

The column's problem is not its contents. It is that five unrelated things are
stacked in it with no hierarchy, and the one that matters most is last.

### 3.1 Three groups, and the preview moves to the top

The column currently stacks: theme catalogue (3,190 px) → theme detail (531)
→ page template (413) → publish (708) → templates (657) → **live preview
(532)**.

Regroup into three titled `<section>`s, each with a correct heading level:

- **Theme** — the catalogue (with Phase 4's search and collapse);
- **Layout** — the page template and its preview;
- **Publish** — the publish panel (tokens move out in Phase 6).

And **the preview becomes its own group, "Preview", at the top of the
column.** The thing that shows you what you are making should be the first
thing you see, not the last thing you scroll to.

### 3.2 Correct the heading levels

The current outline:

```
h1  Form studio
  h2  Presentation
    h3  Blue … Chrome        (8 families)
    h3  Page template
      h4  Preview
      h4  Publish             ← Publish is nested under Page template
    h3  Templates
h1  Race Registration         ← the form's own name, last
```

Two problems:

- **"Publish" is an `h4` under "Page template"**, so the outline claims
  publishing is a sub-topic of the page template. It is a top-level task.
- **`h1 Race Registration`** — the form being edited is a second `h1`, buried
  at the end, in a column a person may never scroll to. A screen-reader user
  navigating by heading reaches the studio's chrome long before they reach the
  form they are editing.

**The fix.** "Publish" is a peer of "Page template". "Preview" is a peer of
both. The form's name becomes the studio's `h1` when a form is selected (the
app name becomes a subtitle) — or at minimum an `h2` directly above the
editor.

**The test.** Extend `tests/heading-outline.test.ts` to assert the right
column's outline shape.

### 3.3 Rename "Presentation"

"Presentation" is one of five things in that column, and arguably the least
central. The new grouping names each thing, so the umbrella heading can go.

**The test.** A browser smoke asserting the preview is above the fold.

---

## Phase 4 — Make the theme catalogue findable

The catalogue is a 3,190-px block of 51 swatches in 8 family sections. To
find "Arctic Light" a person scrolls. There is no search, no filter, and no
way to collapse a family.

This is the largest contributor to the column's height and the easiest to fix.

### 4.1 A search box

Above the catalogue, filtering on theme name and family. This is the
highest-leverage change in the plan: it collapses 3,190 px to a handful of
results for anyone who knows the name.

### 4.2 Collapse the families by default

A family is a heading and a grid; make it a disclosure, with the family
containing the current theme open.

### 4.3 The count reflects the filter

The count line already exists. It should say *"3 themes"* when filtered and
*"51 themes"* when not.

### 4.4 The behaviour must not change

The search filters what is **shown**, never what is **available**. Every theme
stays selectable. The registry still overrides the catalogue.

**The test.** Filtering shows N matches; every theme is still selectable when
unfiltered.

---

## Phase 5 — Make the editor say what it is

### 5.1 Show which form you are editing

The centre column's heading is "Form studio" — the app. The form's name
appears only as `h1 Race Registration` at the bottom of the right column, in
the preview. The editor is a bare JSON textarea with no indication of which
form it belongs to, and no breadcrumb.

Put the form's name in the editor's own header. This is the "you are here"
signal that is missing entirely.

### 5.2 Label the tabs by what they do

"Paste JSON", "Freeform", "Generate with AI" sit in a tab strip, but they are
not peers:

- Paste JSON and Freeform are **two editors for the same form**, with
  independent state (Phase 1 fixes the loss, but they remain two editors);
- Generate with AI is a **generator**, and in the shipped demo it is inert.

Nothing in the UI distinguishes "a tab that edits what I have" from "a tab
that creates something new". Separate the generator visually — it is not a
peer editing mode, it is a starting point.

### 5.3 Humanise the type dropdown

The dropdown lists `textfield`, `textarea`, `email`, `password`, `url`,
`phoneNumber`, `number`, `currency`, `checkbox`, `radio`, `selectboxes`,
`select`, `datetime`, `day`, `time`, `file`, `signature`, `survey`, `hidden`.

These are form.io's component keys. They are the right identifiers for
compatibility and the wrong labels for a person:

| Key | Label |
|---|---|
| `textfield` | Text field |
| `selectboxes` | Radio buttons |
| `phoneNumber` | Phone number |
| `datetime` | Date and time |
| `hidden` | Hidden |

**The keys stay as the values** — compatibility is the point. Only the label
changes. Add a one-line description per type: a person picking "survey" today
has no idea what it does.

### 5.4 The Generate tab's empty state

*"No generator is configured. Pass a generate function to the studio to enable
this path."* is developer-facing prose in a user-facing surface. Replace it
with user-facing copy that explains generation needs a configured model, and
show a calm empty state.

**The test.** The dropdown's labels are human; the values are still form.io's
keys.

---

## Phase 6 — Move the operator settings out of the content column

### 6.1 The tokens are the operator's settings, not the form's

The publish panel carries two token fields, both **session-only, for the
studio operator's own use**:

- "Form token (optional)" — placeholder *"leave empty for an open form"*;
- "Service token (optional)" — placeholder *"the service's own token, if it
  has one"*;

and three paragraphs explaining what a published form is.

Burying two operator settings inside the "Presentation" column, under prose
about publishing, is a structural error. Move them to a **"Service"** group —
or a settings disclosure at the top of the right column, collapsed by default.
A person authoring a form should not have to read three paragraphs about the
difference between a service token and a form token.

### 6.2 The publish panel is about publishing

The slug, the action URL, the publish button, and the resulting link. That is
what it is for.

### 6.3 The security model does not change

This phase moves **where the fields are**, not what they do:

- the two tokens remain **distinct**;
- the service token remains **session-only**;
- the form token still travels in the published document's **action URL** —
  the one place a static document can carry a value.

**The test.** The service token is still session-only and never reaches the
published form.

---

## Phase 7 — Polish

### 7.1 Confirm destructive actions

The form list's delete button sits next to every name. The tab order is
*name* → *delete* → *name* → *delete*, so every delete is one accidental Enter
away from every form — and the delete is a hard delete of the form definition.
Add a confirmation, and separate the button visually from the name (or move it
behind a small "⋯" menu).

### 7.2 Make the right column reachable by keyboard

The first 12 tab stops are: 4 form names, 4 delete buttons, 3 tabs, then a
theme radio. The preview, the publish panel and the template manager are not
reachable in the first 12 stops. Give the column a sensible order — preview
first, then theme, then layout, then publish — or a skip link to the preview.

### 7.3 Add a favicon

`/favicon.ico` 404s on every load. It appears in the console on the **first**
load only (the browser caches the 404 for the session), and
`performance.getEntriesByType('resource')` does not list it at all, so a
resource-timing scan will never find it. Cosmetic — but a console that is
clean on load is worth more than it sounds.

### 7.4 A first-run state

On arrival with no form selected, the studio should say what it is and offer
the next step — *"Paste a form.io schema, or start from a sample"* — rather
than presenting an empty textarea.

**The test.** Delete asks first; the console is clean on load.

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
| 7 | Polish | Confirmations, keyboard, the favicon, first-run |

**Phases 1–2 are defects. Phases 3–5 are the interface. Phases 6–7 are
refinement.**

Phase 2 sits second deliberately: once the data loss is fixed, the next
question a person asks is "did my save work?", and the studio cannot answer
it. Fixing the layout before the feedback would make the studio more
inviting to use while it still could not say whether the work was saved.

---

## What is deliberately NOT in this plan

- **No WYSIWYG canvas.** The structured editor is the right call for form.io
  compatibility. A canvas is a different, much larger product.
- **No wizard.** One screen with clear hierarchy beats five steps.
- **No redesign.** The studio's structure is sound. The problems are
  hierarchy, feedback and one missing guard — a redesign would throw away
  working parts.
- **No multi-tenancy.** Deferred by decision, and nothing here needs it.

---

## Verification

Every phase ships with a test that **fails before it and passes after**, and
every one is **mutation-proven** — reverted, and shown to go red. A test that
has never been seen red proves nothing.

| Phase | The test |
|---|---|
| 1 | Edit → switch → a dialog appears → Discard → the edit is gone, deliberately |
| 2 | The banner is inside the editor's box; a save reaches the live region |
| 3 | The right column's heading outline has the intended shape; the preview is above the fold |
| 4 | Filtering shows N matches; every theme is still selectable when unfiltered |
| 5 | The dropdown's labels are human; the values are still form.io's keys |
| 6 | The service token is still session-only and never reaches the published form |
| 7 | Delete asks first; the console is clean on load |

The browser-level checks belong in `scripts/`, alongside the existing
`scripts/a11y-live-scan.py`, and they are **local-only** — CI runs on Linux
and has no Chromium, so the Python gates do not run in CI today.

---

## One open question for the operator

**Phase 1 changes the feel of the studio.** Today, switching forms is
instant and silent. After Phase 1, switching a dirty form asks a question
first. That is correct, and it is also a change some people find irritating
after the tenth time.

The two options:

- **Ask every time** (recommended) — the simple, safe, predictable rule.
- **Ask once per session, then remember the choice** — a "don't warn me
  again for this session" affordance on the dialog.

The recommendation is to ask every time. The alternative adds a preference to
store, a way to reset it, and a path where a user has switched away
confidently and still lost work. If it turns out to be irritating in use, the
dialog is the right place to add the escape hatch — not before there is
evidence.
