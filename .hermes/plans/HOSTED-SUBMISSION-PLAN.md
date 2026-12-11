# The hosted publish path, part 2 — the data survives the trip

A plan for `E:\github\formio-renderer`, executable as a hermes goal.

The stand-alone export (Phase 9f) already lets an author take a form away
and have the answers land in a JSON file. The **hosted** path — the
published document that POSTs to the service — cannot do that, and while
investigating why, four defects turned up that are bigger than the missing
feature.

This plan fixes all four, and adds the downloadable-JSON destination to
the hosted path so the two paths behave identically.

---

## 12.0 The measurements this plan is built on

Measured 2026-12-11 by probing the real service, the real publisher and
the real published document. Probe scripts were written into the repo
root, run with `tsx.cmd`, their output redirected to `E:\TEMP\pg*-out.txt`,
and deleted immediately — the tree was clean before this plan was written.

| Measure | Value | Reading |
|---|---|---|
| A checkbox group posted to the service | `{ "complianceStandards": "iso27001" }` | Only the **last** ticked box survives |
| The same group through the stand-alone runtime | `{ "complianceStandards": ["nist","soc2","iso27001"] }` | The runtime keeps the **list** |
| A single checked box, through the service | `"subscribe"` → the string `"on"` | The runtime yields the **boolean** `true` |
| `__proto__.polluted=1` posted to the service | `Object.prototype.polluted === 'yes'` | **Prototype pollution** — the service's own `setPath` has no guard |
| Conditional fields in the CitizenOne schema | **17** | Each carries a `conditional` rule |
| Conditional fields in the published document | **0** | They are **omitted entirely** — not hidden |
| Fields the stand-alone runtime collects | **25** | Of which **7** are conditional |
| Fields a published document can collect | **18** | The static document cannot reach the other 7 |
| The service's state after a restart | **empty** | There is **no rebuild-on-restart** — form tokens are in memory only |

### The four defects

**D1 — multi-value fields collapse.** `parseSubmission`
(`src/server/service.ts:159`) reads the body with `URLSearchParams` and
calls `setPath(out, key, value)` per entry. `URLSearchParams` iteration
yields each repeated key in turn, and `setPath` overwrites — so
`complianceStandards` arrives as a scalar and two of three answers are
gone. The stand-alone runtime has no such defect: it builds the array
client-side from the DOM (`src/core/export/runtime.ts:316`, the
`isCheckboxGroup` branch, which collects the ticked boxes into a list).

**D2 — a boolean arrives as a string.** A single `checkbox` posts its own
name with the value `on`. `render-field.ts` knows this — the checkbox
branch treats `on` as checked — but the server applies no such rule, so
the stored value is the string `"on"` where the runtime produces `true`.

**D3 — a hosted form can never collect a conditional field.**
`src/core/template/render-field.ts:114` reads:

```ts
if (!evaluateVisibility(node, data).visible) return '';
```

A published document is rendered against **empty data**
(`src/core/publish/publish.ts:153-158` passes `data: options.data ?? {}`),
so every conditional field's rule is unmet and the field is **omitted from
the document**. Not hidden — absent. There is no `<input>` for it, so no
browser can ever submit it. **17 of 51 nodes** of the CitizenOne wizard
are missing from the published document; **0 of the 25 fields** the
stand-alone collects are all reachable through it.

**D4 — prototype pollution.** The service carries its own `setPath`
(`src/server/service.ts:190`) — a weaker duplicate of the shared one in
`src/core/submission/path.ts`, which has an `isSafePath` guard refusing
`__proto__`, `constructor` and `prototype`. The service's copy splits on
`.` and `[ ]` with no such check, so a posted key reaches the prototype
chain. The shared module already does this correctly, and `src/server` is
already allowed to import from `src/core` (`tsconfig.lib.json` includes
`src/**/*`).

---

## 12.1 The decisions

**Decision A — D3 is resolved on the server, not in the document.** The
published document keeps its defining property: **no JavaScript, no
runtime, cacheable forever, servable by anything**. A document that
carries a script to reveal conditional fields is no longer a static
artefact, and it stops working when the author does not control the host.

So: **the document publishes every field.** A conditional field is
rendered as a normal field, and the **service** evaluates the conditionals
against the submitted data and drops the ones that should not be there.

