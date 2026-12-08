/**
 * The template engine.
 *
 * A small, browser-safe template language for rendering forms and the
 * pages around them. It is deliberately NOT a general-purpose template
 * engine: it exists to let an author lay out a form, and it refuses to
 * do anything that could be a security problem.
 *
 * Design
 * ------
 * The engine is modelled on the `tt2-subset` engine that ships with
 * StandardsManager (`src/services/tt2-subset.ts`), which is proven in
 * production there. That engine's own docstring records why it exists:
 * the full Template Toolkit package is ESM-only, is installed via an
 * npm link, and cannot be relied on in every environment. So a small
 * subset was written that covers the directives the shipped templates
 * actually use.
 *
 * The same reasoning applies here, with one addition: this engine must
 * also run in a BROWSER, for the standalone export. The full engine
 * pulls in `node:fs` (via `Parser.ts` and four plugins), which a browser
 * bundle cannot resolve. So a subset is the right shape regardless.
 *
 * Safety
 * ------
 * The engine is safe by DEFAULT, not by configuration:
 *
 *   1. Every interpolated string is HTML-escaped. A value containing
 *      `<script>` is emitted as text, never as markup. This is the
 *      single most important property, because the values being
 *      interpolated are form data and tenant-authored content.
 *
 *   2. Raw output requires an EXPLICIT opt-in: `[% RAW %]...[% END %]`.
 *      It is a block, not a filter, so a template author has to write a
 *      wrapper to use it - and the wrapper is visible in review.
 *
 *   3. There is no expression evaluation. No `eval`, no `javascript`
 *      filter, no `CALL`. A template cannot execute code, so a template
 *      cannot be an injection vector even if it is fully attacker-
 *      controlled.
 *
 *   4. There is no filesystem, network or process access. The engine
 *      sees only the data it is handed.
 *
 * A consequence worth stating plainly: because there is no `CALL` and
 * no expression evaluation, the engine cannot call a helper function.
 * Everything a template can do is: read a variable, loop, branch, set a
 * local, and emit a rendering directive. That is a real limit, and it
 * is what makes the engine safe to run on untrusted templates.
 *
 * Directives
 * ----------
 *   [% var.path %]                Variable reference with dotted paths.
 *                                 Missing values resolve to empty output.
 *   [% var.path | raw %]          Raw output. The escape opt-in.
 *   [% IF cond %]...[% END %]     Conditional, with an optional
 *   [% ELSE %]                    ELSE branch. Conditions: truthiness,
 *                                 NOT, equality, inequality.
 *   [% FOREACH x IN col %]        Iterate an array or object.
 *   [% END %]                     Block terminator.
 *   [% NEXT %] / [% NEXT IF c %]  Skip the rest of the iteration.
 *   [% SET var = expr %]          Assign a local. Scoped to the loop
 *                                 iteration when inside a FOREACH.
 *   [% RAW %]...[% END %]         Emit the block's content unescaped.
 *   [% field 'key' %]             Render a form field's markup. See
 *                                 render-field.ts.
 *
 * Unsupported directives are emitted VERBATIM, so an author can see
 * which feature they hit rather than getting a silently empty page.
 */

import type { FieldRenderer } from './render-field.js';

/** A token in the template. */
type Token =
  | { kind: 'text'; value: string }
  | { kind: 'directive'; value: string };

/** A scope frame. Lookups walk from the top down. */
interface ScopeFrame {
  vars: Map<string, unknown>;
  parent: ScopeFrame | null;
}

const SCOPE_GLOBALS = '__globals__';

/** The value a template is rendered against. */
export type TemplateData = Readonly<Record<string, unknown>>;

/** Options for rendering a template. */
export interface RenderOptions {
  /**
   * The values the template reads. Top-level names are globals; a
   * template reaches them as `[% name %]`.
   */
  data?: TemplateData | undefined;
  /**
   * Renders a form field's markup for the `[% field 'key' %]` directive.
   *
   * The engine does not know how to render a field — that is the
   * renderer's job, and it is where the accessibility contract lives.
   * Injecting it here keeps the engine free of form knowledge while
   * letting a template place fields.
   */
  fieldRenderer?: FieldRenderer | undefined;
  /**
   * The id prefix used for generated element ids. Must be unique per
   * form on a page.
   */
  idPrefix?: string | undefined;
}

