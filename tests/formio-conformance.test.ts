/**
 * Conformance: our conditions must mean what form.io's mean.
 *
 * The claim this library makes is that it is COMPATIBLE with form.io's
 * JSON schema. A compatibility claim that is never tested is a claim,
 * not a fact.
 *
 * formiojs is the oracle. Its `Utils.checkSimpleConditional` and
 * `Utils.checkJsonConditional` are form.io's own evaluators, so a
 * condition that this library writes can be handed to form.io and the
 * two answers compared.
 *
 * The one thing this file has already earned: form.io evaluates its
 * JSON Logic against a context of `{ data, row, form }`, so a variable
 * is written `{ "var": "data.field" }`. A bare `{ "var": "field" }`
 * reads a variable that is not there, and the condition is always
 * false. This renderer reads both forms - schemas in the wild use
 * either - but what it WRITES must be the form form.io reads.
 */

import { describe, expect, it, beforeAll } from 'vitest';

import { buildSchemaFromSpec } from '../src/core/authoring/authoring.js';
import {
  evaluateJsonLogic,
  evaluateSimpleConditional,
} from '../src/core/conditional/evaluate.js';
import type { ConditionSpec } from '../src/core/authoring/spec.js';

beforeAll(() => {
  // jsdom does not implement matchMedia, and formiojs uses it.
  if (typeof window !== 'undefined' && !window.matchMedia) {
    (window as unknown as { matchMedia: unknown }).matchMedia = (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    });
  }
});

/** The form.io evaluators, loaded lazily. */
interface FormioEvaluators {
  checkSimpleConditional: (
    component: unknown,
    condition: unknown,
    row: unknown,
    data: unknown,
    instance: unknown,
  ) => boolean;
  checkJsonConditional: (
    component: unknown,
    json: unknown,
    row: unknown,
    data: unknown,
    form: unknown,
    onError: boolean,
  ) => boolean;
}

let formio: FormioEvaluators | undefined;

async function evaluators(): Promise<FormioEvaluators> {
  if (formio) return formio;
  const module = (await import('formiojs')) as unknown as {
    Utils: Record<string, unknown>;
  };
  formio = {
    checkSimpleConditional: module.Utils['checkSimpleConditional'] as never,
    checkJsonConditional: module.Utils['checkJsonConditional'] as never,
  };
  return formio;
}

/** A component, for form.io's evaluators. */
const COMPONENT = { key: 'probe', type: 'textfield', input: true };

