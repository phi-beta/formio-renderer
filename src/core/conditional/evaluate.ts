/**
 * The conditional engine.
 *
 * Form.io expresses conditional visibility in two ways, and both must work:
 *
 *   1. The SIMPLE form — `{ show, when, eq }` on a component's `conditional`
 *      property. `show: true` means "visible when `when` equals `eq`";
 *      `show: false` means "visible when `when` does NOT equal `eq`".
 *
 *   2. The JSON LOGIC form — a `conditional.json` object (or a `validate.json`
 *      object) evaluated against the submission data. This is the form that
 *      supports multi-clause conditions and is what Form.io's own builder
 *      emits for anything beyond a single equality test.
 *
 * Both are evaluated against the SAME data context, so a rule can read any
 * field's value by key.
 *
 * The engine is deliberately PURE: it takes a node, the current data, and
 * returns a boolean. It never mutates data and never holds state. That is
 * what makes it safe to re-evaluate on every keystroke, and testable without
 * a DOM.
 */

import jsonLogic from 'json-logic-js';
import type { RawConditional, RawValidation } from '../schema/raw-schema.js';
import type { FormNode } from '../schema/ir.js';

/** The data context a conditional is evaluated against. */
export type EvaluationData = Readonly<Record<string, unknown>>;

/**
 * The result of evaluating a node's visibility.
 *
 * The distinction between `visible` and `hidden` matters for validation:
 * a hidden field's value is not submitted, so it must not be validated
 * either.
 */
export interface VisibilityResult {
  /** Whether the node should be rendered. */
  visible: boolean;
  /** Why the result was reached — for diagnostics and tests. */
  reason: 'no-condition' | 'simple' | 'json-logic' | 'error';
  /** The condition text, when there was one. */
  condition?: string;
}

/**
 * Evaluates a Form.io simple conditional.
 *
 * Semantics, matching Form.io:
 *
 *   - No `when` key: the condition does not apply -> visible.
 *   - `eq` is an array: visible when the value EQUALS any member.
 *   - `show: false`: INVERTS the result.
 *   - `and` / `or`: recursive clauses, all of which must hold (and) or any of
 *     which must hold (or).
 *
 * The value comparison is strict for primitives and string-coerced when the
 * compared value is a string, because Form.io's builder frequently stores a
 * numeric-looking option value as a string.
 */
export function evaluateSimpleConditional(conditional: RawConditional, data: EvaluationData): boolean {
  if (conditional.and && conditional.and.length > 0) {
    return conditional.and.every((clause) => evaluateSimpleConditional(clause, data));
  }
  if (conditional.or && conditional.or.length > 0) {
    return conditional.or.some((clause) => evaluateSimpleConditional(clause, data));
  }

  const when = conditional.when;
  if (!when) return true;

  const actual = data[when];
  const expected = conditional.eq;

  let equal: boolean;
  if (Array.isArray(expected)) {
    equal = expected.some((candidate) => looseEquals(actual, candidate));
  } else {
    equal = looseEquals(actual, expected);
  }

  return conditional.show === false ? !equal : equal;
}

/**
 * Compares two values for equality the way Form.io does.
 *
 * Strings are compared after coercion, so a select option with the value
 * `"1"` matches a numeric submission of `1`. Everything else is a strict
 * comparison.
 */
export function looseEquals(actual: unknown, expected: unknown): boolean {
  if (actual === expected) return true;
  if (actual === null || actual === undefined || expected === null || expected === undefined) {
    // Both undefined/null means equal; one means not equal.
    return actual === expected;
  }
  if (typeof expected === 'string') {
    return String(actual) === expected;
  }
  if (typeof actual === 'string') {
    return actual === String(expected);
  }
  return false;
}

/**
 * Evaluates a JSON Logic object against the data.
 *
 * A malformed rule must not crash the renderer. An un-evaluatable rule
 * yields `false` (the field is hidden) and the caller reports it — the
 * alternative, showing a field whose condition we could not evaluate, risks
 * exposing a field the author intended to hide.
 */
export function evaluateJsonLogic(rule: unknown, data: EvaluationData): { result: boolean; error?: string } {
  if (rule === null || typeof rule !== 'object') {
    return { result: false, error: 'JSON Logic rule is not an object.' };
  }
  // The context exposes the submission data BOTH at the root and under
  // `data`. Form.io schemas in the wild use `{ "var": "field" }` and
  // `{ "var": "data.field" }` interchangeably, and a rule that reads one
  // form must not silently evaluate against an undefined variable.
  const context = { ...data, data: { ...data } };
  try {
    const value = jsonLogic.apply(rule as never, context);
    return { result: Boolean(value) };
  } catch (error) {
    return { result: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Decides whether a node is visible, given the current data.
 *
 * The evaluation order is:
 *
 *   1. `conditional.json` (JSON Logic) wins when present — it is the more
 *      expressive form, and Form.io's builder emits it for anything the
 *      simple form cannot express.
 *   2. Otherwise the simple `{ show, when, eq }` form is used.
 *   3. A node with no condition is visible.
 */
export function evaluateVisibility(node: FormNode, data: EvaluationData): VisibilityResult {
  const conditional = node.conditional;
  if (!conditional) {
    return { visible: true, reason: 'no-condition' };
  }

  if (conditional.json !== undefined && conditional.json !== null) {
    const { result, error } = evaluateJsonLogic(conditional.json, data);
    if (error) {
      return { visible: false, reason: 'error', condition: 'json' };
    }
    return { visible: result, reason: 'json-logic', condition: 'json' };
  }

  if (!conditional.when && !conditional.and && !conditional.or) {
    return { visible: true, reason: 'no-condition' };
  }

  const result: VisibilityResult = {
    visible: evaluateSimpleConditional(conditional, data),
    reason: 'simple',
  };
  if (conditional.when !== undefined) {
    result.condition = conditional.when;
  }
  return result;
}

/**
 * Evaluates a component's `validate.json` rule (JSON Logic validation).
 *
 * Form.io's `validate.json` is a JSON Logic document that evaluates to
 * `true` when the value is VALID. An un-evaluatable rule is treated as
 * VALID, not invalid — the opposite of the visibility default, because here
 * the conservative choice would block every submission.
 */
export function evaluateCustomValidation(validation: RawValidation, data: EvaluationData): { valid: boolean; error?: string } {
  const rule = validation.json;
  if (rule === undefined || rule === null) {
    return { valid: true };
  }
  const { result, error } = evaluateJsonLogic(rule, data);
  if (error) {
    return { valid: true, error };
  }
  return { valid: result };
}

/**
 * The set of keys a node's conditions READ.
 *
 * This is what makes a form "wizard-smart": knowing which keys a rule
 * depends on lets a consumer re-evaluate only the affected part of the
 * tree, and lets a wizard decide whether advancing a page could change the
 * NEXT page's contents.
 */
export function conditionDependencies(node: FormNode): string[] {
  const keys = new Set<string>();
  const collect = (conditional: RawConditional | undefined): void => {
    if (!conditional) return;
    if (conditional.when) keys.add(conditional.when);
    for (const clause of conditional.and ?? []) collect(clause);
    for (const clause of conditional.or ?? []) collect(clause);
  };
  collect(node.conditional);
  return [...keys];
}
