/**
 * Conditional-engine and wizard tests.
 *
 * These cover the "wizard-style multi-step intelligence": conditional
 * visibility, conditional pages, and page-scoped validation.
 */

import { describe, expect, it } from 'vitest';
import { parseForm } from '../src/core/schema/parse.js';
import { evaluateSimpleConditional, evaluateVisibility } from '../src/core/conditional/evaluate.js';
import { buildWizard, canAdvance, canGoBack, buildBreadcrumb } from '../src/core/layout/wizard.js';

describe('evaluateSimpleConditional', () => {
  it('shows when the value matches', () => {
    expect(evaluateSimpleConditional({ show: true, when: 'country', eq: 'CA' }, { country: 'CA' })).toBe(true);
  });

  it('hides when the value does not match', () => {
    expect(evaluateSimpleConditional({ show: true, when: 'country', eq: 'CA' }, { country: 'US' })).toBe(false);
  });

  it('inverts for show: false', () => {
    expect(evaluateSimpleConditional({ show: false, when: 'country', eq: 'CA' }, { country: 'US' })).toBe(true);
  });

  it('matches any member of an eq array', () => {
    const rule = { show: true, when: 'type', eq: ['a', 'b'] };
    expect(evaluateSimpleConditional(rule, { type: 'a' })).toBe(true);
    expect(evaluateSimpleConditional(rule, { type: 'b' })).toBe(true);
    expect(evaluateSimpleConditional(rule, { type: 'c' })).toBe(false);
  });

  it('compares a numeric submission against a string option', () => {
    expect(evaluateSimpleConditional({ show: true, when: 'n', eq: '1' }, { n: 1 })).toBe(true);
  });

  it('requires every clause in an and', () => {
    const rule = { show: true, and: [{ when: 'a', eq: 1 }, { when: 'b', eq: 2 }] };
    expect(evaluateSimpleConditional(rule, { a: 1, b: 2 })).toBe(true);
    expect(evaluateSimpleConditional(rule, { a: 1, b: 3 })).toBe(false);
  });

  it('requires one clause in an or', () => {
    const rule = { show: true, or: [{ when: 'a', eq: 1 }, { when: 'b', eq: 2 }] };
    expect(evaluateSimpleConditional(rule, { a: 0, b: 2 })).toBe(true);
    expect(evaluateSimpleConditional(rule, { a: 0, b: 0 })).toBe(false);
  });
});

describe('evaluateVisibility', () => {
  const { ir } = parseForm({
    components: [
      {
        type: 'textfield',
        key: 'province',
        label: 'Province',
        input: true,
        conditional: { show: true, when: 'country', eq: 'CA' },
      },
    ],
  });

  it('is visible without a condition', () => {
    const plain = parseForm({ components: [{ type: 'textfield', key: 'a', input: true }] }).ir;
    expect(evaluateVisibility(plain.inputs[0]!, {}).visible).toBe(true);
  });

  it('follows the simple conditional', () => {
    expect(evaluateVisibility(ir.inputs[0]!, { country: 'CA' }).visible).toBe(true);
    expect(evaluateVisibility(ir.inputs[0]!, { country: 'US' }).visible).toBe(false);
  });

  it('evaluates a JSON Logic conditional', () => {
    const { ir: logic } = parseForm({
      components: [
        {
          type: 'textfield',
          key: 'x',
          input: true,
          conditional: { json: { '>': [{ var: 'n' }, 10] } },
        },
      ],
    });
    expect(evaluateVisibility(logic.inputs[0]!, { n: 20 }).visible).toBe(true);
    expect(evaluateVisibility(logic.inputs[0]!, { n: 5 }).visible).toBe(false);
  });

  it('hides a field whose JSON Logic rule cannot be evaluated', () => {
    const { ir: broken } = parseForm({
      components: [
        {
          type: 'textfield',
          key: 'x',
          input: true,
          conditional: { json: { 'bogus-op': [{ var: 'n' }] } },
        },
      ],
    });
    const result = evaluateVisibility(broken.inputs[0]!, { n: 1 });
    expect(result.visible).toBe(false);
    expect(result.reason).toBe('error');
  });
});

describe('the wizard', () => {
  const schema = {
    title: 'Registration',
    display: 'wizard',
    components: [
      {
        type: 'panel',
        key: 'p1',
        label: 'Personal',
        components: [
          { type: 'textfield', key: 'firstName', label: 'First Name', input: true, validate: { required: true } },
        ],
      },
      {
        type: 'panel',
        key: 'p2',
        label: 'Details',
        components: [
          { type: 'textfield', key: 'lastName', label: 'Last Name', input: true, validate: { required: true } },
        ],
      },
      {
        type: 'panel',
        key: 'p3',
        label: 'Optional',
        components: [
          { type: 'textfield', key: 'notes', label: 'Notes', input: true },
        ],
      },
    ],
  };

  it('turns each root-level panel into a page', () => {
    const { ir } = parseForm(schema);
    const model = buildWizard(ir, {});
    expect(model.pages.map((page) => page.title)).toEqual(['Personal', 'Details', 'Optional']);
  });

  it('excludes a page whose condition is false', () => {
    const conditional = {
      ...schema,
      components: [
        schema.components[0],
        { type: 'panel', key: 'p2', label: 'Details', conditional: { show: true, when: 'country', eq: 'CA' }, components: [] },
      ],
    };
    const { ir } = parseForm(conditional);
    expect(buildWizard(ir, {}).pages).toHaveLength(1);
    expect(buildWizard(ir, { country: 'CA' }).pages).toHaveLength(2);
  });

  it('blocks advancing when the current page is incomplete', () => {
    const { ir } = parseForm(schema);
    const blocked = canAdvance(ir, {}, 0);
    expect(blocked.allowed).toBe(false);
    expect(blocked.issues.map((issue) => issue.key)).toEqual(['firstName']);
  });

  it('allows advancing when the current page is complete', () => {
    const { ir } = parseForm(schema);
    const allowed = canAdvance(ir, { firstName: 'Ada' }, 0);
    expect(allowed.allowed).toBe(true);
    expect(allowed.page).toBe(1);
  });

  it('always allows going back, without validating', () => {
    const back = canGoBack(1);
    expect(back.allowed).toBe(true);
    expect(back.page).toBe(0);
    expect(canGoBack(0).allowed).toBe(false);
  });

  it('clamps the current page when a conditional page disappears', () => {
    const conditional = {
      ...schema,
      components: [
        schema.components[0],
        { type: 'panel', key: 'p2', label: 'Details', conditional: { show: true, when: 'country', eq: 'CA' }, components: [] },
      ],
    };
    const { ir } = parseForm(conditional);
    const model = buildWizard(ir, {}, 5);
    expect(model.current).toBeLessThan(model.pages.length);
  });

  it('builds a breadcrumb where only visited pages are clickable', () => {
    const { ir } = parseForm(schema);
    const crumbs = buildBreadcrumb(ir, { firstName: 'Ada' }, 1);
    expect(crumbs).toHaveLength(3);
    expect(crumbs[0]!.clickable).toBe(true);
    expect(crumbs[1]!.current).toBe(true);
    expect(crumbs[2]!.clickable).toBe(false);
  });

  it('falls back to one synthetic page for a form with no panels', () => {
    const { ir } = parseForm({
      components: [{ type: 'textfield', key: 'a', input: true }],
    });
    const model = buildWizard(ir, {});
    expect(model.pages).toHaveLength(1);
    expect(model.pages[0]!.inputPaths).toEqual([ir.inputs[0]!.path]);
  });
});
