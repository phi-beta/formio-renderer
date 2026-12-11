/**
 * Translating Form.io's `customConditional` into the simple conditional form.
 *
 * The oracle is Form.io itself. For each expression, the test asks
 * form.iojs what the field's visibility would be for a set of answers, and
 * asks our translation the same question. If the two ever disagree, the
 * translation is wrong — not the expectation.
 *
 * formiojs needs a DOM to import, so the oracle runs under jsdom, and it
 * needs `window.matchMedia`, which jsdom does not implement. The shared
 * `tests/helpers/formio-evaluators.ts` module handles both.
 */

import { beforeAll, describe, expect, it } from 'vitest';

import { evaluateSimpleConditional } from '../src/core/conditional/evaluate.js';
import { translateCustomConditional } from '../src/core/conditional/translate.js';

import { evaluators, type FormioEvaluators } from './helpers/formio-evaluators.js';

/** form.io's own evaluators, loaded once for the whole file. */
let formio: FormioEvaluators;

/**
 * Evaluates a `customConditional` the way Form.io does.
 *
 * Form.io wraps the expression as `var show = true; <expr>; return show;`
 * and evaluates it against `{ row, data, form }`. We call form.io's own
 * `checkCustomConditional`, so the oracle is exactly the mechanism a
 * form author relies on - not our reading of it.
 */
function formioVisibility(expression: string, data: Record<string, unknown>): boolean {
  const value = formio.checkCustomConditional(
    { key: 'probe', type: 'textfield', input: true },
    expression,
    {},
    data,
    {},
    'show',
    false,
    undefined,
  );
  return Boolean(value);
}

/** Evaluates our translation for the same answers. */
function translatedVisibility(
  expression: string,
  data: Record<string, unknown>,
): boolean | undefined {
  const result = translateCustomConditional(expression);
  if (!result.translated || !result.conditional) return undefined;
  return evaluateSimpleConditional(result.conditional, data);
}

/** Asserts our translation agrees with Form.io for every answer set. */
function agreesWithFormio(expression: string, answerSets: Record<string, unknown>[]): void {
  for (const data of answerSets) {
    const expected = formioVisibility(expression, data);
    const actual = translatedVisibility(expression, data);
    expect(actual, `translation missing for ${expression}`).toBeDefined();
    expect(actual, `disagreement for ${expression} with ${JSON.stringify(data)}`).toBe(expected);
  }
}

beforeAll(async () => {
  formio = await evaluators();
});

