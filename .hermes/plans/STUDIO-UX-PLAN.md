# The studio as an interface — a usability plan

**Status:** all seven phases shipped, each with a test that fails before the
change and passes after it, each mutation-proven by reverting the change and
showing the test go red. Every phase is committed and pushed on its own.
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
| — | The critical assessment | **done** | `307b581` |
| — | The goal contract + the gate | **done** | `d34cc69`, `d885056` |
| 1 | The two data-loss bugs | **done** | `558152e` |
| 2 | The save state, next to the work | **done** | `0850d81` |
| 3 | The right column gets a shape | **done** | `67e9945` |
| 4 | The theme catalogue becomes findable | **done** | `466d53d` |
| 5 | The editor says what it is | **done** | `96a0363` |
| 6 | The operator settings move out of the content column | **done** | `d4a8ecd` |
| 7 | Polish | **done** | `f3d1858` |
| 8 | The page itself | **done** | `157d072` |
| 9a | The appearance - the theme/template seam | **done** | `eb5ab49` |
| 9b | The centre pane | **done** | `f31d489` |
| 9c | The catalogue's button contrast | **done** | `1f27948` |
| 9d | The Layout tab's page-layout preview | **done** | see the commit |
| 10 | New forms, and a wizard that renders | **done** | see the commit |
| 11 | The new form reaches every browser, and it can be taken away | **done** | see the commit |
| 12a | The prototype-pollution hole in the hosted path | **done** | `d156c4c` |
| 12g | `customConditional` is translated, not evaluated | **done** | `27d48f9` |

> **Phase 12** is the hosted-submission programme. Its plan is
> `.hermes/plans/HOSTED-SUBMISSION-PLAN.md`; the phases are 12a-12f plus
> **12g**, which was added after the fact-anchoring audit showed that
> `customConditional` was being dropped at parse time. Phase 12g ships
> **together with 12d's document half**, because the translator alone
> would have made the published document omit eight fields.

---

## How to run this as a hermes goal

This plan is executable as a hermes goal. The contract is in
[`STUDIO-UX-GOAL.txt`](STUDIO-UX-GOAL.txt), and it parses against the real
`hermes_cli.goals.parse_contract` — all five fields (outcome, verification,
constraints, boundaries, stop when) come back populated.

**Set the goal:**

```
/goal <the contents of STUDIO-UX-GOAL.txt>
```

**Add the gate** — one command, and it must pass before the goal can be
declared done:

```
/goal gate add cd /d E:/github/formio-renderer && python scripts/studio-ux-gate.py
```

**The gate command must be cmd.exe-safe.** Hermes runs a gate with
`subprocess.run(command, shell=True)`, and on Windows `shell=True` is
cmd.exe — which does not understand a POSIX path. `cd /d E:/...` is
required: `cd /e/...` fails, and `cd E:/...` cannot change drives
without the `/d`. The command above is verified to exit 0 under cmd.exe.

