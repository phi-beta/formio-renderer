/**
 * Rendering a form through a template.
 *
 * This is the integration point: a Form.io schema plus a template
 * produce HTML. The schema is the source of truth for the form's
 * structure, validation and accessibility; the template is the source
 * of truth for the layout around it.
 *
 * The same call works in a browser, a Node server, a worker or a build
 * script — the whole module is framework-agnostic and touches no DOM.
 * That is what makes the standalone export possible: the server renders
 * the published page once, and the browser renders the interactive form
 * from the same schema.
 */

import { parseForm } from '../schema/parse.js';
import type { FormIR, FormNode, ParseIssue } from '../schema/ir.js';
import { evaluateVisibility } from '../conditional/evaluate.js';
import { validateSubmission } from '../validation/validate.js';
import { buildWizard } from '../layout/wizard.js';
import type { ValidationIssue } from '../validation/validate.js';
import { renderTemplate } from './engine.js';
import { createFieldRenderer } from './render-field.js';

/** Options for rendering a form through a template. */
export interface RenderFormOptions {
  /** The Form.io JSON schema. */
  schema: unknown;
  /** The template. */
  template: string;
  /** The current submission data. */
  data?: Readonly<Record<string, unknown>> | undefined;
  /** The validation issues, keyed by field key. */
  errors?: Readonly<Record<string, readonly ValidationIssue[]>> | undefined;
  /** The id prefix. Must be unique per form on a page. */
  idPrefix?: string | undefined;
  /** Extra values the template can read, alongside the form's own. */
  globals?: Readonly<Record<string, unknown>> | undefined;
  /**
   * The page to render, for a multi-page form.
   *
   * Zero-based. Omitted or out of range means the first page. A form
   * that is not a wizard has one page, so this is safe to pass always.
   */
  page?: number | undefined;
  /**
   * Whether a field whose condition is unmet is omitted or rendered.
   *
   * Defaults to `'omit'`, which is the runtime's behaviour. The
   * published document passes `'render'` - see
   * `src/core/publish/publish.ts`.
   */
  conditionalFields?: 'omit' | 'render' | undefined;
}

/** The result of rendering a form through a template. */
export interface RenderFormResult {
  /** The rendered HTML. */
  html: string;
  /** The parsed form, for callers that need the IR. */
  ir: FormIR;
  /** Problems found while parsing the schema. */
  issues: ParseIssue[];
  /** Directives the template engine did not understand. */
  unsupported: string[];
}

/**
 * The values a template can read about the form.
 *
 * The template gets the form's IR as `form`, so it can iterate the
 * structure. It also gets a flat `fields` map, so a template can place
 * a specific field by key without walking the tree.
 */
export function templateData(
  ir: FormIR,
  options: {
    data?: Readonly<Record<string, unknown>> | undefined;
    globals?: Readonly<Record<string, unknown>> | undefined;
    page?: number | undefined;
  } = {},
): Record<string, unknown> {
  const data = options.data ?? {};

  // `fields` maps a key to the IR node, so a template can read a
  // field's label or type without knowing the tree's shape.
  const fields: Record<string, unknown> = {};
  for (const node of ir.inputs) {
    if (node.key) fields[node.key] = node;
  }

  // `pages` is the WIZARD structure: one entry per page, each with the
  // fields that belong on it. A form that is not a wizard still has one
  // page, so a template can iterate `pages` unconditionally.
  //
  // This is what lets a template render a multi-page form. A template
  // that iterates `form.inputs` sees every field on one page, because
  // `inputs` is the flat list.
  const wizard = buildWizard(ir, data, options.page ?? 0);
  const pages = wizard.pages.map((page) => ({
    index: page.index,
    title: page.title,
    fields: page.nodes.filter((node) => node.role === 'input'),
    nodes: page.renderNodes,
  }));
  const current = wizard.pages[wizard.current];

  return {
    ...(options.globals ?? {}),
    form: ir,
    fields,
    pages,
    // The current page, so a template can render only it.
    currentPage: current
      ? {
          index: current.index,
          title: current.title,
          fields: current.nodes.filter((node) => node.role === 'input'),
          nodes: current.renderNodes,
          keys: current.nodes
            .filter((node) => node.role === 'input')
            .map((node) => node.key)
            .filter((key): key is string => Boolean(key)),
        }
      : undefined,
    isWizard: pages.length > 1,
    pageCount: pages.length,
    pageIndex: wizard.current,
    // The 1-based page number.
    //
    // The template engine deliberately has no arithmetic - it can
    // compare values but it cannot add one to another - so a template
    // that wants "Step 1 of 3" cannot write `pageIndex + 1`. The
    // number it needs is provided here instead, so a template author
    // never has to know that.
    pageNumber: wizard.current + 1,
    title: ir.title,
    name: ir.name,
    data,
  };
}

/**
 * Renders a form through a template.
 *
 * The template may place fields with `[% field 'key' %]`, which renders
 * the field's complete, accessible markup. It may also iterate the form
 * structure directly with `[% FOREACH node IN form.inputs %]`.
 */
export function renderForm(options: RenderFormOptions): RenderFormResult {
  const { schema, template, data = {}, errors = {}, idPrefix = 'fx', globals = {}, page } = options;

  const parsed = parseForm(schema);
  const ir = parsed.ir;

  // When a page is requested, only that page's fields render. The page
  // filter is derived from the SAME wizard model the template data uses,
  // so the two can never disagree about which page is showing.
  const wizard = buildWizard(ir, data, page ?? 0);
  const current = wizard.pages[wizard.current];
  const pageKeys = current
    ? current.nodes
        .filter((node) => node.role === 'input')
        .map((node) => node.key)
        .filter((key): key is string => Boolean(key))
    : undefined;

  const fieldRenderer = createFieldRenderer({
    ir,
    data,
    errors,
    idPrefix,
    ...(pageKeys ? { pageKeys } : {}),
    ...(options.conditionalFields ? { conditionalFields: options.conditionalFields } : {}),
  });

  const rendered = renderTemplate(template, {
    data: templateData(ir, { data, globals, ...(page === undefined ? {} : { page }) }),
    fieldRenderer,
    idPrefix,
  });

  return {
    html: rendered.output,
    ir,
    issues: parsed.issues,
    unsupported: rendered.unsupported,
  };
}

/**
 * Validates a submission against a schema and renders the errors into
 * the form's markup.
 *
 * This is the server-side counterpart to the browser's live validation:
 * the same validator, the same messages, so a server-rendered form
 * shows exactly what the browser would show.
 */
export function renderFormWithValidation(
  options: RenderFormOptions,
): RenderFormResult & { valid: boolean; validationIssues: ValidationIssue[] } {
  const parsed = parseForm(options.schema);
  const validation = validateSubmission(parsed.ir, options.data ?? {});

  // Group the issues by field key so the field renderer can place them.
  const byKey: Record<string, ValidationIssue[]> = {};
  for (const issue of validation.issues) {
    if (!issue.key) continue;
    (byKey[issue.key] ??= []).push(issue);
  }

  const result = renderForm({ ...options, errors: byKey });
  // The validation issues are returned as well as being rendered, so a
  // caller can tell WHICH page an issue belongs to. The rendered HTML
  // only carries the issues for the page being shown.
  return {
    ...result,
    valid: validation.valid,
    validationIssues: validation.issues,
  };
}

/** The fields that are currently visible, given the submission data. */
export function visibleFields(
  ir: FormIR,
  data: Readonly<Record<string, unknown>>,
): FormNode[] {
  return ir.inputs.filter((node) => evaluateVisibility(node, data).visible);
}

export type { FormIR, ParseIssue };
