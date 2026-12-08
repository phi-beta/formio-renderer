/**
 * Accessibility primitives for the IR.
 *
 * The IR owns the accessibility contract for a form. Every renderer —
 * the React renderer, a template renderer, a static export — reads the
 * SAME primitives, so a form's accessibility cannot depend on which
 * renderer produced it.
 *
 * Why this exists
 * ---------------
 * When a template renders the form's fields, the template author could
 * easily emit `<input name="email">` with no `id`, breaking the
 * label association, or omit `aria-describedby`, orphaning the error
 * message. The guarantee would become procedural ("remember to add
 * these attributes") instead of structural.
 *
 * So the IR computes them ONCE, and exposes them as data. A template
 * author chooses the LAYOUT; the IR supplies the attributes that make
 * the layout accessible. The React renderer consumes the same primitives,
 * so the two can never disagree.
 *
 * The id derivation
 * -----------------
 * Ids are derived from the node's IR path, so they are:
 *
 *   - STABLE across re-renders (a re-render must not move the id and
 *     orphan the label association),
 *   - UNIQUE within the form (the path is unique by construction),
 *   - DERIVABLE without React (so a template renderer can compute them),
 *   - and SAFE as a DOM id (dots and digits are valid in an id; the
 *     path segments are `components`, `columns`, `tabs`, `rows` plus
 *     numeric indices).
 *
 * The path is prefixed so ids from two forms on the same page cannot
 * collide.
 */

import type { FormNode } from '../schema/ir.js';
import type { ValidationIssue } from '../validation/validate.js';

/** Builds a DOM id from an IR path. Dots and digits are safe in an id. */
export function domId(prefix: string, path: string): string {
  return `${prefix}-${path.replace(/\./g, '-')}`;
}

/**
 * The accessibility attributes for one input node.
 *
 * A renderer uses these verbatim. It may wrap them in its own markup
 * and choose where to place the elements, but it must not invent its
 * own ids for them — the ids are what bind the label, the help text and
 * the error message together.
 */
export interface FieldA11y {
  /** The id of the control itself. The label's `for` must be this. */
  inputId: string;
  /** The id of the element listing this field's errors, if any. */
  errorId: string;
  /** The id of the help-text element, if the field has help text. */
  helpId?: string | undefined;
  /**
   * The value for `aria-describedby` — a space-separated list of ids
   * the control is described by. It includes the error id when the
   * field has errors and the help id when the field has help text.
   *
   * Empty string when there is nothing to describe the control by.
   */
  describedBy: string;
  /** Whether the control should carry `aria-invalid="true"`. */
  invalid: boolean;
  /** Whether the control should carry `aria-required="true"`. */
  required: boolean;
  /** The visible label text, without the required marker. */
  label: string;
  /** The help text, if any. */
  help?: string | undefined;
  /** The error messages, if any. */
  errors: readonly ValidationIssue[];
}

/** The options for computing a field's accessibility primitives. */
export interface FieldA11yOptions {
  /** The prefix for generated ids. Use one distinct prefix per form. */
  idPrefix?: string | undefined;
  /** The validation issues for this field. */
  errors?: readonly ValidationIssue[] | undefined;
}

/**
 * Computes the accessibility primitives for an input node.
 *
 * This is the single place where the accessibility contract is decided.
 * The React renderer and any template renderer both call it, so they
 * cannot drift.
 */
export function fieldA11y(node: FormNode, options: FieldA11yOptions = {}): FieldA11y {
  const prefix = options.idPrefix ?? 'fx';
  const errors = options.errors ?? [];
  const inputId = domId(prefix, node.path);
  const errorId = `${inputId}-error`;
  const helpId = node.description ? `${inputId}-help` : undefined;

  // `aria-describedby` lists the help text first, then the error. The
  // order is the reading order: the hint, then what went wrong.
  const describedByParts: string[] = [];
  if (helpId) describedByParts.push(helpId);
  if (errors.length > 0) describedByParts.push(errorId);

  return {
    inputId,
    errorId,
    helpId,
    describedBy: describedByParts.join(' '),
    invalid: errors.length > 0,
    required: node.validation.required === true,
    label: node.label ?? node.key ?? '',
    help: node.description,
    errors,
  };
}
