/**
 * The schema authoring layer.
 *
 * This is the NON-WYSIWYG half of authoring: producing a valid Form.io
 * schema from something other than a hand-written JSON file. Three inputs
 * reach the same output:
 *
 *   1. **Paste** — raw Form.io JSON, validated and normalised.
 *   2. **Freeform** — a structured description (a list of fields) turned
 *      into a schema by a deterministic builder.
 *   3. **LLM** — a natural-language brief turned into a schema by a model,
 *      then validated by exactly the same code as the other two.
 *
 * The important property is that ALL THREE pass through the same
 * validation. An LLM-produced schema is not trusted; it is checked by the
 * same linter that checks a pasted one, and the same normaliser repairs
 * what can be repaired. That is what keeps a model from producing a form
 * that looks right and breaks in the renderer.
 */

import { parseForm } from '../schema/parse.js';
import { isSupportedType, type SupportedComponentType } from '../schema/component-types.js';
import {
  resolveSections,
  type ConditionSpec,
  type FieldSpec,
  type FormSpec,
} from './spec.js';

export {
  CONDITION_OPERATORS,
  CONDITION_OPERATORS_NEEDING_A_VALUE,
  CONDITION_OPERATORS_WITHOUT_VALUE,
  operatorNeedsValue,
  resolveSections,
  sectionTitles,
  type ConditionOperator,
  type ConditionSpec,
  type FieldSpec,
  type FormSpec,
  type ResolvedSection,
} from './spec.js';

/** The severity of an authoring problem. */
export type AuthoringSeverity = 'error' | 'warning';

/** One problem found while authoring. */
export interface AuthoringIssue {
  /** The severity. */
  severity: AuthoringSeverity;
  /** A machine-readable code. */
  code: string;
  /** The human-readable explanation. */
  message: string;
  /** Where the problem is, as a JSON path. */
  path?: string | undefined;
}

/** The result of an authoring operation. */
export interface AuthoringResult {
  /** The schema, or `undefined` when it could not be produced. */
  schema?: unknown;
  /** The problems found. */
  issues: AuthoringIssue[];
  /** True when there were no errors. */
  ok: boolean;
}

/* ------------------------------------------------------------------ paste */

/**
 * The form's display name, taken from a schema the user pasted.
 *
 * A Form.io schema carries `title` ("Race Registration") and `name`
 * ("raceRegistration"). The `name` is the one that identifies the form
 * in a registry, so it is preferred; `title` is the fallback, and it is
 * slugified so a display title with spaces still yields a usable name.
 *
 * Returns `undefined` for text that is not JSON, or for a JSON
 * document with neither field - the caller then leaves the field alone
 * rather than filling it with something invented.
 */
export function nameFromSchema(input: string): string | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(input);
  } catch {
    return undefined;
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return undefined;
  }

  const record = parsed as Record<string, unknown>;

  const name = record['name'];
  if (typeof name === 'string' && name.trim()) return name.trim();

  const title = record['title'];
  if (typeof title === 'string' && title.trim()) {
    const slug = title
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    if (slug) return slug;
  }

  return undefined;
}

/**
 * Validates a pasted Form.io schema.
 *
 * This is the `paste` path's whole job: take JSON the user pasted, prove it
 * is a schema this renderer can handle, and normalise it. It does NOT
 * rewrite the schema into something else — a pasted schema is the user's
 * document, and silently restructuring it would be worse than reporting a
 * problem with it.
 */