**Installing a multi-line contract is three things that are easy to get
wrong.** The contract must stay multi-line — `parse_contract` splits on
line boundaries, so a one-line contract parses with all five fields
*empty*, and the goal installs with no contract at all. A paste of more
than 5 lines is collapsed into a `[Pasted text #N]` placeholder, and it
is the placeholder that reaches `/goal`, so the contract has to arrive in
chunks of fewer than 5 lines. Between chunks, a trailing `\` followed by
Enter inserts a newline instead of submitting. The goal is then set by
the `/goal` dispatch itself: the live goal manager caches its state and
never reloads it from the database, so writing the goal row directly
proves the round trip but does not install anything.

**Why one gate and not several.** The goal's `verification` field names
the individual checks (the test suite, the typecheck, the a11y gate, the
browser gates); the gate is the single deterministic command that runs
them. A goal with several gates fails on the first one, so the operator
never learns which check actually broke; one gate reports every check and
its own exit code.

**The gate's exit codes carry meaning:**

| Code | Meaning |
|---|---|
| 0 | every check passed |
| 1 | a check failed — **the work under test is wrong** |
| 2 | blocked — **the environment is not ready** (not a work failure) |

The distinction is load-bearing. The a11y gate and the browser gates need
the dev server on 5196; a gate that fails because a server was not started
is a gate that gets disabled. So `scripts/studio-ux-gate.py` starts the
server if it is not up, waits for it, and reports a blocked environment as
exit 2 rather than as a failed accessibility scan.

**The gate was red before Phase 1, on purpose, and is green now.**
`scripts/studio-data-loss.py` asserts the *fixed* behaviour, so it failed
on the tree as it stood before Phase 1 — that failure named Phase 1's
unfinished work, which is the evidence the gate bites. A gate that passes
before the work proves nothing.

Phase 1 landed in `558152e`. The gate is now green, and it stays
meaningful because it is still proven non-vacuous: against the pre-fix
code it reports 5 failures and exits 1, naming the checks that failed.
**Each later phase must add its own gate on the same pattern** — assert
the fixed behaviour, prove it red before the phase, green after.

**The gates are local-only.** CI runs on Linux and has no Chromium, so the
Python gates do not run in CI today. The vitest suite does.

**The turn budget.** `goals.max_turns` is **60** in `E:\hermes\config.yaml`,
which is comfortable for seven phases. The class default is 20, and a goal
created without that setting would run out of turns around phase 3 — each
phase spends several turns on implementation, the test, the mutation proof
and the commit. The goal inherits the configured value; there is nothing to
set per-goal.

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

## Phase 8 — The studio as a professional surface

Phases 1–7 fixed the studio's **information architecture** and its
**content ordering**. They did not touch the **page**: the grid, the
header, the column balance and the type stack were never the subject of
the plan, and they do not pass a professional review.

### 8.0 The measurements this phase is built on

Measured at 1600x1000 against the built bundle, 2026-12-10:

| Measure | Value | Reading |
|---|---|---|
| Right column height | 3,717 px | Six groups in one stream |
| Right column controls | 104 | vs 8 in the list, 8 in the editor |
| Group heights | 554 / 1,079 / 479 / 453 / 384 / 735 | No shared rhythm |
| Editor column bottom | y = 772 | The centre column ENDS here |
| Right column bottom | y = 3,810 | 3,038 px of void between them |
| Page scroll height | 3,834 px | One document, not three panes |
| `aside` overflow-y | `visible` | The column cannot scroll alone |
| Header height | 69 px | |
| Header border-bottom | `0px none` | Not chrome — a floating title |
| Header padding | 8 px | vs the columns' 24 px — misaligned |
| Header position / background | `static` / `transparent` | |
| Buttons rendering in Arial | 4 | The `\u2026` menu buttons do not inherit the body font |
| `@font-face` in the studio | 0 | Montserrat + Fira Code resolve only by being installed locally |
| `document.fonts` faces | 0 | No webfont is loaded; `system-ui` is the real fallback |

Freeform rows, measured at 1280 px:

| Measure | Value |
|---|---|
| `.fx-field-list__row` width | 500 px |
| Row 1 children | Label (250) · Type (172) · then Section/Required/tools WRAPPED |
| Row 2 children | Label--grow (320) · Type (172) · Section (250) · Required (86) · tools (88) |
| Field start x | 330 on some rows, different on others |
| `sw` vs `cw` on `.fx-field` | 276 vs 250, 346 vs 320 — content exceeds the box |

### 8.1 The preview becomes the centre

**The operator's question is "what does this form look like?"** and the
answer should be the thing they are looking at. The editor is the
transient thing; the preview is the permanent focal point.

So the centre column becomes a **two-up working surface**: the editor on
the left of the centre column, the live preview beside it. Both are
always visible, both are always live, and neither is 3,000 px below the
other.

- The centre column is a nested grid: `editor | preview`, side by side.
- The preview moves out of the right column and into the centre.
- The preview stops being collapsible — it is the focal point now, and a
  focal point that can be hidden is not one. (The Hide/Show toggle goes
  with it.)

### 8.2 The right column becomes a sectioned inspector

Five groups, one visible at a time, chosen by a tab strip:

    Design | Layout | Publish | Service | Templates

- **Design** = the Theme group (the catalogue and the user's templates).
- **Layout** = the page template and the starting point.
- **Publish** = the publish panel.
- **Service** = the two operator tokens.
- **Templates** = the template manager.

The inspector is a `tablist`/`tabpanel` pair, keyboard-navigable, with
`aria-controls` pointing at the visible panel — the same pattern Phase 5
used for the two authoring modes, so the studio has one idiom for
"choose one of several, show one".

**Why tabs and not an accordion.** An accordion still stacks: all five
groups would still be in one 3,700-px column, and the eye would still
have to find the one it wants. Tabs make the column's height a function
of the largest single group (the theme catalogue, ~1,079 px), not of the
sum.

**The theme catalogue is still the tallest group.** That is why Phase 4's
search and collapsed families matter — with the catalogue inside a tab,
its 1,079 px is the column's height, and the search is what makes that
navigable.

### 8.3 Three panes that actually behave like panes

The columns get their own scroll. The shell becomes a fixed-height flex
row; each column scrolls inside itself.

- `align-items: start` goes away — the columns stretch to the shell's
  height and scroll internally.
- The form list is already `position: sticky`; that becomes moot once
  the column scrolls itself.
- This removes the 3,038-px void: scrolling the editor never leaves a
  grey band down the middle.

### 8.4 The header becomes chrome

- A bottom rule, so the title is separated from the work.
- The same 16 px horizontal rhythm as the columns, so the h1's left edge
  and the columns' left edges align.
- The title keeps the form's name; the subtitle keeps the counts.

### 8.5 One type stack, and no Arial buttons

The studio's `Montserrat` / `Fira Code` declarations resolve only because
they are installed on the author's machine. On any other machine they
fall back to `system-ui` silently. The published end-user surface already
uses a system stack.

- The studio collapses onto the same system stack the published surface
  uses: `system-ui, -apple-system, 'Segoe UI', Roboto, …`.
- The heading weight carries the hierarchy instead of a second typeface.
- `.fx-button` gets `font-family: inherit` — which is why the four `\u2026`
  buttons are in Arial today. `font-family: inherit` on the button is a
  one-line fix for a visible defect.
- The mono stack becomes `ui-monospace, 'SF Mono', Menlo, Consolas,
  monospace` — the same fallback chain the published surface uses.

### 8.6 The Freeform rows get a grid

Every field row is a **named-column grid**, not a wrapping flex row:

    Label | Type | Section | Required | tools

- The cells sit on the same vertical lines on every row at every width.
  A row that runs out of width stacks; a row that fits does not.
- The tools cell is its own column, so the up/down/delete buttons are
  vertically aligned with the row's controls rather than with whatever
  happened to wrap.
- Below ~900 px the row becomes a stacked form (label above value), the
  standard narrow-viewport behaviour.
- `minmax(0, …)` on the flexible columns so a long label cannot force
  the row wider than its container — this is what the 276-vs-250
  overflow is.

### 8.7 What this phase does NOT do

- **No new features.** Everything here is arrangement.
- **No change to the form.io schema.** The `value` on the type dropdown
  stays form.io's key.
- **No change to the published surface.** The end-user renderer is not
  touched by any of this.
- **No change to the security model.** The service token still lives in
  React state and travels as a header.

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
| 8 | The page itself | The information architecture is right; the page is not yet professional |

**Phases 1–2 are defects. Phases 3–5 are the interface. Phases 6–7 are
refinement. Phase 8 is the page itself — the last phase is the one that
makes it look like a product.**

Phase 2 sits second deliberately: once the data loss is fixed, the next
question a person asks is "did my save work?", and the studio cannot answer
it. Fixing the layout before the feedback would make the studio more
inviting to use while it still could not say whether the work was saved.

---

## How to work: commit often, and never lose the data

### Commit after every phase

**One commit per phase, pushed immediately.** Seven phases means at least
seven commits, and each one must be pushed on its own — never batched, never
left sitting uncommitted while the next phase starts.

The reason is not tidiness. This is a **seven-step refactor of one
interface**, and the whole risk of it is that a change in phase 4 quietly
undoes phase 1's fix. If each phase is a separate commit, that regression
is a one-line `git diff` between two SHAs. If the phases are one commit,
it is a bisect through 2,000 changed lines.

So:

1. Finish a phase's change **and its test**.
2. Run the gate (`python scripts/studio-ux-gate.py`) — it must be green.
3. Mutation-prove the new test: revert the change, show the test goes
   **red**, restore it, show it goes **green** again.
4. Write the commit message to a file under `E:/TEMP` and commit with
   `git commit -F "E:/TEMP/<name>.txt"`.
5. **Push as a standalone command** — `git push origin main` on its own,
   never chained with another command. A chained push can fail silently
   behind a hook, and an unpushed commit is a commit the next session
   cannot see.
6. Update this plan's `## Progress` table with the phase, its test and
   the commit SHA, and commit **that** with the phase's commit.

