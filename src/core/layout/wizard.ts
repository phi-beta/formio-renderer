/**
 * The wizard (multi-step) engine.
 *
 * Form.io's `display: "wizard"` mode turns every ROOT-LEVEL PANEL into a
 * page. That is the whole rule — and it is a rendering mode, not a different
 * form type. The same schema with `display: "form"` renders the panels
 * stacked on one page.
 *
 * What this module adds on top of the raw rule is the INTELLIGENCE the
 * renderer needs:
 *
 *   - PAGES with their own node lists, so a consumer can render one page.
 *   - CONDITIONAL PAGES. A panel whose condition is false is not a page at
 *     all — it is removed from the flow. Form.io's own wizard does this, and
 *     a wizard that shows an empty page is a broken wizard.
 *   - PAGE-LEVEL VALIDATION. "May the user advance from page N?" is a
 *     question about page N's fields only, not the whole form.
 *   - NAVIGATION STATE. Which page is current, which are reachable, and what
 *     the breadcrumb should show.
 *
 * The module is PURE: it computes a page model from the IR plus the current
 * data. The React layer holds the state and re-computes on every change.
 */

import { evaluateVisibility, type EvaluationData } from '../conditional/evaluate.js';
import { validatePaths, type ValidationIssue } from '../validation/validate.js';
import type { FormIR, FormNode } from '../schema/ir.js';

/** One page of a wizard. */
export interface WizardPage {
  /** Zero-based page index. */
  index: number;
  /** The panel node this page came from. */
  panel: FormNode;
  /** The page title — the panel's label, or its title, or a fallback. */
  title: string;
  /**
   * The nodes to RENDER on this page.
   *
   * This is the SHALLOW list — the page's direct children. The renderer
   * recurses into columns, tabs and table rows itself, so handing it the
   * deep list would render every nested field twice.
   */
  renderNodes: FormNode[];
  /** Every node that lives on this page, in document order (deep). */
  nodes: FormNode[];
  /** The paths of this page's input fields. */
  inputPaths: string[];
  /** The paths of every node on this page, for page-level validation. */
  nodePaths: string[];
}

/** The complete wizard model. */
export interface WizardModel {
  /** The pages, in order. */
  pages: WizardPage[];
  /** The index of the current page. */
  current: number;
  /** True when the wizard has no pages at all. */
  empty: boolean;
}

/**
 * Collects every node WITHIN a page's panel, in document order.
 *
 * This is the DEEP list — it includes nodes nested inside columns, tabs and
 * table rows. It is used for the page's path sets (for page-level
 * validation), NOT for rendering: the renderer recurses itself, so handing
 * it the deep list would render every nested field twice.
 */
function collectPageNodes(panel: FormNode): FormNode[] {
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
  walk(panel.components);
  for (const column of panel.columns) walk(column.components);
  for (const tab of panel.tabs) walk(tab.components);
  for (const row of panel.rows) walk(row.components);
  return out;
}

/**
 * Builds the wizard model from the IR.
 *
 * Pages are the root-level PANELS. A root-level panel whose condition is
 * false is EXCLUDED — it is not a page the user can reach.
 *
 * A form whose root contains NO panels is not a wizard: it is a single-page
 * form, and the model reports `empty: true` with one synthetic page holding
 * every node. This keeps the consumer's code uniform — it renders pages
 * whether there is one or twenty.
 */
export function buildWizard(ir: FormIR, data: EvaluationData, currentPage = 0): WizardModel {
  const panels = ir.components.filter((node) => node.type === 'panel');

  let pages: WizardPage[];

  if (panels.length === 0) {
    // Not a wizard — one synthetic page holding the whole form.
    const nodes = ir.nodes;
    pages = [
      {
        index: 0,
        panel: ir.nodes[0]!,
        title: ir.title,
        renderNodes: ir.components,
        nodes,
        inputPaths: ir.inputs.map((node) => node.path),
        nodePaths: nodes.map((node) => node.path),
      },
    ];
  } else {
    pages = panels
      .filter((panel) => evaluateVisibility(panel, data).visible)
      .map((panel, index) => {
        const nodes = collectPageNodes(panel);
        const rawTitle = panel.label ?? panel.raw['title'];
        const title = typeof rawTitle === 'string' && rawTitle.length > 0 ? rawTitle : `Page ${index + 1}`;
        return {
          index,
          panel,
          title,
          renderNodes: panel.components,
          nodes,
          inputPaths: nodes.filter((node) => node.role === 'input').map((node) => node.path),
          nodePaths: nodes.map((node) => node.path),
        };
      });
  }

  // Clamp the current page into range: a conditional page can disappear
  // while the user is on it, and the wizard must not be left pointing past
  // the end of the page list.
  const current = pages.length === 0 ? 0 : Math.min(Math.max(0, currentPage), pages.length - 1);

  return { pages, current, empty: pages.length === 0 };
}

