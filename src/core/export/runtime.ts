/**
 * The standalone runtime.
 *
 * This is the behaviour of a standalone form: it renders the fields,
 * validates as the user types, and hands the result to the form's
 * submission target.
 *
 * It deliberately uses the SAME core modules as the rest of the
 * library - `parseForm`, the validation, the field renderer, the
 * submission contract. The exported form is not a reimplementation
 * of the form; it is the form, running the same code, without a
 * server.
 *
 * The runtime is written as a plain function with no RUNTIME imports
 * so it can be bundled into a single IIFE and inlined into the
 * exported document. The type-only imports below are erased at
 * compile time, so they cost nothing in the bundle.
 */

import type { ValidationIssue } from '../validation/validate.js';
import type { RenderFormOptions } from '../template/render-form.js';
import type { SubmissionData, SubmissionTarget } from '../submission/submission.js';
import { getPath, setPath } from '../submission/path.js';

/** The shape of the configuration the page passes to the runtime. */
export interface StandaloneConfig {
  /** The form's JSON schema. */
  schema: unknown;
  /** The page template. */
  template: string;
  /** Where the submitted data goes. */
  submission?: unknown;
}

/** The core behaviours the runtime needs, injected by the bundle. */
export interface StandaloneDeps {
  /** Parses a schema into the IR. */
  parse: (schema: unknown) => { ir: unknown; issues: unknown[] };
  /** Renders a form through a template. */
  render: (options: RenderFormOptions) => { html: string };
  /** Validates the data against the form. */
  validate: (
    ir: unknown,
    data: Record<string, unknown>,
  ) => { valid: boolean; issues: ValidationIssue[] };
  /** Collects the submission data. */
  collect: (
    fieldKeys: readonly string[],
    values: Record<string, unknown>,
  ) => SubmissionData;
  /** Serialises the submission data. */
  serialise: (data: SubmissionData, format: 'json' | 'csv') => string;
  /** The file name for a download. */
  filename: (
    filename: string | undefined,
    formName: string,
    format: 'json' | 'csv',
  ) => string;
  /** The field keys, in document order. */
  fieldKeys: (ir: unknown) => string[];
}

/**
 * Builds the standalone runtime.
 *
 * @param deps - The core behaviours, injected by the bundle.
 */