The commit message states **what changed and why**, in the repo's existing
style. The gate result and the mutation proof go in the message body — they
are the evidence that the phase is actually done.

**Never leave more than one phase uncommitted.** If a phase turns out to be
too big, split it into smaller commits rather than accumulating a
half-finished phase in the working tree.

### If a database is ever introduced: back it up before the schema changes

**This plan introduces no database.** The studio persists its forms and
templates in `localStorage` (`formio-renderer.forms`,
`formio-renderer.templates`) and the service stores submissions as JSON
files under `.formio-data/`. Nothing here changes that, and the seven
phases need no schema at all.

But the rule is stated now, because the moment a database appears — a
server-side store for forms, a real submissions table, a move from
`localStorage` to something durable — the rule is already in force:

> **Before any schema change, take a backup and verify it by reading it
> back.** A backup that has not been read back is a file at a path, not a
> backup.

Concretely, if a phase ever introduces a database:

1. **Back up first**, before the migration or schema change runs — not
   after. The pre-change state is the only rollback path.
2. **Verify the backup**: it exists, it is non-empty, and its row count
   matches the live database. A 0-byte backup of a non-empty database is
   not a backup.
3. **Record what was backed up and where** in the commit message, along
   with the restore command.
4. **Keep the backup.** Do not delete it because the change succeeded —
   the backup exists because rollback is a *possibility*, not because
   rollback is currently needed.
