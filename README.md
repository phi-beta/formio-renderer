# formio-renderer

Render [Form.io](https://form.io) JSON schemas as professional, accessible forms.

The schema is the source of truth. A Form.io form definition drives the layout,
the validation rules, the conditional logic and the wizard's page structure —
so the same schema can be rendered in the browser and enforced on a server.

**No WYSIWYG builder.** This project renders schemas; it does not author them.
That keeps it compatible with Form.io by construction, and keeps the surface
small enough to be trustworthy.

---

## Status

The renderer, the studio and the three output paths are working. The plan is in
[`.hermes/plans/PLAN.md`](.hermes/plans/PLAN.md).

| Capability | State |
|---|---|
| Parse a Form.io schema into a typed IR | ✅ |
| Validation (required, bounds, pattern, email, URL, options, JSON Logic) | ✅ |
| Conditional visibility (simple + JSON Logic) | ✅ |
| Wizard mode (pages, conditional pages, page-scoped validation) | ✅ |
| React renderer with an accessibility contract | ✅ |
| Accessibility primitives owned by the IR (shared by every renderer) | ✅ |
| Template engine — a small, browser-safe, escaping-by-default language | ✅ |
| Template-driven rendering (`[% field 'key' %]` renders the field's markup) | ✅ |
| Page templates (chrome, navigation, layout around the form) | ✅ |
| Design interface: upload / freeform / LLM-authored schemas | ✅ |
| Multi-form registry with persistence | ✅ |
| Theming (resolved tokens → CSS custom properties) | ✅ |
| Submission contract (to a file, to a URL, or nowhere) | ✅ |
| **Published document** — server-rendered, static, immutable | ✅ |
| **Standalone export** — one HTML file, runs with no web server | ✅ |
| Nested / dotted-key submission shaping | ✅ |
| `file`, `signature`, `survey` inputs | ⬜ |
| formiojs conformance verification | ⬜ |

---

## Install

```bash
npm install formio-renderer
```

React 19 is an optional peer dependency. The core has no React dependency, so
a server can validate without pulling React in.

---

## Usage

### The studio — the management web interface

The studio is a **separate surface** from the renderer. The renderer shows a
form to someone filling it in; the studio shows the *authoring* controls to
someone managing the forms. A rendered form carries no governance controls
at all.

```bash
npm run dev            # http://127.0.0.1:5196/
```

On Windows there are `start.bat` and `stop.bat` at the project root, per
the workspace convention:

```bat
start.bat              start the dev server (both pages) in the foreground
start.bat /background  start it in a new window and return
start.bat /port 8080   serve on a different port
stop.bat               stop whatever is on the port
```

The port lives in `.dev-port` (a one-line mirror of the workspace
registry at `E:\GitHub\.dev-ports.json`, which is the source of truth).
A test pins the mirror to `package.json`, so the two cannot drift apart.

| Page | What it is |
|---|---|
| `/` | The renderer demo — what a form looks like to a person filling it in |
| `/studio.html` | **The studio** — the management interface |

The studio has been **assessed for usability**, and the findings and the
plan that follows from them are in
[`docs/studio-ui-assessment.md`](docs/studio-ui-assessment.md) and
[`.hermes/plans/STUDIO-UX-PLAN.md`](.hermes/plans/STUDIO-UX-PLAN.md). The
assessment found two data-loss bugs (switching form or tab discards unsaved
work) and a right column that is 6,157 px tall with the preview last in it.
The plan has seven phases; none are built yet.

**The plan runs as a hermes goal.** The contract is in
[`.hermes/plans/STUDIO-UX-GOAL.txt`](.hermes/plans/STUDIO-UX-GOAL.txt) and
the gate is `scripts/studio-ux-gate.py`:

```bash
python scripts/studio-ux-gate.py   # exit 0 = pass, 1 = a check failed, 2 = blocked
```

The gate starts the dev server if it is not already up, runs the typecheck,
the test suite, the accessibility gate and the browser gates, and reports
every check with its own result. **It is red today** — the data-loss gate
asserts the *fixed* behaviour, so it fails on the current tree. That is
Phase 1's unfinished work, and it is the evidence that the gate bites.

The studio manages **multiple forms, each in its own JSON**:

- **Form list** — every registered form, with its delete control.
- **Paste JSON** — upload a Form.io schema. The form's name and title are
  read from the schema, so a complete schema is enough to save it.
- **Freeform** — author a schema from field descriptions.
- **Generate with AI** — the LLM path. The model and client are *injected
  by the caller*; the studio never holds a credential.
- **Presentation** — the **template manager**, the theme picker and the
  page-template editor, with a live preview rendered through the same
  engine the published document uses.
- **Preview** — the form as it will look, rendered by the same `FormRenderer`
  the end-user surface uses.

**Templates are managed records.** They used to be compile-time constants
with per-form selection only — there was no way to create, rename, duplicate
or delete one. There are now two kinds of managed thing, each with its own
registry and store: the **forms** and the **templates**. The manager lists
every template with its built-in badge, and the built-in templates are
duplicated rather than edited, so deleting a copy never affects the
original.

**The samples ship with the studio.** The four example schemas in
`examples/` are seeded into the registry on first run, so the studio opens
with something to click. They are *imported* from the real JSON files
rather than copied, so the studio can never drift from the samples on
disk. Seeding happens once; if you delete a sample, it stays deleted.

Forms persist in `localStorage` through the registry's small async `store`
seam, so a different persistence backend (a server, IndexedDB) can be
dropped in without touching the studio.

The published-document path (`scripts/publish-form.mjs`) is **CLI-only** at
present — it is not yet wired into the studio.

### Render a form

```tsx
import { FormRenderer } from 'formio-renderer/react';

const schema = {
  title: 'Race Registration',
  display: 'form',
  components: [
    {
      type: 'panel',
      key: 'entrantInfo',
      components: [
        { type: 'textfield', key: 'firstName', label: 'First Name', input: true, validate: { required: true } },
        { type: 'email', key: 'emailAddress', label: 'Email Address', input: true, validate: { required: true } },
      ],
    },
  ],
};

<FormRenderer
  schema={schema}
  onSubmit={(data) => console.log(data)}
  onSubmitInvalid={(issues) => console.log(issues)}
/>;
```

### Validate on a server

```ts
import { parseForm, validateSubmission } from 'formio-renderer/core';

const { ir } = parseForm(schemaFromRequestBody);
const result = validateSubmission(ir, submissionFromRequestBody);

if (!result.valid) {
  return res.status(422).json({ errors: result.errors });
}
```

The client and the server enforce the **same rules**, because both execute the
same schema.

### Render through a template

A page template lays out the page *around* the form. The template decides the
presentation; the IR decides the field's markup — so a template cannot break
the accessibility contract.

```ts
import { renderForm } from 'formio-renderer/core';

const { html } = renderForm({
  schema,
  template: `
    <article class="fx-page">
      <h1>[% title %]</h1>
      [% FOREACH field IN form.inputs %]
        <div class="fx-page__slot">[% field field.key %]</div>
      [% END %]
    </article>
  `,
});
```

The template language is small and browser-safe: `[% var.path %]`,
`[% IF %]`, `[% FOREACH %]`, `[% SET %]`, `[% RAW %]` and `[% field %]`.
Everything interpolated is **HTML-escaped** unless the template opts out with
`[% RAW %]`.

### Publish a static document

```bash
npm run build
node scripts/publish-form.mjs form.json out.html --theme noetroniq-light
```

The output is a complete, static HTML document — no runtime, nothing fetched.
It can be written to disk and served by anything, and it is immutable once
published.

#### Giving a published form somewhere to go

A published document has two shapes.

**A view** — the default. The fields are rendered and there is nowhere to
send them, so there is no form element and no submit button. It is a
document, not an endpoint.

**A postable form** — give it an action and it becomes an ordinary HTML
form, with **no JavaScript at all**:

```bash
node scripts/publish-form.mjs form.json out.html --action /submit
```

The browser's own validation runs (the `required` attribute is already on
every required field), and the browser POSTs the fields as
`application/x-www-form-urlencoded`. Any static host can receive it — a
serverless function, a form service, an inbox.

The field names are the **submission paths**, so a nested field arrives as
`contact.email` and `address[city]`, which is exactly what a server needs
to rebuild the nested object.

#### The round trip

A server that receives a POST can re-render the document with what it got.
Pass the submitted data and the validation errors are rendered in, and the
fields come back populated:

```bash
node scripts/publish-form.mjs form.json out.html \
  --action /submit --data '{"firstName":"Ada"}'
```

A document served for the **first** time shows **no errors at all**. A form
that opens with "First Name is required" before anyone has typed anything
reads as broken rather than ready — the errors appear once there is a
submission to complain about.

### Run the service

The service hosts the studio, serves published forms, and receives what
they post. It is a plain Node `http` server with no framework and no
runtime dependency of its own.

```bash
npm run build:lib     # the library and the server
npm run serve         # http://127.0.0.1:8080
```

The studio's publish panel writes a form to the service's published
directory and gives back a link. The published form is a STATIC
document: it needs no JavaScript to be filled in and submitted, so it
works anywhere a file is served.

Submissions land in the store, which is append-only and carries a
namespace so a multi-tenant service can be added later without
changing the shape of the data.

#### The bundle

The service also runs as a container, which is the local-first
deployment: one command brings up the studio, the published forms and
the submissions together.

```bash
docker compose up --build      # http://127.0.0.1:8080
```

or, on Windows, double-click `start-service.bat` and `stop-service.bat`.

The published forms and the submissions live on **volumes**, not in
the image, so stopping and starting the bundle keeps them. The
published forms are static documents and need no JavaScript to be
filled in.

The image carries only what the service actually needs at runtime —
one package. The build toolchain (vitest, jsdom, formiojs, vite)
stays in the build stage and never reaches the runtime, so the
shipped image has no test tooling and no dev dependency advisories
in it.

#### Tokens

The service holds two kinds of thing and they are guarded differently.

| What | Who can reach it |
| --- | --- |
| A published form | Anyone with the link. That is the point of publishing it. |
| A form with a **form token** | Only someone with the link that carries the token. |
| **Your submissions**, and publishing a form | Only someone with the **service token**. |

The service's token guards the service's own state, and never travels
to the person filling in a form — a secret that ends up in a shared
link is not a secret. A form's token travels in the published
document's action URL, which is the one place a static document can
carry a value.

```bash
node dist/lib/server/cli.js --port 8080 --admin-token <your-token>
```

Set `FORMIO_ADMIN_TOKEN` in `docker-compose.yml` (or the environment)
to give the container a token too. The studio presents it in the
publish panel, and keeps it in memory only — a token in local storage
is a token in a file anybody can read.

With no token, the service says so at startup and tells you who can
read your submissions. Submissions are also rate limited per client
address.

### Export a standalone form

**From the studio:** open a form, choose the **Publish** tab, and use the
**Stand-alone file** section. Pick where the answers go — *save as a file*
(the default, and the only option that works with no network), *send to a
URL*, or *discard them* — and press **Download the file**.

**From the command line:**

```bash
npm run build
node scripts/export-standalone.mjs form.json out.html
```

Either way the output is **one self-contained HTML file** that a user can
open, email, or drop on a file share. It carries the core's runtime, so the
form validates live in the browser and submits itself — no web server
involved, and no network.

A stand-alone form is **not** a published form. A published form is a
static document that POSTs to the service, so it needs that service to
exist. A stand-alone form carries its own runtime and needs nothing — which
is why it is a separate export and not a flag on the published one.

### Choose where the data goes

```ts
import { collectSubmission, serialiseSubmission } from 'formio-renderer/core';

const data = collectSubmission(fieldPaths, values);
const json = serialiseSubmission(data, 'json');
const csv = serialiseSubmission(data, 'csv');
```

A form's **submission target** is part of its definition: `none` (the data goes
nowhere), `file` (the browser offers a download), or `url` (a POST to an
endpoint). That choice is what makes the standalone export work without a
server.

