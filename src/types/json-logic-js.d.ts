/**
 * Type declarations for `json-logic-js`.
 *
 * The package ships no types of its own. This declaration describes the
 * surface we actually use — `apply` — plus the operator set we evaluate
 * against Form.io's `conditional.json` and `validate.json` rules.
 *
 * The `apply` signature is deliberately loose about its data argument: the
 * Form.io JSON Logic dialect reads variables from the submission root
 * (`{ "var": "field" }`) and from a `data` namespace
 * (`{ "var": "data.field" }`), and the engine supplies both.
 */

declare module 'json-logic-js' {
  /** A JSON Logic rule document. */
  export type JsonLogicRule = Record<string, unknown>;

  /** The evaluation context. */
  export type JsonLogicData = Record<string, unknown>;

  /**
   * Applies a JSON Logic rule to a data context and returns its result.
   *
   * Throws when the rule is malformed or references an operation that does
   * not exist.
   */
  export function apply(rule: JsonLogicRule, data?: JsonLogicData): unknown;

  /** Adds a custom operation to the engine. */
  export function add_operation(
    name: string,
    operation: (values: unknown[], args?: unknown, context?: unknown) => unknown,
  ): void;

  /** Removes a custom operation. */
  export function rm_operation(name: string): void;

  /** True when the rule is an array of rules (Form.io's multi-clause form). */
  export function is_logic(rule: unknown): boolean;
}