The cost is honest and must be stated in the UI: a person filling in a
hosted form sees fields that may not apply to them. The service removes
the inapplicable answers on submit. A form that collects a conditional
field the person was not meant to see still *shows* them the field — the
alternative (a script) breaks the static-document property.

**Decision B — the service learns each form's schema at publish time.**
D1, D2 and D3 all need the same missing knowledge: which fields are
multi-value, which are boolean, and what each field's conditional rule
is. The service holds **none** of it today — `handlePublish` receives only
`{ slug, html, formId, formToken }`.

So the publish request carries the **schema**, and the service keeps a
per-form **field-shape registry**, patterned on `src/server/form-tokens.ts`
(a `Map` behind a small interface, with `register` / `get` / `reset`).

**Decision C — the registry is in memory, and that is consistent with the
service today.** The service's form tokens are in memory with **no
rebuild-on-restart** (measured above), so a schema registry that follows
the same pattern is *consistent*, not a new weakness. A restarted service
loses the schema knowledge and falls back to the current behaviour
(urlencoded, last-value-wins) — which is the safe direction for
availability. **This is recorded as a known limitation, not hidden.** A
persistent registry (a sidecar file beside the published document, the way
`form-tokens.ts`'s own docblock *says* it should work) is a follow-up
phase, and is explicitly out of scope here.

**Decision D — the hosted `file` destination stores AND downloads.** The
service answers the POST with `Content-Disposition: attachment` carrying
the JSON, **and** records the submission as it does today. The download is
what the *browser* does with the response; the record is what the
*service* keeps. The two are independent, and doing both means the data
survives a closed tab.

**Decision E — already-stored submissions are not rewritten.** The old
records are wrong in three ways, not one, so there is nothing meaningful to
migrate. New submissions are correct; old ones stay as they were.

**Decision F — `customConditional` is translated, not evaluated.**
The CitizenOne schema uses `customConditional` (a JavaScript-expression
string) on **8** fields. The parser does not evaluate it — so those fields
are always visible, in **both** paths, and **3** of them are `required`,
which makes the form un-completable.

This plan does not add a JavaScript evaluator to a server (that would be
remote code execution). Instead, **Phase 12g** adds a *translator*: it
parses the expression and rewrites it into the simple conditional form the
renderer already understands, which the shared evaluator
(`src/core/conditional/evaluate.ts`) then evaluates. No `new Function`, no
RCE, and the published document, the stand-alone runtime and the server
all agree.

The translator covers a **recognised subset** — the comparison, `&&`/`||`
and array-equality forms that the CitizenOne schema uses. All **8** of its
expressions are expressible, and the translation is verified against
form.io's own evaluator. An expression outside the recognised subset is
**not** silently ignored: the parser reports it as a parse issue, so the
author is told rather than left with a field that is always visible.

This decision supersedes the earlier reading that `customConditional` was
out of scope. The limitation that remains is narrower, and is recorded
below: an unrecognised expression is reported, not honoured.

---

## 12.2 The plan

Six phases, each with a test that fails before the change and passes
after it, each mutation-proven by reverting the change and showing the
test go red. Each ships as a **work commit + a docs commit**, and each
gets a **browser gate** wired into the aggregate.

| Phase | What | State |
|---|---|---|
| 12a | The prototype-pollution hole (D4) | **shipped** |
| 12g | `customConditional` is translated, not evaluated | **shipped** |
| 12b | The service learns the schema (the registry) | pending |
| 12c | Multi-value and boolean fields survive (D1, D2) | pending |
| 12d | Conditional fields are collected and filtered (D3) | **document half shipped**; the service half is pending |
| 12e | The hosted path can download its JSON (the destination chooser) | pending |
| 12f | The two paths agree — the parity proof | pending |

Each phase is specified below.

### 12a — the prototype-pollution hole (D4)

**The defect.** `src/server/service.ts:190` defines a local `setPath`
that splits the path and writes it, with no check on the segments. The
shared `src/core/submission/path.ts` has `setPath` **and** `isSafePath`,
which refuses `__proto__`, `constructor` and `prototype`.

**The change.**

1. Delete the local `setPath` from `src/server/service.ts`.
2. Import `setPath` from `../core/submission/path.js`.
3. Note the signature difference: the shared `setPath` returns
   **`boolean`** (it refuses rather than throwing) and the local one
   returns `void`. The call site at line 178 becomes:
   ```ts
   setPath(out, key, value);
   ```
   which still compiles (a `boolean` result may be discarded), so the
   change is a one-line import swap plus the deletion.
4. `parseSubmission` is exported and `setPath` is exported from
   `src/server/service.ts` today — **check `tests/service.test.ts`** for
   tests that import `setPath` from the service. If any do, they must be
   re-pointed at the shared module (the behaviour is the same for safe
   paths, and *safer* for unsafe ones).

**The test.** In `tests/service.test.ts` (or a new
`tests/service-security.test.ts` case):

- posting `__proto__.polluted=1` leaves `Object.prototype.polluted`
  undefined;
- posting `constructor.prototype.polluted=1` likewise;
- posting `a[0].b=1` still produces `{ a: [{ b: '1' }] }` — the shared
  module handles index segments, the local one did not;
- posting `contact.email=x` still produces `{ contact: { email: 'x' } }`.

**The mutation proof.** Restore the local `setPath` (from the backup) and
re-run: the pollution checks must go **red**.

**The gate.** The pollution case belongs in the **new**
`scripts/studio-hosted-submission.py` (12f), which drives the service's
HTTP API and therefore exercises `parseSubmission` for real — not in
`scripts/studio-service-settings.py`, which is a **studio-side** check
that the token fields are not exposed in the DOM and never talks to the
service's submission endpoint at all.

---

### 12g — `customConditional` is translated, not evaluated

> **Shipped** — work commit `27d48f9`, docs commit `ac90f2a`, CI
> `48875335285` (green). 819 tests pass, typecheck clean, the aggregate
> gate is 17/17, the accessibility gate 10/10. Five mutations each
> turn the suite red with the failing files named.

**The defect.** Form.io's `customConditional` is a JavaScript-expression
string that decides a field's visibility. Form.io compiles it with
`new Function` (`node_modules/formiojs/utils/Evaluator.js`), so honouring
it on a server is remote code execution.

The parser does not read it at all: `customConditional` appears nowhere
in `src/`. So the rule is **dropped at parse time** and the field is
**always visible, in every path** — the published document, the
stand-alone runtime and the live preview alike.

The CitizenOne schema uses it on **8** fields. **3** of them are
`required` (`internetAccess`, `adapterManagement`, `adapterConnectivity`),
so a person who does not qualify for them cannot complete the form: the
required field is visible, unanswered, and blocking.

**The measurement that changed the plan.** All **8** expressions are
exactly expressible in the simple conditional form the renderer already
understands — **48 cases checked, 0 mismatches**. The simple form
already supports array equality (`eq: ['a', 'b']`), `and`/`or` clauses
and `show: false`. So the fix is a **translator**, not an evaluator.

**The change.** A new module, `src/core/conditional/translate.ts`:

1. It **parses** the expression into the simple conditional shape.
2. `src/core/schema/parse.ts` reads it beside the existing
   `readConditional` and assigns it to the IR node.
3. The **simple `conditional` wins** when a component carries both —
   which is Form.io's own precedence.
4. The translated rule is evaluated by the **shared**
   `src/core/conditional/evaluate.ts`, so the published document, the
   stand-alone runtime and the server all agree — with **no `new
   Function`** and no RCE.

**The recognised subset, and what happens outside it.** The translator
covers the comparison, `&&`/`||` and array-equality forms. An expression
outside that subset is **not silently ignored**: the parser pushes a
`ParseIssue`, so the author is told rather than left with a field that
is always visible. The end state is *"translate what we recognise, and
say loudly when we do not"*.

**12g also delivers 12d's document half — it had to.** Translating the
custom conditionals made the published document **omit** the 8 fields it
had previously shown (they are now conditional, and the published
document publishes with `data: {}`). Three of them are required, so that
is an un-answerable hosted form — a worse defect than the one 12g fixes.

So 12g lands the document half of 12d with it:

1. `src/core/template/render-field.ts` gains
   `conditionalFields?: 'omit' | 'render'`, defaulting to `'omit'` — the
   runtime's behaviour, unchanged.
2. The **published document** (`src/core/publish/publish.ts`) passes
   `'render'`, so every field is published and carries
   `data-fx-conditional="<the rule>"` on its wrapper.
3. **A published conditional field does not carry the browser's
   `required` attribute.** With the field always on the page, the
   browser would enforce a requirement that may not apply to this
   person — 8 required fields would block a legitimate submission. The
   **server** enforces requiredness, correctly, per submission (12d's
   second half). The runtime is unaffected: a visible conditional field
   there still carries `required`.

**The test.**

- The translator agrees with **Form.io's own evaluator** for every
  expression in the CitizenOne schema, over every combination of the
  answers those expressions read (19 cases).
- An unrecognised expression produces a **parse issue**, and the field
  is not silently unconditional.
- The published document carries **25** `data-fx-conditional` markers,
  each carrying a parseable rule.
- The published document carries **no** browser `required` on a
  conditional field.
- The **runtime** is unchanged: 0 markers, and an unmet conditional
  field is still omitted.

**The mutation proof.** Four mutations, each of which must go red:
the translator is not called at parse time; the published document omits
conditional fields again; a published conditional field carries the
browser's `required`; the published document does not ask for `'render'`.

---
### 12b — the service learns the schema

**The defect.** The service cannot know a field's type. D1, D2 and D3
all depend on this.

**The change.**

1. **A new module `src/server/form-schemas.ts`**, patterned on
   `src/server/form-tokens.ts`: a `Map<formId, FormSchema>` behind an
   interface with `register(formId, schema)`, `get(formId)`,
   `has(formId)` and `reset()`. In memory, like the form tokens.
2. **What is stored per form.** Not the raw schema — a **field shape**,
   which is all the three fixes need:
   ```ts
   interface FieldShape {
     /** The field's submission path - the `name` attribute. */
     path: string;
     /** The form.io component type - 'selectboxes', 'checkbox', … */
     type: string;
   }
   interface FormSchema {
     /** field path -> shape, for every field in the form. */
     fields: Map<string, FieldShape>;
     /** The conditional rules, keyed by the field they govern. */
     conditionals: Map<string, RawConditional>;
   }
   ```
3. **Building it from the schema.** The schema is a form.io JSON
   document. The service must not re-implement the parser — it should
   use the shared one. `parseForm(schema)` (from
   `src/core/schema/parse.ts`) returns `{ ir, … }` and the IR's nodes
   carry `type` and `dataPath`. `collectInputs(ir.inputs)` yields the
   input nodes. The `conditional` rules live on the **raw** schema
   components, so they are collected by walking the raw components.
   **Both halves are needed**: the IR gives the paths and types; the raw
   components give the conditionals.
4. **The publish request carries the schema.** `handlePublish`
   (`src/server/service.ts:352`) reads the body as
   `{ slug, html, formId, formToken }` today. It now also reads:
   - `schema` — the form's JSON schema;
   - `destination` — `'file' | 'url' | 'none'` (12e).

   Both are **optional**: a publish without a schema is still accepted
   (the CLI publisher `scripts/publish-form.mjs` may not send one, and
   an older studio may not either) — it simply leaves the service
   schema-blind, which is today's behaviour. **This is a
   backwards-compatible change to the publish request, not a new
   required field.** The route itself (`POST /api/publish`, service.ts:290)
   keeps its auth — the service token — and its response shape.
5. **The studio sends it.** `PublishPanel.tsx` already has `form.schema`
   in hand (it passes it to `publishDocument`). The POST body gains one
   key.

**The test.** In `tests/service.test.ts`:

- publishing a form with a `selectboxes` field registers a shape whose
  `type` is `'selectboxes'`;
- publishing with no `schema` leaves the registry empty and the service
  behaves exactly as before;
- `get()` for an unknown form returns `undefined`.

**The mutation proof.** Remove the `schema` read from `handlePublish`
and re-run: the registration checks go **red**.

---

### 12c — multi-value and boolean fields survive (D1, D2)

**The defect.** `parseSubmission` collapses repeated keys (D1) and
leaves a checkbox as `"on"` (D2).

**The change.** `parseSubmission` gains a **shape-aware** sibling. It
keeps its current signature and behaviour for callers that do not know
the schema, and gains an optional parameter:

```ts
export function parseSubmission(
  body: string,
  contentType: string | undefined,
  shapes?: FormSchema | undefined,
): Record<string, unknown>
```

The urlencoded branch becomes:

1. Parse the body with `URLSearchParams` into **entries**, not a map —
   `params.forEach` visits every occurrence of a repeated key, but the
   current code destructures `[key, value]` from the iterator and
   overwrites. The fix is to collect entries first:
   ```ts
   const entries: Array<[string, string]> = [];
   params.forEach((value, key) => entries.push([key, value]));
   ```
2. Group the entries by key, **preserving order**.
3. For each group, decide the value by the field's shape:
   - the shape's type is in `MULTI_VALUE_INPUT_TYPES` (`['selectboxes']`)
     → the value is an **array** of the group's values;
   - the shape's type is in `BOOLEAN_INPUT_TYPES` (`['checkbox']`) →
     the value is a **boolean**: `true` when the group has an entry whose
     value is `'on'` (or any non-empty value), `false` when the group is
     empty or carries an explicit `false`;
   - otherwise → the **last** value, which is today's behaviour.
4. A key with **no** shape keeps today's behaviour exactly (last value
   wins). This is what keeps a publish without a schema working.