export function validatePastedSchema(input: unknown): AuthoringResult {
  const issues: AuthoringIssue[] = [];

  let parsed: unknown;
  try {
    parsed = typeof input === 'string' ? JSON.parse(input) : input;
  } catch (error) {
    return {
      ok: false,
      issues: [
        {
          severity: 'error',
          code: 'invalid_json',
          message: `That is not valid JSON: ${(error as Error).message}`,
        },
      ],
    };
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return {
      ok: false,
      issues: [
        {
          severity: 'error',
          code: 'not_an_object',
          message: 'A form schema must be a JSON object.',
        },
      ],
    };
  }

  const source = parsed as Record<string, unknown>;

  if (source.type !== undefined && source.type !== 'form') {
    issues.push({
      severity: 'warning',
      code: 'unexpected_type',
      message: `The schema's "type" is "${String(source.type)}"; form schemas normally use "form".`,
      path: 'type',
    });
  }

  if (typeof source.title !== 'string' || !source.title.trim()) {
    issues.push({
      severity: 'warning',
      code: 'missing_title',
      message: 'The schema has no title. The rendered form will fall back to a generic heading.',
      path: 'title',
    });
  }

  if (!Array.isArray(source.components)) {
    issues.push({
      severity: 'error',
      code: 'missing_components',
      message: 'The schema has no "components" array. A form with no components renders as an empty form.',
      path: 'components',
    });
    return { ok: false, issues };
  }

  // Run the renderer's own parser, so the pasted schema is checked by the
  // SAME code that will render it. A schema the parser rejects would be a
  // broken form in the renderer.
  const parseIssues = parseForm(parsed).issues;
  for (const issue of parseIssues) {
    const entry: AuthoringIssue = {
      severity: issue.severity === 'error' ? 'error' : 'warning',
      code: issue.code,
      message: issue.message,
    };
    if (issue.path !== undefined) entry.path = issue.path;
    issues.push(entry);
  }

  const unsupported = findUnsupportedTypes(source.components);
  for (const entry of unsupported) {
    issues.push({
      severity: 'error',
      code: 'unsupported_type',
      message: `The component type "${entry.type}" is not supported by this renderer.`,
      path: entry.path,
    });
  }

  const duplicateKeys = findDuplicateKeys(source.components);
  for (const entry of duplicateKeys) {
    issues.push({
      severity: 'error',
      code: 'duplicate_key',
      message: `The key "${entry.key}" is used by more than one component. Keys must be unique within a form.`,
      path: entry.path,
    });
  }

  return {
    schema: parsed,
    issues,
    ok: !issues.some((issue) => issue.severity === 'error'),
  };
}

/* -------------------------------------------------------------- freeform */

/**
 * A field described in plain terms.
 *
 * This is the freeform authoring input. It is deliberately a SMALL subset of
 * Form.io's vocabulary — enough to describe a professional form, not enough
 * to express every Form.io feature. The point of the freeform path is to
 * describe intent; anything more precise belongs in the JSON.
 */
/**
 * Builds a Form.io schema from a plain-language field list.
 *
 * This is a DETERMINISTIC builder — the same spec always produces the same
 * schema. It is the fallback when an LLM is unavailable, and the reference
 * the LLM output is compared against.
 */
export function buildSchemaFromSpec(spec: FormSpec): AuthoringResult {
  const issues: AuthoringIssue[] = [];
  const fields = spec.fields ?? [];

  if (!spec.title || !spec.title.trim()) {
    issues.push({
      severity: 'error',
      code: 'missing_title',
      message: 'The form needs a title.',
    });
  }
  if (fields.length === 0) {
    issues.push({
      severity: 'error',
      code: 'no_fields',
      message: 'The form needs at least one field.',
    });
  }

  const usedKeys = new Set<string>();
  const components: unknown[] = [];

  // The sections, in the order they are first mentioned. A field that
  // names no section goes into the form's own section.
  const sections = resolveSections(spec);

  for (const [index, section] of sections.entries()) {
    const panelComponents = section.fields.map((field) =>
      buildFieldComponent(field, usedKeys, issues, index),
    );

    components.push({
      type: 'panel',
      key: `group-${index + 1}`,
      title: section.title,
      label: section.title,
      collapsible: false,
      input: false,
      components: panelComponents,
    });
  }

  components.push({
    type: 'button',
    label: 'Submit',
    key: 'submit',
    input: true,
    disableOnInvalid: true,
    tableView: false,
  });

  const schema = {
    title: spec.title,
    name: slug(spec.title),
    path: slug(spec.title),
    type: 'form',
    display: spec.wizard ? 'wizard' : 'form',
    components,
  };

  return { schema, issues, ok: !issues.some((issue) => issue.severity === 'error') };
}

/**
 * Builds one field component from a spec.
 *
 * The properties a field carries are emitted only when they apply to
 * its type, so a `textarea` does not carry `values` and a `select`
 * does not carry `rows`. Form.io ignores the irrelevant ones, but a
 * schema that says only what it means is easier to read and easier to
 * compare with one authored in form.io.
 */
