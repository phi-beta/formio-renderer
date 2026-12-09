# The studio as a service — moving toward form.io, for personal use

**Status:** in progress. Phases A1–A3 are built; B and C are next.
**Date:** 2026-12-09 (updated as work lands)
**Repo:** `E:\GitHub\formio-renderer`

---

## Progress

| Phase | What | State | Commit |
|---|---|---|---|
| A1 | The token vocabulary bridge (51 catalogue tokens → 36 renderer tokens) | **built** | `0647a9d` |
| A2 | The bundled catalogue (306 theme-modes, generated) | **built** | `0647a9d` |
| A3 | The studio's catalogue picker (brand / mode / family / swatch) | **built** | `d755963` |
| A3a | A chosen theme actually changes the form | **built** | `3a26af7` |
| A4 | User templates as overrides on a catalogue theme | **built** | `78a93c8` |
| B1 | Sections in the authoring spec | **built** | `3a26af7` |
| B2 | All 19 renderable types offered | **built** | `3a26af7` |
| B3 | The condition builder emits form.io's `jsonLogic` | **built** | `ed9fd26` |
| B4 | Per-field capability | **built** | `3a26af7` |
| C | Form.io conformance evidence (13 differential tests against `formiojs`) | **built** | `ed9fd26` |
| D | The server: static publishing + the submission endpoint | **built** | `a5b87ee` |
| E | Publish from the studio (the publish panel) | **built** | `a5b87ee` |
| F1 | The a11y gate covers the React renderer and the studio | **built** | `ed01717` |
| F2 | `file`, `signature` and `survey` render | **built** | `0122ec5` |
| D.5 | The service's security: a token for the service, a token for the form, a rate limit | **built** | `b2a71e4` |
| D3 | The local-first compose bundle (the plan's shape 3) | **built** | `d54534b` |
| F3 | The a11y gate covers the published document | **built** | `e023aff` |
| C2 | The conformance corpus (a data file, boundaries + false cases) | **built** | `5913e7b` |
| D4 | The runtime image carries only the production dependency tree | **built** | `92c2ba0` |

**Shape 2 — a hosted studio with accounts and a database — remains
deliberately unstarted.** It is a product, not a feature, and
multi-tenancy was deferred by the operator.

**What D.5, D3, F3, C2 and D4 established, beyond the plan's own
claims:**

- **An anonymous POST endpoint needs a token and a rate limit.** The
  plan listed both in D.5 and neither shipped in D, and
  `GET /api/submissions` returned every submission to anyone. There
  are now **two** tokens, and they are different things: the
  **service's** token guards the service's state and never travels to
  the person filling in a form; a **form's** token says "only people
  with this link" and travels in the published document's action URL,
  which is the one place a static document can carry a value.
- **A gate that overwrites what it scans proves nothing.** The
  published-document gate publishes the form before scanning, so it
  was scanning a pristine document and every mutation escaped. The
  gate grew a `--no-publish` flag so it can scan what is actually
  published.
- **A conformance claim needs a CORPUS, not a sample.** One data
  point per operator proves the happy path and nothing else. The
  corpus adds the false case for every operator, the boundary rows
  (`>` at the bound, `>=` at the bound), the absent field and the
  coercion — and it found a real gap: a `!=` inside a combination
  reaches the JSON Logic path, and nothing tested that path.
- **`npm ci --omit=dev` does NOT omit the dev tree.** `npm ci`
  installs what the LOCK FILE records; `--omit=dev` only prunes when
  the tree is rebuilt. npm 10 installed all 326 locked packages, so
  the image shipped the whole test toolchain. The runtime stage now
  installs from `package.json` with the devDependencies removed and
  no lock — **one** package — while the build stage keeps the lock.
- **A bundle's VOLUMES are the load-bearing detail, not the image.**
  The image can be perfect and the bundle still lose your data.

**What C, D and F established, beyond the plan's own claims:**

- Form.io's **JSON Logic context is `{ data, row, form }`**, so a variable
  must be written `{ var: 'data.field' }` — a bare `{ var: 'field' }`
  evaluates to false. Our reader is deliberately more forgiving than
  form.io's, which is fine for reading, but the **writer** has to match
  form.io or the compatibility claim is false.
- Form.io's **"simple" conditional form expresses equality only**, and it
  compares with **string coercion** — so `18` and `'18'` are not
  interchangeable, and `>`/`>=`/`<`/`<=` must use the JSON Logic form.
- The conformance test is **proved non-vacuous by mutation**: reverting
  either builder fix turns it red.
- The service is **plain Node `http`** — no framework, no new runtime
  dependency. The published form is a static document that submits with
  **JavaScript off**, and the round trip is proved in a real browser.
- A **survey carries two lists** — `values` (the options) and
  `questions` (the questions) — with the same shape, so reading one from
  the other produces a plausible survey that asks the wrong questions.
  The validator had a matching hole: an unanswered survey is `{}`, which
  is truthy, so a required survey always passed.
- The a11y gate **found two real heading-order defects** in the studio
  the moment it covered it, and it now covers `incomplete` results too
- **D.5 shipped as nothing.** The plan listed a per-form token, a rate
  limit and an explicit note; none of it was built. The audit turned
  up one thing the plan had NOT listed: `GET /api/submissions`
  returned every submission, unauthenticated, and the publish endpoint
  let anyone write a file into the published directory. On localhost
  that is harmless; the moment the host is anything else, both are live.
- **The security's shape is one asymmetry.** A published form is
  public — it is a link you share, and the person you shared it with
  has to be able to fill it in. The SERVICE'S STATE is not public.
  That is why the submit endpoint does not take the service's token:
  the service's token is a secret that must never travel to the person
  filling in a form.
- The bundle's **volumes are the load-bearing detail**. Without them
  `docker compose down` takes the submissions with it, and a bundle
  that loses your data on shutdown is a demo, not a deployment.
  — which is where axe puts a 1:1 contrast failure.

**What A1–A3 established, beyond the plan's own claims:**

- The catalogue's **canonical** families are the 8 StandardsManager uses
  (blue 10, purple 10, burgundy 5, amber 5, orange 10, green 5, grey 3,
  chrome 3) — but a brand's *own* hue naming differs, because the
  registry maps each canonical theme onto the nearest colour in that
  brand's palette. The `nq` brand has no true burgundy or chrome, so
  its themes fold into neighbours. The catalogue therefore records
  **both**: the canonical family (brand-independent) and the brand's own
  naming. The picker groups by the canonical family, so the grouping
  matches StandardsManager.
- The mapping needed an **owner** model rather than an order. Several
  catalogue tokens name the same renderer token, and "last one wins"
  meant a nav accent overwrote the brand accent and a badge's text
  colour overwrote the body text. Each renderer token now has one
  declared owner. Six mutations of the mapping are caught by the guard.
- A catalogue theme is a **library built-in**, not a registry record:
  it is not seeded and cannot be deleted. So it is resolved from the
  catalogue, and the resolution happens in the studio — `core` must not
  depend on the catalogue, because the catalogue depends on `core`.
- The user's own templates take precedence over the catalogue, so a
  user template named like a catalogue id is not shadowed.

---

## 0. The shape of the ask

The studio exists as a management interface: a form list, three authoring
paths (paste JSON, freeform field list, LLM generate), a template
manager, a page-template editor, and a live preview. It is a **client-only
library** — there is no server, no persistence beyond `localStorage`, and
no way to share a form with anyone else.

The goal is a **polished online service**: something that behaves like
form.io for personal use — a URL you can share, a form that runs
somewhere, a submission that lands somewhere — while keeping the design
interface's explicit non-WYSIWYG character.

Two constraints from the brief that shape everything below:

1. **No WYSIWYG.** The freeform path must stay a *structured field list*,
   not a canvas with draggable boxes. The user's note is that the freeform
   interface "partially" got to WYSIWYG and can be polished *more* — the
   polish is in field capability, structure, and feedback, not in
   becoming a canvas.
2. **Form.io schema compatibility is mandatory.** Every design decision
   that produces JSON must produce *form.io's* JSON, not a dialect.

---

## 1. What was measured (not assumed)

### 1.1 The theme catalogue exists and is buildable

| Fact | Evidence |
|---|---|
| `E:\GitHub\noetroniq-ux-registry` is a **theme registry** | v0.8.0, `51dcee5` |
| Two brands: `nq` (NOETRONIQ), `tbs` (Treasury Board Secretariat) | `node src/cli/index.mjs ls` |
| **51 themes per brand** | 51 YAML files in each `brands/*/themes/` |
| **3 modes per theme** (light, dark, high-contrast) | `manifest.yaml` |
| Build works: **51 × 3 = 153 mode-themes, 308 artifacts** | `node src/cli/index.mjs build --brand nq` → exit 0, 45 s |
| Each theme emits a **51-token** map | `brands/nq/artifacts/theme-json/steel-blue.light.json` |
| Zero validation warnings | `ls` output `warnings` column = 0 |

The registry is a **sibling package** consumed by
`palette-gradient-registry` via `file:../noetroniq-ux-registry`. It is
the same lineage that produced StandardsManager's own themes.

### 1.2 StandardsManager's themes are the same 51

`E:\GitHub\StandardsManager\src\lib\theme\theme-presets.ts` (63 KB)
holds **8 hue families / 51 presets** with a **52-token** `ThemeTokens`:

| Family | Count |
|---|---|
| Blue (`AUTH_SOURCE_PRESETS`) | 10 |
| Purple (`DEPT_PRESETS`) | 10 |
| Burgundy | 5 |
| Amber | 5 |
| Orange | 10 |
| Green | 5 |
| Grey | 3 |
| Chrome | 3 |
| **Total** | **51** |

The registry's `core/spectrum-default-catalogue.json` carries the same
51 slugs with a `canonical` field holding StandardsManager's
hand-tuned hex values — the registry's `build.mjs` explicitly says it is
"enriched with StandardsManager's hand-tuned hex values".

**So: one catalogue, three consumers, already aligned.** The renderer is
the only one not yet on it.

### 1.3 The two token vocabularies are parallel but differently named

| | Renderer | Registry / SM |
|---|---|---|
| Token count | **36** (21 colour + 15 layout) | **51** (all colour) |
| Shared *names* | **4** — `textPrimary`, `textSecondary`, `textMuted`, `borderStrong` | |

Only four names overlap. The two sets are **semantically parallel**:
`background`↔`bgPage`, `surface`↔`bgSurface`, `actionPrimaryBg`↔
`btnPrimaryBg`, `linkDefault`↔`textLink`, `textOnAccent`↔
`accentOnPrimary`, and so on.

**Consequence:** importing a registry theme requires an explicit
**vocabulary mapping**, not a rename. The renderer keeps its 15 layout
tokens (fonts, spacing, radii, touch target) — the registry has no
opinion about those, and they are the *form's* concern, not the *brand's*.

### 1.4 The freeform editor covers 13 of 30 renderable types

| | Count |
|---|---|
| Types the renderer can render | **30** |
| Types the freeform editor offers | **13** |

Not offered: all 9 **layout** types (`panel`, `columns`, `fieldset`,
`table`, `tabs`, `well`, `content`, `htmlelement`, `container`), plus
`nesteddata`, `button`, `time`, `currency`, `hidden`, `file`,
`signature`, `survey`.

The freeform editor also exposes **zero** conditional logic — the words
"conditional", "logic" and "custom" do not appear in it at all, and the
authoring builder (`buildSchemaFromSpec`) does not emit conditional
components either. `FormSpec` has a `groups?: string[]` field that the
builder uses only to **split fields round-robin into panels** — it is not
a real grouping mechanism.

**This is the concrete shape of "partially got to WYSIWYG":** the freeform
path is a flat list of leaf inputs with no structure, no conditions and
no layout components. The polish is *capability and structure*, not a
canvas.

### 1.5 There is no server, and no conformance evidence

- `src/` has **no** server surface. `scripts/publish-form.mjs` is a CLI
  that writes a static HTML file.
- There is **no `formiojs` dependency** and **no conformance fixture**
  anywhere in the repo. The "form.io compatible" claim is currently
  unsupported by a test.
- The studio persists to `localStorage` only.

### 1.6 The renderer core is in good shape

- **341 tests / 22 files**, typecheck clean, CI green.
- Conditional logic: `evaluateJsonLogic`, `evaluateSimpleConditional`,
  `evaluateCustomValidation`, `conditionDependencies` — real support, in
  the core, just not reachable from the freeform path.
- Validation: `validateNode`, `validateSubmission`, `validatePaths`.
- Template engine, submission shaping, nested data, wizard pagination —
  all present and tested.

---

## 2. Where this is going

The end state, in the order the pieces depend on each other:

```
  Phase A   Theme vocabulary + the 51-theme catalogue   (foundation)
  Phase B   Freeform authoring: structure + conditions   (the "polish")
  Phase C   Conformance evidence against formiojs        (the credibility)
  Phase D   A server: forms, submissions, sharing        (the "service")
  Phase E   Publish/share from the studio                 (the surface)
  Phase F   Polish: a11y, keyboard, feedback              (the quality)
```

Phases A and B are independent of C and D. C is independent of A/B
except that it must not regress them. D is the largest and can be
deferred without blocking anything else.

---

## 3. Phase A — the theme vocabulary, and the 51 themes

**Goal:** the studio offers the same 51 themes StandardsManager and the
registry have, in all three modes.

### A.1 The vocabulary mapping (the load-bearing decision)

Add `src/core/theme/registry-tokens.ts`:

```ts
/** Maps a registry/SM token name onto a renderer token name. */
export const REGISTRY_TO_RENDERER_TOKEN: Record<string, keyof ThemeTokens> = { ... };
```

The mapping is **explicit and total** over the registry's 51 names:
every registry token maps to exactly one renderer token, and the renderer's
21 colour tokens are all covered. The 15 layout tokens are **not** in the
mapping — they are not the brand's business, and they keep their current
values.

A test asserts the mapping is **total in both directions**:
- every one of the registry's 51 names has a mapping (no silent drop);
- every one of the renderer's 21 colour tokens is reachable from the
  mapping (no unreachable token);
- the mapping is a **function** — two registry names may not map to the
  same renderer token silently (a collision is a bug, not a convenience).

That third check is the one worth being pedantic about. Two registry
tokens mapping to one renderer token is *normal* (several registry tokens
are background variants); what must not happen is one registry token
mapping to two renderer tokens. The test asserts the mapping's **values**
are unique-per-source and that the **reverse** map is well-defined.

### A.2 The catalogue

The registry's build output is the source. Two options:

- **(a) Consume the built JSON at build time.** The studio imports
  `noetroniq-ux-registry` as a `file:` sibling dependency and reads
  `brands/<brand>/artifacts/theme-json/*.json`. 153 files, one per
  theme-mode. Build-time cost: the registry's own build is 45 s, but
  that runs once, not per studio boot.
- **(b) Generate a single bundled catalogue.** A script reads the
  registry's build output and emits one `themes.generated.json` into the
  renderer. Smaller bundle, one source of truth on disk, and the
  regeneration is a script the renderer owns.

**Recommendation: (b)**, with the script in the renderer
(`scripts/generate-theme-catalogue.mjs`) reading the registry's build
output. Rationale: the renderer stays free of a sibling `file:`
dependency (it is a published package — `phi-beta/formio-renderer` — and
`file:` deps do not survive publishing), and the catalogue is a
*generated artefact* with a *generator* and a *freshness check*, which is
the pattern already used for the schema dump in StandardsManager.

**A freshness check is required**: a test asserts the generated
catalogue matches what the registry currently builds, by slug+mode. A
stale catalogue silently serves old themes — the same class of defect as
a stale schema dump.

### A.3 The studio surface

The **template picker** currently offers 5 built-in themes. It becomes:
- a **mode switch** (light / dark / high-contrast) — the mode is a
  property of the *instance*, not of the theme, so it is a control
  beside the picker rather than 51×3 entries in a list;
- a **family filter** (the 8 hue families);
- a **searchable grid of swatches** — each theme's `accentHex` as a
  swatch, its name and family as text.

A theme's rendered form shows the mode's tokens. The mode is stored on
the **form**, not the template, so one form can be published in light and
another in dark from the same catalogue entry.

**Important:** the existing 5 built-in templates (`NOETRONIQ Light`,
`NOETRONIQ Dark`, …) are *not* replaced. They become the first five
entries of the catalogue, and the existing template registry
(`src/core/registry/templates.ts`) continues to hold them. A user-created
template is a **token override** on top of a catalogue theme — the
`NewTemplateDialog` becomes "start from a catalogue theme", which is
strictly better than "start from Neutral".

### A.4 Done when

- 51 themes × 3 modes available in the picker;
- the mapping test is green and proven non-vacuous (mutate a mapping
  entry → red);
- the freshness check is green;
- the existing template registry still works, and a user template derived
  from a catalogue theme renders correctly;
- the published document and the standalone export both accept a
  catalogue theme.

---

## 4. Phase B — freeform authoring, polished

**Goal:** the freeform path becomes genuinely capable **without**
becoming a canvas.

### B.1 Structure

The `FormSpec` gains a real tree:

```ts
export interface FormSpec {
  title: string;
  description?: string;
  fields: FieldSpec[];
  wizard?: boolean;
  layout?: LayoutSpec[];        // NEW
}

export interface LayoutSpec {
  id: string;
  kind: 'panel' | 'columns' | 'fieldset' | 'tabs' | 'well';
  title?: string;
  columns?: number;              // for 'columns'
  children: string[];            // field ids, in order
}
```

The **builder** (`buildSchemaFromSpec`) stays the single source of truth
for how a spec becomes a schema — that invariant already exists and
must not be broken. The editor writes a `FormSpec`; it never writes JSON.

The editor's UI becomes an **outline**: a list of sections, each
containing fields, with the ability to reorder (move up/down — *not*
drag-and-drop; a keyboard-reachable move is more accessible and is not
WYSIWYG), rename a section, and set its kind.

**The wizard** gets a real meaning: sections become wizard pages. Today
`groups` round-robins fields into panels; with `layout`, the panels are
the pages, in order, with the fields the author put in them.

### B.2 All 30 types, with the right fields per type

The 17 missing types become available, and each gets the *fields that
type actually has*:

| Kind | Types | Editor fields |
|---|---|---|
| Layout | `panel` `columns` `fieldset` `tabs` `well` `container` `content` `htmlelement` `table` | section kind, title, columns, collapsible, inline content |
| Nesting | `nesteddata` | a field group whose children nest into one object |
| Action | `button` | label, action type (`submit`/`reset`) |
| Input (new) | `time` `currency` `hidden` | value/label; currency's prefix/suffix and step |
| Input (deferred) | `file` `signature` `survey` | see below |

**`file`, `signature` and `survey` are deliberately deferred.** The
renderer's `component-types.ts` lists them as *recognised*, but
`FileField`/`SignatureField`/`SurveyField` do not exist — recognising a
type is not rendering it. They stay out of the editor until the renderer
can actually draw them, per the project's existing rule: *"A type that is
validatable but not renderable is a hard error — we would accept a value
we cannot display."* That rule cuts both ways and the editor must honour
it.

### B.3 Conditional logic

The freeform path can express visibility conditions. The shape is
**form.io's own** — `custom` with `jsonLogic` — because the output must
be a form.io schema.

The editor's surface is a **condition builder**, not a JSON editor:

```
Show "Email" when  [field: Country]  [is]  [Canada]
```

which emits form.io's `custom` component:

```json
{ "type": "textfield", "key": "email",
  "custom": { "type": "jsonLogic", "value": [
      { "if": [ { "var": "data.country" }, { "==": ["Canada"] } ], "then": [], "else": [] }] } }
```

The engine already supports `evaluateJsonLogic` and
`evaluateSimpleConditional`; this is a *builder*, not new engine work.
The build-time check: a condition the builder emits must round-trip
through the existing parser and evaluate correctly.

### B.4 Field-level capability the editor does not expose yet

Today `FieldSpec` has `label`, `type`, `key`, `required`, `description`,
`options`, `placeholder`, `validation`, `min`, `max`. Missing, and
worth adding because form.io schemas carry them and a form.io-imported
form should round-trip:

- **default value** (`defaultValue`)
- **multiple** (for `selectboxes`, `file`)
- **rows / cols** (for `textarea`)
- **prefix / suffix** (for `currency`, `textfield`)
- **hidden** (a field the author sets to not display)
- **data table** (`datatable` component — a sub-table with its own
  columns; this is a bigger item, see B.6)

### B.5 A field-key rule that is stated, not discovered

The builder derives a key from the label. That is fine until two fields
share a label. The editor should show the derived key **live**, flag a
collision as an authoring error (not a silent overwrite), and let the
author set it explicitly. `buildSchemaFromSpec` already tracks
`usedKeys`; the editor must surface what it does.

### B.6 Deferred, but named

- **`datatable`** — a repeatable sub-table. Real value, real complexity
  (its submission shape is an array of objects). Named as a follow-up.
- **Component-level custom validation** — a `custom` component with
  `validate` rather than `jsonLogic`. The engine's
  `evaluateCustomValidation` exists; the *editor* for it does not.

### B.7 Done when

- All 30 renderable types are reachable from the freeform path
  (`file`/`signature`/`survey` excluded per B.2);
- a section/panel/columns structure round-trips to a form.io schema and
  back;
- a condition built in the editor evaluates correctly in the preview;
- the wizard's pages are the author's sections;
- every authoring action is keyboard-reachable.

---

## 5. Phase C — conformance evidence

**Goal:** the "form.io compatible" claim becomes a tested claim.

### C.1 A fixture corpus

Build a corpus of form.io schemas — taken from form.io's own public
examples and from real-world forms — and assert that:

1. the parser accepts them without error;
2. the IR round-trips (parse → IR → schema) without loss;
3. the validator produces the expected issues;
4. the renderer produces the expected DOM.

### C.2 Differential testing against `formiojs`

Add `formiojs` as a **dev dependency** and write a differential test:
for each fixture, render with **formiojs** and with **our renderer**, and
assert the two agree on

- the set of input names,
- the set of visible fields given a data payload (this exercises the
  conditional logic),
- the shape of the submission object for a given set of inputs.

This is the only way to *earn* the compatibility claim. It will find real
gaps — the freeform builder emits `display: 'wizard'`, form.io's own
wizard semantics, the `custom`/`jsonLogic` shape, and the exact
validation messages are all places where a difference is plausible.

**The spike is bounded:** add the dependency, render one fixture both
ways, and report the diffs found. If the diff rate is high, that is a
*finding*, and it should size Phase C before Phase C is committed to.

### C.3 The validator

`@formio/validator` (MIT) is the reference validator. It is a
**comparison oracle, not a dependency** — our validation is
schema-authoritative and self-contained. The test asserts we agree on
"valid / invalid" for each fixture, and where we differ, the difference
is documented.

### C.4 Done when

- a fixture corpus of at least 30 schemas, with the four assertions each;
- the differential test against `formiojs` is green, or its known
  differences are documented and bounded;
- the validator comparison is green or documented;
- the README's compatibility claim cites the test that supports it.

---

## 6. Phase D — the server (the "service")

**Goal:** a URL you can share, and a submission that lands somewhere.

**This is the largest phase and the one most open to interpretation.**
"Online service for personal use" has several readings, and the choice
changes the work substantially.

### D.1 The decision that has to be made first

| Shape | What it means | Cost |
|---|---|---|
| **1. Static + a form endpoint** | The published document stays static (W3C pattern); the form POSTs to a tiny endpoint that stores submissions. No live editing, no accounts. | **Small.** ~1 day. |
| **2. A hosted studio** | The studio runs on a server with a database; forms, templates and submissions all live server-side. | **Large.** Days to weeks. |
| **3. A local-first service** | The studio keeps its local-first character but gains an optional sync/export; the "service" is a Docker-compose bundle the user runs. | **Medium.** |

**Recommendation: shape 1 first, shape 3 second, shape 2 only if wanted.**

Shape 1 is the highest value per unit of effort, and it is *already
half-built*: the published document already supports `--action` and
`--method` and POSTs natively with no JavaScript. A tiny endpoint that
accepts a POST and stores a JSON file per submission completes it. That
turns "a form I can share" into something real.

Shape 3 is what "for personal use" most plausibly means: a compose
bundle (the repo already has one in StandardsManager's neighbourhood —
`integration/docker-compose.yml`) that runs the studio + the submission
store locally, with the option to expose it.

Shape 2 — a hosted studio with accounts — is a *product*, not a
feature, and should not be started until the user says the local
version is not enough.

### D.2 The submission contract (already mostly designed)

The core already has `src/core/submission/{path,submission,submit}.ts`
with a first-class submission contract, nested-data shaping, and a
wizard-aware path. The server's job is to *receive* it.

The submission endpoint must:
- accept `application/x-www-form-urlencoded` (the static document's
  native POST) **and** `application/json` (the standalone runtime's
  fetch);
- store the submission with a timestamp and the form's identity;
- never evaluate anything from the body (no template execution on a
  server that accepts anonymous POSTs).

### D.3 Storage

For personal use: **one JSON file per submission** in a directory, or a
single SQLite file. SQLite is the better default (queryable, one file to
back up, no directory sprawl) and is what StandardsManager uses for its
own SQLite path.

### D.4 Sharing

A published form needs a URL. Options: the server hosts the published
documents (so `GET /f/:formId` renders it), or the document is uploaded
to static hosting. The server hosting it is simpler and keeps the
"published document is immutable once written" property.

### D.5 Security, honestly stated

An anonymous POST endpoint is a **spam target**. For personal use:
- a per-form optional secret token (a hidden field or a query
  parameter), so a form is not a wide-open mailbox;
- no rendering of submitted content back to anyone (no XSS surface);
- a simple rate limit;
- submissions stored with the raw body, and an explicit note that the
  endpoint is not hardened for public deployment.

**Stating that plainly is better than shipping it silently.** A personal
service on the internet should be told what it is not.

---

## 7. Phase E — publish and share from the studio

Today the published document is **CLI-only**
(`scripts/publish-form.mjs`). The studio should be able to publish.

**Recommended shape:** the studio gains a **Publish** action that
produces the same artefacts the CLI does — the static document and the
standalone export — and hands them to the caller. The studio should
**not** own a server (that is Phase D's job); it should call a
`publish(form, options) → { document, standalone }` function and let the
consumer decide what to do with the bytes.

The studio already has a clean seam for this: `publishDocument` and
`buildStandaloneDocument` both take a single options object and return
objects. The action wraps them and offers a download.

Then, in Phase D's shape 1, a **second** action posts the document to the
server and returns the shareable URL.

---

## 8. Phase F — polish and quality

- **Extend the a11y gate to the React renderer and the studio.** Today it
  covers the standalone export and the published document only. The
  studio is an authoring tool and should be held to the same standard.
- **Keyboard reachability** for the freeform outline: move a section with
  the keyboard, not just the mouse.
- **A live "does this form work?" check.** The studio's preview renders
  the form; a11y checks and a submission dry-run on the current draft
  would catch a broken form before it is published.
- **Undo.** An authoring interface without undo is hostile. This is a
  real gap in the current freeform editor.
- **A11y of the preview iframe** — the page-template preview is a
  sandboxed iframe; check it with axe-core in the same gate as the rest.

---

## 9. Sequencing and effort

| Phase | Effort | Depends on | Can start now |
|---|---|---|---|
| **A** Themes + vocabulary | 1–2 days | — | **Yes** |
| **B** Freeform polish | 3–5 days | — | **Yes**, parallel to A |
| **C** Conformance | 2–3 days | — | **Yes**, parallel (independent) |
| **D** Server | 1 day (shape 1) → 2–3 days (shape 3) | A for themes | After the D.1 decision |
| **E** Publish from studio | 1–2 days | D for the URL | Yes, for the download half |
| **F** Polish | 2–3 days | B | After B |

**Phases A, B and C are independent and can proceed together** — they
share no files except the theme vocabulary, which is A's. That is
roughly a week of work before anything needs the D.1 decision.

---

## 10. What I need from you

1. **The server shape (D.1).** Shape 1, shape 3, or shape 2? This is the
   only decision that blocks work. My recommendation is **shape 1, then
   shape 3** — shape 2 is a product and should not be started implicitly.
2. **Which brand's themes?** `nq` (NOETRONIQ) and `tbs` (TBS) are both
   in the registry. Recommendation: **both**, with the brand as a switch
   beside the mode switch — they are the same 51 slugs mapped to
   different palettes, so the UI cost is one extra control.
3. **Whether the existing 5 built-in templates survive.** Recommendation:
   **yes** — they become the catalogue's first entries, and user
   templates become overrides on top of a catalogue theme rather than on
   top of Neutral.

---

## 11. Open risks, stated plainly

| Risk | Why it matters | Mitigation |
|---|---|---|
| **The freeform path drifts toward WYSIWYG** | The brief explicitly rules it out. | The outline is a *list*, reorder is keyboard move up/down, never a canvas. If a future change wants absolute positioning, that is a decision to bring back here. |
| **The registry's catalogue goes stale** | The renderer is a published package; the registry is a sibling. | The generated-catalogue script plus a freshness test. |
| **Conformance testing finds many gaps** | The compatibility claim is untested today. | Do the bounded spike first (C.2) and let it size the phase before committing to it. |
| **An anonymous POST endpoint is abused** | It is a public write endpoint. | Per-form token, rate limit, no content rendering, and an explicit statement of what the endpoint is not. |
| **The freeform editor cannot express every form.io schema** | A form.io form may use a component the editor does not offer. | This is fine and expected: the *paste* path remains the escape hatch for anything the editor does not cover. The editor is the friendly path, not the only path. |
