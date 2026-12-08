/**
 * Parser tests — the schema is the contract, so the parser is tested against
 * the exact Form.io JSON shape, including the sample that motivated the
 * project.
 */

import { describe, expect, it } from 'vitest';
import { parseForm } from '../src/core/schema/parse.js';
import { findInputByKey } from '../src/core/schema/ir.js';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const raceRegistration = JSON.parse(
  readFileSync(resolve(process.cwd(), 'examples/race-registration.form.json'), 'utf8'),
) as Record<string, unknown>;

describe('parseForm — the race-registration sample', () => {
  const { ir, issues } = parseForm(raceRegistration);

  it('parses without errors', () => {
    expect(issues.filter((issue) => issue.severity === 'error')).toEqual([]);
  });

  it('reads the form metadata', () => {
    expect(ir.title).toBe('Race Registration');
    expect(ir.name).toBe('raceRegistration');
    expect(ir.path).toBe('raceregistration');
    expect(ir.display).toBe('form');
  });

  it('finds all four input fields', () => {
    expect(ir.inputs.map((node) => node.key)).toEqual(['firstName', 'lastName', 'age', 'emailAddress', 'phoneNumber']);
  });

  it('gives every input a stable path', () => {
    for (const node of ir.inputs) {
      expect(node.path).toMatch(/^components\.\d+/);
    }
  });

  it('reads the required flags', () => {
    expect(findInputByKey(ir, 'firstName')?.validation.required).toBe(true);
    expect(findInputByKey(ir, 'lastName')?.validation.required).toBe(true);
    expect(findInputByKey(ir, 'emailAddress')?.validation.required).toBe(true);
    expect(findInputByKey(ir, 'age')?.validation.required).toBeUndefined();
    expect(findInputByKey(ir, 'phoneNumber')?.validation.required).toBeUndefined();
  });

  it('reads the column layout', () => {
    const panel = ir.components[0]!;
    expect(panel.type).toBe('panel');
    // The panel holds a CHILD `columns` component; the grid lives on it.
    const columnsNode = panel.components.find((node) => node.type === 'columns');
    expect(columnsNode).toBeDefined();
    expect(columnsNode!.columns).toHaveLength(2);
    expect(columnsNode!.columns[0]!.width).toBe(6);
    expect(columnsNode!.columns[1]!.width).toBe(6);
    expect(columnsNode!.columns[0]!.components[0]!.key).toBe('firstName');
    expect(columnsNode!.columns[1]!.components[0]!.key).toBe('lastName');
  });

  it('reads the age field attributes', () => {
    const age = findInputByKey(ir, 'age');
    expect(age?.type).toBe('number');
    expect(age?.raw['attributes']).toEqual({ size: '4' });
  });

  it('treats the submit button as an action, not an input', () => {
    const button = ir.nodes.find((node) => node.type === 'button');
    expect(button).toBeDefined();
    expect(button!.role).toBe('action');
    expect(ir.inputs.some((node) => node.type === 'button')).toBe(false);
  });

  it('does not mutate the source schema', () => {
    const before = JSON.stringify(raceRegistration);
    parseForm(raceRegistration);
    expect(JSON.stringify(raceRegistration)).toBe(before);
  });
});

describe('parseForm — resilience', () => {
  it('never throws on a non-object', () => {
    expect(() => parseForm(null)).not.toThrow();
    expect(() => parseForm('nonsense')).not.toThrow();
    expect(() => parseForm(42)).not.toThrow();
  });

  it('reports an unsupported component type and keeps the rest', () => {
    const { ir, issues } = parseForm({
      components: [
        { type: 'textfield', key: 'ok', label: 'Fine', input: true },
        { type: 'someExoticPlugin', key: 'weird', label: 'Exotic', input: true },
      ],
    });
    expect(ir.inputs).toHaveLength(1);
    expect(ir.inputs[0]!.key).toBe('ok');
    expect(issues.some((issue) => issue.code === 'unsupported-type')).toBe(true);
  });

  it('reports a duplicate data key as an error', () => {
    const { issues } = parseForm({
      components: [
        { type: 'textfield', key: 'same', label: 'One', input: true },
        { type: 'textfield', key: 'same', label: 'Two', input: true },
      ],
    });
    expect(issues.some((issue) => issue.code === 'duplicate-key' && issue.severity === 'error')).toBe(true);
  });

  it('skips a component with no type', () => {
    const { issues } = parseForm({ components: [{ key: 'orphan', label: 'No type' }] });
    expect(issues.some((issue) => issue.code === 'missing-type')).toBe(true);
  });

  it('reports a form with layout but no inputs', () => {
    const { issues } = parseForm({
      components: [{ type: 'panel', key: 'p', components: [{ type: 'content', label: 'Hello' }] }],
    });
    expect(issues.some((issue) => issue.code === 'no-inputs')).toBe(true);
  });

  it('clamps an out-of-range column width and reports it', () => {
    const { ir, issues } = parseForm({
      components: [
        {
          type: 'columns',
          key: 'c',
          columns: [{ width: 99, components: [{ type: 'textfield', key: 'a', input: true }] }],
        },
      ],
    });
    expect(ir.components[0]!.columns[0]!.width).toBe(12);
    expect(issues.some((issue) => issue.code === 'invalid-column-width')).toBe(true);
  });

  it('reads value options from the values array', () => {
    const { ir } = parseForm({
      components: [
        {
          type: 'radio',
          key: 'size',
          input: true,
          values: [
            { label: 'Small', value: 's' },
            { label: 'Large', value: 'l' },
          ],
        },
      ],
    });
    expect(ir.inputs[0]!.options).toHaveLength(2);
    expect(ir.inputs[0]!.options[0]!.value).toBe('s');
  });
});