5. `MULTI_VALUE_INPUT_TYPES` and `BOOLEAN_INPUT_TYPES` are **already
   exported** from `src/core/schema/component-types.ts` — the service
   imports them rather than re-declaring the lists.
6. The **JSON** branch (`application/json`) is untouched — a JSON body is
   already the data map.

**A note on the boolean.** The runtime's `readValue` for a single
checkbox yields `element.checked` — `true` or `false`. A browser only
sends a checked box, so an **unchecked** box contributes nothing to the
POST at all. The hosted path therefore cannot distinguish "unchecked" from
"absent". The rule above yields `false` for a group whose only entry is
an explicit `false`, and the field is **absent** when no entry arrived at
all — which matches the runtime, where an untouched checkbox is also
absent. The parity test must assert this: an untouched checkbox is
**absent** in both, not `false` in one and absent in the other.

**The test.** In `tests/service.test.ts`:

- a `selectboxes` field posted three times yields an array of three, in
  order;
- a `checkbox` field posted as `name=on` yields `true`;
- an unknown key posted twice still yields the last value (today's
  behaviour, preserved);
- **the existing `parseSubmission` tests must still pass unchanged** —
  they pin the current behaviour for the no-schema case, and the
  backwards-compatible path is what keeps them green.

**The mutation proof.** Replace the array branch with `value = last` and
re-run: the multi-value check goes **red**.

