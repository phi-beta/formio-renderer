/**
 * Form.io JSON schema — the typed view of the raw input.
 *
 * Form.io's Form JSON is a documented but loosely-typed format: the raw
 * payload has MANY more properties than any renderer needs (tableView,
 * applyMaskOn, currentWidth, inputFormat, ...), most of them irrelevant to
 * rendering and some of them builder-only bookkeeping.
 *
 * This module types the subset we consume. Unknown properties are preserved
 * on the raw node so a consumer that needs them can still reach them, but the
 * typed accessors are what the rest of the library reads.
 */

/** A raw, untyped Form.io component node as it appears in the JSON. */
export type RawComponent = Record<string, unknown> & {
  type?: unknown;
  key?: unknown;
  label?: unknown;
  components?: unknown;
  columns?: unknown;
  values?: unknown;
  data?: unknown;
  validate?: unknown;
  conditional?: unknown;
  logic?: unknown;
  errors?: unknown;
};

/** The Form.io validation object. All properties are optional. */
export interface RawValidation {
  required?: boolean;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  min?: number;
  max?: number;
  minValue?: number;
  maxValue?: number;
  maxSelectedCount?: number;
  custom?: string | Record<string, unknown>;
  customMessage?: string;
  /** Form.io also allows an array of rules in some builder versions. */
  json?: unknown;
  email?: boolean;
  url?: boolean;
  [key: string]: unknown;
}

/**
 * Form.io's simple conditional form: `{ show, when, eq }`.
 *
 * `eq` may be a scalar or an array of acceptable values.
 */
export interface RawConditional {
  show?: boolean;
  when?: string;
  eq?: unknown;
  json?: unknown;
  /** Form.io 5+ supports a conjunction across several `when` clauses. */
  and?: RawConditional[];
  or?: RawConditional[];
}

/** A Form.io component value option (select, radio, selectboxes, checkbox). */
export interface RawValueOption {
  label?: string;
  value?: unknown;
  [key: string]: unknown;
}

/** The top-level Form.io form definition. */
export interface RawFormSchema {
  title?: string;
  name?: string;
  path?: string;
  type?: string;
  display?: string;
  components?: RawComponent[];
  /** Form.io's own metadata (revision, _id, owner, ...). Preserved verbatim. */
  [key: string]: unknown;
}

/** Form.io display modes we understand. */
export type FormDisplay = 'form' | 'wizard' | 'pdf';

/**
 * Reads a string property, returning undefined for anything that is not a
 * non-empty string.
 *
 * Form.io builders occasionally emit numbers for labels (a numeric `label`
 * on a column). We coerce those to their string form rather than dropping
 * the label entirely.
 */
export function readString(node: RawComponent, property: string): string | undefined {
  const value = node[property];
  if (typeof value === 'string') {
    return value.length > 0 ? value : undefined;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  return undefined;
}

/** Reads a boolean property, defaulting when absent. */
export function readBoolean(node: RawComponent, property: string, fallback = false): boolean {
  const value = node[property];
  return typeof value === 'boolean' ? value : fallback;
}

/** Reads a numeric property. */
export function readNumber(node: RawComponent, property: string): number | undefined {
  const value = node[property];
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

/** Reads a nested object property. */
export function readObject(node: RawComponent, property: string): Record<string, unknown> | undefined {
  const value = node[property];
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return undefined;
}

/** Reads an array property, ignoring non-array values. */
export function readArray(node: RawComponent, property: string): unknown[] {
  const value = node[property];
  return Array.isArray(value) ? value : [];
}

/** Reads the validation object, normalising it to the typed shape. */
export function readValidation(node: RawComponent): RawValidation {
  const value = readObject(node, 'validate');
  if (!value) return {};
  return value as RawValidation;
}

/** Reads the simple conditional object. */
export function readConditional(node: RawComponent): RawConditional | undefined {
  const value = readObject(node, 'conditional');
  if (!value) return undefined;
  return value as RawConditional;
}

/**
 * Reads the value options of a choice component.
 *
 * Form.io stores these in `values` (an array of `{label, value}`) and, for
 * resource-backed selects, in `data` (a `{values: [...]}` resource). We
 * support both; `data` is the secondary source.
 */
export function readValueOptions(node: RawComponent): RawValueOption[] {
  const direct = readArray(node, 'values').filter(
    (entry): entry is RawValueOption => entry !== null && typeof entry === 'object' && !Array.isArray(entry),
  );
  if (direct.length > 0) return direct;

  const data = readObject(node, 'data');
  const fromData = data ? readArray(data as RawComponent, 'values') : [];
  return fromData.filter(
    (entry): entry is RawValueOption => entry !== null && typeof entry === 'object' && !Array.isArray(entry),
  );
}

/** Reads the `display` property, defaulting to `'form'`. */
export function readDisplay(schema: RawFormSchema): FormDisplay {
  const display = schema.display;
  if (display === 'wizard' || display === 'pdf' || display === 'form') return display;
  return 'form';
}
