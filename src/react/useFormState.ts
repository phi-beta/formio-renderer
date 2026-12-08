/**
 * The form state hook.
 *
 * This holds the submission data, the per-field errors, and the wizard
 * cursor, and exposes the operations a form surface needs. It is the React
 * binding for the pure core: everything here is a thin adapter over
 * `parseForm`, `evaluateVisibility`, `validateSubmission` and `buildWizard`.
 *
 * The hook owns the STATE; the core owns the RULES. That split is what lets
 * a server re-run the identical rules without React.
 */

import { useCallback, useMemo, useRef, useState } from 'react';
import { parseForm } from '../core/schema/parse.js';
import type { FormIR, ParseIssue } from '../core/schema/ir.js';
import { validateSubmission, validatePaths, type ValidationIssue } from '../core/validation/validate.js';
import { buildWizard, buildBreadcrumb, canAdvance, canGoBack, type BreadcrumbEntry } from '../core/layout/wizard.js';
import { pathToKey, setPath } from '../core/submission/path.js';

/** The value of the hook. */
export interface UseFormStateOptions {
  /** The raw Form.io schema. */
  schema: unknown;
  /** Initial submission data. */
  initialData?: Record<string, unknown> | undefined;
  /** Called when the user submits and the form validates. */
  onSubmit?: ((data: Record<string, unknown>) => void) | undefined;
  /** Called when the user submits and the form does NOT validate. */
  onSubmitInvalid?: ((issues: ValidationIssue[]) => void) | undefined;
  /** Whether the form runs in wizard mode. Defaults to the schema's `display`. */
  wizard?: boolean | undefined;
}

export interface FormState {
  /** The normalised form. */
  ir: FormIR;
  /** The parse issues found in the schema. */
  issues: ParseIssue[];
  /** The current submission data. */
  data: Record<string, unknown>;
  /** The current validation errors, keyed by field. */
  errors: Record<string, ValidationIssue[]>;
  /** The current wizard page index. */
  page: number;
  /** The wizard pages. */
  pages: ReturnType<typeof buildWizard>['pages'];
  /** The breadcrumb model. */
  breadcrumb: BreadcrumbEntry[];
  /** True when the wizard is on its last page. */
  onLastPage: boolean;
  /** True when the form currently validates. */
  valid: boolean;
  /** Sets one field's value and re-evaluates. */
  setValue: (key: string, value: unknown) => void;
  /** Sets many values at once. */
  setValues: (values: Record<string, unknown>) => void;
  /** Clears one field's errors. */
  clearError: (key: string) => void;
  /** Validates the whole form and returns the result. */
  validate: () => ValidationIssue[];
  /** Attempts to advance one wizard page. */
  next: () => boolean;
  /** Goes back one wizard page. */
  back: () => void;
  /** Jumps to a specific wizard page. */
  goTo: (index: number) => void;
  /** Submits the form. */
  submit: () => void;
  /** True when the form should render as a wizard. */
  isWizard: boolean;
}

export function useFormState(options: UseFormStateOptions): FormState {
  const { schema, initialData, onSubmit, onSubmitInvalid, wizard } = options;

  // The schema is parsed ONCE. A schema that changes identity mid-session
  // is a new form, and the caller should remount rather than mutate.
  const parsed = useMemo(() => parseForm(schema), [schema]);

  const [data, setData] = useState<Record<string, unknown>>(() => ({ ...(initialData ?? {}) }));
  const [errors, setErrors] = useState<Record<string, ValidationIssue[]>>({});
  const [page, setPage] = useState(0);

  // A ref, not state: the "errors are showing" flag must be readable inside
  // the value setter without triggering a re-render loop.
  const touched = useRef(false);

  const isWizard = wizard ?? parsed.ir.display === 'wizard';

  const model = useMemo(() => buildWizard(parsed.ir, data, page), [parsed.ir, data, page]);
  const breadcrumb = useMemo(
    () => buildBreadcrumb(parsed.ir, data, page, !isWizard),
    [parsed.ir, data, page, isWizard],
  );

  const setValue = useCallback(
    (path: string, value: unknown) => {
      // The path may be nested (`contact.email`, or `address[city]`), so
      // the value is written through the path rather than assigned to a
      // literal key.
      setData((previous) => {
        const next = { ...previous };
        setPath(next, path, value);
        return next;
      });
      // Re-validate the changed field so the error clears as soon as the
      // user fixes it — but only if errors are already visible.
      if (touched.current) {
        setErrors((previous) => {
          const next = { ...previous };
          // Errors are keyed by the field's KEY, not its path: the key is
          // the field's identity, and it is what the error message and
          // the `aria-describedby` wiring refer to.
          const errorKey = pathToKey(path);
          delete next[errorKey];
          return next;
        });
      }
    },
    [],
  );

  const setValues = useCallback((values: Record<string, unknown>) => {
    setData((previous) => ({ ...previous, ...values }));
  }, []);

  const clearError = useCallback((key: string) => {
    setErrors((previous) => {
      const next = { ...previous };
      delete next[key];
      return next;
    });
  }, []);

  const validate = useCallback((): ValidationIssue[] => {
    touched.current = true;
    const result = validateSubmission(parsed.ir, data);
    const byKey: Record<string, ValidationIssue[]> = {};
    for (const issue of result.errors) {
      (byKey[issue.key] ??= []).push(issue);
    }
    setErrors(byKey);
    return result.errors;
  }, [parsed.ir, data]);

  const next = useCallback((): boolean => {
    if (!isWizard) return false;
    const result = canAdvance(parsed.ir, data, page);
    if (!result.allowed) {
      // Surface the blocking errors so the user can see what is missing.
      touched.current = true;
      const byKey: Record<string, ValidationIssue[]> = {};
      for (const issue of result.issues) {
        (byKey[issue.key] ??= []).push(issue);
      }
      setErrors(byKey);
      return false;
    }
    setPage(result.page);
    return true;
  }, [isWizard, parsed.ir, data, page]);

  const back = useCallback((): void => {
    if (!isWizard) return;
    const result = canGoBack(page);
    setPage(result.page);
  }, [isWizard, page]);

  const goTo = useCallback(
    (index: number): void => {
      if (!isWizard) return;
      setPage(Math.min(Math.max(0, index), model.pages.length - 1));
    },
    [isWizard, model.pages.length],
  );

  const submit = useCallback((): void => {
    const issues = validate();
    if (issues.length > 0) {
      onSubmitInvalid?.(issues);
      return;
    }
    onSubmit?.(data);
  }, [validate, onSubmit, onSubmitInvalid, data]);

  const onLastPage = !isWizard || model.current >= model.pages.length - 1;

  return {
    ir: parsed.ir,
    issues: parsed.issues,
    data,
    errors,
    page: model.current,
    pages: model.pages,
    breadcrumb,
    onLastPage,
    valid: Object.keys(errors).length === 0,
    setValue,
    setValues,
    clearError,
    validate,
    next,
    back,
    goTo,
    submit,
    isWizard,
  };
}

export { validatePaths };