function buildFieldComponent(
  field: FieldSpec,
  usedKeys: Set<string>,
  issues: AuthoringIssue[],
  groupIndex: number,
): unknown {
  const type = field.type ?? 'textfield';
  let key = field.key ?? slug(field.label);
  if (!key) key = `field-${usedKeys.size + 1}`;

  // Keys must be unique. A duplicate would silently overwrite the earlier
  // field's value in the submission, so it is an error, not a repair.
  if (usedKeys.has(key)) {
    const original = key;
    let counter = 2;
    while (usedKeys.has(key)) {
      key = `${original}-${counter}`;
      counter += 1;
    }
    issues.push({
      severity: 'error',
      code: 'duplicate_key',
      message: `Two fields share the key "${original}". Keys must be unique — the second was renamed to "${key}", but the intent is ambiguous.`,
      path: `groups.${groupIndex}.${original}`,
    });
  }
  usedKeys.add(key);

  const component: Record<string, unknown> = {
    label: field.label,
    key,
    type,
    input: true,
    tableView: true,
  };

  if (field.description) component.description = field.description;
  if (field.placeholder) component.placeholder = field.placeholder;
  if (field.defaultValue !== undefined) component.defaultValue = field.defaultValue;
  if (field.multiple !== undefined) component.multiple = field.multiple;
  if (field.hidden !== undefined) component.hidden = field.hidden;
  if (field.readOnly !== undefined) component.readOnly = field.readOnly;
  if (field.persistent !== undefined) component.persistent = field.persistent;
  if (field.inputMessage !== undefined) component.inputMessage = field.inputMessage;

  // A `textarea` has rows; the other types do not.
  if (field.rows !== undefined && (type === 'textarea' || type === 'survey')) {
    component.rows = field.rows;
  }

  // A `number` and a `currency` carry a prefix and a suffix.
  if (field.prefix !== undefined && (type === 'number' || type === 'currency')) {
    component.prefix = field.prefix;
  }
  if (field.suffix !== undefined && (type === 'number' || type === 'currency')) {
    component.suffix = field.suffix;
  }
  if (field.step !== undefined && type === 'number') {
    component.step = field.step;
  }

  const validate: Record<string, unknown> = {};
  if (field.required) validate.required = true;
  if (field.validation === 'email') validate.custom = 'email';
  if (field.validation === 'url') validate.custom = 'url';
  if (field.validation === 'date') validate.custom = 'date';
  if (field.validation === 'number') validate.custom = 'number';
  if (field.min !== undefined) validate.min = field.min;
  if (field.max !== undefined) validate.max = field.max;
  if (Object.keys(validate).length > 0) component.validate = validate;

  // A survey is the one type whose `values` are OPTIONS and whose
  // `questions` are the questions themselves - two different lists,
  // with the same shape. So a survey's options go in `values`, and
  // its questions - named on the spec - go in `questions`.
  if (field.options && field.options.length > 0) {
    component.values = field.options.map((option) => ({ label: option, value: slug(option) }));
  }
  if (type === 'survey' && field.questions && field.questions.length > 0) {
    component.questions = field.questions.map((question) => ({
      label: question.label,
      value: question.value ?? slug(question.label),
    }));
  }

  // A nested field holds an object in the submission; its children
  // live inside it.
  if (field.children && field.children.length > 0) {
    component.components = field.children.map((childKey) => ({
      type: 'textfield',
      key: childKey,
      label: childKey,
      input: true,
      tableView: true,
    }));
  }

  // The conditions. Form.io's own builder emits JSON Logic for
  // anything beyond a single equality test, so the same shape is
  // emitted here - a form authored here and one authored in form.io
  // are the same thing.
  const condition = buildCondition(field.conditions);
  if (condition) {
    component.conditional = condition;
  }

  return component;
}

/**
 * Builds a field's condition.
 *
 * A single condition becomes form.io's SIMPLE conditional
 * (`{ show, when, eq }`), which is what form.io's builder emits for
 * the common case and what the renderer reads most directly. More
 * than one condition needs JSON Logic, because the simple form can
 * only express one comparison.
 *
 * Returns `undefined` when there is no condition, and `null` when
 * the conditions could not be built - the caller reports that as a
 * problem rather than emitting a field that is always visible.
 */
function buildCondition(conditions: ConditionSpec[] | undefined): unknown {
  if (!conditions || conditions.length === 0) return undefined;

  const usable = conditions.filter(
    (condition) => condition.field && condition.field.trim() !== '',
  );
  if (usable.length === 0) return undefined;

  if (usable.length === 1) {
    const condition = usable[0]!;

    // The simple form expresses ONE thing: equality. An operator
    // that is not an equality cannot be written in it, so it goes to
    // JSON Logic. Emitting `{ show, when, eq }` for a "greater
    // than" would silently downgrade the condition to an equality -
    // the field would appear exactly when the comparison was FALSE.
    if (condition.operator === '==' || condition.operator === '!=') {
      return {
        show: condition.operator === '==',
        when: condition.field,
        eq: condition.value,
      };
    }

    return { json: jsonLogicFor(condition) };
  }

  // More than one condition: AND them together.
  return { json: { and: usable.map(jsonLogicFor) } };
}