5. **A "continue" or "go ahead" is not an authorisation to skip the
   backup.** Only an explicit statement that the data is disposable waives
   it, and that waiver gets recorded.

The full protocol — including the multi-database case, the
verify-restore drill, and the recovery sequence if a restore is needed —
lives in the **`db-backup-before-destroy`** skill. Load it before any
schema change.

This project has **no standing backup schedule** because it has no
database to schedule one for. If a database is introduced, that changes:
the standing layer (scheduled dump, container-recipe capture, off-host
copy, verify-restore drill) becomes part of the work, not a follow-up.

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


### 8.9 What shipped — `157d072`

Every item above is done, and each was measured before and after.

| | Before | After |
|---|---|---|
| Page height | 4,600+ px | **1,083 px** |
| The void below the editor | **3,038 px** | none |
| The live preview's position | **y = 5,701**, last thing in a column of 104 controls | **y = 185**, beside the editor in the centre |
| The right column | 6 groups stacked, 3,717 px, no shared rhythm | **5 tabs, one section at a time** |
| The freeform row | wrapping flex; the tool buttons aligned with the **checkbox** | a **grid**; one baseline per row; columns aligned at every width |
| The type dropdown | `'Text fi...'`, `'Numb...'`, `'Email ...'` | full text, measured against the longest option |
| The `⋯` buttons | **Arial** — the UA default | one stack, inherited |
| The heading font | Montserrat, with no `@font-face` in the repo | `--fx-font`, used by the studio and the published surface alike |

