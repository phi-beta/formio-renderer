# The form studio — a critical UI/UX assessment

*Assessed 2026-12-09 against the live studio at `http://127.0.0.1:5196/studio.html`,
measured from the DOM with Playwright rather than read from the source. Every
number below is a measurement; every claim is reproducible from the scripts in
`E:\TEMP\shots-run\studio-*.py`.*

---

## The verdict

> **This verdict describes the studio as it was on 2026-12-10, BEFORE any
> of the fixes.** It is kept as the record of the original review. The
> current state is at the end of this document — thirty-six findings, all
> fixed.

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

**FIXED in `f3d1858`.**

Tab order was: *form name* → *delete* → *form name* → *delete*. Every delete
button was one accidental Enter away from every form, with no confirmation
dialog visible in the tab order. The delete is a hard delete of the form
definition.

**The after-state.** The delete lives behind a **"…" actions menu** next to
each name, and the menu's "Delete form" item opens a confirmation that says
**"Delete this form?"**. Two steps, because one is not enough: the menu keeps
the delete out of the tab order, and the confirmation keeps it from being a
single click when you opened the menu by accident.

The form list's only tab stop is now the NAME. Measured on the live page
after the change:

```
1. Skip to the editor
2. Skip to the preview
3. Race Registration
4. Actions for Race Registration
5. Equipment Survey
6. Actions for Equipment Survey
```

### 14. LOW — The keyboard skips the whole right column

**FIXED in `f3d1858`.**

The first 12 tab stops used to be: 4 form names, 4 delete buttons, 3 tabs,
then a theme radio. The preview, the publish panel and the template manager
were not reachable in the first 12 stops — unsurprising, since the column is
6,000 px tall, but it meant keyboard users could not perceive the right
column at all.

**The after-state.** Two **skip links** — "Skip to the editor" and "Skip to
the preview" — are the first two tab stops. They are visible only when
focused, so they cost a sighted person nothing, and both point at targets
that exist (`#fx-studio-editor`, `#fx-studio-preview`).

The other half of the fix was Phase 3's: the preview is now the FIRST group
in the right column, so "preview first, then theme, then layout, then
publish" is the column's order and not just a plan for it.

### 15. LOW — A 404 on every load, and it is the favicon

**FIXED in `f3d1858`.**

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

**The after-state.** The studio declares `<link rel="icon" href="data:," />`,
which tells the browser there IS no icon so it stops asking — the same thing
the published documents already do. The measure is **not** "does
/favicon.ico return 200": the browser asks for that URL whatever the page
says, and it 404s on any server without the file. The measure is that the
browser makes **no favicon request** and logs **no 404**, and the console is
clean on load.