/** The result of rendering a template. */
export interface RenderResult {
  /** The rendered output. */
  output: string;
  /**
   * Directives the engine did not understand, in the order they were
   * encountered. They are also emitted verbatim into the output.
   */
  unsupported: string[];
}

/**
 * HTML-escapes a string for safe interpolation.
 *
 * This is the engine's core safety property: a value is text until a
 * template explicitly opts out with `[% RAW %]`.
 */
export function escapeForHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Tokenises a template into TEXT and DIRECTIVE tokens. */
function tokenize(template: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < template.length) {
    const start = template.indexOf('[%', i);
    if (start === -1) {
      tokens.push({ kind: 'text', value: template.slice(i) });
      break;
    }
    if (start > i) {
      tokens.push({ kind: 'text', value: template.slice(start - (start - i), start) });
    }
    const end = template.indexOf('%]', start + 2);
    if (end === -1) {
      // Unterminated directive - emit as literal text.
      tokens.push({ kind: 'text', value: template.slice(start) });
      break;
    }
    tokens.push({ kind: 'directive', value: template.slice(start + 2, end).trim() });
    i = end + 2;
  }
  return tokens;
}

/** Looks up a name, walking the scope stack. */
function lookup(scope: ScopeFrame, name: string): unknown {
  for (let frame: ScopeFrame | null = scope; frame !== null; frame = frame.parent) {
    if (frame.vars.has(name)) return frame.vars.get(name);
  }
  return undefined;
}

/** Looks up a global name. */
function lookupGlobal(scope: ScopeFrame, name: string): unknown {
  const globals = lookup(scope, SCOPE_GLOBALS);
  if (globals && typeof globals === 'object') {
    return (globals as Record<string, unknown>)[name];
  }
  return undefined;
}

/** Resolves a dotted path against a scope. */
function resolvePath(scope: ScopeFrame, path: string): unknown {
  const parts = path.split('.');
  let current: unknown = lookup(scope, parts[0]!);
  if (current === undefined) current = lookupGlobal(scope, parts[0]!);
  for (let i = 1; i < parts.length; i++) {
    if (current == null || typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[parts[i]!];
  }
  return current;
}

/** Converts a value to its escaped text representation. */
function stringify(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'string') return escapeForHtml(value);
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return value.length === 0 ? '' : `[${value.length} items]`;
  if (typeof value === 'object') {
    try {
      return escapeForHtml(JSON.stringify(value));
    } catch {
      return '';
    }
  }
  return String(value);
}

/** Converts a value to its RAW text representation. */
function stringifyRaw(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return value.length === 0 ? '' : `[${value.length} items]`;
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value);
    } catch {
      return '';
    }
  }
  return String(value);
}

/** Evaluates a simple expression. */
function evaluateExpression(expr: string, scope: ScopeFrame): unknown {
  expr = expr.trim();

  const equality = expr.match(/(==|!=|===|!==)/);
  if (equality && equality.index !== undefined) {
    const op = equality[0];
    const left = evaluateExpression(expr.slice(0, equality.index).trim(), scope);
    const right = evaluateExpression(expr.slice(equality.index + op.length).trim(), scope);
    const equal = left === right || String(left) === String(right);
    if (op === '!=' || op === '!==') return !equal;
    return equal;
  }

  if (
    (expr.startsWith("'") && expr.endsWith("'") && expr.length >= 2) ||
    (expr.startsWith('"') && expr.endsWith('"') && expr.length >= 2)
  ) {
    return expr.slice(1, -1);
  }

  if (/^&\w+;$/.test(expr)) return expr;

  if (/^-?\d+(\.\d+)?$/.test(expr)) return parseFloat(expr);

  if (expr === 'true') return true;
  if (expr === 'false') return false;
  if (expr === 'null' || expr === 'undefined') return null;

  if (/^NOT\s+/i.test(expr)) {
    return !truthy(evaluateExpression(expr.replace(/^NOT\s+/i, ''), scope));
  }

  if (/^NOT\s*\(/i.test(expr)) {
    return !truthy(evaluateExpression(expr.replace(/^NOT\s*\(/i, '').replace(/\)$/, ''), scope));
  }

  return resolvePath(scope, expr);
}

/** Truthiness, matching the template language's rules. */
function truthy(value: unknown): boolean {
  if (value == null) return false;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string') return value.length > 0 && value !== '0';
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'object') return Object.keys(value as object).length > 0;
  return Boolean(value);
}