describe('translateCustomConditional', () => {
  // The eight expressions Form.io's builder emits for the CitizenOne
  // onboarding wizard - the real-world case this exists for.
  const ONE_OF = "show = ['external','hybrid'].indexOf(data.loginModel) !== -1;";
  const EQUALS_OR = "show = data.apiRequired === 'yes' || data.apiRequired === 'unknown';";
  const ONE_OF_AND_NOT =
    "show = ['restricted','no','unknown'].indexOf(data.internetAccess) !== -1 && data.apiRequired !== 'no';";

  it('agrees with form.io on a one-of expression', () => {
    agreesWithFormio(ONE_OF, [
      { loginModel: 'external' },
      { loginModel: 'hybrid' },
      { loginModel: 'internal' },
      { loginModel: '' },
      {},
    ]);
  });

  it('agrees with form.io on an or of two equalities', () => {
    agreesWithFormio(EQUALS_OR, [
      { apiRequired: 'yes' },
      { apiRequired: 'unknown' },
      { apiRequired: 'no' },
      {},
    ]);
  });

  it('agrees with form.io on a one-of joined to a not-equal', () => {
    agreesWithFormio(ONE_OF_AND_NOT, [
      { internetAccess: 'restricted', apiRequired: 'yes' },
      { internetAccess: 'restricted', apiRequired: 'no' },
      { internetAccess: 'full', apiRequired: 'yes' },
      { internetAccess: 'no', apiRequired: 'unknown' },
      { internetAccess: 'full', apiRequired: 'no' },
      {},
    ]);
  });

  it('agrees with form.io on a not-equal', () => {
    agreesWithFormio("show = data.apiRequired !== 'no';", [
      { apiRequired: 'yes' },
      { apiRequired: 'no' },
      {},
    ]);
  });

  it('agrees with form.io on a none-of expression', () => {
    agreesWithFormio("show = ['adapter','hybrid'].indexOf(data.integrationApproach) === -1;", [
      { integrationApproach: 'adapter' },
      { integrationApproach: 'none' },
      { integrationApproach: 'other' },
      {},
    ]);
  });

  it('agrees with form.io on an and of two equalities', () => {
    agreesWithFormio("show = data.a === 'x' && data.b === 'y';", [
      { a: 'x', b: 'y' },
      { a: 'x', b: 'z' },
      { a: 'z', b: 'y' },
      {},
    ]);
  });

  it('translates a one-of into an eq array', () => {
    const result = translateCustomConditional(ONE_OF);
    expect(result.translated).toBe(true);
    expect(result.conditional).toEqual({ show: true, when: 'loginModel', eq: ['external', 'hybrid'] });
  });

  it('translates a not-equal into a show:false rule', () => {
    const result = translateCustomConditional("show = data.apiRequired !== 'no';");
    expect(result.translated).toBe(true);
    expect(result.conditional).toEqual({ show: false, when: 'apiRequired', eq: 'no' });
  });

  it('translates a joined expression into an and', () => {
    const result = translateCustomConditional(ONE_OF_AND_NOT);
    expect(result.translated).toBe(true);
    expect(result.conditional).toEqual({
      and: [
        { show: true, when: 'internetAccess', eq: ['restricted', 'no', 'unknown'] },
        { show: false, when: 'apiRequired', eq: 'no' },
      ],
    });
  });

  it('translates an or into an or', () => {
    const result = translateCustomConditional(EQUALS_OR);
    expect(result.translated).toBe(true);
    expect(result.conditional).toEqual({
      or: [
        { show: true, when: 'apiRequired', eq: 'yes' },
        { show: true, when: 'apiRequired', eq: 'unknown' },
      ],
    });
  });

  it('refuses an expression it does not recognise, and says why', () => {
    const result = translateCustomConditional('show = data.a + data.b > 10;');
    expect(result.translated).toBe(false);
    expect(result.conditional).toBeUndefined();
    expect(result.error).toBeTruthy();
  });

  it('refuses an expression that mixes and with or without parentheses', () => {
    const result = translateCustomConditional("show = data.a === 'x' && data.b === 'y' || data.c === 'z';");
    expect(result.translated).toBe(false);
    expect(result.error).toContain('ambiguous');
  });

  it('refuses an empty expression', () => {
    expect(translateCustomConditional('').translated).toBe(false);
    expect(translateCustomConditional(undefined).translated).toBe(false);
  });

  it('refuses an expression that calls a function', () => {
    const result = translateCustomConditional('show = someFunction(data.a);');
    expect(result.translated).toBe(false);
    expect(result.error).toBeTruthy();
  });

  it('does not mistake an operator inside a quoted literal for a separator', () => {
    // A value containing "&&" must not split the expression.
    const result = translateCustomConditional("show = data.a === 'x&&y';");
    expect(result.translated).toBe(true);
    expect(result.conditional).toEqual({ show: true, when: 'a', eq: 'x&&y' });
  });

  it('does not mistake a comma inside a quoted literal for an array separator', () => {
    const result = translateCustomConditional("show = ['a,b','c'].indexOf(data.x) !== -1;");
    expect(result.translated).toBe(true);
    expect(result.conditional).toEqual({ show: true, when: 'x', eq: ['a,b', 'c'] });
  });
});

describe('the CitizenOne wizard custom conditionals', () => {
  // The eight expressions, read from the schema itself rather than copied
  // here, so the test cannot drift from the file it describes.
  let expressions: { key: string; expression: string }[] = [];

  beforeAll(async () => {
    const schema = (await import('../examples/citizenone-onboarding-wizard.form.json', {
      with: { type: 'json' },
    })).default as { components?: unknown[] };

    const found: { key: string; expression: string }[] = [];
    const walk = (nodes: unknown[]): void => {
      for (const node of nodes as Record<string, unknown>[]) {
        if (!node) continue;
        if (typeof node['key'] === 'string' && typeof node['customConditional'] === 'string') {
          found.push({ key: node['key'], expression: node['customConditional'] });
        }
        if (Array.isArray(node['components'])) walk(node['components']);
      }
    };
    walk(schema.components ?? []);
    expressions = found;
  });

  it('finds the eight expressions the schema carries', () => {
    expect(expressions.length).toBe(8);
  });

  it('translates every one of them', () => {
    for (const { key, expression } of expressions) {
      const result = translateCustomConditional(expression);
      expect(result.translated, `${key} was not translated: ${result.error ?? ''}`).toBe(true);
      expect(result.conditional, `${key} produced no rule`).toBeDefined();
    }
  });

  it('agrees with form.io on every one of them, for every answer', () => {
    // Translating is not the claim - agreeing with form.io is. For each
    // expression, try every value of every field it reads, plus the
    // empty answers, and require the two to match.
    for (const { key, expression } of expressions) {
      const fields = [...new Set([...expression.matchAll(/data\.([A-Za-z_$][A-Za-z0-9_$]*)/g)].map((m) => m[1]!))];
      expect(fields.length, `${key} reads no field`).toBeGreaterThan(0);

      const values = ['yes', 'no', 'unknown', 'external', 'hybrid', 'internal', 'adapter', 'none', 'restricted', ''];
      const answerSets: Record<string, unknown>[] = [{}];
      for (const field of fields) {
        for (const value of values) answerSets.push({ [field]: value });
      }
      // Every combination of two fields, for the expressions that read two.
      if (fields.length === 2) {
        for (const a of values) {
          for (const b of values) answerSets.push({ [fields[0]!]: a, [fields[1]!]: b });
        }
      }

      agreesWithFormio(expression, answerSets);
    }
  });
});