/**
 * The condition a spec's field carries.
 *
 * The builder puts the field's condition on the component; this finds
 * it so the test can hand it to form.io.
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

describe("form.io's own evaluators", () => {
  it('reads a simple condition the way form.io reads it', async () => {
    const { checkSimpleConditional } = await evaluators();
    const conditional = { show: true, when: 'role', eq: 'business' };

    expect(
      checkSimpleConditional(COMPONENT, conditional, {}, { role: 'business' }, undefined),
    ).toBe(true);
    expect(
      checkSimpleConditional(COMPONENT, conditional, {}, { role: 'personal' }, undefined),
    ).toBe(false);
  });

  it('reads a JSON Logic condition with a data-prefixed variable', async () => {
    // THE CONFORMANCE FACT. form.io evaluates against a context of
    // `{ data, row, form }`, so the variable is `data.field`. The
    // bare form reads a variable that is not there.
    const { checkJsonConditional } = await evaluators();
    const json = { '==': [{ var: 'data.role' }, 'business'] };

    expect(
      checkJsonConditional(COMPONENT, json, {}, { role: 'business' }, undefined, true),
    ).toBe(true);
    expect(
      checkJsonConditional(COMPONENT, json, {}, { role: 'personal' }, undefined, true),
    ).toBe(false);
  });

  it('does NOT read a bare variable', async () => {
    // The reason the builder must write the prefixed form. If this
    // ever becomes true, the prefixed form is no longer needed.
    const { checkJsonConditional } = await evaluators();
    const json = { '==': [{ var: 'role' }, 'business'] };

    expect(
      checkJsonConditional(COMPONENT, json, {}, { role: 'business' }, undefined, true),
    ).toBe(false);
  });
});

describe('a condition this library writes', () => {
  const conditions: Array<{ name: string; condition: ConditionSpec; data: Record<string, unknown> }> = [
    {
      name: 'equals',
      condition: { field: 'role', operator: '==', value: 'business' },
      data: { role: 'business' },
    },
    {
      name: 'does not equal',
      condition: { field: 'role', operator: '!=', value: 'business' },
      data: { role: 'personal' },
    },
    {
      name: 'greater than',
      condition: { field: 'age', operator: '>', value: 18 },
      data: { age: 21 },
    },
    {
      name: 'at least',
      condition: { field: 'age', operator: '>=', value: 18 },
      data: { age: 18 },
    },
    {
      name: 'less than',
      condition: { field: 'age', operator: '<', value: 65 },
      data: { age: 40 },
    },
    {
      name: 'at most',
      condition: { field: 'age', operator: '<=', value: 65 },
      data: { age: 65 },
    },
    {
      name: 'is filled in',
      condition: { field: 'email', operator: 'truthy' },
      data: { email: 'a@example.com' },
    },
    {
      name: 'is empty',
      condition: { field: 'email', operator: 'falsy' },
      data: { email: '' },
    },
  ];

  for (const { name, condition, data } of conditions) {
    it(`means the same thing to form.io as it does to us: ${name}`, async () => {
      const { checkSimpleConditional, checkJsonConditional } = await evaluators();

      const schema = buildSchemaFromSpec({
        title: 'A form',
        fields: [
          { label: 'Source', key: condition.field },
          { label: 'Dependent', conditions: [condition] },
        ],
      }).schema;

      const conditional = conditionOf(schema);
      expect(conditional).toBeDefined();

      // Our engine's answer, through the evaluator that matches the
      // form the builder chose.
      const ours =
        'json' in conditional!
          ? evaluateJsonLogic(conditional!['json'], data).result
          : evaluateSimpleConditional(
              conditional as unknown as Parameters<typeof evaluateSimpleConditional>[0],
              data,
            );

      // Form.io's answer, for whichever form the builder chose.
      const theirs =
        'json' in conditional!
          ? checkJsonConditional(COMPONENT, conditional!['json'], {}, data, undefined, true)
          : checkSimpleConditional(COMPONENT, conditional, {}, data, undefined);

      expect(theirs).toBe(true);
      expect(ours).toBe(theirs);
    });
  }

  it('is read by form.io when there are TWO conditions', async () => {
    // The case that only JSON Logic can express, and the case the
    // bare variable form would have broken.
    const { checkJsonConditional } = await evaluators();

    const schema = buildSchemaFromSpec({
      title: 'A form',
      fields: [
        { label: 'Role', key: 'role' },
        { label: 'Age', key: 'age' },
        {
          label: 'Company',
          conditions: [
            { field: 'role', operator: '==', value: 'business' },
            { field: 'age', operator: '>=', value: 18 },
          ],
        },
      ],
    }).schema;

    const conditional = conditionOf(schema);
    expect(conditional).toBeDefined();
    expect(conditional).toHaveProperty('json');

    expect(
      checkJsonConditional(COMPONENT, conditional!['json'], {}, { role: 'business', age: 20 }, undefined, true),
    ).toBe(true);
    expect(
      checkJsonConditional(COMPONENT, conditional!['json'], {}, { role: 'personal', age: 20 }, undefined, true),
    ).toBe(false);
    expect(
      checkJsonConditional(COMPONENT, conditional!['json'], {}, { role: 'business', age: 12 }, undefined, true),
    ).toBe(false);
  });

  it('writes the DATA-PREFIXED variable form.io reads', () => {
    const schema = buildSchemaFromSpec({
      title: 'A form',
      fields: [
        { label: 'Role', key: 'role' },
        {
          label: 'Company',
          conditions: [
            { field: 'role', operator: '==', value: 'business' },
            { field: 'age', operator: '>=', value: 18 },
          ],
        },
      ],
    }).schema;

    const conditional = conditionOf(schema);
    const json = conditional?.['json'] as { and: Array<Record<string, unknown>> };
    const variables = json.and.map((clause) => (clause['=='] ?? clause['>=']) as Array<{ var: string }>);

    for (const [operand] of variables) {
      expect(operand?.var).toMatch(/^data\./);
    }
  });
});
