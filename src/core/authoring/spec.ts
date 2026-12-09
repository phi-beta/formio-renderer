/**
 * The authoring spec — the structured description of a form.
 *
 * This is what the freeform editor produces and what the LLM is asked
 * to produce. It is deliberately NOT a form.io schema: it is a
 * description in plain terms that `buildSchemaFromSpec` turns into
 * one. Keeping the two apart is what lets the freeform path and the
 * LLM path share every rule.
 *
 * The model has three parts:
 *
 *   - a FORM: a title, a description, and a list of FIELDS;
 *   - a FIELD: a label, a type, the properties that type supports,
 *     and the section it sits in;
 *   - a CONDITION: when this field is visible.
 *
 * Sections are carried ON THE FIELD, not as a second tree.
 *
 * The alternative — a list of sections, each holding its own fields —
 * makes a field live in two places at once: in the form's field list,
 * and in its section's list. The two can disagree, and then the
 * editor shows one thing and the builder produces another. With the
 * section named on the field there is one list, and the sections are
 * derived from it - in the order they are first mentioned, so a
 * person writing "Contact details" above three fields gets those
 * three fields in that section and in that order.
 *
 * This replaces the old shape, which had a flat field list and a
 * `groups` array, and assigned fields to groups by round-robin
 * (`index % groupCount`). That honoured the author's grouping only
 * by accident.
 *
 * Conditions are form.io's own. A condition names a field, an
 * operator and a value, and the builder emits the JSON Logic that
 * form.io's own builder emits, so a form authored here and a form
 * authored in form.io are the same thing.
 */

import type { SupportedComponentType } from '../schema/component-types.js';

/**
 * The operators a condition can use.
 *
 * These map onto form.io's JSON Logic operators. The names are the
 * JSON Logic ones, so the emitted condition is form.io's, not a
 * dialect of it.
 */
export type ConditionOperator =
  | '=='
  | '!='
  | '>'
  | '>='
  | '<'
  | '<='
  | 'in'
  | 'contains'
  | 'truthy'
  | 'falsy';

/** The operators that need a value. */
export const CONDITION_OPERATORS_NEEDING_A_VALUE: readonly ConditionOperator[] = [
  '==',
  '!=',
  '>',
  '>=',
  '<',
  '<=',
  'in',
  'contains',
];

/** The operators that take no value. */
export const CONDITION_OPERATORS_WITHOUT_VALUE: readonly ConditionOperator[] = [
  'truthy',
  'falsy',
];

/** Every operator, in the order the editor offers them. */
export const CONDITION_OPERATORS: readonly ConditionOperator[] = [
  ...CONDITION_OPERATORS_NEEDING_A_VALUE,
  ...CONDITION_OPERATORS_WITHOUT_VALUE,
];

/** True when the operator needs a value beside it. */
export function operatorNeedsValue(operator: ConditionOperator): boolean {
  return CONDITION_OPERATORS_NEEDING_A_VALUE.includes(operator);
}

/**
 * A condition on a field's visibility.
 *
 * A field may have more than one condition, and they are combined
 * with AND - which is what a person means by "show this when A and
 * also when B".
 */
export interface ConditionSpec {
  /** The key of the field this condition reads. */
  field: string;
  /** The comparison. */
  operator: ConditionOperator;
  /**
   * The value compared against.
   *
   * `undefined` for the operators that take none. A number stays a
   * number and a string stays a string, because JSON Logic's
   * comparison operators are type-sensitive and the builder does not
   * guess.
   */
  value?: string | number | boolean | undefined;
}

/**
 * A field.
 *
 * Every property is optional except the label, because a field's
 * type decides which of the rest apply. A `textarea` has rows; a
 * `select` has options; a `number` has a minimum.
 */
export interface FieldSpec {
  /** The field's label. */
  label: string;
  /** The field's type. Defaults to `textfield`. */
  type?: SupportedComponentType;
  /** The field's key. Derived from the label when omitted. */
  key?: string | undefined;
  /** Whether the field is required. */
  required?: boolean;
  /** Help text shown under the field. */
  description?: string | undefined;
  /** The allowed values, for `select`, `radio` and `selectboxes`. */
  options?: string[] | undefined;
  /**
   * The questions of a `survey`, and the options they are answered from.
   *
   * A survey is the one type with TWO lists of label/value pairs, and
   * they are not interchangeable: the questions are what is asked, and
   * the options are what each answer may be. `options` carries the
   * options (the same field a `radio` uses); `questions` carries the
   * questions.
   */
  questions?: { label: string; value?: string | undefined }[] | undefined;
  /** The field's placeholder. */
  placeholder?: string | undefined;
  /** A validation rule, by name. */
  validation?: 'email' | 'url' | 'number' | 'date' | undefined;
  /** The minimum value, for `number`. */
  min?: number | undefined;
  /** The maximum value, for `number`. */
  max?: number | undefined;

