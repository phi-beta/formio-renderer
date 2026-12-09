# formio-renderer — Implementation Plan

**Status:** Phase 0 complete (scaffold + working core + working renderer).
**Date:** 2026-12-08
**Scope:** Render Form.io JSON schemas as professional forms. No WYSIWYG builder.

---

## 1. What was decided, and why

The brief was: *"form generation based on form.io … no wysiwyg interface to start …
build from samples on their json schema to stay compatible … render professional forms,
that may include wizard-style multi-step intelligence."*

Three decisions follow directly from that brief:

| Decision | Rationale |
|---|---|
| **Schema-first, not builder-first** | The compatibility requirement is only achievable if the Form.io JSON Schema is the contract. A builder we wrote would produce *our* schema, not theirs. |
| **Render the Form.io schema, don't adopt `formiojs`** | `formiojs` bundles a full form builder, a PDF renderer, a web-form server client, and ~30 dependencies. We want a renderer. See §5 for the measured comparison. |
| **Split core from React** | The schema must be executable on a server (validate a submission against the same rules the client enforced) and in a browser. A React-coupled library cannot do that. |

---

## 2. What is built and working today

```
src/core/schema/      raw-schema.ts     typed view of Form.io JSON
                      component-types.ts the component vocabulary
                      ir.ts             the normalised tree
                      parse.ts          raw JSON -> IR (never throws)
src/core/conditional/ evaluate.ts       simple + JSON Logic conditionals
src/core/validation/  validate.ts       schema-driven validation
src/core/layout/      wizard.ts         pages, navigation, page validation
src/react/            FormRenderer.tsx  the surface
                      Layout.tsx        panels / columns / tabs / tables
                      Field.tsx         one component per input type
                      useFormState.ts   the state hook
```

**Verified working** (67 tests, 5 files, all passing):

- Parses the sample race-registration schema exactly: 5 inputs, 2-column grid,
  required flags, `attributes.size: "4"`, submit button typed as an action.
- Never throws on malformed input; reports problems as `ParseIssue` objects.
- Does not mutate the source schema.
- Validation: required, min/max, pattern, email, URL, option membership,
  custom JSON Logic, per-component error-message overrides.