### Nested data

A Form.io component's `key` is a **path**, not a flat name — formiojs resolves
values with lodash, so `contact.email` addresses a nested object and
`address[city]` addresses a field inside a `nesteddata` group. The submission
has the same shape as the schema:

```jsonc
// a form with the key `contact.email` and a `nesteddata` group `address`
{ "contact": { "email": "jo@example.com" },
  "address": { "city": "Ottawa" } }
```

The IR carries both the key and the path (`node.dataPath`). The **key** stays
what the schema said, so ids, labels and the accessibility contract are
unchanged; the **path** says where the value lives. CSV has no nesting, so it
is flattened to dotted columns (`contact.email`) — a submission is one record,
so it stays one header row and one data row.

Paths are also checked before they are written: a key of `__proto__.x` cannot
reach the prototype chain.

### Conditional logic

Both Form.io dialects work.

```jsonc
// Simple — visible when country is CA
{ "conditional": { "show": true, "when": "country", "eq": "CA" } }

// JSON Logic — visible when the age is over 18
{ "conditional": { "json": { ">": [{ "var": "age" }, 18] } } }
```

### Wizard mode

Set `"display": "wizard"` on the form. Each root-level panel becomes a page.

```jsonc
{
  "title": "Course Enrolment",
  "display": "wizard",
  "components": [
    { "type": "panel", "label": "About you",  "components": [ /* ... */ ] },
    { "type": "panel", "label": "Your course", "components": [ /* ... */ ] }
  ]
}
```

