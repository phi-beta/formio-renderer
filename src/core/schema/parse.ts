/**
 * The parser: raw Form.io JSON -> normalised IR.
 *
 * Design rules:
 *
 *   1. NEVER THROW on a malformed schema. Every problem becomes a `ParseIssue`
 *      and the parser keeps going. A form with one broken component still
 *      renders its other components.
 *
 *   2. NEVER MUTATE the input. The raw node is preserved by reference on the
 *      IR node, but the parser never writes to it.
 *
 *   3. Unsupported component types are SKIPPED, and reported. Rendering a
 *      form without one exotic field beats refusing to render the form.
 *
 *   4. Duplicate data keys are reported as an error. Form.io allows them in
 *      the builder (across separate panels), but they make the submission
 *      ambiguous — the second write wins. The parser keeps the FIRST
 *      occurrence and reports the duplicate.
 */

import {
  readArray,
  readBoolean,
  readConditional,
  readDisplay,
  readNumber,
  readString,
  readValidation,
  readValueOptions,
  type RawComponent,
  type RawFormSchema,
} from './raw-schema.js';
import {
  isContainerType,
  isLayoutType,
  isNestingType,
  isSupportedType,
  type SupportedComponentType,
} from './component-types.js';
import { readCustomConditional } from '../conditional/translate.js';
import { collectInputs, collectNodes, type ColumnNode, type FormIR, type FormNode, type ParseIssue, type ParseResult, type TabNode, type TableRowNode } from './ir.js';

/** The context threaded through a parse walk. */
interface ParseContext {
  issues: ParseIssue[];
  /** Keys already claimed by an input, for duplicate detection. */
  seenKeys: Map<string, string>;
}

/** Builds a node path segment for a child index. */
function segment(parentPath: string, kind: string, index: number): string {
  return parentPath ? `${parentPath}.${kind}.${index}` : `${kind}.${index}`;
}