---

### 12d — conditional fields are collected and filtered (D3)

**The defect.** The published document omits every conditional field, so
a hosted form cannot collect it (D3).

> **Half one has already shipped, with 12g.** The document half — the
> `'omit' | 'render'` option, the `data-fx-conditional` marker, and the
> rule that a published conditional field carries no browser `required` —
> landed in 12g, because translating the custom conditionals would
> otherwise have made the published document drop 8 more fields (3 of
> them required). 12d now carries **half two only**: the service
> filters the submission on submit. The counts below are the original
> measurements; the published document now carries **25** markers, not
> 17, because the 8 custom conditionals are translated too.

**The change — in two halves.**

**Half one: the document publishes every field.**

`src/core/template/render-field.ts:114` currently drops a field whose
visibility is unmet. The **published document** must not do that.

The renderer is shared by three callers: the published document, the
page-layout preview, and the stand-alone runtime. The runtime needs the
drop (it re-renders as the user answers, and a field whose condition is
unmet should not be on the page); the published document does not.

So the renderer gains an **option**:
```ts
interface RenderOptions {
  /** Whether a field whose condition is unmet is omitted or rendered. */
  conditionalFields?: 'omit' | 'render';
}
```
defaulting to `'omit'` — the runtime's behaviour, unchanged. The
**published document** (`publish.ts`) passes `'render'`.

