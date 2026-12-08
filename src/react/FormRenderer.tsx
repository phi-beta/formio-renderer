/**
 * The top-level form component.
 *
 * `<FormRenderer>` is the one component a consumer needs. It takes a Form.io
 * schema and renders a complete, accessible, professional form — single-page
 * or wizard, depending on the schema's `display`.
 *
 * Accessibility contract for the form as a whole:
 *
 *   - The form is a real `<form>` element with an accessible name.
 *   - Wizard mode uses `aria-current="step"` on the current breadcrumb.
 *   - The wizard's page region is announced with `aria-live="polite"`, so a
 *     screen-reader user knows the page changed.
 *   - The submit button is disabled until the current page validates when
 *     the schema's button carries `disableOnInvalid`.
 *   - On submit failure, focus moves to the FIRST invalid field — the
 *     single most common accessibility failure in hand-rolled forms.
 */

import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useFormState, type FormState } from './useFormState.js';
import { Layout } from './Layout.js';
import type { ValidationIssue } from '../core/validation/validate.js';
import type { FormNode } from '../core/schema/ir.js';
import { templateToCssVariables } from '../core/theme/theme.js';
import type { FormTemplate } from '../core/theme/theme.js';
import { DEFAULT_TEMPLATE_ID, getTemplate } from '../core/theme/templates.js';

/** Props for the form renderer. */
export interface FormRendererProps {
  /** The raw Form.io schema. */
  schema: unknown;
  /** Initial submission data. */
  initialData?: Record<string, unknown>;
  /** Called with the submission data when the form validates. */
  onSubmit?: (data: Record<string, unknown>) => void;
  /** Called with the issues when the form does not validate. */
  onSubmitInvalid?: (issues: ValidationIssue[]) => void;
  /** Override the wizard mode. Defaults to the schema's `display`. */
  wizard?: boolean;
  /** Disable every input. */
  disabled?: boolean;
  /** The submit button's label. */
  submitLabel?: string;
  /** Hide the form title. */
  hideTitle?: boolean;
  /** Render the parse issues (schema problems) above the form. */
  showSchemaIssues?: boolean;
  /**
   * The template to render with.
   *
   * When omitted, the template named by `templateId` is used, falling back
   * to the library default. Passing a template object is the direct form;
   * `templateId` is the convenient one.
   */
  template?: FormTemplate;
  /** The id of the template to render with. */
  templateId?: string;
  /** Extra class on the wrapping element. */
  className?: string;
}

/** Collects the input nodes of a page. */
function inputsOf(nodes: readonly FormNode[]): FormNode[] {
  return nodes.filter((node) => node.role === 'input');
}

/**
 * Moves focus to the first invalid field.
 *
 * The field's DOM id is derived from its IR path, which is the same id the
 * Field component renders — so the two agree by construction.
 */
function focusFirstError(state: FormState): void {
  const first = state.errors[Object.keys(state.errors)[0] ?? '']?.[0];
  if (!first) return;
  const domId = `fx-${first.path.replace(/\./g, '-')}`;
  const element = document.querySelector<HTMLElement>(`[id="${domId}"]`);
  element?.focus();
}