A page whose condition is false is removed from the flow. Advancing is gated
on the current page's fields; going back is never gated.

A wizard works in **all three outputs** - the React renderer, the standalone
export and the published document:

| Output | Behaviour |
|---|---|
| React | one page at a time, with Next / Back |
| Standalone export | one page at a time, with Next / Back |
| Published document | every page as a labelled section, because a static document has no runtime to move between pages |

The navigation is part of the runtime, not the template - a template author
never has to remember to add it. The submit button appears on the LAST page
only: a form that could be submitted half-way through is a form that submits
incomplete data.

Validation errors are shown only once the user has tried to submit, or has
touched the page they are on. A form that greets the user with "First Name is
required" before they have typed anything looks broken rather than ready.

A published document has no runtime, so it has no pages to move between: every
page is rendered as a labelled section, and a postable published form carries
its submit button once, at the end.

---

## Architecture

```
src/core/          no React, no DOM — runs in Node, a browser, or a worker
  schema/          raw-schema.ts    typed view of the Form.io JSON
                   component-types.ts the component vocabulary
                   ir.ts            the normalised tree
                   parse.ts         raw JSON -> IR (never throws)
  a11y/            field-a11y.ts    ids, aria wiring, error slots
  conditional/     evaluate.ts      simple + JSON Logic conditionals
  validation/      validate.ts      schema-driven validation
  layout/          wizard.ts        pages, navigation, page validation
  template/        engine.ts        the template language
                   render-field.ts  a field's complete, accessible markup
                   render-form.ts   schema + template -> HTML
                   page-templates.ts the built-in page layouts
  submission/      path.ts          lodash-style paths: parse, get, set, flatten
                submission.ts    the contract: file / url / none
                   submit.ts        the browser-side execution
  publish/         publish.ts       the static published document
  export/          standalone.ts    the self-contained export
                   runtime.ts       the standalone runtime
  theme/           theme.ts         tokens -> CSS custom properties
  registry/        registry.ts      multi-form management
  authoring/       authoring.ts     paste / freeform / LLM -> valid schema
src/react/         the rendering layer
  FormRenderer.tsx the surface
  Layout.tsx       panels / columns / tabs / tables
  Field.tsx        one component per input type
  useFormState.ts  the state hook
src/studio/        the design interface — a separate barrel
```