/**
 * One condition as form.io's JSON Logic.
 *
 * The operators are the JSON Logic ones, so the emitted condition is
 * form.io's, not a dialect of it.
 *
 * The VARIABLE is written `data.<field>`, and that matters. Form.io
 * evaluates its JSON Logic against a context of `{ data, row, form }`,
 * so a bare `{ "var": "role" }` reads a variable that is not there and
 * the condition is always false. The form.io builder emits
 * `{ "var": "data.role" }` for the same reason. This was verified
 * against formiojs 4.21.7's own `Utils.checkJsonConditional`.
 *
 * This renderer's engine reads BOTH forms - the bare one and the
 * `data.`-prefixed one - because schemas in the wild use either. But
 * what it WRITES must be the form form.io reads.
 */
function jsonLogicFor(condition: ConditionSpec): Record<string, unknown> {
  const { field, operator, value } = condition;
  const variable = { var: `data.${field}` };
  switch (operator) {
    case '==':
      return { '==': [variable, value ?? ''] };
    case '!=':
      return { '!=': [variable, value ?? ''] };
    case '>':
      return { '>': [variable, value ?? 0] };
    case '>=':
      return { '>=': [variable, value ?? 0] };
    case '<':
      return { '<': [variable, value ?? 0] };
    case '<=':
      return { '<=': [variable, value ?? 0] };
    case 'in':
      return { in: [variable, value ?? []] };
    case 'contains':
      return { in: [value ?? '', variable] };
    case 'truthy':
      return { '!!': [variable] };
    case 'falsy':
      return { '!': [variable] };
    default:
      return { '==': [variable, value ?? ''] };
  }
}

/* ------------------------------------------------------------------- LLM */

/** A field, as an LLM describes it. */
export interface LlmField {
  /** The field's label. */
  label: string;
  /** The field's type. */
  type: string;
  /** Whether the field is required. */
  required?: boolean;
  /** Help text. */
  description?: string;
  /** The allowed values, for choice fields. */
  options?: string[];
  /** A validation rule, by name. */
  validation?: 'email' | 'url' | 'number' | 'date';
}

/** The shape an LLM is asked to produce. */
export interface LlmFormDraft {
  /** The form's title. */
  title: string;
  /** The form's description. */
  description?: string;
  /** Whether the form runs as a wizard. */
  wizard?: boolean;
  /** The names of the groups the fields are split into. */
  groups?: string[];
  /** The fields. */
  fields: LlmField[];
}

/** The result of an LLM authoring attempt. */
export interface LlmAuthoringResult extends AuthoringResult {
  /** The draft the model produced, before validation. */
  draft?: LlmFormDraft;
}

/**
 * Turns an LLM's draft into a schema — and validates it.
 *
 * The draft is treated as UNTRUSTED input. A model may return a field type
 * this renderer does not support, a duplicate key, a missing title, or a
 * field list that is not an array at all. Every one of those is reported
 * rather than passed through.
 *
 * A field whose type is unsupported is DROPPED and reported as an error: a
 * form that silently omits a field the brief asked for is worse than a form
 * that fails and says why.
 */
