import { describe, expect, it } from 'vitest';

import { collectInputs, type FormIR } from '../src/core/schema/ir.js';
import { parseForm } from '../src/core/schema/parse.js';
import { collectSubmission, serialiseSubmission } from '../src/core/submission/submission.js';

/**
 * The nested-submission contract.
 *
 * A Form.io component's `key` is a lodash PATH, not a flat name. This is
 * formiojs's own behaviour, taken from
 * `formiojs/src/components/_classes/component/Component.js`:
 *
 *   this.dataValue = value;
 *   ...
 *   _.set(this._data, this.key, value);
 *   _.get(this._data, this.key, defaultValue);
 *
 * and from its `NestedDataComponent.unit.js`, which asserts the rendered
 * child input is named `data[firstName]`.
 */

/** A schema with a dotted key, a `nesteddata` group and a flat field. */
function nestedSchema(): unknown {
  return {
    title: 'Contact Details',
    name: 'contactDetails',
    type: 'form',
    display: 'form',
    components: [
      { type: 'textfield', key: 'fullName', label: 'Full Name', input: true },
      { type: 'textfield', key: 'contact.email', label: 'Email', input: true },
      {
        type: 'nesteddata',
        key: 'address',
        label: 'Address',
        input: true,
        components: [
          { type: 'textfield', key: 'city', label: 'City', input: true },
          { type: 'textfield', key: 'postalCode', label: 'Postal Code', input: true },
        ],
      },
    ],
  };
}

function nestedIr(): FormIR {
  const { ir } = parseForm(nestedSchema());
  return ir;
}

describe('nested data paths', () => {
  it('parses a nesteddata group without issue', () => {
    const { issues } = parseForm(nestedSchema());
    expect(issues).toEqual([]);
  });

  it('gives a flat field a path equal to its key', () => {
    const node = collectInputs(nestedIr().components).find((n) => n.key === 'fullName');
    expect(node?.dataPath).toBe('fullName');
  });

  it('gives a dotted key a dotted path', () => {
    const node = collectInputs(nestedIr().components).find((n) => n.key === 'contact.email');
    expect(node?.dataPath).toBe('contact.email');
  });

  it('nests a nesteddata group`s children under the group`s key', () => {
    const nodes = collectInputs(nestedIr().components);
    const city = nodes.find((n) => n.key === 'city');
    const postal = nodes.find((n) => n.key === 'postalCode');
    expect(city?.dataPath).toBe('address[city]');
    expect(postal?.dataPath).toBe('address[postalCode]');
  });

  it('keeps the key unchanged so ids, labels and a11y are unaffected', () => {
    const nodes = collectInputs(nestedIr().components);
    const city = nodes.find((n) => n.key === 'city');
    expect(city?.label).toBe('City');
    expect(city?.path).toBeTruthy();
  });

  it('does not treat the nesteddata group itself as an input', () => {
    const nodes = collectInputs(nestedIr().components);
    expect(nodes.map((n) => n.key)).not.toContain('address');
  });

  it('leaves a group`s children in the submission when the group is inside a panel', () => {
    const { ir } = parseForm({
      type: 'form',
      display: 'form',
      components: [
        {
          type: 'panel',
          key: 'p1',
          title: 'Panel',
          components: [
            {
              type: 'nesteddata',
              key: 'address',
              input: true,
              components: [{ type: 'textfield', key: 'city', label: 'City', input: true }],
            },
          ],
        },
      ],
    });
    const city = collectInputs(ir.components).find((n) => n.key === 'city');
    expect(city?.dataPath).toBe('address[city]');
  });

  it('nests a nesteddata group inside another nesteddata group', () => {
    const { ir } = parseForm({
      type: 'form',
      display: 'form',
      components: [
        {
          type: 'nesteddata',
          key: 'outer',
          input: true,
          components: [
            {
              type: 'nesteddata',
              key: 'inner',
              input: true,
              components: [{ type: 'textfield', key: 'leaf', label: 'Leaf', input: true }],
            },
          ],
        },
      ],
    });
    const leaf = collectInputs(ir.components).find((n) => n.key === 'leaf');
    expect(leaf?.dataPath).toBe('outer[inner][leaf]');
  });
});

describe('collectSubmission with nested values', () => {
  const paths = [
    'fullName',
    'contact.email',
    'address[city]',
    'address[postalCode]',
  ];

  it('produces a nested object for a dotted key', () => {
    const data = collectSubmission(paths, { fullName: 'Jo', contact: { email: 'jo@example.com' } });
    expect(data).toEqual({ fullName: 'Jo', contact: { email: 'jo@example.com' } });
  });

  it('produces a nested object for a nesteddata group', () => {
    const data = collectSubmission(paths, { address: { city: 'Ottawa', postalCode: 'K1A 0B1' } });
    expect(data).toEqual({ address: { city: 'Ottawa', postalCode: 'K1A 0B1' } });
  });

  it('omits absent fields rather than writing null', () => {
    const data = collectSubmission(paths, { fullName: 'Jo' });
    expect(data).toEqual({ fullName: 'Jo' });
    expect('contact' in data).toBe(false);
    expect('address' in data).toBe(false);
  });

  it('omits an empty string, matching the validator', () => {
    const data = collectSubmission(paths, { fullName: '' });
    expect(data).toEqual({});
  });

  it('keeps a false boolean, which is not the same as absent', () => {
    const data = collectSubmission(['agree'], { agree: false });
    expect(data).toEqual({ agree: false });
  });

  it('keeps a zero, which is not the same as absent', () => {
    const data = collectSubmission(['age'], { age: 0 });
    expect(data).toEqual({ age: 0 });
  });
});

describe('CSV serialisation of a nested submission', () => {
  it('flattens a nested object to dotted columns', () => {
    const csv = serialiseSubmission(
      { fullName: 'Jo', contact: { email: 'jo@example.com' } },
      'csv',
    );
    expect(csv).toBe('fullName,contact.email\nJo,jo@example.com');
  });

  it('stays one record - one header row and one data row', () => {
    const csv = serialiseSubmission(
      { fullName: 'Jo', contact: { email: 'jo@example.com' } },
      'csv',
    );
    expect(csv.split('\n')).toHaveLength(2);
  });

  it('quotes a value containing a comma', () => {
    const csv = serialiseSubmission({ city: 'Ottawa, ON' }, 'csv');
    expect(csv).toBe('city\n"Ottawa, ON"');
  });
});
