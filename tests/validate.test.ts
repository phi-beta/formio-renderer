/**
 * Validation tests — the schema must be the single source of truth for what
 * is valid, on the client AND on the server.
 */

import { describe, expect, it } from 'vitest';
import { parseForm } from '../src/core/schema/parse.js';
import { validateSubmission, validateNode } from '../src/core/validation/validate.js';

function build(components: unknown[]) {
  return parseForm({ title: 'T', name: 't', components } as never);
}

describe('validateSubmission', () => {
  const { ir } = build([
    { type: 'textfield', key: 'firstName', label: 'First Name', input: true, validate: { required: true } },
    { type: 'email', key: 'email', label: 'Email', input: true, validate: { required: true } },
    { type: 'number', key: 'age', label: 'Age', input: true, validate: { min: 18, max: 100 } },
    { type: 'textfield', key: 'code', label: 'Code', input: true, validate: { pattern: '^[A-Z]{3}$' } },
  ]);

  it('reports every missing required field at once', () => {
    const result = validateSubmission(ir, {});
    expect(result.valid).toBe(false);
    expect(result.errors.map((issue) => issue.key).sort()).toEqual(['email', 'firstName']);
  });

  it('passes when the data is complete and valid', () => {
    const result = validateSubmission(ir, { firstName: 'Ada', email: 'ada@example.com', age: 36, code: 'ABC' });
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it('treats a whitespace-only string as empty', () => {
    const result = validateSubmission(ir, { firstName: '   ' });
    expect(result.errors.some((issue) => issue.code === 'required')).toBe(true);
  });

  it('enforces numeric bounds', () => {
    const low = validateSubmission(ir, { firstName: 'A', email: 'a@b.co', age: 12 });
    expect(low.errors.some((issue) => issue.code === 'min')).toBe(true);
    const high = validateSubmission(ir, { firstName: 'A', email: 'a@b.co', age: 500 });
    expect(high.errors.some((issue) => issue.code === 'max')).toBe(true);
  });

  it('enforces a pattern', () => {
    const result = validateSubmission(ir, { firstName: 'A', email: 'a@b.co', code: 'nope' });
    expect(result.errors.some((issue) => issue.code === 'pattern')).toBe(true);
  });

  it('rejects a malformed email', () => {
    const result = validateSubmission(ir, { firstName: 'A', email: 'not-an-email' });
    expect(result.errors.some((issue) => issue.code === 'invalid_email')).toBe(true);
  });

  it('does not report a required error for a filled checkbox', () => {
    const { ir: cb } = build([
      { type: 'checkbox', key: 'agree', label: 'Agree', input: true, validate: { required: true } },
    ]);
    expect(validateSubmission(cb, { agree: true }).valid).toBe(true);
    expect(validateSubmission(cb, { agree: false }).valid).toBe(false);
    expect(validateSubmission(cb, {}).valid).toBe(false);
  });

  it('does not validate a hidden field', () => {
    const { ir: cond } = build([
      { type: 'textfield', key: 'country', label: 'Country', input: true, validate: { required: true } },
      {
        type: 'textfield',
        key: 'province',
        label: 'Province',
        input: true,
        validate: { required: true },
        conditional: { show: true, when: 'country', eq: 'CA' },
      },
    ]);
    // `country` is itself required, so the form is invalid here — but the
    // point is that the HIDDEN `province` is not among the errors.
    const hidden = validateSubmission(cond, {});
    expect(hidden.errors.some((issue) => issue.key === 'province')).toBe(false);
    expect(hidden.errors.some((issue) => issue.key === 'country')).toBe(true);

    // Once the condition holds, `province` becomes visible and IS validated.
    const shown = validateSubmission(cond, { country: 'CA' });
    expect(shown.errors.some((issue) => issue.key === 'province')).toBe(true);
  });

  it('honours a per-component error message override', () => {
    const { ir: err } = build([
      {
        type: 'textfield',
        key: 'a',
        label: 'A',
        input: true,
        validate: { required: true },
        errors: { required: 'You must fill A in.' },
      },
    ]);
    const result = validateSubmission(err, {});
    expect(result.errors[0]!.message).toBe('You must fill A in.');
  });
});

describe('validateNode — a single field', () => {
  const { ir } = build([
    { type: 'textfield', key: 'firstName', label: 'First Name', input: true, validate: { required: true } },
    { type: 'textfield', key: 'lastName', label: 'Last Name', input: true, validate: { required: true } },
  ]);

  it('validates only the node it is given', () => {
    const node = ir.inputs[0]!;
    expect(validateNode(node, {})).toHaveLength(1);
    expect(validateNode(node, { firstName: 'Ada' })).toHaveLength(0);
  });
});