**Two things the plan did not anticipate.**

1. **The studio's own chrome was outside the border-box rule.** The rule
   is scoped to `.fx-form` — the published form's root. The studio's
   inputs are not inside a `.fx-form`, so every studio input's padding
   and border sat **outside** its declared width. That was the actual
   cause of the freeform row overflowing its container by 26 px at
   every width — not the flex layout. The rule now covers `.fx-studio`
   as well.

2. **A `<select>` reports its own width as `scrollWidth`.** The
   standard overflow check therefore never fires for it: the text is
   simply cut off, with no overflow to detect. The gate measures the
   **longest option's text** against the select's usable width, using a
   canvas at the select's own font. `max-content` was also not enough
   on its own — it measures the text, not the text plus the select's
   padding, border and arrow.

**The gate.** `scripts/studio-page-layout.py` — **32 checks**, and the
11th in the aggregate.

| Mutation | Checks that went red |
|---|---|
| M1 — the freeform row reverted to `flex-wrap` | **6** |
| M2 — the preview moved back into the right column | **7** |

M2 reds include `there is a live preview` and `the page has no void
below the editor` — the two checks that name the complaint that started
this phase.

**Verification.** 722 passed / 1 skipped / 46 files · typecheck 0 ·
a11y 10/10 on five surfaces, no skips · aggregate gate 11/11 under
`cmd.exe` · page-layout gate 32/32.

**No new database**, so no schema change and no backup.



### 9.9 What 9c shipped — `1f27948`

The catalogue's button contrast. 146 of the shared catalogue's 306
themes failed WCAG AA on their primary button - the commonest case a
shared cyan accent on a dark surface with a white label, 1.81:1 where
AA needs 4.5:1. In the studio that read as a bright cyan Submit
button with white text on it, and field labels rendered in the accent
colour.

The decision was to derive the label LOCALLY, in this renderer, when
the theme is applied. The boundary is the point: the theme's ACCENT
is the brand's colour and is never touched. Only the LABEL on it is
derived, so that it is readable against the accent that was actually
chosen.

Measured across the whole catalogue:

  before   146 of 306 fail AA (worst 1.81:1)
  after      0 of 306 fail AA (worst 4.50:1)
  146 labels derived, converging on 5 distinct colours

`src/core/theme/contrast.ts` computes the WCAG 2.1 luminance and
contrast ratio and picks the theme's own label when it is readable,
otherwise whichever end of the near-black/near-white range clears the
threshold - and if both clear, the one with the better ratio. For a
mid-tone accent, where neither end clears, the label takes the
accent's own hue and saturation and is walked along its value axis.

That second rule is not the obvious one. "The opposite end of the
accent's lightness" is WRONG: a mid cyan at luminance 0.235 is closer
to black than to white and so suggests a dark label - but a dark label
reaches 4.83:1 there while a light one reaches only 3.68:1. Both ends
have to be MEASURED.

Gates: `scripts/studio-catalogue-contrast.py` (8 checks), wired into
the aggregate. It measures the catalogue by importing the project's
OWN modules, so the number comes from the shipped code rather than
from a second implementation of the maths. Unit tests:
`tests/theme-contrast.test.ts` (13).

Mutation proof: M1 the derivation is switched off (2 red), M2 the
derivation also moves the ACCENT (3 red), M3 the label is derived but
the on-accent text is not (1 red).

---

## Phase 9 — The theme/template seam, and the centre pane