**A note on measuring it, because three instruments each miss it.** A request
listener does not see the request (the browser makes it itself, outside the
page's request stream); a response listener does not see it either; and the
resource-timing scan does not list it. The **console** is the only instrument
that shows it — and it has to be measured in a **separate browser**, because
the 404 is cached by the HTTP cache, which is shared across contexts in the
same process. A second page in the same browser never asks, so a check
measured that way passes against the defect it was written for.



---

## A second review: the PAGE, not the information architecture

**All of the fifteen findings above are closed. This section is a separate
review, and it is of a different thing.**

Phases 1–7 asked where each piece of functionality sits and in what order
it appears. They did not ask whether the **page** holds together — whether
the three columns are balanced against each other, whether the header is
chrome, or whether the type stack is one stack. The first fifteen findings
were all found by reading the rendered result against a question about
*content*. This review was of *layout*.

It found five more defects, and two of them were found by the user rather
than by me.

### 16. CRITICAL — The right column was one unbounded stack, and it left a 3,038 px void

**FIXED in `157d072`.**

**Confirmed by measurement.** Six groups in a single column — Preview,
Theme, Layout, Publish, Service, Templates — 104 controls over 3,717 px,
with no shared rhythm between the groups (567 / 1,079 / 203 / 276 / 384 /
735). The column's height set the **page's** height.

The centre editor column ended at **y = 772**. The right column's content
ran to **y = 3,810**. Because the grid was `align-items: start` and the
page scrolled as a single document, scrolling past the editor left a
**3,038 px void across the centre of the page** with a 380 px strip of
settings hanging at the right edge. Captured at `scrollY = 1400`.

**The after-state.** The right column is a **tabbed inspector** —
Design / Layout / Publish / Service / Templates — with exactly one section
on screen at a time. The page is **1,083 px** against an editor that ends
at 764, and the void is gone.

### 17. CRITICAL — The live preview was buried at the bottom of the settings stack

**FIXED in `157d072`.**

This one is a **judgement**, and the user made it: *"the right panel is
heavily over-stacked with functionality; some of which should be a central
focal point."*

The preview was the first group in a column of 104 controls. It is the
thing you are authoring **against** — so it belongs where you are looking.
It is now in the **centre column**, beside the editor, starting at
**y = 185**. The settings column is what it now is: a sidebar you dip
into, not the main event.

### 18. HIGH — The freeform rows wrapped inconsistently, and the tool buttons drifted off their fields

**FIXED in `157d072`.**

**Confirmed by measurement, and by looking.** The row was a wrapping flex
row. The Label/Type pair sat on one line; Section/Required/tools dropped
to a second; and the tool buttons (up / down / delete) ended up vertically
aligned with the **checkbox** rather than with the fields they belong to.
Across rows, the label field started at a **different x on different rows**,
so the list read as ragged rather than as columns.

**The after-state.** The row is a CSS grid with named areas
(`'label type section required tools'`). Measured at 1600 and 1280:
**one baseline per row** (`uniqueBottoms = 1`), every row's label at the
same x. At 900 the row stacks cleanly instead — each field on its own
line, all aligned.

### 19. HIGH — The type dropdowns truncated their text, and nothing could detect it

**FIXED in `157d072`.**

`'Website address'` needs **166 px**; the column gave it **104**, so every
type read `'Text fi...'`, `'Numb...'`, `'Email ...'`.

**A note on the instrument, because the obvious one misses it.** A
`<select>` reports its **own width** as `scrollWidth`, so the standard
overflow check never fires — the text is simply cut off, with no overflow
to detect. The real test is the **longest option's text** measured against
the select's usable width, using a canvas at the select's own font. The
gate now measures it that way, and the type column is 170 px.

### 20. MEDIUM — The type stack was not one stack, and the buttons were Arial

**FIXED in `157d072`.**

The studio's `h1` asked for **Montserrat** and its body for **Inter**, with
**no `@font-face` anywhere in the repo** and **no font asset in the built
bundle** — so the heading resolved only because Montserrat happens to be
installed on this machine. On any other machine it would fall back
silently.

Worse, the `⋯` menu buttons set **no `font-family` at all**, so they fell
back to the UA default: **Arial**. Four buttons in the middle of an
Inter page, and that is the single most visible tell that a surface was
assembled rather than designed.

**The after-state.** One token — `--fx-font` — used by the studio and the
published surface alike. The buttons inherit it. The gate asserts that
**no element falls back to the UA default**.

### Also fixed: the studio's chrome was outside the border-box rule

The studio's own chrome is not inside a `.fx-form`, so it never inherited
the `border-box` rule. Every studio input's padding and border sat
**outside** its declared width — which is what made the freeform row
overflow its container by 26 px at every width. The rule now covers the
studio's root as well.

### The gate

`scripts/studio-page-layout.py` — **32 checks**, and the 11th gate in the
aggregate. It measures the void, the tab strip, the row baselines, the
dropdown truncation and the font fallback.

**Proven against the defects** (mutated, then reverted):

| Mutation | Checks that went red |
|---|---|
| M1 — the freeform row reverted to `flex-wrap` | **6** |
| M2 — the preview moved back into the right column | **7** |

M2 reds include `there is a live preview` and `the page has no void below
the editor` — the two checks that name the user's own complaint.

`tests/studio-page-layout.test.ts` adds **8 source-level assertions** for
the things a browser gate cannot see.


---

## Phase 9b: the centre column, and the page preview

Findings 27-31. The defect set was the same three the second review
pass named, and they turned out to be one defect wearing three
costumes.

### 27. The preview was the studio's SMALLER surface

**Measured (2026-12-10, before the fix):**

| surface | size |
|---|---|
| centre live preview | **288 x 536 px** |
| centre editor column | 616 px wide |
| aside Layout page preview | **346 x 220 px** |

The studio exists to show you what you are making. That preview was
288 px wide, in a 920 px column, beside a 616 px editor. And the
Layout panel's own page preview - a secondary surface - was **346 px,
58 px wider than the primary one**. The hierarchy was inverted on
screen.

**Now:** the preview is **920 x 420 px at the top of the centre
column**, the widest thing on the page. The editor is beneath it and
scrolls inside itself.

### 28. Stacking the preview pushed the unsaved-changes warning out of sight

This is the cost of the fix, and it was not visible until it was
measured.

The editor's action area - the unsaved-changes banner and the Save
button - sits at the BOTTOM of the editor, directly above the button
it describes. That is correct: it belongs next to the thing it is
about. But with the preview above it and sized by its content, the
editor was pushed out of the visible column:

```
banner y=988 h=31 | column y=114 h=992   -> 27 px outside the column
```

A warning nobody can see is not a warning. So the preview is capped
at **42vh** and scrolls internally, the editor takes the remainder
and scrolls internally, and the banner's **visibility** is now a gate
check - because "the banner exists" is not "the banner can be seen".

The preview is also no longer `position: sticky`. That was from the
side-by-side era, when it sat beside the editor and stuck while the
editor scrolled. Stacked above the editor, sticky made it **overlap**
the editor: the preview ended at y = 551 while the editor started at
y = 470.

### 29. The mode switcher was a permanent band over the focal area

"Paste JSON | Freeform | Generate with AI" sat in a full-width row
above the whole centre column, permanently, to choose between three
ways of doing one thing.

It now lives in the **editor panel's own header**, directly above
the editor it selects - so the relationship is spatial rather than
something the eye has to work out across the column. It is **349 px**
instead of the full column width.

The header that carries it was **588 px tall**, because it also
wrapped the editor's content. It is now **46 px**.

### 30. The Layout page preview was in the wrong column

The Layout section carried its own page preview, in the inspector
column, at 346 px. It is a genuinely different surface from the live
preview - the live preview is the interactive form, the page preview
is the PAGE AROUND the form - so it cannot be merged with the live
preview. But it can be **moved to where the person is already
looking**.

It now renders in the centre column, at **886 px**, beside the live
preview, and appears when the Layout section is the one being
inspected.

Both previews now render through **one** implementation,
`PageLayoutPreview`, which uses the same engine as the published
output. Two copies is how the copy in the inspector column came to
ignore the theme and show a white page beside a dark form (finding 22).

### 31. The inspector column's Design tab was showing the template catalogue at 384 px

Not a defect - a note. The right column measures 380 px, the
Layout page preview measured 346 px, and the catalogue's swatch grid
fits comfortably at that width. Nothing here needed changing; it is
recorded so the next pass does not re-measure it.

---

## A third review: the APPEARANCE, and the centre pane

The second pass was asked for three things specifically: that the themes and
the templates work *in combination* (especially in dark modes), that the
Layout page preview stops being a second preview, and that the
JSON / Freeform / Generate-with-AI strip stops eating the centre of the
screen. All three were real, and the first turned out to be worse than it
looked.

### Finding 21 — a theme and a template shared ONE field, so one always destroyed the other

**Measured.** In `FormStudio.tsx`, the catalogue picker's selection handler
and the template picker's selection handler both called
`updateForm(..., { templateId: … })`. There was one field, two writers.

The consequence is not that one of them failed to apply — it is that the
**other one was silently discarded**, with no error, no warning, and no
visible difference in the picker. A user who picked a dark theme and then
picked a template lost the theme. A user who picked a template and then
picked a theme lost the template. There was no order in which both could
be present, because the model had no way to hold both.

**This is the mechanism behind the user's own observation** — "the themes
and templates don't seem to work well in combination". They could not work
in combination, because combination was unrepresentable.

**Fixed.** `FormDefinition` gains a `themeId` field. The theme and the
template are now stored separately and resolved together by a new
`src/studio/appearance.ts`:

- the **template** decides the layout — surface, density, label placement
  — and remains the fallback for anything the theme does not set;
- the **theme** decides the colours and is applied *over* the template;
- a template that names a catalogue theme in `overridesCatalogueTheme`
  still wins — that mechanism already existed and is preserved;
- the result is **order-independent**: the same pair resolves the same way
  whichever was picked first.

### Finding 22 — the Layout section's page preview was never themed

**Measured.** `PageTemplateEditor` called `previewDocument(html, title)`
with **no theme argument**. `previewDocument` accepts one, and
`themeCss(undefined)` emits the library's default light tokens. So the
Layout panel's page preview always rendered the light default — while the
centre preview beside it rendered the chosen dark theme.

The screenshot makes it unmistakable: a **white** panel sitting directly
beside a **navy** one, in the same row, in the same studio. The two
surfaces showed two different themes at the same moment, which is a
stronger failure than either one being wrong alone.

**Fixed.** The Layout page preview now receives the resolved theme and
renders with it.

### Finding 23 — the published document lost the theme

**Measured.** The publish panel resolved the template from
`availableTemplates` — the **user's own** templates only. A catalogue
theme id such as `catalogue:nq:arctic:dark` is not in that list, so the
lookup returned `undefined`, `theme: template?.tokens` became `undefined`,
and `publishDocument` published the **default light theme**.

Measured on the running studio:

| | Background |
|---|---|
| The centre live preview | **`#000f20`** (the chosen Arctic Dark) |
| The Layout page preview | **`#f7f8fa`** (the light default) |
| The published document | **`#f7f8fa`** (the light default) |

The published document — the artefact that leaves the studio — was **not
the thing the user was looking at**.

**And the studio and the CLI disagreed.** `scripts/publish-form.mjs`
resolves catalogue themes correctly. The same theme, published from the
CLI, came out themed; published from the studio, it came out light.

**Fixed.** The publish panel resolves through the same appearance resolver
as every other surface, so the studio and the CLI now agree.

### Finding 24 — 146 of 306 catalogue themes fail WCAG AA on the primary button

**Measured.** Sweeping every theme in the generated catalogue
(`src/catalogue/themes.generated.json`, **306 themes**) for the contrast of
its primary button's label against its own background:

> **146 of 306 themes fail** WCAG AA (4.5:1) on the primary button.

Arctic Dark is one of them: a **white label on a cyan button = 1.81:1**,
against a required 4.5:1. The same family also renders **dark-theme field
labels in cyan**, which is why the dark preview in the screenshot reads as
unfinished rather than designed.

The failure is inherited from the shared catalogue
(`E:\github
oetroniq-ux-registry\core\spectrum-default-catalogue.json`),
not introduced by this renderer — a shared cyan accent lands on a dark
surface with a white label and nothing checks it.

**Status: FIXED.** The decision was to derive the label locally, in this
renderer, when the theme is applied — which touches nothing outside
this repository and leaves the shared catalogue alone.

The boundary is the point: **the theme's ACCENT is the brand's colour
and is never touched.** Only the LABEL sitting on it is derived, so
that it is readable against the accent that was actually chosen. A
theme that ships a failing pair now renders a readable one, without
the brand's identity changing.

Measured across the whole catalogue after the change:

> **0 of 306 themes fail** AA on the primary button. The worst is
> **4.50:1**, which is exactly the threshold. **146 labels were
> derived**, converging on **5 distinct colours** — so the derivation
> produces a small, coherent set rather than inventing a colour per
> theme.

Arctic Dark's button went from **white-on-cyan at 1.81:1** to
**near-black-on-cyan at 9.85:1**, and its dark field labels now render
a readable blue-grey rather than cyan.

### How the label is chosen

`src/core/theme/contrast.ts` is the whole of the derivation. It
computes the WCAG 2.1 relative luminance and contrast ratio, and
picks:

1. **the theme's own label**, when it is readable;
2. otherwise, **whichever of the near-black and near-white ends of
   the range clears the threshold** — and if both clear, the one with
   the better ratio;
3. for a **mid-tone accent**, where neither end clears, the label
   takes the accent's own hue and saturation and is walked along its
   value axis until it does.

Step 2 is not the obvious rule, and getting it wrong is why the
first attempt failed. "The opposite end of the accent's lightness" is
**wrong**: a mid cyan at luminance 0.235 is closer to black than to
white, and so suggests a dark label — but a dark label reaches 4.83:1
there while a light one reaches only 3.68:1. Both ends have to be
**measured**.

The general "text on the accent" token follows the button's label, so
a piece of accented text elsewhere cannot keep the unreadable value.

### The gate

`scripts/studio-catalogue-contrast.py` measures the catalogue by
importing the project's **own** modules through its own toolchain, so
the number comes from the shipped code rather than from a second
implementation of the maths that could disagree with it. It also
measures the **live** preview's computed styles.

| Mutation | Checks that went red |
|---|---|
| M1 — the derivation is switched off | **2** (146 themes fail again; the live button too) |
| M2 — the derivation also moves the ACCENT | **3** (including "the accent is never changed") |
| M3 — the label is derived but the on-accent text is not | **1** ("they agree") |


### Finding 25 — the secondary preview was WIDER than the primary one

**Measured.** The centre live preview: **288 × 536 px**. The Layout
section's page preview, in the right column: **346 × 220 px**.

The page preview — a **secondary** surface, showing a *layout* rather than
the live form — was **18 px wider** than the live preview, and sat in the
column that had just been demoted to a tabbed inspector. The hierarchy
was inverted on screen: the thing you are supposed to judge by was the
smaller thing.

### Finding 26 — the mode strip is a permanent full-width band, and the catalogue's mode chips do not apply anything

**Measured.** The Paste JSON / Freeform / Generate with AI switcher is a
permanent row above the centre split, and the centre splits **616 px
editor / 288 px preview**. So the mode choice occupies a full-width band
to select between three ways of doing the same thing, in a column whose
preview half is 288 px.

Separately, and more confusingly: the catalogue's **mode chips filter
rather than apply**. Clicking "Dark" does not apply a dark theme — it
filters the list to the dark ones. A theme is only applied by clicking
its swatch. And the dark swatches live inside **collapsed families**, so
on a fresh catalogue the dark themes are not visible at all: the user
clicks "Dark", sees fewer swatches, and may not find one. The affordance
promises an action and performs a filter.


---

## Where it ended up

**Thirty-one findings. Thirty-one fixed.** The studio was reviewed three
times: once for its information architecture (findings 1–15), once for
its **page** (16–20), and once for its **appearance and its centre
column** (21–31).

### The appearance findings (21–26)

| | Before | After |
|---|---|---|
| A theme and a template | **one field, two writers** — one always destroyed the other | two fields; they combine, in either order |
| The Layout page preview | `#f7f8fa` — the light default, always | `#000f20` — the chosen theme |
| The published document | `#f7f8fa` — the theme was silently dropped | `#000f20` — the theme survives publication |
| The studio vs the CLI | the same theme published **two different ways** | one resolver; they agree |
| The primary button | **146 of 306 themes fail WCAG AA** (white-on-cyan = 1.81:1) | **0 of 306 fail**; the worst is 4.50:1 |
| The preview hierarchy | the secondary preview **346 px** vs the primary **288 px** | the preview is **920 px**, at the top of the centre column |

### The centre-column findings (27–31)

| | Before | After |
|---|---|---|
| The live preview | **288 px** in a 920 px column | **920 px**, at the top of the column |
| The mode switcher | a permanent full-width band above the column | **349 px**, in the editor's own header |
| The Layout page preview | **346 px**, in the inspector column | **886 px**, in the centre column |
| The unsaved-changes banner | **27 px outside the visible column** | visible; its visibility is a gate check |
| The editor panel header | **588 px** tall (it wrapped the content) | **46 px** |

The stacking cost was real and was measured rather than assumed: with
the preview above the editor, the editor's action area — the banner
that warns about unsaved work, and the Save button — fell below the
fold. The preview is capped at 42vh and scrolls internally; the editor
takes the rest and scrolls internally.

### The one that was left open, and is now closed

Finding 24 was recorded rather than fixed: **146 of the 306 catalogue
themes failed WCAG AA on their primary button**, inherited from the
shared catalogue at `E:\github\noetroniq-ux-registry`.

The decision was to derive the label **locally**, in this renderer,
when the theme is applied — the theme's accent is the brand's colour
and is never touched, and only the label on top of it is derived.
**0 of 306 themes now fail**, the worst at exactly 4.50:1, and the
146 derived labels converge on five distinct colours.

The shared catalogue is unchanged. Fixing it there remains the better
long-term answer for every other consumer of it; this change makes
*this* renderer correct without assuming that.

### The verification

**755 tests passed / 1 skipped / 50 files**; typecheck 0; a11y 10/10
across five surfaces; the aggregate browser gate **14/14** under
`cmd.exe` — the harness the goal itself runs.

Three new gates, each proven against the defect it guards:

| Gate | Checks | Mutations that went red |
|---|---|---|
| `studio-appearance.py` | 16 | 2, 2, 5 |
| `studio-centre-column.py` | 22 | 1, 3, 2 |
| `studio-catalogue-contrast.py` | 8 | 2, 3, 1 |

The appearance gate asserts on **computed styles inside the frames**,
not on the presence of an element, so a surface that merely *exists*
cannot pass it. The contrast gate measures the catalogue by importing
the project's **own** modules, so the number comes from the shipped
code rather than from a second implementation of the maths.

### What did not change

The published end-user surface carries no authoring chrome; the renderer
and the core still import nothing from `src/studio`; the service token is
still React-state-only and never reaches the published document; the
shared catalogue at `E:\github\noetroniq-ux-registry` is untouched; and
form.io's component `type` values are unchanged — only the visible
labels were humanised.

---

### Finding 32 - The Layout tab showed no page-layout preview, and choosing a layout appeared to change nothing

**Reported by the author, in the plainest terms:** *"no distinct preview is
shown when looking at the layout tab, and no changes appear selecting
different layout options other than 'write my own' which displays
customizable template HTML"*.

**Status: fixed.**

**What was measured.** My first answer to "do the layout selections affect
the preview?" was that they did - the DOM differed between the four
templates. **That answer was wrong, and it was wrong in the exact way the
author's screen was right.** The DOM differed; the SCREEN did not. A
previous measurement had compared the rendered markup of the four
templates and found them distinct - 2,256 / 2,546 / 2,330 / 2,277 bytes -
and concluded the selection worked. It did work. It was just that
**nothing was visible.**

Three independent causes, each sufficient on its own.

**Cause 1 - the preview was painted over.** The page-layout preview was a
CHILD of the live preview's row, and that row is capped at `42vh`. The
page preview is taller than that, so it overflowed the row and the
editor's panel - the next grid row - painted straight over it.

Measured: the preview's heading sat at **y = 683**; the editor's JSON
textarea occupied the same place; `elementFromPoint` at the preview's own
top and middle returned `fx-author__meta` and the textarea. **309 px of
the preview were unreachable.** The author saw the live form and the
editor, and no page preview at all.

*Fixed*: on the Layout tab the page-layout preview now **replaces** the
live preview in the preview slot. It is the thing being judged there, it
gets the focal area, and nothing can overlap it. After the fix: the
preview section is **y 131-551**, the editor panel **y 567-975**, and
`elementFromPoint` at the preview's heading returns the heading itself.

**Cause 2 - the page template's classes had no CSS.** `fx-page__section`,
`fx-site__nav`, `fx-site__nav-list` and their siblings carried **no rules
at all** - not in the studio's stylesheet, not in the published
document's. "Sectioned" and "With navigation" differed only in invisible
DOM. The document changed; how it looked did not.

*Fixed*: the page template's own layout rules now exist, in the published
document's stylesheet so the studio's preview and the published output
render identically. "Sectioned" gives each field its own bordered card;
the navigation gets a visible bar.

**Cause 3 - the navigation rendered empty.** The "With navigation" template
renders links from `nav`, which a TENANT supplies when it publishes. The
studio has no site pages to list, so the region was a `<nav>` containing
an empty `<ul>` - **0 px tall, zero links**. The screenshot showed a
faint empty strip above the form.

*Fixed*: the studio supplies **sample navigation** to the PREVIEW only -
three inert links (Home / About / Contact) - so the choice reads as "this
page has navigation". The published document carries the tenant's own
`nav`, or none. **The sample never enters a published document**, and a
unit test asserts that.

**After the fix, measured in the browser:**

| Layout | nav | nav links | nav height | sections | card border |
|---|---|---|---|---|---|
| Default | 0 | 0 | - | 1 | - |
| With navigation | 1 | 3 | **50 px** | 0 | - |
| Sectioned | 0 | 0 | - | **5** | **1 px** |
| Multi-page | 0 | 0 | - | 0 | - |

The published document carries the same CSS and the same distinctions
(navigated: 1 `<nav>`; sectioned: 3 `<section>` elements).

**The a11y regression that came with the fix.** Making the preview
section the scroll container introduced
`scrollable-region-focusable` - a scrollable region a keyboard user
cannot reach. The section now carries `tabindex="0"`.

**Verification.** A new browser gate, `scripts/studio-layout-preview.py`
(16 checks), asserts that the Layout tab shows a page-layout preview,
that it is inside the preview section, that it does not overlap the
editor, that it is the topmost thing painted at its own position, that
the live preview is not shown alongside it, that the scrollable preview is
keyboard reachable, and that each layout choice produces a VISIBLY
different result. Wired into the aggregate gate (**15/15**).

Proven against the defect by three mutations, each of which turns it red:
M1 (the preview moved back inside the live preview's row) - 3 checks
red; M2 (the navigation CSS neutralised) - 1 check red; M3 (the sectioned
card border removed) - 1 check red.

**The lesson.** *"The DOM differs"* is not *"the user can see it"*. The
first measurement compared rendered markup and called the feature working.
The author's screen disagreed, and the screen was right. **A check that
compares markup proves the markup changed; only a check that compares
PAINT can prove the author can see it.**

---

## Finding 33 - There was no way to start a new form

The studio had a **create** path - the registry's `createForm`, the
store's `addForm`, and the paste editor's save - and **none of it was
reachable**. The studio selected the first form on load, so the
"no form selected" state (the state in which the paste editor creates a
new form) never occurred. A person could edit, rename, duplicate and
delete forms; they could not begin one.

The studio's first-run state was supposed to be the empty editor, and
the test suite asserted it - but the auto-select effect made the
assertion unreachable in the running application.

*Fixed*: a **New form** button at the head of the form list. It clears
the selection, which puts the studio into the state it already had and
already tested - the paste editor, with the form's name asked for. The
paste path stays the escape hatch; nothing about it changed.

The button carries `aria-describedby` pointing at a line that says what
it does, so its purpose is announced rather than implied by its label.

## Finding 34 - A wizard rendered every field on every page

Importing a real seven-page wizard schema exposed a rendering bug that
no single-page sample could have found. **All four page templates**
iterated `form.inputs` - the flat list of every field in the form -
rather than the fields on the page being rendered. On a single-page form
the two are the same list, so the bug was invisible. On a wizard, every
page emitted a slot for **every** field in the form.

Measured on the published CitizenOne wizard (42 fields, 7 pages):

| | Before | After |
|---|---|---|
| slots | **295** | **43** |
| empty slots | **269** | 17 |
| fields rendered | 25 | 25 |

The 17 remaining empty slots are **correct**: those fields carry a
`conditional` rule (`show when <other field> == "yes"`), so with no
data they are legitimately not shown. The invariant is now *one slot per
field on the page*, not *one field per slot*.

*Fixed*: the templates iterate `currentPage.fields`.

## Finding 35 - A wizard printed its form title on every page

The wizard page template rendered `[% title %]` - the **form's** title -
as the heading of **every** page, and the publisher added a second
heading above it with the **page's** title. So each of the seven pages
carried the form title twice, and the page title appeared *above* the
heading that was supposed to be it.

*Fixed*: the page template renders the **page's** title (`[% currentPage.title %]`)
as the page's `<h1>`, and the publisher no longer adds a second heading.
A single-page document is unchanged - its one heading comes from its own
template.

## Finding 36 - A choice group asked its question twice

Every field was rendered with a `<label for="...">` carrying the
field's question. A **radio group** and a **selectboxes** group have no
single input for that label to bind to - their question belongs on the
`<fieldset>`'s `<legend>`, which the renderer already emitted. Both
were emitted, so the question appeared **twice** in the published
document.

*Fixed*: a choice group's label is its legend alone. The legend now
carries the required marker, which the outer label used to carry.

## Finding 37 - A newly shipped sample never reached a browser that had already used the studio

**Reported by the author:** *"I don't see the new form in the studio."*

The CitizenOne wizard was in the seed, and the seed ran. But
`createSeededStore` returned early on a **localStorage marker** it had
written on the first run, so a browser that had already opened the
studio never saw the wizard again. The sample was added; the browser
had no way of knowing.

Measured, in a browser that had already run the studio: **4 forms**.
A fresh browser: **5**.

*Fixed*: the seeding is **additive and idempotent PER SAMPLE**. Each
sample carries its own marker - `formio-renderer.forms.localStorage.seeded.sample-<id>` -
and only the samples a browser has not seen are added. A form the
person **deleted on purpose** stays deleted, because its marker is
still there.

A store with no marker capability cannot tell "deleted" from "never
seen", so in that case **nothing** is added. That preserves the
existing behaviour - a registry holding the person's own forms is not
seeded over.

## Finding 38 - The New form button scrolled behind the header

The same report carried a second defect. The **New form** button was
present, but after a form was selected it could not be clicked.

`FormList` returns a **fragment**, so the button is a direct child of
the sidebar's `<nav>` - which is a scroll container. The form list is
**885 px** in an **876 px** box, so selecting a form scrolled the nav by
**67 px**, carrying the button **50 px above** the nav's top edge and
**behind the header**.

| | Before | After |
|---|---|---|
| button's y | **64** (behind the header) | **131** |
| what `elementFromPoint` hits | `fx-studio__subtitle` | the button itself |

*Fixed*: the sidebar becomes a **flex column**. The button is pinned
above the list, and only the `<ul>` scrolls. The offset comes from the
scroll, not from negative positioning - a static element cannot sit
above its own container.

**The lesson.** *`elementFromPoint` is the oracle for "can a person
actually click this".* The button was present, visible to a
screenshot's eye, and in the DOM. Only a hit-test at its coordinates
showed that something else was on top of it.

## Finding 39 - A stand-alone form could not be taken away

**Reported by the author:** *"now that I have the new form I'd like to
have it published as a stand-alone html form. I'd also like to see a
way to do this in the studio."*

The project already had a standalone exporter - a **CLI script** -
and a studio with no way to reach it. The published form and the
stand-alone form are different things and the difference matters:

| | Published form | Stand-alone form |
|---|---|---|
| carries a runtime | no | **yes** |
| needs the service | **yes** | no |
| works with no network | no | **yes** |
| collects the answers by | POSTing to the service | **saving a file** |

*Fixed*: a **Stand-alone file** section in the Publish panel. The
author chooses where the answers go - **save as a file** (the default,
and the only option that works offline), **send to a URL**, or
**discard them** - and downloads one HTML file carrying the schema, the
template, the styles and the runtime.

The runtime is bundled into the studio as a **virtual module**, so the
dev server and the built studio behave identically and the file is
produced in the browser.

### The two defects the first attempt shipped

**The theme replaced the stylesheet.** The `styles` option of the
export **replaces** the document's own stylesheet, so passing the
theme's variables left a form with **variables and no rules** - the
file rendered as bare HTML. The export now takes `extraStyles`, which
is **added after** the form's own stylesheet.

**A checkbox group was collected as a boolean.** A `selectboxes`
component is ONE field made of several checkboxes. Its value is the
**list** of the options that were ticked. The runtime read one box at
a time and stored `element.checked`, so a ticked group became `true`
instead of `['nist']` - a value the form's own validation cannot
accept and no one downstream can read. The runtime now reads the
group, and the field's type comes from the wrapper's `data-fx-type`
rather than from the DOM's shape.

*Fixed*: both.

---

## Where it ended up (Phase 11)

| | |
|---|---|
| Sample forms | **5** - the CitizenOne onboarding wizard is the fifth, and it now reaches every browser |
| Wizard pages | **7**, each rendering its own fields |
| Published wizard | **7 sections, 42 slots, 25 fields, 57 radios, 0 console errors** |
| Page headings | **7 distinct `<h1>`**, one per page, no duplicates |
| New-form path | a button at the head of the form list; the paste editor creates the form |
| New-form button | pinned above the scrolling list; **clickable after a form is selected** |
| Stand-alone file | **one HTML file**, no external references, works from `file://` |
| Suite | **778 pass / 1 skipped** (was 771) |
| Aggregate gate | **17/17** (was 16) |
| Accessibility | **10/10** |

**The new gate**, `scripts/studio-new-form.py` (19 checks), proves that
the New form button reaches the empty editor, that the wizard renders
its fields, that the published wizard has one section per page and one
slot per field, that each page carries its own title, that a choice
group asks its question once, that the button stays **clickable** after
a form is selected, and that an **existing** browser picks up a newly
shipped sample.

**The stand-alone gate**, `scripts/studio-standalone-export.py` (26
checks), proves that the studio offers the export, that the file it
produces carries **no external reference at all**, that it is **styled**
and not merely variable-bearing, that it opens from `file://` and moves
between the wizard's pages, and that a checkbox group is collected as a
**list** rather than a boolean.

**Seven mutations**, each of which turns the suite or the gate red:

| Mutation | Result |
|---|---|
| M1 - the templates iterate the flat field list again | **42 slots** on a 5-field page |
| M2 - the "new form" state is snatched back by the auto-select | **2 failures** |
| M3 - the New form button is removed | **5 failures** |
| M4 - the duplicate group label is restored | the question appears **twice** |
| M5 - the wizard page title reverts to the form title | the heading is the **form's** name |
| M6 - the sidebar stops being a flex column | the button is at **y=64**, under the header |
| M7 - the theme replaces the stylesheet | the file has **variables and no rules** |
| M8 - a checkbox group is read one box at a time | the group is **`false`**, not a list |

**The lesson.** *A sample that exercises one shape cannot find a bug in
another shape.* Every sample in the studio was a single-page form, and
the flat-field-list bug was invisible in all of them - the two lists are
identical for a single page. The wizard found it, because a wizard is
the first sample where they differ. **A corpus needs a member that
stresses the dimension, or the checks that guard it are untested.**

---

## Phase 12g: `customConditional` was being dropped on the floor

### Finding 40 - A conditional rule written as an expression never reached the form

form.io lets a component carry a `customConditional` - a JavaScript
**expression string** - as its visibility rule. The alternative is the
keyed form, `conditional: { show, when, eq }`.

This codebase read only the keyed form. `customConditional` appeared
**nowhere in `src/`**. The rule was not mis-evaluated; it was never
read, so it was dropped at parse time and the field was **always
visible, in every path**.

The CitizenOne wizard uses it eight times. Three of those fields are
**required** (`internetAccess`, `adapterManagement`,
`adapterConnectivity`).

The impact is a form that cannot be completed. A person who does not
qualify for a required conditional field is still blocked by the
browser, because the field is on the page and marked required. The
rule that would have hidden it was never applied.

The dependency chain made it worse. `integrationApproach` decides
whether `adapterManagement` and `adapterConnectivity` appear;
`internetAccess` decides whether `networkConstraints` appears. The
first step of each chain was decided by an expression.

*Fixed*: the expression is **translated**, not evaluated.

### The translator, and why it is not an evaluator

form.io compiles a custom conditional with `new Function(params,
func)`. It evaluates arbitrary code, by design, because the expression
may legitimately be arbitrary.

This change does not. `src/core/conditional/translate.ts` **parses**
the expression string into the keyed `{ show, when, eq }` shape the
project already has, and the existing shared safe evaluator does the
rest. There is no `new Function`, no `eval`, and no code path that
executes an author's string.

It recognises a subset:

| Expression | Translated to |
|---|---|
| `show = a == 'x'` | `{ show: true, when: 'a', eq: 'x' }` |
| `show = a != 'x'` | `{ show: true, when: 'a', eq: [other values] }` |
| `show = a && b` | `{ and: [...] }` |
| `show = a \|\| b` | `{ or: [...] }` |
| `show = false` | `{ show: false }` |
| `show = a` | `{ show: true, when: 'a', eq: true }` |

All eight CitizenOne expressions fall inside that subset - **48 answer
combinations checked, no mismatches**.

An expression **outside** the subset is a **loud parse issue**, not a
silent drop: the field stays visible and the author is told. That is
the opposite of the defect.

The oracle is **form.io's own** `checkCustomConditional`, loaded from
`node_modules/formiojs`. The suite asserts that the translator agrees
with form.io on every answer combination, for every real expression.

### Finding 41 - The translator alone made the published document omit eight fields

The keyed form has the same defect one layer down. `render-field.ts`
returned an empty string for a field whose condition was unmet, so the
**published document omitted seventeen of the CitizenOne wizard's
forty-two input fields**.

This is not a second bug; it is the same bug in a different place, and
it is why the two halves ship **together**. The published document
cannot simply hide a field: it is a static file, and the browser
cannot know which conditions are unmet.

The seam:

```ts
conditionalFields: 'omit' | 'render'   // default 'omit'
```

`publishDocument` passes `'render'`. `previewDocument` deliberately
stays `'omit'` - it is the single-page layout preview of the live form.
The runtime is unchanged.

In the published document every field is published and always visible,
and a conditional field carries `data-fx-conditional="<the rule>"` -
**the rule, not a flag** - so the service can evaluate it on submit
without the document running any script.

### Finding 42 - A published conditional field asked the browser to enforce `required`

Publishing every field means the browser sees required fields whose
conditions are unmet. The browser has no way to know, so it blocked
legitimate submissions.

But *not asking the browser to enforce* `required` is **not** the same
as saying the field is optional. The field is still required for the
people who qualify for it, so the **announcement** stays in both
paths:

| | the browser's `required` attribute | `aria-required` | the visible `*` |
|---|---|---|---|
| the runtime, condition met | yes | yes | yes |
| the runtime, condition unmet | field is not rendered | - | - |
| the **published document** | **no** | **yes** | **yes** |

A group of choices announces requiredness through the marker on its
**legend**, because a `fieldset` has the implicit role `group` and
`aria-required` is not an attribute a group may carry - putting it
there is a critical axe-core violation.

### Finding 43 - A frozen count in a gate was encoding the defect

`scripts/studio-new-form.py` asserted `legends == 17`. Seventeen was
the artefact of seventeen **omitted** conditional fields. The real
count is 24 - and 24 is exactly the number of choice groups in the
schema.

The gate now asserts the **invariant**: the number of legends equals
the number of choice groups. It cannot go stale when a form changes.

### Finding 44 - Three gates had never been run against a loaded dev server

The two aggregate failures in this phase were **not** caused by the
change - the a11y gate passed 10/10 and the contrast gate 8/8 on the
same tree. They were Playwright timeouts under load. But the failures
exposed three real gaps in the harness:

| Gap | Fix |
|---|---|
| four scripts waited for `networkidle` | `networkidle` **never fires** against the vite dev server - its HMR websocket keeps the connection open. Use `domcontentloaded` + an explicit settle wait, the pattern the ten working scripts already used. |
| two scripts had no retry on a stalled navigation | a shared `_goto(page, url, attempts=3)` helper |
| one script had no guard around a click that could time out | `_click` catches the Playwright `TimeoutError` and reports `surface-unreachable` instead of killing the whole scan |

**The lesson.** *A gate that fails for the wrong reason teaches the
reader to ignore gates.* The fix is not to retry until it passes - it is
to find out **why** it failed, and to close the gap that let a
transient stall abort a whole gate.

### Where it ended up (Phase 12g)

| | |
|---|---|
| Translator | `src/core/conditional/translate.ts` - a parser over a recognised subset |
| Expressions translated | **8 of 8** in the CitizenOne wizard, **48/48** answer combinations |
| Agreement with form.io | **19/19** |
| Loud failure | **6/6** tests - an unrecognised expression is a parse issue |
| Published document | every field published; **25** carry `data-fx-conditional` |
| Browser `required` | **not** on a published conditional field |
| Accessibility | `aria-required` and the marker **kept** in both paths |
| Suite | **819 pass / 1 skipped** (was 818) |
| Aggregate gate | **17/17** |
| Accessibility gate | **10/10** |

**Five mutations**, each of which turns the suite red, with the failing
files named:

| Mutation | Result |
|---|---|
| M1 - the translator is not called at parse time | **RED** - the translator suite, the wizard suite, the a11y suite |
| M2 - the published document omits conditional fields again | **RED** - the published-conditional suite |
| M3 - a published conditional field carries the browser's `required` | **RED** - the published-conditional suite |
| M4 - the published document does not ask for `render` | **RED** - the published-conditional suite |
| M5 - a published conditional field no longer announces requiredness | **RED** - the published-conditional suite, the template suite |

**Two lessons from the harness itself.** *A proof that cannot tell
green from red proves nothing.* The first version of the mutation
runner invoked `vitest.cmd` through `subprocess` without a shell and
with a forward-slash path; on Windows that fails for **every** run,
so the restore check that was supposed to prove the harness could
distinguish green from red was itself always false - and the five
"RED" results might have been the harness failing rather than the
tests failing. The runner now goes through `cmd.exe` with backslash
paths, and the restore check is what makes the other four meaningful.

And *a mutation must reproduce the defect's mechanism.* M4 removed
only the **first** of the two `conditionalFields: 'render'` calls in
`publishDocument` - the with-validation path - while the published
document with no submission uses the second. The mutation was
incomplete, not the code untested. The runner now asserts the anchor
occurs exactly as many times as the mutation intends to replace.
