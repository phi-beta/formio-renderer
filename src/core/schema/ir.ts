/**
 * The normalised intermediate representation (IR).
 *
 * The IR is the project's source of truth. It is produced once from a raw
 * Form.io schema (`parseForm`) and read by every downstream layer — the
 * conditional engine, the validator, the layout engine, the renderer.
 *
 * Design rules for the IR:
 *
 *   1. Every node carries a `path` — a stable, dot-joined identity like
 *      `components.0.components.0.columns.1.components.0`. This is what the
 *      conditional engine uses to scope a rule to a subtree, and what the
 *      validator uses to report an error against a specific field.
 *
 *   2. Every node carries the RAW source node, so a consumer that needs a
 *      property we did not model can still reach it.
 *
 *   3. The IR is immutable in shape: parsing never mutates the input, and
 *      the renderer treats IR nodes as read-only.
 */

import type { RawComponent, RawConditional, RawFormSchema, RawValueOption, RawValidation } from './raw-schema.js';
import { getPath } from '../submission/path.js';
import {
  isActionType,
  isContainerType,
  isInputType,
  isLayoutType,
  isNestingType,
  type InputComponentType,
  type SupportedComponentType,
} from './component-types.js';

/** How a component's value participates in the submission. */
/**
 * The role a node plays in the tree.
 *
 * - `input` holds a value in the submission.
 * - `layout` holds no data; it only arranges its children.
 * - `nesting` holds no value of its own but its children live inside the
 *   object it contributes (a `nesteddata` component).
 * - `action` triggers behaviour (a button).
 */
export type NodeRole = 'input' | 'layout' | 'nesting' | 'action';

/** One column inside a `columns` component. */
export interface ColumnNode {
  /** Stable identity within the parent: `columns.<index>`. */
  path: string;
  /** Bootstrap-style grid width, 1..12. */
  width: number;
  /** Grid offset, 0..11. */
  offset: number;
  /** Responsive breakpoint size (`xs` | `sm` | `md` | `lg` | `xl`). */
  size: string;
  /** The components inside this column. */
  components: FormNode[];
}

/** One tab inside a `tabs` component. */
export interface TabNode {
  path: string;
  label: string;
  key: string;
  components: FormNode[];
}

/** A row inside a `table` component. */
export interface TableRowNode {
  path: string;
  components: FormNode[];
}

/** A resolved `custom` validation rule, if the component carries one. */
export interface CustomRuleNode {
  /** The raw rule: a JSON Logic object or a JS expression string. */
  raw: string | Record<string, unknown>;
  /** The message shown when the rule fails. */
  message?: string;
}

/** A node in the normalised form tree. */
export interface FormNode {
  /** Stable dot-joined path from the form root. */
  path: string;
  /** The component type, narrowed to the supported set. */
  type: SupportedComponentType;
  /** The data key. Absent for layout components and for unnamed inputs. */
  key?: string;
  /**
   * The submission path for this node's value.
   *
   * Usually the same as `key`, but not always. A Form.io key is a lodash
   * path (`contact.email` addresses a nested object), and a `nesteddata`
   * component nests its children under its own key. `key` stays what the
   * schema said - so ids, labels and the accessibility contract are
   * unchanged - while `path` says where the VALUE lives in the submission.
   */
  dataPath?: string;
  /** The display label. */
  label?: string;
  /** The role this node plays in the tree. */
  role: NodeRole;
  /** Whether the node renders a visible input. */
  hidden: boolean;
  /** Whether the node appears in the submission data table view. */
  tableView: boolean;
  /** Validation rules, normalised. */
  validation: RawValidation;
  /** The simple conditional, if present. */
  conditional?: RawConditional;
  /** Whether the node CAN be collapsed by the user (panels). */
  collapsible: boolean;
  /** Placeholder text for inputs. */
  placeholder?: string;
  /** Help text rendered beneath the field. */
  description?: string;
  /** Tooltip text. */
  tooltip?: string;
  /** Predefined value options, for choice components. */
  options: RawValueOption[];
  /** Children, for container components. */
  components: FormNode[];
  /** Column definitions, for `columns` components. */
  columns: ColumnNode[];
  /** Tab definitions, for `tabs` components. */
  tabs: TabNode[];
  /** Row definitions, for `table` components. */
  rows: TableRowNode[];
  /** The action verb, for `button` components (`submit`, `reset`, `event'). */
  action?: string;
  /** The raw source node, verbatim. */
  raw: RawComponent;
}