/** Normalises a raw component into an IR node. Returns undefined if unsupported. */
function parseNode(
  raw: RawComponent,
  path: string,
  ctx: ParseContext,
  parentDataPath = '',
): FormNode | undefined {
  const rawType = readString(raw, 'type');
  if (!rawType) {
    ctx.issues.push({
      path,
      code: 'missing-type',
      message: `Component at ${path} has no "type" property and was skipped.`,
      severity: 'error',
    });
    return undefined;
  }

  if (!isSupportedType(rawType)) {
    ctx.issues.push({
      path,
      code: 'unsupported-type',
      message: `Component type "${rawType}" at ${path} is not supported by this renderer and was skipped.`,
      severity: 'warning',
    });
    return undefined;
  }

  const type = rawType as SupportedComponentType;
  const key = readString(raw, 'key');
  const label = readString(raw, 'label');
  const collapsible = readBoolean(raw, 'collapsible', false);
  const hidden = readBoolean(raw, 'hidden', false);
  const tableView = readBoolean(raw, 'tableView', type !== 'button');
  const validation = readValidation(raw);
  const conditional = readConditional(raw);

  // Form.io also allows a `customConditional`: a JavaScript expression
  // that decides the field's visibility. We do NOT evaluate it - a form
  // author is not necessarily trusted, and an expression evaluated on a
  // server would be arbitrary code execution. Instead it is translated
  // into the simple conditional form the engine already understands, so
  // every path honours it identically.
  //
  // An expression we cannot translate is REPORTED rather than ignored.
  // Ignoring it would leave the field always visible, which is the bug
  // this replaces.
  const custom = readCustomConditional(raw);
  if (custom.error !== undefined) {
    ctx.issues.push({
      path,
      code: 'untranslated-custom-conditional',
      message: `The customConditional on this field could not be read, so it will always be shown. ${custom.error}`,
      severity: 'warning',
    });
  }

  const node: FormNode = {
    path,
    type,
    role: 'layout',
    hidden,
    tableView,
    validation,
    collapsible,
    options: readValueOptions(raw),
    components: [],
    columns: [],
    tabs: [],
    rows: [],
    raw,
  };

  if (key !== undefined) {
    node.key = key;
  }

  // The submission path for this node's value. A Form.io key is a lodash
  // path, so `contact.email` addresses a nested object; a `nesteddata`
  // component's children nest under the parent's own key.
  //
  // `flattenAs` overrides the key a nested group contributes, per
  // formiojs/src/components/_classes/nested/NestedComponent.js:269
  // (`component.component.flattenAs || component.key`).
  const flattenAs = readString(raw, 'flattenAs');
  const ownDataPath = isNestingType(type)
    ? (flattenAs ?? key)
    : key;
  if (ownDataPath !== undefined && ownDataPath !== '') {
    node.dataPath = parentDataPath === '' ? ownDataPath : `${parentDataPath}[${ownDataPath}]`;
  }
  if (label !== undefined) {
    node.label = label;
  }
  // Form.io gives the simple form precedence when a component carries
  // both, so we do too.
  const effectiveConditional = conditional ?? custom.conditional;
  if (effectiveConditional !== undefined) {
    node.conditional = effectiveConditional;
  }

  const placeholder = readString(raw, 'placeholder');
  if (placeholder !== undefined) {
    node.placeholder = placeholder;
  }
  const description = readString(raw, 'description');
  if (description !== undefined) {
    node.description = description;
  }
  const tooltip = readString(raw, 'tooltip');
  if (tooltip !== undefined) {
    node.tooltip = tooltip;
  }

  // Role. Layout wrappers hold no data; buttons trigger behaviour; a
  // nesting component holds no value of its own but nests its children's;
  // everything else is an input that writes a value into the submission.
  if (type === 'button') {
    node.role = 'action';
    const action = readString(raw, 'action');
    if (action !== undefined) {
      node.action = action;
    }
  } else if (isLayoutType(type)) {
    node.role = 'layout';
  } else if (isNestingType(type)) {
    node.role = 'nesting';
  } else {
    node.role = 'input';
  }

  // Duplicate key detection happens only for inputs — layout components may
  // legitimately share a key (e.g. two panels named "panel1").
  if (node.role === 'input' && key !== undefined) {
    const previous = ctx.seenKeys.get(key);
    if (previous !== undefined) {
      ctx.issues.push({
        path,
        code: 'duplicate-key',
        message: `Data key "${key}" at ${path} is already used at ${previous}. The later occurrence was kept but the submission value will be ambiguous.`,
        severity: 'error',
      });
    } else {
      ctx.seenKeys.set(key, path);
    }
  }

  // Children.
  if (type === 'columns') {
    node.columns = parseColumns(raw, path, ctx, parentDataPath);
  } else if (type === 'tabs') {
    node.tabs = parseTabs(raw, path, ctx, parentDataPath);
  } else if (type === 'table') {
    node.rows = parseRows(raw, path, ctx, parentDataPath);
  } else if (isContainerType(type)) {
    // A nesting component's children live INSIDE its object, so they
    // inherit its data path. Every other container is transparent to the
    // data - a panel's children are siblings in the submission, not
    // members of the panel.
    const childDataPath = isNestingType(type) ? (node.dataPath ?? '') : parentDataPath;
    node.components = parseChildren(raw, path, 'components', ctx, childDataPath);
  }

  return node;
}

/** Parses the `components` array of a container. */
function parseChildren(
  raw: RawComponent,
  path: string,
  kind: string,
  ctx: ParseContext,
  parentDataPath = '',
): FormNode[] {
  const children: FormNode[] = [];
  const list = readArray(raw, kind);
  list.forEach((child, index) => {
    if (child === null || typeof child !== 'object' || Array.isArray(child)) {
      ctx.issues.push({
        path: segment(path, kind, index),
        code: 'invalid-component',
        message: `Entry ${index} of ${kind} at ${path} is not a component object and was skipped.`,
        severity: 'error',
      });
      return;
    }
    const parsed = parseNode(
      child as RawComponent,
      segment(path, kind, index),
      ctx,
      parentDataPath,
    );
    if (parsed) children.push(parsed);
  });
  return children;
}

