/**
 * The validation engine.
 *
 * The schema is the single source of truth for validation. This module
 * re-executes the schema's rules against a submission, so a client that
 * validated before submitting and a server that validates on receipt
 * enforce the SAME rules. That is the property Form.io's architecture gives
 * you, and the reason a schema-driven renderer is worth building rather than
 * hand-coding each form.
 *
 * Two layers, deliberately separated:
 *
 *   - `validateSubmission` — validates the WHOLE form.
 *   - `validateNode` — validates ONE node, which is what a wizard needs when
 *     it checks whether the user may advance from the current page.
 *
 * HIDDEN FIELDS ARE NOT VALIDATED. A field that a condition hides is not
 * submitted, so requiring it would make the form impossible to complete.
 */

import { isSurveyAnswered, surveyQuestions } from '../inputs/special-values.js';
import { evaluateCustomValidation, evaluateVisibility, looseEquals, type EvaluationData } from '../conditional/evaluate.js';
import { isBooleanInputType, isMultiValueInputType } from '../schema/component-types.js';
import { readValue, type FormIR, type FormNode } from '../schema/ir.js';

/** The severity of a validation failure. */
export type ValidationSeverity = 'error' | 'warning';

/** A single validation failure. */
export interface ValidationIssue {
  /** The data key of the offending field. */
  key: string;
  /** The node's path in the IR. */
  path: string;
  /** A machine-readable code, e.g. `required`, `minLength`, `pattern`. */
  code: string;
  /** The message shown to the user. */
  message: string;
  /** The severity. */
  severity: ValidationSeverity;
}

/** The outcome of a validation run. */
export interface ValidationResult {
  /** True when there are no `error`-severity issues. */
  valid: boolean;
  /** Every issue found, in document order. */
  issues: ValidationIssue[];
  /** Only the error-severity issues. */
  errors: ValidationIssue[];
}

/** The default messages, keyed by the Form.io error code. */
export const DEFAULT_ERROR_MESSAGES: Record<string, string> = {
  required: '{{field}} is required.',
  minLength: '{{field}} must be at least {{length}} characters.',
  maxLength: '{{field}} must be at most {{length}} characters.',
  min: '{{field}} must be at least {{length}}.',
  max: '{{field}} must be at most {{length}}.',
  pattern: '{{field}} does not match the expected format.',
  invalid_email: '{{field}} must be a valid email address.',
  invalid_url: '{{field}} must be a valid URL.',
  invalid_number: '{{field}} must be a number.',
  custom: '{{field}} is not valid.',
  maxSelectedCount: '{{field}} may have at most {{length}} selections.',
};

/** A message template lookup with a safe fallback. */
export function defaultMessage(code: string, fieldLabel: string, extra?: Record<string, unknown>): string {
  const template = DEFAULT_ERROR_MESSAGES[code] ?? DEFAULT_ERROR_MESSAGES['custom']!;
  return template.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => {
    if (name === 'field') return fieldLabel;
    const value = extra?.[name];
    return value === undefined ? '' : String(value);
  });
}

/** Resolves a node's error message, honouring a per-component `errors` override. */
function messageFor(node: FormNode, code: string, extra?: Record<string, unknown>): string {
  const custom = node.raw['errors'];
  if (custom !== null && typeof custom === 'object' && !Array.isArray(custom)) {
    const override = (custom as Record<string, unknown>)[code];
    if (typeof override === 'string' && override.length > 0) {
      return override.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => {
        if (name === 'field') return node.label ?? node.key ?? '';
        const value = extra?.[name];
        return value === undefined ? '' : String(value);
      });
    }
  }
  return defaultMessage(code, node.label ?? node.key ?? '', extra);
}

/** True when a value counts as "empty" for required-checking purposes. */
export function isEmptyValue(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value === 'string') return value.trim().length === 0;
  if (Array.isArray(value)) return value.length === 0;
  // An object with no keys is empty. A survey's value is a map of
  // answers, so an UNANSWERED survey is `{}` - and without this, a
  // required survey would always pass, because `{}` is truthy.
  if (typeof value === 'object') return Object.keys(value).length === 0;
  return false;
}

/**
 * Validates one node against the data.
 *
 * Returns an empty array when the node is valid, hidden, or has no key.
 */