A field rendered under `'render'` carries a marker so the service can
find it and so the operator can see it: `data-fx-conditional="<the
condition's JSON>"` on the field wrapper. The wrapper already carries
`data-fx-key` and `data-fx-type`.

**Half two: the service filters on submit.**

The service, on receiving a submission for a form it has a schema for:

1. Builds the data map (12c).
2. For every field the schema knows to be conditional, evaluates its
   rule against the submitted data **using the shared
   `evaluateVisibility`** from `src/core/conditional/evaluate.ts` —
   which already handles the simple form (`{ show, when, eq }`), the
   `and` / `or` clauses and the JSON-logic form, and is a pure function
   over `(node, data)`.
3. If the field is **not visible** against the submitted data, its value
   is **removed** from the data map.
4. The filtered map is what is **stored** and what is **returned**.

The evaluation needs a `FormNode` (the IR node), so the registry's
`FormSchema` must keep the IR nodes for conditional fields, not just
their types. Extend `FieldShape`:
```ts
interface FieldShape {
  path: string;
  type: string;
  /** The IR node, for the fields whose visibility is conditional. */
  node?: FormNode | undefined;
}
```
`evaluateVisibility(node, data)` needs the node's `conditional` — which
the IR carries? **Verify this before writing the code**: if the IR node
does not carry the conditional, the registry must keep the raw
`RawConditional` and the service must call `evaluateSimpleConditional`
(or the JSON-logic path) directly. **Whichever it is, the shared engine
is used — the service does not re-implement conditional semantics.**
This is a check to run in the first hour of 12d, and the plan's design
does not depend on the answer.

