/**
 * Translates Form.io's `customConditional` expression into the simple
 * `{ show, when, eq }` form the engine already evaluates.
 *
 * Form.io lets a component carry a `customConditional` property holding a
 * JavaScript expression:
 *
 *     show = ['external','hybrid'].indexOf(data.loginModel) !== -1;
 *
 * Its own runtime compiles that with `new Function`, so it can be any
 * expression at all. We do NOT do that, and must not: a published form is
 * a public document, and a form author is not necessarily trusted. An
 * expression evaluated on a server would be arbitrary code execution.
 *
 * So this module RECOGNISES A SUBSET and rewrites it into the simple
 * conditional form, which `evaluateVisibility` already evaluates safely
 * and identically in every path — the published document, the stand-alone
 * runtime, the live React preview, and the server-side filter.
 *
 * The recognised subset is the shape Form.io's own builder emits for
 * "show this field when one of these answers is chosen":
 *
 *   - `data.<key> === '<value>'`
 *   - `data.<key> !== '<value>'`
 *   - `['a','b'].indexOf(data.<key>) !== -1`   (one of several)
 *   - `['a','b'].indexOf(data.<key>) === -1`   (none of several)
 *   - the above joined with `&&` and `||`
 *
 * Anything else is NOT translated, and that is reported rather than
 * silently ignored. Silently treating an unrecognised expression as "no
 * condition" is exactly the bug this module exists to fix: the field
 * becomes always visible and nobody is told.
 */

import type { RawConditional } from '../schema/raw-schema.js';

/** The outcome of reading a `customConditional`. */
export interface TranslationResult {
  /** The equivalent simple conditional, or undefined when it could not be read. */
  conditional?: RawConditional | undefined;
  /** Why the translation failed. Absent when it succeeded. */
  error?: string | undefined;
  /**
   * Whether the expression was understood.
   *
   * A caller that cannot report the problem should treat an untranslated
   * expression as a rule that HIDES the field, not one that shows it.
   */
  translated: boolean;
}

/** A single comparison read from an expression. */
type Clause =
  | { kind: 'eq'; key: string; value: string }
  | { kind: 'neq'; key: string; value: string }
  | { kind: 'oneOf'; key: string; values: string[] }
  | { kind: 'noneOf'; key: string; values: string[] };

const KEY = '[A-Za-z_$][A-Za-z0-9_$]*';
const VALUE = "'(?:[^'\\\\]|\\\\.)*'|\"(?:[^\"\\\\]|\\\\.)*\"";

/** `data.<key>` */
const RE_DATA = new RegExp(`^data\\.(${KEY})$`);
/** `<literal>` */
const RE_VALUE = new RegExp(`^(${VALUE})$`);

/**
 * Removes the outer `show = ...;` wrapper Form.io puts around the
 * expression, and any surrounding whitespace.
 */
function unwrap(expression: string): string {
  let text = expression.trim();
  const assigned = /^show\s*=\s*([\s\S]*?);?$/.exec(text);
  if (assigned?.[1]) {
    text = assigned[1].trim();
  }
  return text.replace(/;\s*$/, '').trim();
}

/** Reads a quoted literal into its string value. */
function literalValue(text: string): string | undefined {
  const match = RE_VALUE.exec(text);
  if (!match) return undefined;
  const raw = match[1]!;
  // Unescape the quoted form. Form.io writes plain ASCII inside these
  // literals, so this only has to handle the escapes a JSON-style string
  // can carry.
  const unquoted = raw.slice(1, -1);
  return unquoted.replace(/\\(.)/g, (_match, char: string) => {
    switch (char) {
      case 'n':
        return '\n';
      case 't':
        return '\t';
      case 'r':
        return '\r';
      default:
        return char;
    }
  });
}

/** Reads `['a','b']` into its member values. */
function arrayValues(text: string): string[] | undefined {
  const trimmed = text.trim();
  if (!trimmed.startsWith('[') || !trimmed.endsWith(']')) return undefined;
  const body = trimmed.slice(1, -1);
  if (body.trim() === '') return [];
  const values: string[] = [];
  // Split on the commas that separate the members, ignoring commas inside
  // a quoted literal.
  let current = '';
  let quote: string | undefined;
  let escaped = false;
  for (const char of body) {
    if (escaped) {
      current += char;
      escaped = false;
      continue;
    }
    if (char === '\\') {
      current += char;
      escaped = true;
      continue;
    }
    if (quote) {
      current += char;
      if (char === quote) quote = undefined;
      continue;
    }
    if (char === "'" || char === '"') {
      current += char;
      quote = char;
      continue;
    }
    if (char === ',') {
      const value = literalValue(current.trim());
      if (value === undefined) return undefined;
      values.push(value);
      current = '';
      continue;
    }
    current += char;
  }
  const last = literalValue(current.trim());
  if (last === undefined) return undefined;
  values.push(last);
  return values;
}

/**
 * Reads one comparison.
 *
 * Two shapes are recognised:
 *
 *   - `data.<key> === <literal>` / `data.<key> !== <literal>`
 *   - `[...].indexOf(data.<key>) !== -1` / `=== -1`
 */
