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

**Phase 0 complete.** The core engine and the React renderer work; the plan
for what comes next is in [`.hermes/plans/PLAN.md`](.hermes/plans/PLAN.md).

| Capability | State |
|---|---|
| Parse a Form.io schema into a typed IR | ✅ |
| Validation (required, bounds, pattern, email, URL, options, JSON Logic) | ✅ |
| Conditional visibility (simple + JSON Logic) | ✅ |
| Wizard mode (pages, conditional pages, page-scoped validation) | ✅ |
| React renderer with an accessibility contract | ✅ |
| Nested / dotted-key submission shaping | ⬜ Phase 1 |
| `file`, `signature`, `survey` inputs | ⬜ Phase 2 |
| Server-side submission contract | ⬜ Phase 3 |
| Design-system theming | ⬜ Phase 5 |
| formiojs conformance verification | ⬜ Phase 8 |

---

## Install

```bash
npm install formio-renderer
```

React 19 is an optional peer dependency. The core has no React dependency, so
a server can validate without pulling React in.

---

## Usage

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

---

## Architecture

```
src/core/          no React, no DOM — runs in Node, a browser, or a worker
  schema/          raw-schema.ts    typed view of the Form.io JSON
                   component-types.ts the component vocabulary
                   ir.ts            the normalised tree
                   parse.ts         raw JSON -> IR (never throws)
  conditional/     evaluate.ts      simple + JSON Logic conditionals
  validation/      validate.ts      schema-driven validation
  layout/          wizard.ts        pages, navigation, page validation
src/react/         the rendering layer
  FormRenderer.tsx the surface
  Layout.tsx       panels / columns / tabs / tables
  Field.tsx        one component per input type
  useFormState.ts  the state hook
```

The split is load-bearing: the core owns the RULES, the React layer owns the
STATE. A server can re-run the client's validation without rendering anything.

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

Class names are a **public API** — a consumer themes the renderer by
overriding the `--fx-*` custom properties, not by reaching into the internals.

---

## Development

```bash
npm install
npm run dev        # demo playground on http://127.0.0.1:5196/
npm test           # 67 tests
npm run typecheck
npm run build      # type declarations + library build
```

The demo playground has three samples: a single-page form, a wizard, and a
conditional form.

---

## Compatibility

This renderer implements the **documented** Form.io JSON schema. A formal
conformance comparison against `formiojs` is Phase 8 of the plan and has not
been run yet — until it has, the honest claim is "implements the documented
schema", not "is compatible with formiojs".

---

## Licence

MIT