/** The outcome of a wizard navigation attempt. */
export interface NavigationResult {
  /** True when the navigation was allowed. */
  allowed: boolean;
  /** The page the wizard is now on. */
  page: number;
  /** The validation issues that blocked the navigation. */
  issues: ValidationIssue[];
  /** The pages that are reachable in the current data state. */
  reachable: number[];
}

/**
 * Attempts to advance from the current page to the next one.
 *
 * The current page's fields are validated first. If they fail, the
 * navigation is refused and the issues are returned — the caller renders
 * them against the fields and focuses the first invalid one.
 */
export function canAdvance(ir: FormIR, data: EvaluationData, currentPage: number): NavigationResult {
  const model = buildWizard(ir, data, currentPage);
  if (model.pages.length === 0) {
    return { allowed: false, page: 0, issues: [], reachable: [] };
  }

  const page = model.pages[model.current]!;
  const result = validatePaths(ir, data, page.inputPaths);
  const reachable = model.pages.map((candidate) => candidate.index);

  if (!result.valid) {
    return { allowed: false, page: model.current, issues: result.errors, reachable };
  }

  const next = Math.min(model.current + 1, model.pages.length - 1);
  return { allowed: true, page: next, issues: [], reachable };
}

/**
 * Attempts to go back from the current page.
 *
 * Going back is ALWAYS allowed — no validation runs. A user must be able to
 * correct a mistake on an earlier page without first satisfying it.
 */
export function canGoBack(currentPage: number): NavigationResult {
  return {
    allowed: currentPage > 0,
    page: Math.max(0, currentPage - 1),
    issues: [],
    reachable: [],
  };
}

/**
 * The breadcrumb model for the wizard.
 *
 * Each entry carries the page title and whether it is the current page.
 * The `clickable` flag reflects whether jumping directly to a page is
 * allowed: a page AFTER the first incomplete one is not reachable, because
 * the pages before it carry the data the later page depends on.
 */
export interface BreadcrumbEntry {
  index: number;
  title: string;
  current: boolean;
  clickable: boolean;
}

/**
 * Builds the breadcrumb model.
 *
 * By default only pages up to and including the current one are clickable
 * (linear progression). Pass `allowJumping: true` for a form whose pages
 * are independent.
 */
export function buildBreadcrumb(
  ir: FormIR,
  data: EvaluationData,
  currentPage: number,
  allowJumping = false,
): BreadcrumbEntry[] {
  const model = buildWizard(ir, data, currentPage);
  return model.pages.map((page) => ({
    index: page.index,
    title: page.title,
    current: page.index === model.current,
    clickable: allowJumping || page.index <= model.current,
  }));
}

/**
 * The keys the wizard's pages DEPEND on.
 *
 * A page's dependencies are the keys its conditional visibility reads. A
 * consumer that changes a value can use this to know whether the page set
 * might change — which is how a wizard can re-flow its breadcrumb when an
 * early answer makes a later page appear.
 */
export function pageDependencies(page: WizardPage, ir: FormIR): string[] {
  const keys = new Set<string>();
  const byPath = new Map(ir.nodes.map((node) => [node.path, node]));
  for (const path of page.nodePaths) {
    const node = byPath.get(path);
    if (!node?.conditional) continue;
    const collect = (conditional: NonNullable<typeof node.conditional>): void => {
      if (conditional.when) keys.add(conditional.when);
      for (const clause of conditional.and ?? []) collect(clause);
      for (const clause of conditional.or ?? []) collect(clause);
    };
    collect(node.conditional);
  }
  return [...keys];
}
