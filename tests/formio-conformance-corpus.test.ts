/**
 * The conformance corpus.
 *
 * `tests/formio-conformance.test.ts` proved the compatibility claim on
 * one data point per operator. This drives a corpus instead: every
 * operator, at its boundaries, in both directions.
 *
 * The corpus is a DATA file (`tests/fixtures/formio-conformance.corpus.json`)
 * rather than a table in the test, because a corpus is meant to grow.
 * Adding a row is adding a case, not editing a loop.
 *
 * What a corpus buys that a handful of cases do not:
 *
 *   - the FALSE cases. An operator that is always true passes every
 *     "the condition holds" test. The corpus asserts the negative for
 *     every operator, and the boundary rows (`>` at the bound, `>=` at
 *     the bound) are where a comparator goes wrong.
 *
 *   - the ABSENT field. A field that is not in the data at all is a
 *     different case from a field that is empty, and the two can
 *     disagree.
 *
 *   - the COERCION row. form.io's simple conditional compares with
 *     `String(condition.eq)`, so a numeric 18 and a string '18' are
 *     the same comparison. This library reads a schema either way, so
 *     a disagreement here is a real compatibility defect.
 *
 *   - the COMBINATIONS. More than one condition means all of them must
 *     hold, and form.io expresses that with JSON Logic's `and`. The
 *     corpus checks that form.io reads our `and` the way we mean it.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { buildSchemaFromSpec } from '../src/core/authoring/authoring.js';
import {
  evaluateJsonLogic,
  evaluateSimpleConditional,
} from '../src/core/conditional/evaluate.js';
import type { ConditionSpec } from '../src/core/authoring/spec.js';

import { evaluators, type FormioEvaluators } from './helpers/formio-evaluators.js';

interface CorpusCase {
  name: string;
  condition: ConditionSpec;
  data: Record<string, unknown>;
  expect: boolean;
  alsoFalse?: Record<string, unknown>;
  $comment?: string;
}

interface CorpusCombination {
  name: string;
  conditions: ConditionSpec[];
  data: Record<string, unknown>;
  expect: boolean;
  alsoFalse?: Array<Record<string, unknown>>;
}

interface Corpus {
  cases: CorpusCase[];
  combinations: CorpusCombination[];
}

const corpus = JSON.parse(
  readFileSync(join(__dirname, 'fixtures', 'formio-conformance.corpus.json'), 'utf8'),
) as Corpus;

/** A component, for form.io's evaluators. */
const COMPONENT = { key: 'probe', type: 'textfield', input: true };


/**
 * The condition a spec's field carries.
 *
 * The builder puts the field's condition on the component; this finds
 * it so the corpus can hand it to form.io.
 */
function conditionOf(schema: unknown): Record<string, unknown> | undefined {
  const components = (schema as { components: Array<Record<string, unknown>> }).components;
  for (const component of components) {
    const children = component['components'];
    if (!Array.isArray(children)) continue;
    for (const child of children as Array<Record<string, unknown>>) {
      const conditional = child['conditional'];
      if (conditional) return conditional as Record<string, unknown>;
    }
  }
  return undefined;
}

/** Builds a schema whose second field carries the conditions. */
function schemaWith(conditions: ConditionSpec[]) {
  return buildSchemaFromSpec({
    title: 'A form',
    fields: [
      { label: 'Source', key: 'probe' },
      { label: 'Dependent', conditions },
    ],
  }).schema;
}

/**
 * What each engine says about a condition.
 *
 * The two engines are handed DIFFERENT evaluators, deliberately: form.io
 * has one for the simple form and one for the JSON Logic form, and
 * using the wrong one is how a non-equality comparison silently
 * downgrades to an equality.
 */
function answers(
  conditional: Record<string, unknown>,
  data: Record<string, unknown>,
  ours: {
    checkSimpleConditional: FormioEvaluators['checkSimpleConditional'];
    checkJsonConditional: FormioEvaluators['checkJsonConditional'];
  },
) {
  if ('json' in conditional) {
    const json = conditional['json'];
    return {
      theirs: ours.checkJsonConditional(COMPONENT, json, {}, data, undefined, true),
      ours: evaluateJsonLogic(json, data).result,
    };
  }
  return {
    theirs: ours.checkSimpleConditional(COMPONENT, conditional, {}, data, undefined),
    ours: evaluateSimpleConditional(
      conditional as unknown as Parameters<typeof evaluateSimpleConditional>[0],
      data,
    ),
  };
}

describe("the conformance corpus: every operator, at its boundaries", () => {
  it('has a corpus with cases in it', () => {
    // A corpus that is empty passes every loop in it. So the corpus
    // has to be non-empty, and it has to cover every operator.
    expect(corpus.cases.length).toBeGreaterThanOrEqual(10);
    expect(corpus.combinations.length).toBeGreaterThanOrEqual(2);
  });

  it('covers every operator the authoring spec can write', async () => {
    const operators = new Set(corpus.cases.map((c) => c.condition.operator));
    for (const operator of ['==', '!=', '>', '>=', '<', '<=', 'truthy', 'falsy']) {
      expect(operators.has(operator as ConditionSpec['operator'])).toBe(true);
    }
  });

  for (const testCase of corpus.cases) {
    it(`means the same thing to form.io as it does to us: ${testCase.name}`, async () => {
      const oracle = await evaluators();
      const conditional = conditionOf(schemaWith([testCase.condition]));
      expect(conditional).toBeDefined();

      const { theirs, ours } = answers(conditional!, testCase.data, oracle);

      // Form.io's answer is the expectation, not ours. If the two
      // disagree, the corpus is right and we are wrong.
      expect(theirs).toBe(testCase.expect);
      expect(ours).toBe(theirs);
    });

    if (testCase.alsoFalse) {
      it(`is FALSE where form.io says it is false: ${testCase.name}`, async () => {
        const oracle = await evaluators();
        const conditional = conditionOf(schemaWith([testCase.condition]));
        expect(conditional).toBeDefined();

        const { theirs, ours } = answers(conditional!, testCase.alsoFalse!, oracle);

        expect(theirs).toBe(false);
        expect(ours).toBe(theirs);
      });
    }
  }
});

describe('the conformance corpus: conditions combined', () => {
  for (const combination of corpus.combinations) {
    it(`means the same thing to form.io as it does to us: ${combination.name}`, async () => {
      const oracle = await evaluators();
      const conditional = conditionOf(schemaWith(combination.conditions));
      expect(conditional).toBeDefined();

      // More than one condition means form.io's JSON Logic `and`, and
      // `and` is not the simple form - so this case can only be
      // checked with the JSON Logic evaluator.
      expect(conditional).toHaveProperty('json');

      const { theirs, ours } = answers(conditional!, combination.data, oracle);
      expect(theirs).toBe(combination.expect);
      expect(ours).toBe(theirs);
    });

    for (const [index, data] of (combination.alsoFalse ?? []).entries()) {
      it(`is FALSE where form.io says it is false: ${combination.name} [${index}]`, async () => {
        const oracle = await evaluators();
        const conditional = conditionOf(schemaWith(combination.conditions));
        expect(conditional).toBeDefined();

        const { theirs, ours } = answers(conditional!, data, oracle);
        expect(theirs).toBe(false);
        expect(ours).toBe(theirs);
      });
    }
  }
});