**What the operator sees.** The published document now shows the
conditional fields. The document is honest about it: a field whose
condition is unmet carries `data-fx-conditional`, and the **document's
own note** (in the publish panel, not in the document — the document
stays a clean artefact) says that a hosted form shows every field and the
service removes the answers that do not apply.

**The test.**

- The published CitizenOne document contains **17** fields marked
  `data-fx-conditional` (it currently contains 0).
- The published document's field count rises from the current number to
  include every conditional field.
- Posting a submission where `serviceAccess=yes` keeps `targetServices`
  and drops nothing; posting one where `serviceAccess=no` **removes**
  `targetServices` from the stored data.
- The stand-alone runtime's behaviour is **unchanged** — its existing
  tests stay green, and the runtime still omits an unmet conditional
  field.

**The mutation proof.** Flip `'render'` back to `'omit'` in `publish.ts`
and re-run: the "17 conditional fields present" check goes **red**.

---

### 12e — the hosted path can download its JSON

**The defect.** The hosted path only POSTs; there is no way to get the
JSON back.

**The change — in the studio and the service.**

**The studio.** `PublishPanel.tsx` gains a **destination chooser**,
mirroring `StandaloneExport.tsx` — the same `file | url | none` model,
the same labels, the same select control:

- **"Save as a file"** → the service answers the POST with
  `Content-Disposition: attachment` and the JSON, and the browser
  downloads it;
- **"Send to a URL"** → the author names a URL; the document's `action`
  points there instead of the service (today's behaviour is the service
  URL, so this is the existing path made explicit);
- **"Discard them"** → the document collects nothing.

The chooser lives in the **Publish** panel, above the existing
"Publish this form" button, in a section that explains what it does.
The stand-alone section keeps its own chooser — the two are different
mechanisms and a person should not have to know which does what.

**The service.** Two additions:

1. A **download response helper**, next to `sendJson` / `sendFile`:
   ```ts
   function sendAttachment(
     response: ServerResponse,
     filename: string,
     body: string,
     contentType = 'application/json; charset=utf-8',
   ): void
   ```
   writing `content-disposition: attachment; filename="…"`.