export function createStandaloneRuntime(deps: StandaloneDeps) {
  return {
    /**
     * Mounts the form into a container.
     *
     * @param container - The element to render into.
     * @param config - The form's configuration.
     */
    mount(container: HTMLElement, config: StandaloneConfig): void {
      const parsed = deps.parse(config.schema);
      const ir = parsed.ir;

      const fieldKeys = deps.fieldKeys(ir);
      const values: Record<string, unknown> = {};

      // Created once and reused, so a re-render does not detach the
      // form or wipe the status message.
      let formEl: HTMLFormElement | null = null;
      let statusEl: HTMLParagraphElement | null = null;

      const render = (): void => {
        const validation = deps.validate(ir, values);
        const errors: Record<string, ValidationIssue[]> = {};
        for (const issue of validation.issues) {
          const bucket = errors[issue.key] ?? [];
          bucket.push(issue);
          errors[issue.key] = bucket;
        }
        const rendered = deps.render({
          schema: config.schema,
          template: config.template,
          data: values,
          errors,
          idPrefix: 'fx',
        });

        // The runtime owns the submit affordance and the status
        // region, and appends them to whatever the template produced.
        //
        // The alternative - asking every template author to include a
        // submit button - makes a form that cannot be submitted a
        // silent consequence of forgetting a line of template, and it
        // puts a runtime concern in the template language. The
        // template decides the PAGE; the runtime decides how the form
        // is completed and where the outcome is reported.
        //
        // The rendered markup is wrapped in a <form> so that pressing
        // Enter in a text field submits, as a user expects.
        //
        // The <form> element is created ONCE and its INNER content is
        // replaced on each render. Replacing the whole form element
        // instead would detach it from the document, and a detached
        // form cannot be submitted - the browser refuses with "Form
        // submission canceled because the form is not connected".
        //
        // The status element is created once too, and lives OUTSIDE
        // the re-rendered region, so a message set after a render
        // survives the next one.
        if (!formEl) {
          formEl = document.createElement('form');
          formEl.className = 'fx-standalone__form';
          formEl.noValidate = true;
          statusEl = document.createElement('p');
          statusEl.className = 'fx-status';
          statusEl.setAttribute('data-status', '');
          statusEl.setAttribute('role', 'status');
          statusEl.setAttribute('aria-live', 'polite');
          container.appendChild(formEl);
          container.appendChild(statusEl);
          formEl.addEventListener('submit', (event) => {
            event.preventDefault();
            void handleSubmit();
          });
        }

        // Remember where the caret was before the markup is replaced.
        //
        // A re-render destroys the focused element, so without this
        // the user would type one character and lose focus - the form
        // would be unusable for anything longer than a single
        // character. The selection offsets are restored too, so
        // editing the middle of a value still works.
        const active = document.activeElement;
        const focusedKey =
          active instanceof HTMLInputElement &&
          active.type !== 'checkbox' &&
          active.type !== 'radio'
            ? active.getAttribute('name')
            : null;
        const selectionStart =
          focusedKey !== null && active instanceof HTMLInputElement
            ? active.selectionStart
            : null;
        const selectionEnd =
          focusedKey !== null && active instanceof HTMLInputElement
            ? active.selectionEnd
            : null;

        formEl.innerHTML =
          rendered.html +
          '<div class="fx-standalone__actions">' +
          '<button class="fx-button" type="submit" data-submit>Submit</button>' +
          '</div>';

        // Restore the values into the NEW controls.
        //
        // The re-render replaces every control, so the user's typing
        // would be lost on each keystroke if the values were not
        // written back. The `values` map is the record of what the
        // user typed; this writes it into the fresh markup.
        for (const element of Array.from(
          formEl.querySelectorAll<HTMLInputElement>('[data-fx-key] [name]'),
        )) {
          const path = element.getAttribute('name');
          if (!path) continue;
          const value = getPath(values, path);
          if (value === undefined) continue;
          if (element.type === 'checkbox') {
            element.checked = value === true;
          } else if (element.type === 'radio') {
            // A radio group is one field; only the option whose value
            // matches is checked.
            element.checked = element.value === String(value);
          } else {
            element.value = String(value);
          }
        }

        // Put the caret back where it was.
        if (focusedKey !== null) {
          const refocus = formEl.querySelector<HTMLInputElement>(
            `[data-fx-key] input[name="${focusedKey}"]`,
          );
          if (refocus) {
            refocus.focus();
            if (selectionStart !== null && selectionEnd !== null) {
              try {
                refocus.setSelectionRange(selectionStart, selectionEnd);
              } catch {
                // Some input types (number, email) do not support
                // selection ranges. Focus is restored either way.
              }
            }
          }
        }

        wire();
      };

      const readValue = (element: HTMLInputElement): void => {
        // The control's name is the field's SUBMISSION PATH. For a flat
        // field it is the key; for a nested one - a dotted key, or a
        // child of a `nesteddata` group - it says where the value
        // belongs. Writing through the path is what produces a nested
        // submission.
        const path = element.getAttribute('name');
        if (!path) return;
        let value: unknown;
        if (element.type === 'checkbox') {
          value = element.checked;
        } else if (element.type === 'radio') {
          // A radio group is one field. Only the checked option
          // contributes, and it contributes its VALUE.
          if (!element.checked) return;
          value = element.value;
        } else {
          value = element.value;
        }
        setPath(values, path, value);
      };

      const wire = (): void => {
        // The renderer marks each field's wrapper with `data-fx-key`
        // and the control carries the same key in its `name`. The
        // wrapper is the scope we read the key from, so a radio group
        // (several controls, one key) is handled once.
        for (const element of Array.from(
          container.querySelectorAll<HTMLInputElement>('[data-fx-key] [name]'),
        )) {
          element.addEventListener('input', () => {
            readValue(element);
            // Re-render so the validation state stays live. The whole
            // form is small, and re-rendering keeps the rendered HTML
            // and the validation state from ever disagreeing.
            render();
          });
        }

        // The form's `submit` event is handled ONCE, when the form
        // element is created - see `render`. Re-attaching it here
        // would run every submission twice.
        //
        // The input listeners are attached to the CONTROLS, and the
        // controls are replaced on each re-render, so they do not
        // accumulate.
      };

      const setStatus = (message: string, kind: 'ok' | 'error'): void => {
        if (!statusEl) return;
        statusEl.textContent = message;
        statusEl.className = `fx-status fx-status--${kind}`;
      };

      const handleSubmit = async (): Promise<void> => {
        for (const element of Array.from(
          container.querySelectorAll<HTMLInputElement>('[data-fx-key] [name]'),
        )) {
          readValue(element);
        }

        const validation = deps.validate(ir, values);
        if (!validation.valid) {
          // Render FIRST, then set the status. The re-render replaces
          // the status element, so setting the status first would
          // wipe the message before the user could read it.
          render();
          setStatus('Please correct the highlighted fields.', 'error');
          return;
        }

        const target = (config.submission ?? { kind: 'none' }) as SubmissionTarget;
        const data = deps.collect(fieldKeys, values);

        if (target.kind === 'none') {
          setStatus('Submitted.', 'ok');
          return;
        }

        if (target.kind === 'file') {
          const format = target.format ?? 'json';
          const name = deps.filename(target.filename, 'form', format);
          const contents = deps.serialise(data, format);
          const blob = new Blob([contents], {
            type: format === 'json' ? 'application/json' : 'text/csv',
          });
          const link = document.createElement('a');
          link.href = URL.createObjectURL(blob);
          link.download = name;
          link.click();
          URL.revokeObjectURL(link.href);
          setStatus('Saved.', 'ok');
          return;
        }

        if (target.kind === 'url' && target.url) {
          try {
            const response = await fetch(target.url, {
              method: target.method ?? 'POST',
              headers: {
                'Content-Type': 'application/json',
                ...(target.headers ?? {}),
              },
              body: deps.serialise(data, 'json'),
            });
            if (!response.ok) {
              setStatus(`The server responded ${response.status}.`, 'error');
              return;
            }
            setStatus('Submitted.', 'ok');
          } catch (error) {
            setStatus(
              `Could not reach the server: ${error instanceof Error ? error.message : String(error)}`,
              'error',
            );
          }
          return;
        }

        setStatus('Submitted.', 'ok');
      };

      render();
    },
  };
}

/** The global the exported page calls into. */
export const STANDALONE_RUNTIME_GLOBAL = '__formioStandalone__';