  /* --- the properties a field's type may support --- */

  /** The value the field starts with. */
  defaultValue?: string | number | boolean | undefined;
  /** Whether a choice field accepts more than one value. */
  multiple?: boolean | undefined;
  /** The number of rows, for `textarea`. */
  rows?: number | undefined;
  /** The text before the control, for `number` and `currency`. */
  prefix?: string | undefined;
  /** The text after the control, for `number` and `currency`. */
  suffix?: string | undefined;
  /** The step, for `number`. */
  step?: number | undefined;
  /** Whether the field is hidden. A hidden field still holds a value. */
  hidden?: boolean | undefined;
  /** Whether the field is read-only. */
  readOnly?: boolean | undefined;
  /** Whether the field's value is submitted. */
  persistent?: boolean | undefined;
  /** The text shown beside a `checkbox` or `radio`. */
  inputMessage?: string | undefined;

  /* --- structure --- */

  /**
   * The heading this field sits under.
   *
   * Fields with no section go into the form's own first section.
   */
  section?: string | undefined;
  /**
   * When this field is visible.
   *
   * More than one condition means all of them must hold.
   */
  conditions?: ConditionSpec[] | undefined;
  /**
   * The keys of the children of a `nesteddata` field.
   *
   * A nested field holds an object in the submission, and its
   * children live inside it. The children are described by key here
   * rather than as nested specs, because the freeform editor's list
   * is one level deep.
   */
  children?: string[] | undefined;
}

/**
 * A form described in plain terms.
 */
export interface FormSpec {
  /** The form's title. */
  title: string;
  /** The form's description. */
  description?: string | undefined;
  /** The fields, in order. */
  fields: FieldSpec[];
  /** Whether the form runs as a wizard. */
  wizard?: boolean | undefined;
  /**
   * The names of the groups the fields are split into.
   *
   * Kept for the LLM path, which produces a flat list plus group
   * names. The fields are assigned to the groups round-robin, which
   * is what the previous version of this library did.
   */
  groups?: string[] | undefined;
}

/** A section of a form, as the builder sees it. */
export interface ResolvedSection {
  /** The section's heading. */
  title: string;
  /** The fields in the section, in order. */
  fields: FieldSpec[];
}

/**
 * The sections of a spec.
 *
 * Derived from the fields, so there is one list and one truth. A
 * section appears in the order it is first mentioned. Fields with no
 * section go into a section named after the form.
 *
 * When the spec carries `groups` and no field names a section, the
 * legacy round-robin assignment applies.
 */
export function resolveSections(spec: FormSpec): ResolvedSection[] {
  const fields = spec.fields ?? [];

  // The legacy shape: a flat list with group names, assigned
  // round-robin. Only used when no field names a section of its own.
  const named = fields.some((field) => field.section !== undefined && field.section !== '');
  if (!named) {
    const groups = spec.groups && spec.groups.length > 0 ? spec.groups : undefined;
    const groupCount = groups ? groups.length : 1;
    const buckets: FieldSpec[][] = Array.from({ length: groupCount }, () => []);
    fields.forEach((field, index) => {
      const bucketIndex = groups ? index % groupCount : 0;
      buckets[bucketIndex]!.push(field);
    });
    return buckets.map((bucket, index) => ({
      title: groups ? groups[index]! : spec.title,
      fields: bucket,
    }));
  }

  const order: string[] = [];
  const byTitle = new Map<string, FieldSpec[]>();
  for (const field of fields) {
    const title = field.section && field.section.trim() ? field.section.trim() : spec.title;
    let bucket = byTitle.get(title);
    if (!bucket) {
      bucket = [];
      byTitle.set(title, bucket);
      order.push(title);
    }
    bucket.push(field);
  }
  return order.map((title) => ({ title, fields: byTitle.get(title) ?? [] }));
}

/**
 * The names of a spec's sections.
 *
 * The editor uses this to offer the section dropdown, and the builder
 * uses `resolveSections` to place the fields. Both read the same
 * derivation, so they cannot disagree.
 */
export function sectionTitles(spec: FormSpec): string[] {
  return resolveSections(spec).map((section) => section.title);
}