function readClause(text: string): Clause | undefined {
  const trimmed = text.trim();

  // `data.key === 'value'` / `!==`
  const direct = /^(data\.[A-Za-z_$][A-Za-z0-9_$]*)\s*(===|!==)\s*(.+)$/.exec(trimmed);
  if (direct) {
    const key = RE_DATA.exec(direct[1]!)?.[1];
    const value = literalValue(direct[3]!.trim());
    if (key === undefined || value === undefined) return undefined;
    return direct[2] === '===' ? { kind: 'eq', key, value } : { kind: 'neq', key, value };
  }

  // `[...].indexOf(data.key) !== -1`
  const indexOf = /^(.+)\.indexOf\(\s*(data\.[A-Za-z_$][A-Za-z0-9_$]*)\s*\)\s*(===|!==)\s*(-?\d+)$/.exec(
    trimmed,
  );
  if (indexOf) {
    const values = arrayValues(indexOf[1]!);
    const key = RE_DATA.exec(indexOf[2]!)?.[1];
    if (values === undefined || key === undefined) return undefined;
    const negated = indexOf[3] === '!==';
    const comparesToMinusOne = indexOf[4] === '-1';
    // `.indexOf(x) !== -1` means "x is one of them".
    // `.indexOf(x) === -1` means "x is none of them".
    const oneOf = negated === comparesToMinusOne;
    return oneOf ? { kind: 'oneOf', key, values } : { kind: 'noneOf', key, values };
  }

  return undefined;
}

/**
 * Splits an expression on `&&` or `||`.
 *
 * The split is at the top level: the operators inside a quoted literal or
 * inside the brackets of an array literal are not separators. The
 * expressions Form.io emits use only `&&` and `||` — never `&` or `|`
 * alone — so a run of three or more characters is not a separator.
 */
function splitTopLevel(text: string): { join: 'and' | 'or'; parts: string[] } | undefined {
  let quote: string | undefined;
  let escaped = false;
  let depth = 0;
  const parts: string[] = [];
  let current = '';
  let join: 'and' | 'or' | undefined;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]!;

    if (escaped) {
      current += char;
      escaped = false;
      continue;
    }
    if (char === '\\') {
      current += char;
      escaped = true;
      continue;
    }
    if (quote) {
      current += char;
      if (char === quote) quote = undefined;
      continue;
    }
    if (char === "'" || char === '"') {
      current += char;
      quote = char;
      continue;
    }
    if (char === '[' || char === '(') {
      depth += 1;
      current += char;
      continue;
    }
    if (char === ']' || char === ')') {
      depth -= 1;
      current += char;
      continue;
    }

    if (depth === 0) {
      const two = text.slice(index, index + 2);
      if (two === '&&' || two === '||') {
        const nextJoin = two === '&&' ? 'and' : 'or';
        // Mixing `&&` and `||` without parentheses is ambiguous to read.
        // Form.io emits parentheses around mixed groups, so a bare mix is
        // a shape we do not claim to understand.
        if (join !== undefined && join !== nextJoin) return undefined;
        join = nextJoin;
        parts.push(current);
        current = '';
        index += 1;
        continue;
      }
    }

    current += char;
  }

  parts.push(current);
  if (parts.length === 1) return { join: 'and', parts };
  return { join: join ?? 'and', parts };
}

/** Turns one clause into the simple conditional form. */
function clauseToConditional(clause: Clause): RawConditional {
  switch (clause.kind) {
    case 'eq':
      return { show: true, when: clause.key, eq: clause.value };
    case 'neq':
      return { show: false, when: clause.key, eq: clause.value };
    case 'oneOf':
      return { show: true, when: clause.key, eq: clause.values };
    case 'noneOf':
      return { show: false, when: clause.key, eq: clause.values };
  }
}

/**
 * Translates a `customConditional` expression into the simple conditional
 * form.
 *
 * Returns the translated rule, or a result with `translated: false` and an
 * `error` describing what was not understood. The caller decides what to
 * do about an untranslated expression; this module never guesses.
 */
export function translateCustomConditional(expression: string | undefined): TranslationResult {
  if (expression === undefined || expression.trim() === '') {
    return { translated: false, error: 'No customConditional expression was given.' };
  }

  const unwrapped = unwrap(expression);

  // A bare truthiness test on a field: `data.<key>`.
  const bare = RE_DATA.exec(unwrapped);
  if (bare) {
    return {
      translated: true,
      conditional: { show: true, when: bare[1]!, eq: true },
    };
  }

  const group = splitTopLevel(unwrapped);
  if (!group) {
    return {
      translated: false,
      error: 'The expression mixes "&& and "||" without parentheses, so its meaning is ambiguous.',
    };
  }

  const clauses: Clause[] = [];
  for (const part of group.parts) {
    const clause = readClause(part);
    if (!clause) {
      return {
        translated: false,
        error: `The expression contains a part this renderer does not recognise: ${part.trim()}`,
      };
    }
    clauses.push(clause);
  }

  if (clauses.length === 1) {
    return { translated: true, conditional: clauseToConditional(clauses[0]!) };
  }

  return {
    translated: true,
    conditional: {
      [group.join]: clauses.map(clauseToConditional),
    },
  };
}

/**
 * Reads a component's `customConditional` and translates it.
 *
 * A component with BOTH a simple `conditional` and a `customConditional`
 * keeps the simple one: Form.io gives the simple form precedence, and so
 * does this.
 */
export function readCustomConditional(
  node: Record<string, unknown>,
): { conditional?: RawConditional | undefined; error?: string | undefined } {
  const expression = node['customConditional'];
  if (typeof expression !== 'string') return {};
  const result = translateCustomConditional(expression);
  if (!result.translated) return { error: result.error };
  return { conditional: result.conditional };
}