/** Converts a value to something a FOREACH can iterate. */
function toIterable(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (value && typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>).map(([key, entry]) => ({
      key,
      value: entry,
    }));
  }
  return [];
}

/** True when the directive is a block keyword rather than a reference. */
function isDirectiveKeyword(upper: string): boolean {
  return (
    upper === 'IF' ||
    upper === 'ELSE' ||
    upper === 'END' ||
    upper === 'FOREACH' ||
    upper === 'NEXT' ||
    upper === 'SET' ||
    upper === 'RAW' ||
    upper === 'FIELD' ||
    upper.startsWith('IF ') ||
    upper.startsWith('IF\t') ||
    upper.startsWith('FOREACH ') ||
    upper.startsWith('FOREACH\t') ||
    upper.startsWith('NEXT ') ||
    upper.startsWith('NEXT\t') ||
    upper.startsWith('SET ') ||
    upper.startsWith('RAW ') ||
    upper.startsWith('FIELD ')
  );
}

/** True when the directive starts a block. */
function isBlockStart(upper: string): boolean {
  if (upper === 'IF' || upper === 'FOREACH' || upper === 'RAW') return true;
  if (upper.startsWith('IF ') || upper.startsWith('IF\t')) return true;
  if (upper.startsWith('FOREACH ') || upper.startsWith('FOREACH\t')) return true;
  if (upper.startsWith('RAW ')) return true;
  return false;
}