/** Parses a `columns` component's column array. */
function parseColumns(
  raw: RawComponent,
  path: string,
  ctx: ParseContext,
  parentDataPath = '',
): ColumnNode[] {
  const columns: ColumnNode[] = [];
  const list = readArray(raw, 'columns');
  list.forEach((entry, index) => {
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
      ctx.issues.push({
        path: segment(path, 'columns', index),
        code: 'invalid-column',
        message: `Column ${index} at ${path} is not a column object and was skipped.`,
        severity: 'error',
      });
      return;
    }
    const columnRaw = entry as RawComponent;
    const columnPath = segment(path, 'columns', index);
    const width = readNumber(columnRaw, 'width') ?? 12;
    const offset = readNumber(columnRaw, 'offset') ?? 0;

    if (width < 1 || width > 12) {
      ctx.issues.push({
        path: columnPath,
        code: 'invalid-column-width',
        message: `Column ${index} at ${path} has width ${width}, outside the 1..12 grid range. It was clamped.`,
        severity: 'warning',
      });
    }

    columns.push({
      path: columnPath,
      width: Math.min(12, Math.max(1, width)),
      offset: Math.min(11, Math.max(0, offset)),
      size: readString(columnRaw, 'size') ?? 'md',
      components: parseChildren(columnRaw, columnPath, 'components', ctx, parentDataPath),
    });
  });
  return columns;
}

/** Parses a `tabs` component's tab array. */
function parseTabs(
  raw: RawComponent,
  path: string,
  ctx: ParseContext,
  parentDataPath = '',
): TabNode[] {
  const tabs: TabNode[] = [];
  const list = readArray(raw, 'tabs');
  list.forEach((entry, index) => {
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
      ctx.issues.push({
        path: segment(path, 'tabs', index),
        code: 'invalid-tab',
        message: `Tab ${index} at ${path} is not a tab object and was skipped.`,
        severity: 'error',
      });
      return;
    }
    const tabRaw = entry as RawComponent;
    const tabPath = segment(path, 'tabs', index);
    tabs.push({
      path: tabPath,
      label: readString(tabRaw, 'label') ?? `Tab ${index + 1}`,
      key: readString(tabRaw, 'key') ?? `tab${index}`,
      components: parseChildren(tabRaw, tabPath, 'components', ctx, parentDataPath),
    });
  });
  return tabs;
}

/** Parses a `table` component's row array. */
function parseRows(
  raw: RawComponent,
  path: string,
  ctx: ParseContext,
  parentDataPath = '',
): TableRowNode[] {
  const rows: TableRowNode[] = [];
  const list = readArray(raw, 'rows');
  list.forEach((entry, index) => {
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
      ctx.issues.push({
        path: segment(path, 'rows', index),
        code: 'invalid-row',
        message: `Row ${index} at ${path} is not a row object and was skipped.`,
        severity: 'error',
      });
      return;
    }
    const rowRaw = entry as RawComponent;
    const rowPath = segment(path, 'rows', index);
    rows.push({
      path: rowPath,
      components: parseChildren(rowRaw, rowPath, 'components', ctx, parentDataPath),
    });
  });
  return rows;
}

/**
 * Parses a raw Form.io schema into the normalised IR.
 *
 * This is the project's entry point for consuming a Form.io form. It never
 * throws; inspect `issues` to learn what was wrong with the source.
 */
export function parseForm(schema: RawFormSchema | unknown): ParseResult {
  const ctx: ParseContext = { issues: [], seenKeys: new Map() };
  const source: RawFormSchema =
    schema !== null && typeof schema === 'object' && !Array.isArray(schema) ? (schema as RawFormSchema) : {};

  const components = parseChildren(source, '', 'components', ctx);

  const ir: FormIR = {
    title: readString(source, 'title') ?? 'Untitled form',
    name: readString(source, 'name') ?? 'form',
    path: readString(source, 'path') ?? 'form',
    display: readDisplay(source),
    components,
    inputs: [],
    nodes: [],
    raw: source,
  };

  ir.inputs = collectInputs(components);
  ir.nodes = collectNodes(components);

  // A form with no inputs at all is almost always a parse accident, not an
  // intentional empty form. Report it so the consumer can tell the
  // difference between "an empty form" and "a form we failed to read".
  if (ir.inputs.length === 0 && components.length > 0) {
    ctx.issues.push({
      code: 'no-inputs',
      message: 'The form contains layout components but no renderable input fields.',
      severity: 'warning',
    });
  }

  return { ir, issues: ctx.issues };
}