- Hidden fields are not validated (a hidden field's value is not submitted).
- Conditional visibility: simple `{show, when, eq}`, `eq` arrays, `and`/`or`,
  and JSON Logic — with both `{"var": "field"}` and `{"var": "data.field"}` spellings.
- Wizard: root panels become pages, conditional pages disappear, advancing is
  gated on the current page's fields, going back is never gated.
- React: label/input association, `aria-invalid`, `aria-describedby`,
  `role="alert"` error regions, `aria-current="step"`, focus moves to the first
  invalid field on failed submit.

**Not yet built** — see §6.

---

## 3. The Form.io schema model, as implemented

### 3.1 Component taxonomy

Form.io's components fall into three roles, and the IR makes the distinction explicit:

| Role | Types | Behaviour |
|---|---|---|
| `layout` | `panel`, `columns`, `fieldset`, `table`, `tabs`, `well`, `content`, `htmlelement`, `container` | Hold no data. Children write to the submission root. |
| `input` | `textfield`, `textarea`, `number`, `password`, `email`, `url`, `phoneNumber`, `checkbox`, `radio`, `selectboxes`, `select`, `datetime`, `day`, `time`, `currency`, `survey`, `hidden`, `signature`, `file` | Carry a `key`, produce a submission value. |
| `action` | `button` | Trigger behaviour. Never produce a value. |

`custom` is **deliberately excluded**: a custom component's schema is a
formio.js plugin, and rendering it requires the plugin's own implementation.
Supporting it would be a false promise.

### 3.2 The IR

Every node carries:

- `path` — a stable dot-joined identity (`components.0.components.0.columns.1.components.0`).
  This is what the conditional engine scopes against and what validation
  errors report against. It is also the basis of the DOM ids, so a field's
  error can be focused by id.
- `raw` — the source node, verbatim, so a consumer needing an unmodelled
  property can still reach it.
- `key`, `label`, `role`, `hidden`, `tableView`, `validation`, `conditional`,
  `options`, `children` (by container kind).

### 3.3 Container shapes

The container kinds are structurally different, and the IR keeps them separate
rather than flattening them into one `children` array:

| Kind | Children live in |
|---|---|
| `panel`, `fieldset`, `container` | `components` |
| `columns` | `columns[].components` (+ `width`, `offset`, `size`) |
| `tabs` | `tabs[].components` (+ `label`, `key`) |
| `table` | `rows[].components` |

Flattening these would lose the grid geometry and the tab identity, so they stay
distinct — and the layout renderer dispatches on them.

---

## 4. What still has to be built

Ordered by dependency. Each phase names its exit criterion.

### Phase 1 — Submission shaping and the data contract

**Why it matters now.** The renderer produces a flat `{key: value}` map, which
is right for Form.io's simple forms but wrong for forms with **nested data** —
`data` components, nested `key` paths (`parent.child`), and repeating rows.
Form.io supports all three, and a form that uses them will silently produce the
wrong submission.

- A **submission shaper** that maps the IR + flat data → the nested shape the
  schema implies.
- Support for `data` components (keyed sub-objects).
- Support for dotted `key` paths (`address.city`).
- A **round-trip test**: shape(data) → unshape → data must be identity.

**Exit criterion:** a schema using a dotted key and a `data` component submits
the nested shape, and the server can validate it back.

### Phase 2 — The remaining input types

Currently unimplemented: `survey`, `signature`, `file`.

- `file` needs an upload surface (and a server contract) — **this is a product
  decision, not just an implementation one.** Does the library own the upload
  transport, or does the consumer provide an uploader?
- `signature` needs a canvas signature pad; needs a product decision on whether
  the value is a data URL or a blob.
- `survey` is a low-value rating widget; it can be deferred indefinitely.

**Exit criterion:** `file` renders and submits; the other two are either
implemented or explicitly documented as unsupported.

### Phase 3 — Submission transport and the server contract

The library is currently a **renderer only**. A consumer has to write the
network layer. The library should own a small, explicit contract:

- `onSubmit(data)` — already there.
- A **server-side validation helper**: `validateSubmission(schema, data)` is
  already in `core`, so a server can validate a submission against the same
  schema. This is the single biggest value of the core/React split and it
  needs a documented pattern (an Express/Fastify middleware example).

**Exit criterion:** a documented server pattern that re-validates a submission
against the schema, with a test proving the server and client agree.

### Phase 4 — Wizard depth

The wizard currently treats each root panel as one flat page. Real "wizard
intelligence" needs:

- **Conditional pages** — done (a page whose condition is false disappears).
- **Page-level branching** — a page whose *content* depends on an earlier
  answer. Partially supported: conditional fields inside a page work.
- **Per-page validation scopes** — done.
- **Progress persistence** — a user who abandons a wizard halfway should be
  able to resume. Needs a decision: is that localStorage, or the server?
- **Wizard with sections inside panels** — Form.io's builder allows a panel
  inside a panel; only the root level is a page. Current behaviour (root
  panels only) matches Form.io, but a nested panel inside a page does not
  become a sub-step. **Decision needed:** should it?

**Exit criterion:** the wizard handles nested panels, and the resume behaviour
is decided and implemented.

### Phase 5 — Theming and design-system alignment

The stylesheet uses CSS custom properties on `.fx-form`, which is the right
mechanism, but the palette is not the workspace's design system.

The `noetroniq-design-system` token file
(`noetroniq.design-tokens.v3_1.json`) has the colour, spacing and typography
scales. A theme bridge should:

- Map the design tokens onto the `--fx-*` properties.
- Ship at least one theme derived from the design system.
- Keep the renderer theme-agnostic: a consumer can override any property.

**Exit criterion:** the demo renders with the design system's tokens, and the
token mapping is documented.

### Phase 6 — Accessibility audit

The renderer already implements the contract in §2, but a formal audit is
still needed:

- Axe-core scan of every sample, in single-page and wizard mode, with errors
  shown and cleared.
- Keyboard-only walkthrough of a wizard (can you reach and fix a field that
  failed on a page you have already left?).
- Screen-reader pass (NVDA or VoiceOver) over the error announcement path.
- Focus management on page change — **currently focus is NOT moved when the
  wizard advances**, which is a known gap.

**Exit criterion:** an axe-core run is clean, and the focus gap is closed.

### Phase 7 — Schema authoring ergonomics (no builder)

Not a WYSIWYG builder, but the schema is authored by hand or by the Form.io
builder, and both need support:

- **A schema authoring guide** — the Form.io dialect as this renderer
  understands it, with the unsupported types listed explicitly.
- **A schema linter** — a CLI that reads a Form.io JSON and reports what the
  renderer will do with it: unsupported types, duplicate keys, missing labels,
  inputs with no `validate` on a required-looking field, orphan panels.
- **Round-trip fixtures** — a corpus of real Form.io schemas, parsed and
  asserted against expected IR shapes. This is the regression net for
  compatibility, and it is the thing that will actually tell us whether we are
  compatible with Form.io.

**Exit criterion:** a linter CLI, and a fixture corpus of at least 20 real
schemas with expected parse results.

### Phase 8 — Compatibility verification against formiojs

The compatibility claim is currently "we implement the documented schema."
That is weaker than it should be.

- Run the same schema through **both** `formiojs` (as a reference) and this
  renderer, and compare the parsed IRs against formiojs's own internal
  component tree.
- Compare validation results for the same submission.
- Compare conditional visibility for the same data.

**Exit criterion:** a conformance report showing field-for-field agreement on
the fixture corpus, and a documented list of every divergence.

---

## 5. Dependency and licensing analysis

Measured from the npm registry (2026-12-08):

| Package | Version | Licence | Unpacked | Role |
|---|---|---|---|---|
| `formiojs` | 4.x | MIT | ~4.4 MB | Full formio.js: builder + renderer + PDF + server client |
| `@formio/js` | 1.x | MIT | — | The maintained successor to `formiojs` |
| `@formio/renderer` | — | MIT | — | Renderer-only package |
| `@formio/validator` | — | MIT | — | Validation-only package |
| `@formio/core` | — | MIT | — | Core primitives |
| `@formio/bootstrap` | — | MIT | — | Bootstrap-themed templates |
| `formio` | — | MIT | — | The Form.io **server** (Node) |
| `formio-validator` | — | MIT | — | Legacy validator |

**Findings:**

1. **Everything in the Form.io family is MIT.** There is no licensing barrier
   to using `@formio/renderer` or `@formio/validator` if we wanted to.
2. **`formiojs` is the wrong shape for this project.** It carries the builder
   (explicitly out of scope), the PDF renderer, and ~30 dependencies. Our
   renderer needs the schema semantics, the layout, the conditional engine and
   the validation — which is roughly 20% of that package.
3. **The `@formio/*` split packages are the more interesting comparison.**
   `@formio/validator` does validation against a Form.io schema; adopting it
   would mean handing it the schema and receiving errors, rather than
   re-implementing the rules. **This deserves a spike** before Phase 3 commits
   to owning the server contract — if `@formio/validator` covers the rules we
   implemented, adopting it is less code and more fidelity. The counter-argument
   is bundle size and the risk of a MIT dependency becoming the de-facto spec:
   our IR is our own contract and we already own it.
4. **`json-logic-js` (MIT) is the correct conditional engine.** Form.io's
   `conditional.json` and `validate.json` are JSON Logic. Re-implementing JSON
   Logic would be a bug farm for no benefit.

**Recommendation:** stay with the current implementation for the core, but
**spike `@formio/validator` against our validator** before Phase 3. If it
matches on the fixture corpus, prefer it for the server path and keep ours for
the client path — or drop ours entirely if the fidelity gain justifies the
dependency.

---

## 6. Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| **Nested submissions** are wrong (Phase 1 not done) | High — any real Form.io form with nested data | High | Phase 1 is the next phase. Block any claim of "Form.io compatible" until it lands. |
| **The compatibility claim is unverified** | Certain — we have not compared against formiojs | Medium | Phase 8. Until then, say "implements the documented schema", not "compatible". |
| **Form.io schema drift** | Medium | Medium | The fixture corpus (Phase 7) is the detector. A schema that formiojs accepts and we reject is a bug report. |
| **Focus management on wizard page change** | Certain — it is not implemented | Medium | Phase 6. Keyboard users are currently stranded on page change. |
| **The renderer grows into a framework** | Medium | Medium | The core/React split is the guard. If core ever imports React, the split has failed. |
| **`@formio/validator` would have been the right choice** | Medium | Medium | Spike it in Phase 3 before committing to the server contract. |

---

## 7. Open decisions for the user

1. **File upload** — does the library own the transport, or does the consumer
   provide an uploader? (Phase 2)
2. **Nested panels in a wizard** — should a panel inside a panel become a
   sub-step, or stay inline? Form.io's own wizard keeps it inline. (Phase 4)
3. **Wizard resume** — localStorage or server-side? (Phase 4)
4. **`@formio/validator`** — spike it, or stay self-contained? (Phase 5 of
   the analysis above)
5. **Theme** — bind to `noetroniq-design-system` tokens, or keep the renderer
   theme-agnostic and let consumers theme it? (Phase 5)

---

## 8. Immediate next step

**Phase 1 — submission shaping.** It is the only phase where the current
renderer produces *wrong output* rather than *incomplete output*. The nested
submission shape and the dotted-key handling must be right before any form is
shipped.

Concretely: a `shapeSubmission(ir, data)` function in `core/schema`, plus
tests for dotted keys, `data` components, and round-trip identity.

---

## 9. Phase log (rolling)

### Phase 2 — studio ✅ 2026-12-08
Theme tokens, the multi-form registry, and the three authoring paths (paste /
freeform / LLM). Commit `8d79020`. 124 tests.

### Phase 3 — the accessibility contract moves into the IR ✅ 2026-12-08
`src/core/a11y/field-a11y.ts` owns the ids, the aria wiring and the error
slots. The React renderer now CONSUMES those primitives rather than deriving
its own, so the two cannot drift. Commit `4c6f3ab`. 140 tests.

### Phase 4 — the template engine ✅ 2026-12-08
A small, browser-safe template language with escaping by default and no
`CALL`, no `JAVASCRIPT` and no filesystem access. `[% field 'key' %]` renders a
field's complete markup FROM the IR, so a template author gets layout freedom
and cannot break conformance. Commit `e73d99e`. 172 tests.

### Phase 5 — the page template editor ✅ 2026-12-08
The studio gains a page-template editor with a SANDBOXED live preview — the
preview renders in a sandboxed iframe, never inline. Commit `49438f0`.

### Phase 6 — the submission contract ✅ 2026-12-08
Where the data goes is part of the form's definition: `none`, `file` or
`url`. Commit `f759397`. 205 tests.

### Phase 7 — the standalone export (Shape 3) ✅ 2026-12-08
One self-contained HTML file that runs with no web server. It bundles the
core's runtime, so the exported form IS the form. Commit `b49c085`.

Three defects were found by running the export in a real browser, not by
reading the code:

- the template was emitted BARE into the JSON payload, so the payload was
  not valid JSON and the form never mounted;
- the runtime re-rendered the whole form on every keystroke, which replaced
  the `<form>` element — a detached form cannot be submitted;
- the status message was set BEFORE the re-render, so it was wiped before the
  user could read it.

The re-render also destroyed the user's typing and the caret; the values are
now written back into the fresh controls and the focus is restored.

### Phase 8 — the published document (Shape 1) ✅ 2026-12-08
The server renders the template and the fields into a complete STATIC
document — no runtime, nothing fetched, immutable once written. Commit
`4270390`. 224 tests.

Both outputs are the same form: one core, three outputs (React, published,
standalone).

### Accessibility — one defect, two renderers ✅ 2026-12-08
The axe-core gate caught a `<ul role="alert">` in the error region. A `role`
attribute OVERRIDES an element's implicit role, so that stripped the list's
`list` role and orphaned every `<li>`. Moving the role to the items makes
`role="list"` mandatory on the parent, which then demands `listitem` children
that are not there — the three rules form a cycle. The messages are a set of
paragraphs, not an ordered list, so the region is now a plain container with
`role="alert"`. Fixed in BOTH the template renderer and the React renderer.

---

## 10. What changed the plan

The plan's Phase 1 (submission shaping) has NOT been done, and it remains the
only phase where the renderer produces *wrong output* rather than
*incomplete output*. Everything above it landed on top of an incomplete
submission shape.

The template-driven architecture was not in the original plan. It came out of
the user's direction that the form's fields should be rendered through the
template mechanism, with the Form.io JSON passed in as data. The plan's
"own renderer" approach is unchanged — the templates drive the PRESENTATION,
and the IR keeps ownership of validation and the accessibility contract.

---

## Phase 3 — the wizard in the template path, and the published submission story

**Committed** `2644d6b` (wizard) and the submission story after it.

### What was wrong

The wizard worked in the React renderer and **nowhere else**. The standalone
export and the published document rendered every page flat, with no Back /
Next, and every validation error visible on load. The published document had
no way to receive a submission at all.

### The wizard

- The template data carries a `pages` collection, and the field renderer
  takes a `pageKeys` filter.
- `WIZARD_PAGE_TEMPLATE` and `resolvePageTemplateForForm` pick the template.
- The **runtime owns the navigation** — Back, Next, and the submit button —
  exactly as it already owned the submit button. A template author never has
  to remember to add it.
- The submit button appears on the **LAST page only**: a form that could be
  submitted half-way through is a form that submits incomplete data.
- Next is blocked while the current page is invalid, and that page's errors
  are shown.
- Errors are shown only after a submit attempt — the `submitted` flag. A form
  that greets the user with "First Name is required" before they have typed
  anything looks broken rather than ready.

The template engine has **no arithmetic**, so the progress line reads
`[% pageNumber %]`, not `[% pageIndex + 1 %]`. The 1-based number is exposed
as data.

### The published document

- A published document with an **action** is an ordinary HTML form:
  `<form method="post" action="...">`, **no JavaScript**. The browser's own
  validation runs and the browser POSTs the fields.
- The field names are the **submission paths**, so a nested field arrives as
  `contact.email` and `address[city]`.
- The publish layer owns the submit button, because there is no runtime to
  own it.
- **A document served for the first time shows no errors.** The errors
  appear once there is a submission to complain about — that is the round
  trip. The values come back populated too, so the round trip does not throw
  away what the user typed.

### Defects found and fixed along the way

1. `aria-required` and `aria-invalid` on a `<fieldset>` — a **critical**
   axe-core violation. The a11y gate had only ever scanned a form with no
   radio group in it, so the defect was pre-existing and invisible.
2. The template engine has no arithmetic, so the wizard's progress line
   rendered literally.
3. The published document greeted the visitor with three validation errors
   before they had typed anything.
4. The published document's fields had no `value`, so a round trip emptied
   the form.

### Verification

- 300 unit tests across 18 files; typecheck clean.
- The standalone export: 12/12 functional, 2/2 axe-core clean.
- The published document: 10/11 functional (view and postable shapes),
  2/2 axe-core clean on both.
- A real browser POST: `firstName=Ada&lastName=Ada&age=42&emailAddress=...`,
  `application/x-www-form-urlencoded`. The browser's own validation blocked
  the empty submit.
- The nested form POSTs `contact.email` and `address[city]` — the submission
  paths, which is what a server needs to rebuild the nested object.

### What the screenshots revealed

Rendering the three outputs and LOOKING at them - rather than counting
assertions - found three defects that every functional gate had passed:

1. **The standalone export shipped unstyled.** Its stylesheet was written
   against the class names from BEFORE the field renderer was rewritten
   (`fx-field__control`, `fx-field__label`, `fx-field__errors`), so it
   styled nothing the renderer emits. The form rendered with default
   browser inputs and unaligned labels - and every check still passed,
   because the markup was correct and the assertions were about the
   markup.

2. **A stray `",` rendered as visible text.** The wizard's progress line
   read `Step 1 of 3",`. The template's SOURCE carries a stray quote and
   comma from an earlier patch, and a template's source is copied
   VERBATIM into the output. The template engine has no opinion about
   what a template should contain, so it rendered the punctuation
   faithfully - with no error anywhere.

3. **The Back and Next buttons overlapped.** They are concatenated
   without a separator, so the spacing between them is the LAYOUT's job.
   Without a flex gap they butted against each other and read as one
   malformed control.

The lesson is the one the a11y gate already taught: **a check that
counts things does not see a thing that looks wrong.** Every functional
gate was green on an export that looked broken.

`tests/stylesheet.test.ts` now compares the classes the renderer emits
against the classes each stylesheet styles, and requires that every class
has a rule that applies UNCONDITIONALLY - a rule that only styles it in
one state (`.fx-field--invalid .fx-input`) would leave every VALID field
unstyled, and a rename that leaves only the compound rule behind
passes a naive check.

The gate is proven non-vacuous: renaming `.fx-input` back to
`.fx-field__control` turns TWO tests red, and reintroducing the stray
`",` turns a third red.

**REFLEX for any output with a stylesheet: LOOK at it.** A screenshot is
a check that a count is not.

---

## Phase 8 - the studio, rendered and made real

The studio had been written, exported and unit-tested since Phase 2 - but
it had never been RENDERED. There was no entry point for it, no route,
no demo page: `grep -rn "FormStudio"` outside its own file returned
nothing. The management web interface existed as a barrel export and a
test suite.

Wiring it up and LOOKING at it found seven defects that no test could
have found, because every test asserted on structure and the structure
was fine.

1. **The studio had no entry point.** `src/studio/FormStudio.tsx` was
   exported from `src/studio/index.ts` and nothing else. There is now
   `studio.html` and `examples/studio-demo.tsx`, so the studio is a
   second page beside the renderer demo.

2. **The presentation panel was in the WRONG COLUMN.** The layout is a
   three-column grid - list, editor, presentation - but the aside was a
   child of `<main>` rather than a sibling of it, so it landed in
   column 2, BELOW the editor. The DOM structure and the CSS disagreed,
   and nothing said so.

3. **The whole studio rendered unstyled.** The `--fx-*` custom
   properties were defined only on `.fx-form`. The studio's authoring
   chrome uses `.fx-input` and `.fx-button` - the same class names the
   form does - but outside a `.fx-form` scope every token was
   UNDEFINED, so every declaration that referenced one was invalid and
   silently dropped. The Name field had no border, the buttons had no
   spacing. The tokens are now published on `:root`.

4. **An empty editor reported a JSON error.** `validatePastedSchema('')`
   is right that `''` is not valid JSON, but reporting that to someone
   who has not typed anything yet reads as a mistake in the tool.

5. **A pasted schema was not enough to save it.** The Name field was a
   separate manual input and the Save button stayed disabled until it
   was filled - even though a pasted Form.io schema carries its own
   `name` and `title`. The name is now read from the schema.

6. **The page-template preview was a fragment, not a document.** It
   rendered the template's output into a sandboxed iframe with NO
   stylesheet, so the author saw the template's structure but not how it
   would actually look. The preview is now a complete document carrying
   the published document's own stylesheet.

7. **The published document had the same undefined-token defect.** Its
   stylesheet referenced `--fx-border`, `--fx-surface` and the rest, but
   nothing defined them unless the form carried a theme of its own. A
   rule that references an undefined custom property is not an error -
   the declaration is simply DROPPED - so a document could carry a full
   stylesheet and still render unstyled. The defaults now come from the
   theme module's own `NEUTRAL` tokens, and a theme still wins because
   its `:root` block comes last.

The same class of defect appeared three times, in three places, and each
time the stylesheet was fine - the TOKENS were missing. That is the
shape to remember: **a rule that references an undefined custom property
is not an error, it is a silent deletion.**

### The gate

`tests/stylesheet.test.ts` now asserts, for the studio stylesheet, the
published document and the standalone export:

- every class the renderer emits has a rule;
- every NON-MODIFIER class has a rule that applies UNCONDITIONALLY;
- every custom property the stylesheet references is DEFINED somewhere.

The last one is the new guard. It is proven non-vacuous: removing the
defaults from the publish stylesheet turns TWO tests red and names all
twelve undefined tokens.

**REFLEX: a stylesheet is not a file of rules, it is a file of rules
AND the values they reference. Check the values.**

---

## Phase 9 - the samples, and templates that can be managed

Two questions were asked: *shouldn't the samples you generated show up in
the form studio?* and *where do the templates get management in this
interface?*

Both were real gaps, and the answers were "no" and "nowhere".

### The samples did not show up

The registry loaded an EMPTY registry. `createLocalStorageStore()` reads
`localStorage` and returns an empty registry when the key is absent -
correct behaviour, and the reason the studio looked broken. Nothing in
`src/` referenced `examples/*.form.json`, so the four schemas the library
ships were invisible inside the very interface built to manage them.

The fix is at the STORE SEAM, not in the core. `src/core` stays pure and
portable; it must not know about a filesystem or about `examples/`. The
seeding is a DEMO concern, so it lives in `examples/studio-seed.ts`:

- the schemas are IMPORTED from the real `examples/*.form.json` files, not
  copied. A copy would drift the moment a sample changed, and the studio
  would then seed a form that exists nowhere else - the worst kind of
  sample, because it looks like the real thing and is not;
- one form per JSON, which is the "each form in its own JSON" rule the
  studio is built around;
- seeding happens ONCE, and only when the registry has never been
  populated. A person who deletes a sample does not get it back.

That last point needed a marker rather than an emptiness test. "The
registry is empty" would re-seed after the person deleted everything,
which is a form of data corruption - the tool would undo their decision
on the next reload. The marker rides on the store as an OPTIONAL extra
(`marker` / `setMarker`), because the core `FormStore` interface stays
tiny: a consumer's REST-backed store has no use for a "have I seeded
yet" flag, and widening the interface would push that concern into every
implementation.

### Templates had no management at all

They were compile-time constants with per-form selection only. Two
different kinds of thing were both called a "template":

- a VISUAL template - a set of design tokens (`BUILT_IN_TEMPLATES`);
- a PAGE template - a markup source string (`page-templates.ts`).

There was no template registry, no create, no rename, no duplicate, no
delete. Greps for `templateRegistry`, `TemplateRegistry`, `templateStore`
and `createTemplate` returned nothing.

Templates are now the studio's second kind of managed record, mirroring
the form registry's shape:

- `src/core/registry/templates.ts` - the `TemplateDefinition` record, a
  registry with CRUD, duplication, and a resolution chain that stops a
  form whose template was deleted from rendering with nothing;
- `src/core/registry/template-store.ts` - the persistence seam, exactly
  mirroring the form store;
- `src/studio/useTemplateRegistry.ts` - the state binding;
- `src/studio/TemplateManager.tsx` - the management surface: a list of
  every managed template with rename, duplicate and delete;
- `src/studio/NewTemplateDialog.tsx` - creating one.

A person who wants to adjust a built-in template DUPLICATES it and edits
the copy. The copy is theirs, and deleting it does not affect the
original - which is why the built-ins are badged and the manager says so.

Creating a template from a BASE rather than from 39 colour pickers is the
other decision that mattered. The token set is large enough that a form
asking for each one would be unusable, so the dialog copies an existing
template's tokens and adjusts the handful that carry the identity.

### Two defects the browser found that the tests did not

The seed was first written with the schemas INLINE rather than imported.
Every unit test passed - the inline schemas were valid - but the seeded
Race Registration reported "1 problem" in the studio, because the
hand-written copy carried a `selectable` component that the real sample
does not have. The unit tests could not see it because they were testing
the copy, not the sample. **A test that asserts on a hand-written
duplicate of the thing under test is testing the duplicate.**

The page-template preview looked empty in a full-page screenshot. It was
not: the preview iframe renders 5 fields and 5 inputs with the real field
names. The screenshot was the artefact - a full-page capture renders the
tall aside and puts a short scrolled iframe at the top of a very tall
canvas. Measuring the frame found the content immediately.

### Verification

- 334 tests / 21 files, typecheck clean.
- The browser probe drives the WHOLE template loop: create (5 -> 6), rename,
  duplicate (-> 7), delete (-> 6), and the picker updates each time.
  Zero console errors.
- The four samples appear, the preview renders 5 fields, and the selected
  form reports 0 validation issues.

**REFLEX: a seeded artefact must be IMPORTED, never copied. A copy is
tested by the tests that assert on the copy, and it drifts silently.**