Phase 8 made the page professional. This phase answers the three
things raised in the second review, plus what the measurements turned up
alongside them.

### 9.0 The measurements this phase is built on

Measured 2026-12-10 against the built bundle at 1600x1000, plus a
sweep of the 306-theme catalogue.

| Measure | Value | Reading |
|---|---|---|
| Published document's `--fx-background` after a dark catalogue theme | `#f7f8fa` | The published form is **light** while the studio preview is dark |
| Live preview's `--fx-background` after the same theme | `#000f20` | The studio preview is correct |
| Layout tab's page-preview iframe `--fx-background` | `#f7f8fa` | The page preview ignores the theme |
| Theme → template → theme round trip | dark → light → dark | The **theme is destroyed** by picking a template |
| Primary-button contrast, Arctic Dark | **1.81:1** | Fails WCAG AA (needs 4.5:1) |
| Catalogue themes failing AA on the primary button | **146 of 306** | 48% of the catalogue |
| Upstream `noetroniq-ux-registry` themes failing the same test | 68 of 102 | The failure is **inherited**, not introduced here |
| Centre pane: editor / preview | 616 px / 288 px | The preview is **32%** of the focal area |
| Centre pane: mode strip | 920 x 38 px | Three modes, one of which is the common case |
| Freeform panel height | 920 px | The tallest mode; the other two are 579 and 318 |

### 9.1 Finding 21 — theme and template write the SAME field

`CataloguePicker` and `TemplatePicker` both call
`registry.update(selected.id, { templateId })`. `FormDefinition` has one
`templateId`, so the theme picker and the template picker are two
writers of one value, and the last click wins.

Measured: pick Arctic — Dark → `--fx-background: #000f20`. Pick
NOETRONIQ Light → `#f2f5f9`. Pick NOETRONIQ Dark → `#001f3f`. The
theme chosen two steps earlier is gone, with no indication that it was.

The intent was already right in the model — `FormTemplate` has an
`overridesCatalogueTheme` field, and `resolveTemplate.ts` documents that
a template made from a catalogue theme "FOLLOWS that theme's colours
rather than freezing a copy of them". The mechanism exists; the
writers do not use it. Picking a theme should make a template that
*overrides* it, not overwrite the form's template id.

**This is the defect the user saw.** A dark theme and a template are
not two layers; they are two names for one slot.

### 9.2 Finding 22 — the page preview and the published document ignore the theme

`PageTemplateEditor` calls `previewDocument(html, title)` with **no
theme argument**, so `themeCss(undefined)` emits the default light
tokens.

`PublishPanel` looks the template up **only** in `availableTemplates`
— the user's own templates. A catalogue theme id
(`catalogue:nq:arctic:dark`) is not in that list, so `template` is
`undefined`, so `theme: template?.tokens` is `undefined`, so the
published document gets default light tokens.

The command line gets this right. `scripts/publish-form.mjs` resolves
`catalogueThemeForId(themeId)` first and falls back to
`getTemplate(themeId)`. **The same publish logic produces a themed
document from the shell and an unthemed one from the studio.** The
studio's `resolveStudioTemplate` already knows how to resolve a
catalogue theme — the publish panel just does not use it.

So a user who applies a dark theme in the studio sees a dark preview
and publishes a light document.

### 9.3 Finding 23 — 48% of the catalogue fails WCAG AA on the primary button

`accentPrimary` + `accentOnPrimary` are the button's colours. In dark
modes the accent is a bright cyan or blue and the label is white.

Arctic Dark: `#22d3ee` behind white text = **1.81:1**. AA needs
4.5:1 for body text and 3:1 for large text; a button label is body
text.

**146 of 306 themes** fail. The upstream `noetroniq-ux-registry` fails
the same test on 68 of its 102 accent-bearing themes, so the defect is
inherited from the source catalogue rather than introduced by this
renderer. This is a catalogue-wide decision, not a studio fix — see
9.6.

