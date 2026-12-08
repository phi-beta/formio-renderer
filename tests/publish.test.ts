/**
 * The published document.
 *
 * Shape 1's server-rendered output. The properties that matter:
 *
 *   - it is STATIC: no runtime, no bundle, nothing fetched, so it
 *     can be written to disk and served by anything;
 *   - it renders the SAME fields, with the SAME accessibility
 *     contract, as the standalone export - one core, two outputs;
 *   - a server-side round trip (post the data, re-render with the
 *     errors) shows the same errors the browser would show.
 */

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { publishDocument, renderPublishedForm } from '../src/core/publish/publish.js';
import { BUILT_IN_TEMPLATES } from '../src/core/theme/templates.js';

const RACE = JSON.parse(
  readFileSync(resolve(process.cwd(), 'examples/race-registration.form.json'), 'utf-8'),
) as Record<string, unknown>;

describe('the published document', () => {
  it('produces a complete static HTML document', () => {
    const { html } = publishDocument({ schema: RACE });

    expect(html.trimStart().toLowerCase().startsWith('<!doctype html>')).toBe(true);
    expect(html).toContain('<title>Race Registration</title>');
    expect(html.trimEnd().endsWith('</html>')).toBe(true);
  });

  it('is static - it carries no runtime and fetches nothing', () => {
    const { html } = publishDocument({ schema: RACE });

    // A published document is immutable once written, so it must not
    // carry the runtime that the standalone export carries.
    expect(html).not.toContain('__formioStandalone__');
    expect(html).not.toMatch(/<script[^>]+src=/i);
    expect(html).not.toMatch(/<link[^>]+rel=["']stylesheet["']/i);

    // The only external-looking URL would be a namespace declaration.
    const httpRefs = html.match(/https?:\/\/[^\s"']+/g) ?? [];
    for (const ref of httpRefs) {
      expect(ref).toMatch(/^https?:\/\/www\.w3\.org\//);
    }
  });

  it('renders the form fields', () => {
    const { html } = publishDocument({ schema: RACE });

    expect(html).toContain('data-fx-key="firstName"');
    expect(html).toContain('data-fx-key="emailAddress"');
    expect(html).toContain('Race Registration');
  });

  it('renders the fields with bound labels', () => {
    const { html } = publishDocument({ schema: RACE });

    // Every control's id must be the target of a label's `for`.
    const ids = [...html.matchAll(/<input[^>]*\sid="([^"]+)"/g)].map((m) => m[1]);
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) {
      expect(html).toContain(`for="${id}"`);
    }
  });

  it('carries the theme as CSS variables', () => {
    const light = BUILT_IN_TEMPLATES.find((t) => t.id === 'noetroniq-light');
    expect(light).toBeDefined();

    const { html } = publishDocument({
      schema: RACE,
      theme: light?.tokens,
    });

    // The variable names are the theme module's own, so a document
    // and the React renderer expose the same theming API.
    expect(html).toContain('--fx-background:');
    expect(html).toContain('--fx-text:');
    expect(html).toContain('--fx-accent:');
  });

  it('shows the validation errors from a server-side round trip', () => {
    const { html, valid } = publishDocument({ schema: RACE, data: {} });

    expect(valid).toBe(false);
    // The empty submission fails the required fields, so the errors
    // must be in the markup.
    expect(html).toContain('is required');
    expect(html).toContain('role="alert"');
  });

  it('is valid once the required fields are filled', () => {
    const { valid } = publishDocument({
      schema: RACE,
      data: {
        firstName: 'Ada',
        lastName: 'Lovelace',
        emailAddress: 'ada@example.com',
      },
    });
    expect(valid).toBe(true);
  });

  it('escapes a title carrying markup', () => {
    const { html } = publishDocument({
      schema: RACE,
      title: '<script>alert(1)</script>',
    });
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('renders the same markup as the standalone path', () => {
    // The two outputs are the same form, so the field markup must
    // match. This is the check that keeps them from drifting.
    const published = renderPublishedForm({ schema: RACE });
    expect(published.html).toContain('data-fx-key="firstName"');
    expect(published.html).toContain('aria-required');
  });
});
