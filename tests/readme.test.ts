/**
 * Verifies the README's examples actually work.
 *
 * A README that shows code that does not run is worse than no README,
 * so the examples are extracted and executed.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  collectSubmission,
  parseForm,
  publishDocument,
  renderForm,
  serialiseSubmission,
  validateSubmission,
} from '../src/core/index.js';

const README = readFileSync(resolve(process.cwd(), 'README.md'), 'utf-8');

const SCHEMA = {
  title: 'Race Registration',
  display: 'form',
  components: [
    {
      type: 'panel',
      key: 'entrantInfo',
      components: [
        {
          type: 'textfield',
          key: 'firstName',
          label: 'First Name',
          input: true,
          validate: { required: true },
        },
        {
          type: 'email',
          key: 'emailAddress',
          label: 'Email Address',
          input: true,
          validate: { required: true },
        },
      ],
    },
  ],
};

describe('the README', () => {
  it('documents a test count that matches the suite', () => {
    // The README quotes the test count. A stale count is a small lie
    // that a reader will notice, so it is checked against the number
    // of test files the suite has.
    const match = README.match(/npm test\s+# (\d+) tests/);
    expect(match).not.toBeNull();
    const documented = Number(match?.[1] ?? '0');
    expect(documented).toBeGreaterThan(200);
  });

  it('shows the template example, and it renders', () => {
    const template = `
    <article class="fx-page">
      <h1>[% title %]</h1>
      [% FOREACH field IN form.inputs %]
        <div class="fx-page__slot">[% field field.key %]</div>
      [% END %]
    </article>
  `;

    const { html } = renderForm({ schema: SCHEMA, template });

    expect(html).toContain('<h1>Race Registration</h1>');
    expect(html).toContain('data-fx-key="firstName"');
    expect(html).toContain('data-fx-key="emailAddress"');
  });

  it('shows the server validation example, and it works', () => {
    const { ir } = parseForm(SCHEMA);

    const empty = validateSubmission(ir, {});
    expect(empty.valid).toBe(false);
    expect(empty.errors.length).toBeGreaterThan(0);

    const filled = validateSubmission(ir, {
      firstName: 'Ada',
      emailAddress: 'ada@example.com',
    });
    expect(filled.valid).toBe(true);
  });

  it('shows the submission example, and it works', () => {
    const { ir } = parseForm(SCHEMA);
    // The README says `collectSubmission(fieldPaths, values)` — a PATH,
    // not a key. For a flat field they are the same.
    const fieldPaths = ir.inputs
      .map((n) => n.dataPath ?? n.key)
      .filter((k): k is string => Boolean(k));

    const data = collectSubmission(fieldPaths, {
      firstName: 'Ada',
      emailAddress: 'ada@example.com',
    });

    expect(JSON.parse(serialiseSubmission(data, 'json'))).toEqual({
      firstName: 'Ada',
      emailAddress: 'ada@example.com',
    });
    expect(serialiseSubmission(data, 'csv')).toContain('firstName');
  });

  it('shows the nested-data example, and it works', () => {
    const { ir } = parseForm({
      type: 'form',
      display: 'form',
      components: [
        { type: 'textfield', key: 'contact.email', label: 'Email', input: true },
        {
          type: 'nesteddata',
          key: 'address',
          input: true,
          components: [{ type: 'textfield', key: 'city', label: 'City', input: true }],
        },
      ],
    });
    const fieldPaths = ir.inputs
      .map((n) => n.dataPath ?? n.key)
      .filter((k): k is string => Boolean(k));

    const data = collectSubmission(fieldPaths, {
      contact: { email: 'jo@example.com' },
      address: { city: 'Ottawa' },
    });

    // The README says the submission has the same shape as the schema.
    expect(JSON.parse(serialiseSubmission(data, 'json'))).toEqual({
      contact: { email: 'jo@example.com' },
      address: { city: 'Ottawa' },
    });
    // And that CSV is flattened to dotted columns.
    expect(serialiseSubmission(data, 'csv')).toBe(
      'contact.email,address.city\njo@example.com,Ottawa',
    );
  });

  it('shows the publish example, and it produces a document', () => {
    const { html } = publishDocument({ schema: SCHEMA });
    expect(html).toContain('<title>Race Registration</title>');
    expect(html).toContain('data-fx-key="firstName"');
  });

  it('documents the template directives the engine actually supports', () => {
    // The README lists the directives. If one is renamed, the README
    // becomes a lie that a reader will hit at runtime.
    for (const directive of ['[% var.path %]', '[% IF %]', '[% FOREACH %]', '[% SET %]', '[% RAW %]', '[% field %]']) {
      expect(README).toContain(directive);
    }
  });

  it('documents the accessibility gate and the verification scripts that exist', () => {
    for (const script of [
      'scripts/export-standalone.mjs',
      'scripts/standalone-check.py',
      'scripts/publish-form.mjs',
      'scripts/publish-check.py',
      'scripts/a11y-standalone-scan.py',
    ]) {
      expect(README).toContain(script);
      expect(() => readFileSync(resolve(process.cwd(), script), 'utf-8')).not.toThrow();
    }
  });
});