### 9.4 Finding 24 — the Layout tab has its own preview, in the wrong place

The Layout tab carries a **346 x 220 px iframe** — a second, smaller
render of the page — inside the 380 px right column, while the real
live preview sits in the centre. Two previews of the same form, at two
different sizes, showing different themes, in two different columns.
The right-hand one is the one that is wrong (Finding 22), and it is the
one a person is looking at when they open Layout.

### 9.5 Finding 25 — the mode strip is always visible and the centre is narrow

The mode strip is a full-width 920 x 38 px row above the editor, and
the centre pane splits **616 px editor / 288 px preview**. The preview —
the focal point — gets 32% of the centre.

The strip carries three modes: Paste JSON, Freeform, Generate with AI.
Measured panel heights: **Paste JSON 579 px, Freeform 920 px, Generate
318 px**. Freeform is both the tallest mode and — per the brief — the
one an end user will use most as this evolves.

The user's own read is that the strip does not need to be always
visible. That is right, and the reason is measurable rather than
cosmetic: the strip's own control row plus the tab strip is 76 px of
chrome above the content, and in the Freeform mode — the common case —
those 76 px are 8% of the vertical space the editor actually has.

### 9.6 The decisions

**Decision A — the theme/template seam (no question, this is a defect).**
Separate the two writers. Picking a catalogue theme writes a template
that *overrides* that theme, using the `overridesCatalogueTheme`
mechanism that already exists. Picking a template stops clobbering the
theme. This is a bug fix with a documented model behind it.

**Decision B — the theme/template collision.** A form has one visual
identity. Two mechanisms that both write it is the bug. The fix: one
canonical "Appearance" model where the theme and the template are two
*fields* of one choice, not two competing writers.

**Decision C — the centre pane.** The user asked for the Layout page
preview to be integrated with the centre preview, for the mode strip not
to be always visible, and noted Freeform as the common case. That is a
layout change with a real trade-off, so it is put to the user below
rather than decided here.

**Decision D — the catalogue's button contrast.** 146 themes fail AA.
Fixing it in this repo means either (a) correcting `accentOnPrimary`
per theme at catalogue-generation time — which changes the published
catalogue and affects every consumer of `noetroniq-ux-registry`, or
(b) correcting it in this renderer's `themeCss` by deriving a readable
on-accent colour when the pair fails. (b) is local and safe; (a) is
correct but is a change to a shared artefact. **Recommendation: (b)**
— derive the on-accent colour locally, and report the 146 upstream
failures to the registry owner separately.

### 9.7 The plan

1. **Phase 9a — the theme/template seam.** One appearance model; the
   theme and the template stop competing; the page preview and the
   published document both render the resolved theme.
