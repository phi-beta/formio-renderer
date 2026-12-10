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
  /**
   * The pages of the form, in order.
   *
   * A form that is not a wizard has exactly one page, so the runtime can
   * always ask for the pages and always find at least one.
   */
  pages?: (ir: unknown, data: Record<string, unknown>) => PageInfo[];
  /**
   * The keys of the fields on one page, for page-level validation.
   */
  pageKeys?: (ir: unknown, data: Record<string, unknown>, page: number) => string[];
}

/** What the runtime needs to know about one page. */
export interface PageInfo {
  /** Zero-based page index. */
  index: number;
  /** The page's title. */
  title: string;
  /** The paths of the page's input fields. */
  keys: string[];
}

/**
 * Builds the standalone runtime.
 *
 * @param deps - The core behaviours, injected by the bundle.
 */
/**
 * Is this checkbox one of several that together make up ONE field?
 *
 * A `selectboxes` component renders a GROUP of checkboxes that share
 * the field's name; a `checkbox` component renders exactly one. The
 * two carry different values - a group holds the LIST of the selected
 * options, a single checkbox holds a boolean - so the reader has to
 * tell them apart.
 *
 * The field's wrapper carries its type as `data-fx-type`, which is
 * how the type is known without inferring it from the DOM shape.
 */
function isCheckboxGroup(element: HTMLInputElement): boolean {
  const wrapper = element.closest('[data-fx-type]');
  return wrapper?.getAttribute('data-fx-type') === 'selectboxes';
}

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

      // The page state. A form that is not a wizard has one page, so
      // `page` is always valid and the navigation is simply not shown.
      let page = 0;
      // Whether the user has tried to submit. Until they have, no
      // validation error is shown - a form that greets the user with
      // "First Name is required" before they have typed anything looks
      // broken rather than ready.
      let submitted = false;
      // Whether the user has tried to move to another page. Moving on
      // validates the page being left, so its errors appear.
      let pageTouched = false;
      const pages = (): PageInfo[] => deps.pages?.(ir, values) ?? [];
      const pageCount = (): number => Math.max(1, pages().length);
      const pageKeys = (index: number): string[] =>
        deps.pageKeys?.(ir, values, index) ?? fieldKeys;

      // Created once and reused, so a re-render does not detach the
      // form or wipe the status message.
      let formEl: HTMLFormElement | null = null;
      let statusEl: HTMLParagraphElement | null = null;

      const render = (): void => {
        const validation = deps.validate(ir, values);
        const errors: Record<string, ValidationIssue[]> = {};
        // The validation RUNS always - it is how the field renderer
        // knows which fields to mark - but the issues are only PASSED
        // to the renderer once they should be visible.
        const visible = submitted || pageTouched;
        for (const issue of validation.issues) {
          if (!visible) continue;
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
          page,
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

        // The actions region. The submit button appears only on the LAST
        // page of a multi-page form - a form that could be submitted
        // half-way through is a form that submits incomplete data.
        const total = pageCount();
        const isWizard = total > 1;
        const isLast = page >= total - 1;
        const nav = isWizard
          ? '<button class="fx-button fx-button--secondary" type="button" data-page-back' +
            (page === 0 ? ' disabled' : '') +
            '>Back</button>' +
            (isLast
              ? ''
              : '<button class="fx-button fx-button--primary" type="button" data-page-next>Next</button>')
          : '';
        const submit =
          isWizard && !isLast
            ? ''
            : '<button class="fx-button" type="submit" data-submit>Submit</button>';

        formEl.innerHTML =
          rendered.html +
          '<div class="fx-standalone__actions">' +
          nav +
          submit +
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
            // A checkbox GROUP - a `selectboxes` - holds an ARRAY of
            // the selected options, while a single `checkbox` holds a
            // boolean. The wrapper carries the field's type, so the
            // two are told apart here.
            if (isCheckboxGroup(element)) {
              const selected = Array.isArray(value) ? value : [];
              element.checked = selected.some((entry) => String(entry) === element.value);
            } else {
              element.checked = value === true;
            }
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
          if (isCheckboxGroup(element)) {
            // A `selectboxes` group is ONE field with several boxes.
            // Every box shares the field's name, so a box's own
            // checked state is not the field's value - the field's
            // value is the LIST of the boxes that are checked. Reading
            // one box at a time would collapse the group to a
            // boolean and the field could never satisfy its own
            // option validation.
            const group = Array.from(
              container.querySelectorAll<HTMLInputElement>(
                `[data-fx-key][data-fx-type="selectboxes"] [name="${CSS.escape(path)}"]`,
              ),
            );
            const selected = group
              .filter((box) => box.checked)
              .map((box) => box.value);
            setPath(values, path, selected);
            return;
          }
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

        // The page navigation. Moving FORWARD validates the page being
        // left: a wizard that let the user skip past a required field
        // would collect incomplete data. Moving BACK does not - the
        // user is not asserting anything, and blocking them from
        // going back would be hostile.
        //
        // The form element is captured in a local because TypeScript
        // cannot narrow a `let` that is assigned in another closure.
        // It is always created by the time the controls are wired.
        const form = formEl as HTMLFormElement;
        const nextButton = form.querySelector<HTMLButtonElement>('[data-page-next]');
        if (nextButton) {
          nextButton.addEventListener('click', () => {
            for (const element of Array.from(
              container.querySelectorAll<HTMLInputElement>('[data-fx-key] [name]'),
            )) {
              readValue(element);
            }
            pageTouched = true;
            const validation = deps.validate(ir, values);
            const keys = new Set(pageKeys(page));
            const blocking = validation.issues.filter(
              (issue) => keys.has(issue.key) || keys.has(issue.path),
            );
            if (blocking.length > 0) {
              render();
              setStatus('Please correct the highlighted fields on this page.', 'error');
              return;
            }
            page = Math.min(page + 1, pageCount() - 1);
            render();
            focusFirstField();
          });
        }

        const backButton = form.querySelector<HTMLButtonElement>('[data-page-back]');
        if (backButton) {
          backButton.addEventListener('click', () => {
            page = Math.max(0, page - 1);
            render();
            focusFirstField();
          });
        }
      };

      // Move focus to the first control of the current page, so a
      // screen-reader user is told where they have landed after moving
      // between pages.
      const focusFirstField = (): void => {
        const first = formEl?.querySelector<HTMLInputElement>(
          '[data-fx-key] input, [data-fx-key] select, [data-fx-key] textarea',
        );
        first?.focus();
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

        // The user has now tried to submit, so the validation errors
        // become visible. Before this point they were suppressed - a
        // form that greets the user with "First Name is required" before
        // they have typed anything looks broken rather than ready.
        submitted = true;
        pageTouched = true;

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