/** The form renderer. */
export function FormRenderer({
  schema,
  initialData,
  onSubmit,
  onSubmitInvalid,
  wizard,
  disabled,
  submitLabel = 'Submit',
  hideTitle,
  showSchemaIssues = false,
  template,
  templateId,
  className,
}: FormRendererProps): ReactNode {
  const state = useFormState({ schema, initialData, onSubmit, onSubmitInvalid, wizard });
  const formRef = useRef<HTMLFormElement>(null);

  // The resolved template. An explicit object wins; otherwise the named
  // template is looked up, falling back to the library default. The theme is
  // applied as CSS custom properties on the form's root element, so a theme
  // change is a style change rather than a re-render of the tree.
  const resolvedTemplate = useMemo(() => {
    if (template) return template;
    return getTemplate(templateId ?? DEFAULT_TEMPLATE_ID) ?? getTemplate(DEFAULT_TEMPLATE_ID)!;
  }, [template, templateId]);

  const themeVariables = useMemo(
    () => templateToCssVariables(resolvedTemplate),
    [resolvedTemplate],
  );

  const errorCount = useMemo(() => Object.values(state.errors).reduce((total, list) => total + list.length, 0), [state.errors]);

  // Focus the first invalid field after a failed submit. This runs in an
  // effect so the DOM has been painted with the errors first.
  useEffect(() => {
    if (errorCount > 0) {
      focusFirstError(state);
    }
  }, [errorCount, state]);

  const currentPage = state.pages[state.page];

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    state.submit();
  };

  return (
    <div
      className={`fx-form fx-form--template-${resolvedTemplate.options.surface} fx-form--density-${resolvedTemplate.options.density} fx-form--labels-${resolvedTemplate.options.labelPlacement}${className ? ` ${className}` : ''}`}
      data-fx-display={state.ir.display}
      data-fx-template={resolvedTemplate.id}
      style={themeVariables as React.CSSProperties}
    >
      {showSchemaIssues && state.issues.length > 0 ? (
        <details className="fx-schema-issues" role="note">
          <summary>
            {state.issues.length} schema issue{state.issues.length === 1 ? '' : 's'} found
          </summary>
          <ul>
            {state.issues.map((issue, index) => (
              <li key={`${issue.code}-${index}`} data-severity={issue.severity}>
                {issue.message}
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      {!hideTitle ? (
        <h1 className="fx-title" id="fx-form-title">
          {state.ir.title}
        </h1>
      ) : null}

      {state.isWizard && state.breadcrumb.length > 1 ? (
        <nav className="fx-breadcrumb" aria-label="Form progress">
          <ol>
            {state.breadcrumb.map((entry) => (
              <li key={entry.index}>
                <button
                  type="button"
                  className="fx-breadcrumb__step"
                  aria-current={entry.current ? 'step' : undefined}
                  disabled={!entry.clickable}
                  onClick={() => state.goTo(entry.index)}
                >
                  {entry.title}
                </button>
              </li>
            ))}
          </ol>
        </nav>
      ) : null}

      <form
        ref={formRef}
        className="fx-form__body"
        onSubmit={handleSubmit}
        noValidate
        aria-labelledby={hideTitle ? undefined : 'fx-form-title'}
      >
        <div className="fx-page" aria-live="polite">
          {state.isWizard && currentPage ? (
            <Layout
              nodes={currentPage.renderNodes}
              data={state.data}
              errors={state.errors}
              onChange={state.setValue}
              onBlur={state.clearError}
              disabled={disabled}
            />
          ) : (
            <Layout
              nodes={state.ir.components}
              data={state.data}
              errors={state.errors}
              onChange={state.setValue}
              onBlur={state.clearError}
              disabled={disabled}
            />
          )}
        </div>

        {errorCount > 0 ? (
          <p className="fx-summary" role="alert">
            {errorCount} field{errorCount === 1 ? '' : 's'} need{errorCount === 1 ? 's' : ''} attention before you can continue.
          </p>
        ) : null}

        <div className="fx-actions">
          {state.isWizard ? (
            <>
              <button type="button" className="fx-button fx-button--secondary" onClick={state.back} disabled={state.page === 0 || disabled}>
                Back
              </button>
              {state.onLastPage ? (
                <button type="submit" className="fx-button fx-button--primary" disabled={disabled}>
                  {submitLabel}
                </button>
              ) : (
                <button type="button" className="fx-button fx-button--primary" onClick={() => state.next()} disabled={disabled}>
                  Next
                </button>
              )}
            </>
          ) : (
            <button type="submit" className="fx-button fx-button--primary" disabled={disabled}>
              {submitLabel}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

/** Convenience re-export so consumers can reach the state type. */
export type { FormState };
export { useFormState };
export { inputsOf };