2. **Phase 9b — the centre pane.** The Layout page preview moves into
   the centre pane; the mode strip stops being permanent; the preview
   gets the room it needs. *(scope set by the user's answer below)*
3. **Phase 9c — the catalogue's contrast.** A readable on-accent colour
   derived wherever the catalogue's pair fails AA, with a gate that
   measures all 306 themes.

Each phase ships as a work commit + a docs commit, and each gets a
browser gate wired into the aggregate.

### 9.8 What shipped — Phase 9a — `eb5ab49`

**The model.** `FormDefinition` gains a `themeId`, so the theme and the
template are stored separately and can be combined. A new
`src/studio/appearance.ts` owns the resolution and every surface goes
through it:

| | Decides |
|---|---|
| The **template** | the layout — surface, density, label placement — and is the fallback for anything the theme does not set |
| The **theme** | the colours, applied **over** the template |
| A template naming `overridesCatalogueTheme` | still wins — that mechanism already existed and is preserved |

The resolution is **order-independent**: the same pair resolves the same
way whichever was picked first.

**Every surface resolves through it**, so they cannot disagree: the
centre live preview, the Layout section's page preview, and the published
document.

**Measured, on the running studio:**

| | Before | After |
|---|---|---|
| Layout page preview's background | `#f7f8fa` | **`#000f20`** |
| The published document's background | `#f7f8fa` | **`#000f20`** |
| The live preview's background | `#000f20` | `#000f20` |
| Theme → template | the theme was **destroyed** | the theme **survives**; the layout follows the template |
| The studio vs the CLI | the same theme published **two ways** | they agree |

**The verification.** `scripts/studio-appearance.py` — **16 checks**, the
12th gate in the aggregate. `tests/studio-appearance.test.ts` — **9 unit
tests** on the resolver, including the order-independence property and
the rule that the theme must never change the template's layout options.

The gate was proven against the defect in **three** directions, each
mutated and each caught:

| Mutation | Checks that went red |
|---|---|
| M1 — the Layout preview drops the theme again | **2** |
| M2 — the publish panel resolves from the user's list only | **2** |
| M3 — the catalogue picker writes `templateId` again | **5** |

M1's red reads `the layout page preview and the live preview agree --
live=#000f20 layout=#f7f8fa`; M2's is the same shape for the published
document. The gate asserts on **computed styles inside the frames**, so a
surface that merely *exists* cannot pass it.

Suite: **731 passed / 1 skipped / 47 files**. Typecheck: **0 errors**.
Aggregate gate under `cmd.exe`: **12/12**.



### 9.7 What 9a shipped — `eb5ab49`

The appearance model. `FormDefinition` gained a `themeId` field, so a
theme and a template are two things rather than two writers of one
field. `src/studio/appearance.ts` owns the resolution; the theme
picker writes `themeId`, the template picker writes `templateId`, and
the two combine in either order.

Every preview surface now receives the theme: the centre live preview
(the `FormRenderer` theme prop), the Layout page preview (previously
`previewDocument(html, title)` with no theme - always the light
default), and the published document (`PublishPanel` resolved the
template from `availableTemplates`, which holds only the user's own
templates, so a catalogue theme id resolved to `undefined`).

The CLI (`scripts/publish-form.mjs`) already resolved catalogue themes
correctly; the studio now matches it, so the same theme publishes the
same way from either entry point.

Gate: `scripts/studio-appearance.py` (16 checks), wired into the
aggregate. Unit tests: `tests/studio-appearance.test.ts` (9).

Mutation proof: M1 the Layout preview drops the theme (2 red), M2 the
publish panel resolves from the user's list only (2 red), M3 the
catalogue picker writes `templateId` again (5 red).

### 9.8 What 9b shipped — `f31d489`

The centre column. It was a side-by-side split — 616 px of editor
beside a 288 px preview — so the studio's primary surface was its
smaller one, and the Layout panel's secondary page preview (346 px)
was WIDER than the primary. The mode switcher was a permanent
full-width band above the column.

Now: the preview is at the TOP of the centre column at 920 px; the
editor is beneath it and scrolls inside itself; the mode switcher is
the editor's own header at 349 px; and the Layout page preview is in
the centre column at 886 px, appearing when the Layout section is
being inspected.

Both previews render through one implementation,
`src/studio/PageLayoutPreview.tsx`, which uses the published
document's engine.

The stacking cost was measured, not assumed: the preview's growth put
the editor's unsaved-changes banner 27 px outside the visible column.
The preview is capped at 42vh and scrolls internally; the editor takes
the rest and scrolls internally. The banner's VISIBILITY is a gate
check, because "the banner exists" is not "the banner can be seen".

Gates: `scripts/studio-centre-column.py` (22 checks), wired into the
aggregate; the save-state gate gained a visibility check. Unit tests:
`tests/studio-centre-column.test.ts` (7).

Mutation proof: M1 the work column loses its height constraint (the
banner is present but not visible — 1 red), M2 the page preview goes
back to the inspector column (3 red), M3 the preview loses its height
cap (2 red).