2. The submission handler asks the service **what the form's destination
   is**. The destination must be known **at publish time** — the service
   cannot know it at submit time, because the document's `action` is what
   the browser uses. So the **publish request carries the destination**,
   alongside the schema (12b). The service registers it with the form.
   - `file` → the service stores the submission **and** answers with the
     attachment;
   - `url` → the document's action points at the author's URL, so the
     service never sees it (the service's destination is irrelevant);
   - `none` → the document has no action at all, so nothing is submitted.

**The `file` destination and the published document.** The document's
`action` stays `/api/submissions?formId=…` — a native POST to the
service. The service responds with the attachment, and the browser
downloads it. **The document needs no script** — the browser's own form
submission handles it, and `Content-Disposition` is the browser's cue to
save rather than navigate. This is the reason the hosted `file` target
works without giving up the static-document property.

**The test.** In `tests/service.test.ts`:

- a POST to a form published with destination `file` returns **201**,
  the body is the JSON data map, and the response carries
  `content-disposition: attachment`;
- **and the submission is still stored** — the store holds it (Decision D);
- a POST to a form published with destination `url` stores it and returns
  the ordinary JSON response;
- a publish with no destination behaves exactly as today (stores it,
  returns JSON).

**The mutation proof.** Remove the `content-disposition` header from
`sendAttachment` and re-run: the attachment check goes **red**.

---

### 12f — the two paths agree — the parity proof

**The defect.** Nothing asserts that the hosted path and the stand-alone
path produce the same data. That is why four divergences survived.

**The change.**

1. **A shared parity fixture.** One form — the CitizenOne wizard — and
   one **answer set** (the ground truth already exists at
   `E:\TEMP\shots\citizenone-final-submission.json`, 25 fields).
   The fixture is the urlencoded body that a browser would produce for
   that answer set, and the expected data map.
2. **A unit test** (`tests/submission-parity.test.ts`) that:
   - builds the urlencoded body from the answer set;
   - parses it with `parseSubmission(body, 'application/x-www-form-urlencoded', shapes)`;
   - asserts the result **deep-equals** the ground-truth data map —
     arrays for multi-value fields, booleans for checkboxes, the same
     key set, the same order-insensitive array contents;
   - and asserts the **stand-alone** path's `collectSubmission` over the
     same values produces the **same** map.
   **The two are compared to each other, not to a hand-written
   expectation** — a hand-written expectation is a second source of
   truth that can drift.
3. **A browser gate** (`scripts/studio-hosted-submission.py`) that:
   - **starts the service on its own port**, so it never collides with
     the operator's own stack and never touches the operator's data
     directory. The service is startable as
     `node dist/lib/server/cli.js --port <port> --data <tmp> --published <tmp> --admin-token <secret> --namespace <ns>`
     (`src/server/cli.ts`; the build output is `dist/lib/server/cli.js`,
     produced by `npm run build:lib` — `outDir: ./dist/lib`,
     `rootDir: ./src` in `tsconfig.lib.json`). **The gate must build the
     library first** (`npm run build:lib`) or it will run a stale
     `dist/lib/server/cli.js` — the compiled service, not the source.
     The gate must also use a **temporary data and published
     directory**, not the defaults — the defaults are `published/` and
     `.formio-data/` in the repo, and a gate that writes there leaves
     residue in the working tree.
   - **publishes** the CitizenOne form with the schema and destination
     `file` (`POST /api/publish` with the service token in the
     **`x-formio-token`** header — `TOKEN_HEADER` in
     `src/server/auth.ts`; the studio sends it exactly this way in
     `PublishPanel.tsx:169`);
   - **opens the published document** in a browser, fills it, submits it;
   - asserts the browser **downloaded** a JSON file (the
     `content-disposition: attachment` response);
   - asserts the downloaded JSON **deep-equals** the ground truth;
   - asserts the service **stored** the same data (read it back through
     `GET /api/submissions/<id>`);
   - and **tears the service down** in a `finally`, so a failed run
     leaves no listener behind.

   **The service is a separate process from the studio**, and the gate
   runs the aggregate's other groups against the **studio** on port
   5196. The two must not be conflated — a gate that points the browser
   at the studio but posts to the service (or the reverse) fails for a
   reason that has nothing to do with the work under test.

**The gate must be wired into `scripts/studio-ux-gate.py`** — the
aggregate becomes **18 groups**.

**The mutation proof.** Revert the array branch in 12c and re-run the
gate: the equality check goes **red**.

---

## 12.3 How to run this as a hermes goal

This plan is executable as a hermes goal. The contract is in
[`HOSTED-SUBMISSION-GOAL.txt`](HOSTED-SUBMISSION-GOAL.txt), and it parses
against the real `hermes_cli.goals.parse_contract` — all five fields
(outcome, verification, constraints, boundaries, stop when) come back
populated.

**Set the goal:**

```
/goal <the contents of HOSTED-SUBMISSION-GOAL.txt>
```

**Add the gate** — one command, and it must pass before the goal can be
declared done:

```
/goal gate add cmd.exe /c "cd /d E:/github/formio-renderer && python scripts/studio-ux-gate.py"
```

**The gate command must be cmd.exe-safe.** Hermes runs a gate with
`subprocess.run(command, shell=True)`, and on Windows `shell=True` is
cmd.exe — which does not understand a POSIX path. `cd /d E:/...` is
required: `cd /e/...` fails, and `cd E:/...` cannot change drives without
the `/d`.

**Installing a multi-line contract is three things that are easy to get
wrong.** The contract must stay multi-line — `parse_contract` splits on
line boundaries, so a one-line contract parses with all five fields
*empty*. A paste of more than 5 lines is collapsed into a
`[Pasted text #N]` placeholder, and it is the placeholder that reaches
`/goal`, so the contract has to arrive in chunks of fewer than 5 lines.
Between chunks, a trailing `\` followed by Enter inserts a newline instead
of submitting.

**Why one gate and not several.** The goal's `verification` field names
the individual checks (the test suite, the typecheck, the browser gates);
the gate is the single deterministic command that runs them. A goal with
several gates fails on the first one, so the operator never learns which
check actually broke.

**The gate's exit codes carry meaning:**

| Code | Meaning |
|---|---|
| 0 | every check passed |
| 1 | a check failed — **the work under test is wrong** |
| 2 | blocked — **the environment is not ready** (not a work failure) |

**The gate must be RED before 12a and GREEN after it.** A gate that
passes before the work proves nothing. `scripts/studio-ux-gate.py`
starts the dev server if it is not up, waits for it, and reports a
blocked environment as exit 2 rather than as a failed check.

**The turn budget.** `goals.max_turns` is **60** in
`E:\hermes\config.yaml`, which is comfortable for six phases. The class
default is 20, and a goal created without that setting would run out of
turns around phase 3 — each phase spends several turns on implementation,
the test, the mutation proof and the commit. The goal inherits the
configured value.

---

## 12.4 The commit discipline

Every phase ships as a **work commit** and a **docs commit**, and both
are pushed.

1. **Work commit** — the implementation, the test, the gate, the
   mutation proof's restore.
2. **Docs commit** — the findings in `docs/studio-ui-assessment.md`, the
   row in this plan's Progress table, the README.

**The commit message.** Write it to a file under `E:/TEMP` and pass it
with `git commit -F`. The house pattern:

```
git add -A
git commit -F E:/TEMP/fx-commit-msg-p12a.txt
```

**The push is a standalone command.** Never chain `git push` with
anything else — a chained push triggers an approval prompt and times out:

```
git push origin main
```

**The CI run must be green.** The vitest suite runs in CI; the Python
browser gates do not (no Chromium on the Linux runner). So the vitest
suite is the CI gate, and the browser gates are the local gate. Both must
pass before the phase is done.

**Never leave a probe in the repo.** Probes are written to the repo root
(so relative imports resolve), run, their output redirected to
`E:\TEMP`, and **deleted immediately**. `git status --short` must be
empty before the commit.

---

## 12.5 Progress

| Phase | What | State | Commit |
|---|---|---|---|
| 12 | The hosted path, part 2 — the data survives the trip | **planned** | — |
| 12a | The prototype-pollution hole (D4) | **shipped** | `d156c4c` |
| 12g | `customConditional` is translated, not evaluated | **shipped** | `27d48f9` |
| 12b | The service learns the schema | pending | — |
| 12c | Multi-value and boolean fields survive (D1, D2) | pending | — |
| 12d | Conditional fields are collected and filtered (D3) | **document half shipped** (`27d48f9`); the service half is pending | — |
| 12e | The hosted path can download its JSON | pending | — |
| 12f | The two paths agree — the parity proof | pending | — |

---

## 12.6 What this plan does NOT do

- **It does not add JavaScript to the published document.** The document
  stays a static, script-free, cacheable artefact. That is Decision A,
  and it is the reason the conditional handling lives on the server.
- **It does not evaluate `customConditional` as JavaScript.** 8 fields of
  the CitizenOne schema use a JavaScript-expression conditional. Phase 12g
  **translates** the recognised forms into the simple conditional the
  renderer already evaluates, so the published document, the stand-alone
  runtime and the server all agree — with no `new Function` and no
  remote code execution. What remains is the honest limit: an expression
  outside the recognised subset is **reported as a parse issue**, not
  honoured, so the author is told rather than left with a field that is
  always visible (Decision F).
- **It does not make the schema registry persistent.** The service's
  form tokens are in memory with no rebuild-on-restart, and the schema
  registry follows the same pattern (Decision C). A persistent registry
  is a follow-up phase.
- **It does not rewrite already-stored submissions** (Decision E).
- **It does not change the published document's format** for an
  unconditional form — a form with no conditionals produces byte-identical
  output except for the new `data-fx-conditional` marker, which is only
  emitted on conditional fields.
- **It does not add a WYSIWYG canvas, a wizard UI flow, a redesign, or
  multi-tenancy.** The paste path remains the escape hatch.
- **It does not change the security model.** The service token stays
  session-only; the form token stays in the published document's action
  URL; neither leaks into a published form's content.
- **It does not introduce a database.** The backup rule therefore does
  not bind — unless a phase introduces one, in which case
  `db-backup-before-destroy` must be loaded first and a verified backup
  taken before any schema change.