**The IR is the single source of truth.** The parser produces it once;
validation, conditionals, layout, the template renderer, the React renderer
and the standalone runtime all read it. The accessibility primitives live in
`a11y/field-a11y.ts` and are consumed by *every* renderer — so the React
renderer and a template renderer cannot drift apart.

**One core, three outputs.** The same form renders as:

| Output | Runtime | Submitted by | Use |
|---|---|---|---|
| React | in the browser | the app | interactive, live validation |
| Published document | none | the server | static, immutable, W3C-style |
| Standalone export | inlined | the form itself | no web server at all |

---

## Design decisions

**The parser never throws.** A malformed schema produces `ParseIssue` objects
and the form still renders its other components. A form that refuses to render
because of one broken field is worse than a form that renders and reports.

**Unsupported component types are skipped and reported**, not silently dropped.
`custom` components are excluded deliberately: they are formio.js plugins, and
rendering them would require the plugin.

**Hidden fields are not validated.** A field a condition hides is not submitted,
so requiring it would make the form impossible to complete.

**The IR is the contract.** Every node carries a stable `path` and the verbatim
`raw` source node. The path is what validation errors report against, what
conditional rules scope against, and what the DOM ids are derived from — so a
field's error can be focused by id.

**Templates render the page; the IR renders the fields.** A template says
`[% field 'firstName' %]` and the *renderer* produces that field's markup,
including its label, its help text, its error region and its aria wiring. A
template author gets layout freedom and cannot accidentally break conformance.
The alternative — letting a template emit `<input>` by hand — makes every
template only as accessible as its author, which is a coin flip when an LLM
writes it.

**The template engine escapes by default.** `[% x %]` HTML-escapes;
`[% x | raw %]` and `[% RAW %]…[% END %]` are explicit opt-outs. The engine has
no `CALL`, no `JAVASCRIPT` and no filesystem access — it is a template
language, not a scripting host.