export function validateNode(node: FormNode, data: EvaluationData): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  // Hidden nodes are not validated: their values are not submitted.
  if (!evaluateVisibility(node, data).visible) return issues;
  if (node.role !== 'input' || !node.key) return issues;

  const value = readValue(node, data);
  const rules = node.validation;

  // Required.
  if (rules.required === true) {
    if (node.type === 'survey') {
      // A survey is answered when EVERY question has an answer. A
      // survey with no questions is never answered - there was nothing
      // to answer, so an empty survey must not satisfy a required
      // rule.
      if (!isSurveyAnswered(value, surveyQuestions(node.raw))) {
        issues.push({
          key: node.key,
          path: node.path,
          code: 'required',
          message: messageFor(node, 'required'),
          severity: 'error',
        });
      }
    } else if (isBooleanInputType(node.type)) {
      // A required checkbox must be CHECKED, not merely present.
      if (value !== true) {
        issues.push({
          key: node.key,
          path: node.path,
          code: 'required',
          message: messageFor(node, 'required'),
          severity: 'error',
        });
      }
    } else if (isEmptyValue(value)) {
      issues.push({
        key: node.key,
        path: node.path,
        code: 'required',
        message: messageFor(node, 'required'),
        severity: 'error',
      });
    }
  }

  // Length rules apply to strings and arrays only.
  const lengthOf = typeof value === 'string' ? value.length : Array.isArray(value) ? value.length : undefined;
  if (lengthOf !== undefined) {
    if (typeof rules.minLength === 'number' && lengthOf < rules.minLength) {
      issues.push({
        key: node.key,
        path: node.path,
        code: 'minLength',
        message: messageFor(node, 'minLength', { length: rules.minLength }),
        severity: 'error',
      });
    }
    if (typeof rules.maxLength === 'number' && lengthOf > rules.maxLength) {
      issues.push({
        key: node.key,
        path: node.path,
        code: 'maxLength',
        message: messageFor(node, 'maxLength', { length: rules.maxLength }),
        severity: 'error',
      });
    }
    if (typeof rules.maxSelectedCount === 'number' && lengthOf > rules.maxSelectedCount) {
      issues.push({
        key: node.key,
        path: node.path,
        code: 'maxSelectedCount',
        message: messageFor(node, 'maxSelectedCount', { length: rules.maxSelectedCount }),
        severity: 'error',
      });
    }
  }

  // Numeric rules.
  const numeric = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : undefined;
  if (numeric !== undefined && Number.isFinite(numeric)) {
    const min = typeof rules.min === 'number' ? rules.min : rules.minValue;
    const max = typeof rules.max === 'number' ? rules.max : rules.maxValue;
    if (typeof min === 'number' && numeric < min) {
      issues.push({
        key: node.key,
        path: node.path,
        code: 'min',
        message: messageFor(node, 'min', { length: min }),
        severity: 'error',
      });
    }
    if (typeof max === 'number' && numeric > max) {
      issues.push({
        key: node.key,
        path: node.path,
        code: 'max',
        message: messageFor(node, 'max', { length: max }),
        severity: 'error',
      });
    }
  }

  // Pattern.
  if (typeof rules.pattern === 'string' && rules.pattern.length > 0 && typeof value === 'string' && value.length > 0) {
    let matched = false;
    try {
      matched = new RegExp(rules.pattern).test(value);
    } catch {
      // An invalid pattern is the SCHEMA's fault, not the user's. Do not
      // report a user error for it.
      matched = true;
    }
    if (!matched) {
      issues.push({
        key: node.key,
        path: node.path,
        code: 'pattern',
        message: messageFor(node, 'pattern'),
        severity: 'error',
      });
    }
  }

  // Email / URL format, when the type demands it.
  if (node.type === 'email' && typeof value === 'string' && value.length > 0) {
    if (!isEmailLike(value)) {
      issues.push({
        key: node.key,
        path: node.path,
        code: 'invalid_email',
        message: messageFor(node, 'invalid_email'),
        severity: 'error',
      });
    }
  }
  if (node.type === 'url' && typeof value === 'string' && value.length > 0) {
    if (!isUrlLike(value)) {
      issues.push({
        key: node.key,
        path: node.path,
        code: 'invalid_url',
        message: messageFor(node, 'invalid_url'),
        severity: 'error',
      });
    }
  }

  // Select / radio / selectboxes: the value must be one of the options.
  if (node.options.length > 0 && value !== undefined && !isEmptyValue(value)) {
    const accepted = node.options.map((option) => option.value);
    const candidates = isMultiValueInputType(node.type) || Array.isArray(value) ? (value as unknown[]) : [value];
    const unmatched = candidates.filter((candidate) => !accepted.some((option) => looseEquals(option, candidate)));
    if (unmatched.length > 0 && candidates.length > 0) {
      issues.push({
        key: node.key,
        path: node.path,
        code: 'invalid_option',
        message: messageFor(node, 'custom'),
        severity: 'error',
      });
    }
  }

  // Custom JSON Logic validation.
  const custom = evaluateCustomValidation(rules, data);
  if (!custom.valid) {
    const message = typeof rules.customMessage === 'string' && rules.customMessage.length > 0 ? rules.customMessage : messageFor(node, 'custom');
    issues.push({
      key: node.key,
      path: node.path,
      code: 'custom',
      message,
      severity: 'error',
    });
  }

  return issues;
}

/** A permissive email check: one `@`, something before and after it, a dot in the domain. */
export function isEmailLike(value: string): boolean {
  const at = value.indexOf('@');
  if (at <= 0 || at === value.length - 1) return false;
  const domain = value.slice(at + 1);
  return domain.includes('.') && !domain.startsWith('.') && !domain.endsWith('.') && !value.includes(' ');
}

/** A permissive URL check: a scheme, and something after it. */
export function isUrlLike(value: string): boolean {
  return /^[a-z][a-z0-9+.-]*:\/\/[^\s]+$/i.test(value);
}

/**
 * Validates every input in the form against the data.
 *
 * The result distinguishes ERROR issues (which make the form invalid) from
 * WARNING issues (advisory). Only errors gate a submission.
 */
export function validateSubmission(ir: FormIR, data: EvaluationData): ValidationResult {
  const issues: ValidationIssue[] = [];
  for (const node of ir.inputs) {
    issues.push(...validateNode(node, data));
  }
  const errors = issues.filter((issue) => issue.severity === 'error');
  return { valid: errors.length === 0, issues, errors };
}

/**
 * Validates the inputs within a set of node paths.
 *
 * This is the wizard's "may I advance?" check: pass the paths of the nodes
 * on the current page, and it returns the issues for those nodes only.
 */
export function validatePaths(ir: FormIR, data: EvaluationData, paths: readonly string[]): ValidationResult {
  const wanted = new Set(paths);
  const issues: ValidationIssue[] = [];
  for (const node of ir.inputs) {
    if (wanted.has(node.path)) {
      issues.push(...validateNode(node, data));
    }
  }
  const errors = issues.filter((issue) => issue.severity === 'error');
  return { valid: errors.length === 0, issues, errors };
}