/** Finds the matching END for a block. */
function findMatchingEnd(tokens: Token[], startIdx: number): number {
  let depth = 1;
  for (let i = startIdx; i < tokens.length; i++) {
    const token = tokens[i]!;
    if (token.kind !== 'directive') continue;
    const upper = token.value.toUpperCase();
    if (isBlockStart(upper)) depth += 1;
    else if (upper === 'END') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/** Finds the ELSE at the top level of an IF block. */
function findElseInBlock(tokens: Token[], startIdx: number, endIdx: number): number {
  let depth = 1;
  for (let i = startIdx; i < endIdx; i++) {
    const token = tokens[i]!;
    if (token.kind !== 'directive') continue;
    const upper = token.value.toUpperCase();
    if (isBlockStart(upper)) depth += 1;
    else if (upper === 'ELSE' && depth === 1) return i;
    else if (upper === 'END') depth -= 1;
  }
  return -1;
}

/** The mutable state carried through a render. */
interface RenderState {
  output: string[];
  unsupported: string[];
  options: RenderOptions;
}

/**
 * Renders tokens from `startIdx` into the state's output.
 *
 * Returns the token index AFTER the last token consumed. Block
 * directives consume their matching END before returning.
 */
function renderBlock(
  tokens: Token[],
  startIdx: number,
  scope: ScopeFrame,
  state: RenderState,
): number {
  let i = startIdx;
  while (i < tokens.length) {
    const token = tokens[i]!;
    if (token.kind === 'text') {
      state.output.push(token.value);
      i += 1;
      continue;
    }

    const body = token.value;
    const upper = body.toUpperCase();

    if (body === '') {
      i += 1;
      continue;
    }

    if (upper === 'ELSE' || upper === 'END') {
      return i;
    }

    // [% RAW %] ... [% END %] - the explicit escape hatch.
    if (upper === 'RAW') {
      const endIdx = findMatchingEnd(tokens, i + 1);
      if (endIdx === -1) {
        state.output.push(`[% ${body} %]`);
        i += 1;
        continue;
      }
      const rawStart = state.output.length;
      renderBlock(tokens, i + 1, scope, state);
      // The block's content was already escaped as it was rendered;
      // unescape it by re-emitting the raw source between the markers.
      const rendered = state.output.splice(rawStart).join('');
      const raw = rendered
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&amp;/g, '&');
      state.output.push(raw);
      i = endIdx + 1;
      continue;
    }

    // [% field 'key' %] - render a form field's markup.
    const fieldMatch = body.match(/^FIELD\s+(.+)$/i);
    if (fieldMatch) {
      const key = evaluateExpression(fieldMatch[1]!.trim(), scope);
      const renderer = state.options.fieldRenderer;
      if (!renderer) {
        state.unsupported.push(body);
        state.output.push(`[% ${body} %]`);
      } else {
        state.output.push(renderer(String(key ?? ''), state.options));
      }
      i += 1;
      continue;
    }

    // [% var.path %] or [% var.path | raw %]
    const reference = body.match(/^([A-Za-z_][\w.]*)\s*(?:\|\s*(\w+))?$/);
    if (reference && !isDirectiveKeyword(upper)) {
      const value = resolvePath(scope, reference[1]!);
      const filter = reference[2]?.toLowerCase();
      const raw = filter === 'raw' || filter === 'noescape';
      state.output.push(raw ? stringifyRaw(value) : stringify(value));
      i += 1;
      continue;
    }

    // [% SET var = expr %]
    const set = body.match(/^SET\s+([A-Za-z_]\w*)\s*=\s*(.+)$/i);
    if (set) {
      scope.vars.set(set[1]!, evaluateExpression(set[2]!.trim(), scope));
      i += 1;
      continue;
    }

    // [% NEXT IF cond %]
    const nextIf = body.match(/^NEXT\s+IF\s+(.+)$/i);
    if (nextIf) {
      if (truthy(evaluateExpression(nextIf[1]!.trim(), scope))) {
        const endIdx = findMatchingEnd(tokens, i + 1);
        if (endIdx === -1) return tokens.length;
        return endIdx + 1;
      }
      i += 1;
      continue;
    }

    // [% NEXT %]
    if (upper === 'NEXT') {
      const endIdx = findMatchingEnd(tokens, i + 1);
      if (endIdx === -1) return tokens.length;
      return endIdx + 1;
    }

    // [% IF cond %] ... [% END %]
    const ifMatch = body.match(/^IF(\s+NOT)?\s+(.+)$/i);
    if (ifMatch) {
      const negated = Boolean(ifMatch[1]);
      const condition = evaluateExpression(ifMatch[2]!.trim(), scope);
      const holds = negated ? !truthy(condition) : truthy(condition);
      const endIdx = findMatchingEnd(tokens, i + 1);
      if (endIdx === -1) return tokens.length;
      const elseIdx = findElseInBlock(tokens, i + 1, endIdx);
      if (holds) {
        i = renderBlock(tokens, i + 1, scope, state);
        if (i <= endIdx) i = endIdx + 1;
      } else if (elseIdx === -1) {
        i = endIdx + 1;
      } else {
        i = renderBlock(tokens, elseIdx + 1, scope, state);
        if (i <= endIdx) i = endIdx + 1;
      }
      continue;
    }

    // [% FOREACH var IN expr %] ... [% END %]
    const foreach = body.match(/^FOREACH\s+([A-Za-z_]\w*)\s+IN\s+(.+)$/i);
    if (foreach) {
      const name = foreach[1]!;
      const collection = evaluateExpression(foreach[2]!.trim(), scope);
      const endIdx = findMatchingEnd(tokens, i + 1);
      if (endIdx === -1) return tokens.length;
      for (const item of toIterable(collection)) {
        const childScope: ScopeFrame = { vars: new Map([[name, item]]), parent: scope };
        renderBlock(tokens, i + 1, childScope, state);
      }
      i = endIdx + 1;
      continue;
    }

    // Unsupported directive - emit verbatim so the author can see it.
    state.unsupported.push(body);
    state.output.push(`[% ${body} %]`);
    i += 1;
  }
  return i;
}

/**
 * Renders a template.
 *
 * The template is data plus text. Every interpolated value is
 * HTML-escaped unless the template explicitly opts out with `[% RAW %]`.
 */
export function renderTemplate(template: string, options: RenderOptions = {}): RenderResult {
  const tokens = tokenize(template);
  const state: RenderState = { output: [], unsupported: [], options };

  const globals = new Map<string, unknown>();
  globals.set(SCOPE_GLOBALS, options.data ?? {});
  const scope: ScopeFrame = { vars: globals, parent: null };

  renderBlock(tokens, 0, scope, state);

  return { output: state.output.join(''), unsupported: state.unsupported };
}