**The runtime owns the submit affordance.** A template author who forgets a
submit button would otherwise produce a form that silently cannot be
submitted. The template decides the page; the runtime decides how the form is
completed.

**The standalone export runs the same core.** It is not a re-implementation of
the form — it bundles the parser, the validation, the field renderer and the
submission contract into the document. The exported form *is* the form, without
a server.

---

## Accessibility

The renderer implements a single accessibility contract across every input type:

- Every input has an associated `<label>` (`htmlFor` / `id`).
- Errors set `aria-invalid` on the control and are announced via a
  `role="alert"` region referenced by `aria-describedby`.
- Required fields carry `aria-required`; the visual asterisk is hidden from
  assistive technology.
- The wizard marks the current step with `aria-current="step"` and announces
  page changes with an `aria-live` region.
- On a failed submit, focus moves to the first invalid field.

The contract lives in the IR (`src/core/a11y/field-a11y.ts`), so **every**
renderer inherits it — the React renderer, the template renderer, the
published document and the standalone export.

Class names are a **public API** — a consumer themes the renderer by
overriding the `--fx-*` custom properties, not by reaching into the internals.
The published document uses the same variable names, so one theme styles both.

### The accessibility gate

```bash
python scripts/a11y-standalone-scan.py out.html
```

Runs axe-core over the rendered output in two modes — broad (every serious or
critical violation) and contrast (every colour-contrast issue, at any impact).
Both modes exit non-zero on any violation. The gate has already caught two
real defects: a `<ul role="alert">` that orphaned every `<li>`, and a template
emitted bare into a JSON payload so the form never mounted.

---

## Development

```bash
npm install
npm run dev        # demo playground on http://127.0.0.1:5196/
npm test           # 562 tests
npm run typecheck
npm run build      # type declarations + library build
```

The demo playground has four samples: a single-page form, a wizard, a
conditional form, and one carrying the three inputs whose value is not a
string (a file, a signature and a survey).

### Verification scripts

| Script | What it proves |
|---|---|
| `scripts/export-standalone.mjs` | produces the self-contained export |
| `scripts/standalone-check.py` | the export works in a real browser (12 checks) |
| `scripts/publish-form.mjs` | produces the published document |
| `scripts/publish-check.py` | the published document works in a real browser (10-11 checks) |
| `scripts/a11y-standalone-scan.py` | axe-core finds no violations (2/2 clean) |
| `scripts/a11y-live-scan.py` | axe-core finds no violations in the React renderer or the studio (8/8 clean) |
| `scripts/a11y-published-scan.py` | axe-core finds no violations in the document the service serves (2/2 clean) |
| `tests/stylesheet.test.ts` | The stylesheets style the classes the renderer emits, and resolve every custom property they reference |
| `tests/standalone-runtime.test.ts` | The runtime reads a checkbox GROUP as a list, and a single checkbox as a boolean |
| `scripts/studio-standalone-export.py` | The studio's stand-alone file carries no external reference, is styled, and works from `file://` (26 checks) |

### The styling contract

The field renderer emits a fixed set of class names — `fx-field`,
`fx-label`, `fx-input`, `fx-fieldset`, `fx-choice`, `fx-checkbox`,
`fx-errors`, `fx-error`, `fx-help`, `fx-required`, `fx-unsupported` — and
the standalone export and the published document each carry a stylesheet
that styles them.

The class names are a **public API**: a consumer can restyle a rendered
form without forking the renderer. But that makes the two sides a
contract, and a stylesheet that has drifted from the markup does not
fail — it simply stops applying, and the form ships looking like it was
never styled at all.

That is not hypothetical: the standalone export's stylesheet was written
against the class names from before the field renderer was rewritten, and
the export shipped **unstyled** — default browser inputs, unaligned
labels, a stray quotation mark above the first field. `tests/stylesheet.test.ts`
now compares the classes the renderer emits against the classes each
stylesheet styles, and requires that every class has a rule that applies
**unconditionally** — a rule that only styles it in one state
(`.fx-field--invalid .fx-input`) would leave every valid field unstyled.

The same class of defect has a second instance: a template's source is
copied **verbatim** into the output, so a stray character in it renders as
visible text with no error anywhere. The template engine has no opinion
about what a template should contain. The gate asserts that the rendered
progress line is exactly the text, with nothing around it.