/** The normalised form. */
export interface FormIR {
  /** The form's display title. */
  title: string;
  /** The form's API name. */
  name: string;
  /** The form's URL path. */
  path: string;
  /** How the form should be presented. */
  display: 'form' | 'wizard' | 'pdf';
  /** The root-level children. */
  components: FormNode[];
  /** Every input node in the tree, in document order. */
  inputs: FormNode[];
  /** Every node in the tree, in document order. */
  nodes: FormNode[];
  /** The raw source schema, verbatim. */
  raw: RawFormSchema;
}

/**
 * A problem found while parsing a Form.io schema.
 *
 * Parsing NEVER throws on a malformed schema. A form with one bad component
 * should still render its other components — a form that refuses to render
 * because of one broken field is worse than a form that renders and reports.
 */
export interface ParseIssue {
  /** The path of the offending node, when known. */
  path?: string;
  /** A machine-readable code, e.g. `unsupported-type`, `duplicate-key`. */
  code: string;
  /** A human-readable explanation. */
  message: string;
  /** How serious the issue is. */
  severity: 'error' | 'warning';
}

/** The result of parsing a raw schema. */
export interface ParseResult {
  /** The normalised form. */
  ir: FormIR;
  /** Everything that was wrong with the source schema. */
  issues: ParseIssue[];
}

/** Collects every input node in the tree, in document order. */
export function collectInputs(nodes: readonly FormNode[]): FormNode[] {
  const out: FormNode[] = [];
  const walk = (list: readonly FormNode[]): void => {
    for (const node of list) {
      if (node.role === 'input') out.push(node);
      walk(node.components);
      for (const column of node.columns) walk(column.components);
      for (const tab of node.tabs) walk(tab.components);
      for (const row of node.rows) walk(row.components);
    }
  };
  walk(nodes);
  return out;
}

/** Collects every node in the tree, in document order. */
export function collectNodes(nodes: readonly FormNode[]): FormNode[] {
  const out: FormNode[] = [];
  const walk = (list: readonly FormNode[]): void => {
    for (const node of list) {
      out.push(node);
      walk(node.components);
      for (const column of node.columns) walk(column.components);
      for (const tab of node.tabs) walk(tab.components);
      for (const row of node.rows) walk(row.components);
    }
  };
  walk(nodes);
  return out;
}

/** Finds an input node by its data key. Returns the first match. */
export function findInputByKey(ir: FormIR, key: string): FormNode | undefined {
  return ir.inputs.find((node) => node.key === key);
}

/**
 * Reads a submission value for a node.
 *
 * The reader is aware of Form.io's quirks: a checkbox's value is a boolean
 * (or an array when `multiple`), a `selectboxes` value is an array, and a
 * `hidden` component's value may be a string even when the schema says
 * otherwise. It returns `undefined` rather than guessing when the shape is
 * genuinely ambiguous.
 */
export function readValue(node: FormNode, data: Readonly<Record<string, unknown>>): unknown {
  const path = node.dataPath ?? node.key;
  if (!path) return undefined;
  const raw = getPath(data, path);
  if (raw === undefined) return undefined;

  if (node.type === 'checkbox') {
    if (node.raw['multiple'] === true) {
      return Array.isArray(raw) ? raw : [raw];
    }
    return Boolean(raw);
  }
  if (node.type === 'selectboxes') {
    return Array.isArray(raw) ? raw : raw === undefined ? [] : [raw];
  }
  return raw;
}

/** True when a node is an input whose type accepts a numeric value. */
export function isNumericType(type: string): boolean {
  return type === 'number' || type === 'currency';
}

/** True when a node is an input whose type accepts free text. */
export function isTextualType(type: string): boolean {
  return type === 'textfield' || type === 'textarea' || type === 'password' || type === 'email' || type === 'url';
}

/** The input type of a node, if it is an input. */
export function inputTypeOf(node: FormNode): InputComponentType | undefined {
  return node.role === 'input' ? (node.type as InputComponentType) : undefined;
}

export { isActionType, isContainerType, isInputType, isLayoutType, isNestingType };