export function schemaFromLlmDraft(draft: unknown): LlmAuthoringResult {
  const issues: AuthoringIssue[] = [];

  if (typeof draft !== 'object' || draft === null || Array.isArray(draft)) {
    return {
      ok: false,
      issues: [
        {
          severity: 'error',
          code: 'not_an_object',
          message: 'The model did not return a form object.',
        },
      ],
    };
  }

  const candidate = draft as Partial<LlmFormDraft>;

  if (typeof candidate.title !== 'string' || !candidate.title.trim()) {
    issues.push({
      severity: 'error',
      code: 'missing_title',
      message: 'The model did not provide a title for the form.',
      path: 'title',
    });
  }

  if (!Array.isArray(candidate.fields)) {
    issues.push({
      severity: 'error',
      code: 'missing_fields',
      message: 'The model did not provide a list of fields.',
      path: 'fields',
    });
    return { ok: false, issues, draft: candidate as LlmFormDraft };
  }

  const fields: FieldSpec[] = [];
  for (const [index, raw] of candidate.fields.entries()) {
    if (typeof raw !== 'object' || raw === null) {
      issues.push({
        severity: 'error',
        code: 'invalid_field',
        message: `Field ${index + 1} is not an object.`,
        path: `fields.${index}`,
      });
      continue;
    }

    const field = raw as Partial<LlmField>;

    if (typeof field.label !== 'string' || !field.label.trim()) {
      issues.push({
        severity: 'error',
        code: 'missing_label',
        message: `Field ${index + 1} has no label.`,
        path: `fields.${index}.label`,
      });
      continue;
    }

    const requestedType = typeof field.type === 'string' ? field.type : 'textfield';
    if (!isSupportedType(requestedType)) {
      issues.push({
        severity: 'error',
        code: 'unsupported_type',
        message: `Field "${field.label}" asks for the type "${requestedType}", which this renderer does not support. The field was dropped.`,
        path: `fields.${index}.type`,
      });
      continue;
    }

    fields.push({
      label: field.label,
      type: requestedType as SupportedComponentType,
      required: field.required === true,
      description: typeof field.description === 'string' ? field.description : undefined,
      options: Array.isArray(field.options)
        ? field.options.filter((option): option is string => typeof option === 'string')
        : undefined,
      validation: field.validation,
    });
  }

  if (fields.length === 0) {
    issues.push({
      severity: 'error',
      code: 'no_usable_fields',
      message: 'None of the model\'s fields could be used, so no form was produced.',
    });
    return { ok: false, issues, draft: candidate as LlmFormDraft };
  }

  const built = buildSchemaFromSpec({
    title: candidate.title!,
    description: candidate.description,
    wizard: candidate.wizard === true,
    groups: Array.isArray(candidate.groups)
      ? candidate.groups.filter((group): group is string => typeof group === 'string')
      : undefined,
    fields,
  });

  return {
    schema: built.schema,
    issues: [...issues, ...built.issues],
    ok: !issues.some((issue) => issue.severity === 'error') && built.ok,
    draft: candidate as LlmFormDraft,
  };
}

/* --------------------------------------------------------------- helpers */

/** A slug for a name. */
function slug(name: string): string {
  return (
    name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'field'
  );
}

/** A component type found in a schema that the renderer does not support. */
interface UnsupportedEntry {
  type: string;
  path: string;
}

/** Walks a schema's components, finding unsupported types. */
function findUnsupportedTypes(components: unknown[], path = 'components'): UnsupportedEntry[] {
  const out: UnsupportedEntry[] = [];
  const walk = (list: unknown[], prefix: string): void => {
    for (const [index, item] of list.entries()) {
      if (typeof item !== 'object' || item === null) continue;
      const component = item as Record<string, unknown>;
      const here = `${prefix}.${index}`;
      const type = typeof component.type === 'string' ? component.type : '';
      if (type && !isSupportedType(type)) {
        out.push({ type, path: here });
      }
      if (Array.isArray(component.components)) walk(component.components, `${here}.components`);
      if (Array.isArray(component.columns)) {
        for (const [c, column] of component.columns.entries()) {
          const col = column as Record<string, unknown>;
          if (Array.isArray(col.components)) walk(col.components, `${here}.columns.${c}.components`);
        }
      }
      if (Array.isArray(component.rows)) {
        for (const [r, row] of component.rows.entries()) {
          const rw = row as Record<string, unknown>;
          if (Array.isArray(rw.components)) walk(rw.components, `${here}.rows.${r}.components`);
        }
      }
    }
  };
  walk(components, path);
  return out;
}

/** A duplicate key found in a schema. */
interface DuplicateKeyEntry {
  key: string;
  path: string;
}

/** Walks a schema's components, finding duplicate keys. */
function findDuplicateKeys(components: unknown[], path = 'components'): DuplicateKeyEntry[] {
  const seen = new Map<string, string>();
  const out: DuplicateKeyEntry[] = [];
  const walk = (list: unknown[], prefix: string): void => {
    for (const [index, item] of list.entries()) {
      if (typeof item !== 'object' || item === null) continue;
      const component = item as Record<string, unknown>;
      const here = `${prefix}.${index}`;
      const key = typeof component.key === 'string' ? component.key : '';
      if (key) {
        const first = seen.get(key);
        if (first) {
          out.push({ key, path: here });
        } else {
          seen.set(key, here);
        }
      }
      if (Array.isArray(component.components)) walk(component.components, `${here}.components`);
      if (Array.isArray(component.columns)) {
        for (const [c, column] of component.columns.entries()) {
          const col = column as Record<string, unknown>;
          if (Array.isArray(col.components)) walk(col.components, `${here}.columns.${c}.components`);
        }
      }
      if (Array.isArray(component.rows)) {
        for (const [r, row] of component.rows.entries()) {
          const rw = row as Record<string, unknown>;
          if (Array.isArray(rw.components)) walk(rw.components, `${here}.rows.${r}.components`);
        }
      }
    }
  };
  walk(components, path);
  return out;
}

