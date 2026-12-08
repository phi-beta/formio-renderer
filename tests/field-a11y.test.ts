/**
 * The IR owns the accessibility contract.
 *
 * These tests pin the contract itself: the ids are stable, unique,
 * derivable without React, and the `aria-describedby` wiring always
 * names every element that describes the control.
 */

import { describe, expect, it } from 'vitest';
import { fieldA11y, domId, parseForm } from '../src/core/index.js';
import type { FormNode } from '../src/core/schema/ir.js';
import type { ValidationIssue } from '../src/core/validation/validate.js';

const SCHEMA = {
  title: 'Contact',
  name: 'contact',
  path: 'contact',
  type: 'form',
  display: 'form',
  components: [
    {
      type: 'textfield',
      key: 'email',
      label: 'Email address',
      input: true,
      validate: { required: true },
    },
    {
      type: 'textfield',
      key: 'subject',
      label: 'Subject',
      description: 'A short summary',
      input: true,
    },
  ],
} as const;

function parse(): FormNode[] {
  const result = parseForm(JSON.parse(JSON.stringify(SCHEMA)));
  return result.ir.inputs;
}

/** The parsed inputs, asserted non-empty, so the tests can destructure. */
function inputs(): [FormNode, FormNode] {
  const all = parse();
  const first = all[0];
  const second = all[1];
  if (!first || !second) throw new Error('expected two inputs in the fixture');
  return [first, second];
}

const ERROR: ValidationIssue = {
  path: 'components.0',
  key: 'email',
  code: 'required',
  message: 'Email address is required.',
  severity: 'error',
};

describe('domId', () => {
  it('is stable for the same path', () => {
    expect(domId('fx', 'components.0.components.1')).toBe(domId('fx', 'components.0.components.1'));
  });

  it('is unique for different paths', () => {
    expect(domId('fx', 'components.0')).not.toBe(domId('fx', 'components.1'));
  });

  it('produces an id that is valid in a DOM id attribute', () => {
    const id = domId('fx', 'components.0.columns.1');
    expect(id).toMatch(/^[A-Za-z][\w-]*$/);
  });

  it('scopes ids by prefix so two forms cannot collide', () => {
    expect(domId('form-a', 'components.0')).not.toBe(domId('form-b', 'components.0'));
  });
});

describe('fieldA11y', () => {
  it('derives the control id from the node path', () => {
    const [email] = inputs();
    const a11y = fieldA11y(email);
    expect(a11y.inputId).toBe(domId('fx', email.path));
  });

  it('exposes the label text', () => {
    const [email] = inputs();
    expect(fieldA11y(email).label).toBe('Email address');
  });

  it('marks a required field as required', () => {
    const [email, subject] = inputs();
    expect(fieldA11y(email).required).toBe(true);
    expect(fieldA11y(subject).required).toBe(false);
  });

  it('describes the control by its help text when there is help text', () => {
    const [, subject] = inputs();
    const a11y = fieldA11y(subject);
    expect(a11y.helpId).toBe(`${a11y.inputId}-help`);
    expect(a11y.describedBy).toBe(a11y.helpId!);
  });

  it('describes the control by its errors when there are errors', () => {
    const [email] = inputs();
    const a11y = fieldA11y(email, { errors: [ERROR] });
    expect(a11y.errorId).toBe(`${a11y.inputId}-error`);
    expect(a11y.describedBy).toBe(a11y.errorId);
    expect(a11y.invalid).toBe(true);
  });

  it('describes the control by BOTH the help text and the error', () => {
    const [, subject] = inputs();
    const a11y = fieldA11y(subject, {
      errors: [{ ...ERROR, key: 'subject', message: 'Subject is required.' }],
    });
    expect(a11y.describedBy).toBe(`${a11y.helpId} ${a11y.errorId}`);
  });

  it('describes the control by nothing when there is neither help nor errors', () => {
    const [email] = inputs();
    const a11y = fieldA11y(email);
    expect(a11y.helpId).toBeUndefined();
    expect(a11y.describedBy).toBe('');
    expect(a11y.invalid).toBe(false);
  });

  it('gives two fields in the same form different ids', () => {
    const [email, subject] = inputs();
    expect(fieldA11y(email).inputId).not.toBe(fieldA11y(subject).inputId);
  });

  it('gives the same field different ids under different prefixes', () => {
    const [email] = inputs();
    expect(fieldA11y(email, { idPrefix: 'a' }).inputId).not.toBe(
      fieldA11y(email, { idPrefix: 'b' }).inputId,
    );
  });

  it('does not depend on React — it is computable in plain Node', () => {
    // The primitives are pure data, so a server-side or template
    // renderer can compute exactly the same ids the React renderer uses.
    const [email] = inputs();
    const a11y = fieldA11y(email, { idPrefix: 'published' });
    expect(a11y.inputId).toBe('published-components-0');
    expect(a11y.inputId).not.toContain('react');
  });
});
