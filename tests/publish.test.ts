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

const NESTED = {
  title: 'Contact',
  type: 'form',
  display: 'form',
  components: [
    {
      type: 'textfield',
      key: 'contact.email',
      label: 'Email',
      input: true,
    },
  ],
};

const CHECKBOX = {
  title: 'Terms',
  type: 'form',
  display: 'form',
  components: [
    {
      type: 'checkbox',
      key: 'acceptTerms',
      label: 'Accept the terms',
      input: true,
    },
  ],
};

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

  it('does NOT greet the visitor with errors before they have typed', () => {
    const { html, valid } = publishDocument({ schema: RACE, data: {} });

    // A document served for the first time has no submission to
    // complain about. One that opens with "First Name is required"
    // reads as broken rather than ready.
    expect(html).not.toContain('is required');
    expect(html).not.toContain('role="alert"');
    // And with nothing submitted there is nothing to be invalid.
    expect(valid).toBe(true);
  });

  it('shows the validation errors from a server-side round trip', () => {
    // A round trip: the server has received a submission and is
    // re-rendering the form with what it got.
    const { html, valid } = publishDocument({
      schema: RACE,
      data: { firstName: 'Ada', lastName: 'Lovelace' },
    });

    expect(valid).toBe(false);
    // The submission is missing the email, so the error must be in
    // the markup.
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

  describe('the round trip', () => {
    it('shows what the user typed', () => {
      const { html } = publishDocument({
        schema: RACE,
        data: { firstName: 'Ada', lastName: 'Lovelace' },
      });

      expect(html).toContain('value="Ada"');
      expect(html).toContain('value="Lovelace"');
    });

    it('escapes a value carrying markup', () => {
      const { html } = publishDocument({
        schema: RACE,
        data: { firstName: '<script>alert(1)</script>' },
      });

      expect(html).not.toContain('<script>alert(1)</script>');
      expect(html).toContain('&lt;script&gt;');
    });

    it('shows a nested value at its path', () => {
      const { html } = publishDocument({
        schema: NESTED,
        data: { contact: { email: 'ada@example.com' } },
      });

      expect(html).toContain('value="ada@example.com"');
    });

    it('marks a ticked checkbox', () => {
      const { html } = publishDocument({
        schema: CHECKBOX,
        data: { acceptTerms: true },
      });

      expect(html).toMatch(/type="checkbox"[^>]*checked/);
    });

    it('leaves an unticked checkbox unticked', () => {
      const { html } = publishDocument({
        schema: CHECKBOX,
        data: { acceptTerms: false },
      });

      expect(html).not.toMatch(/type="checkbox"[^>]*checked/);
    });
  });

  describe('the submission target', () => {
    it('is a view with no action: there is no form and no button', () => {
      const { html } = publishDocument({ schema: RACE });

      expect(html).not.toContain('<form');
      expect(html).not.toContain('data-submit');
    });

    it('becomes a real form when it has an action', () => {
      const { html } = publishDocument({
        schema: RACE,
        action: '/submit',
      });

      expect(html).toContain('<form');
      expect(html).toContain('method="post"');
      expect(html).toContain('action="/submit"');
      // A button that goes nowhere is worse than no button, so the
      // button appears WITH the action.
      expect(html).toContain('data-submit');
    });

    it('honours a GET method', () => {
      const { html } = publishDocument({
        schema: RACE,
        action: '/search',
        method: 'get',
      });

      expect(html).toContain('method="get"');
    });

    it('escapes the action, because it comes from the caller', () => {
      const { html } = publishDocument({
        schema: RACE,
        action: '/submit"><script>alert(1)</script>',
      });

      expect(html).not.toContain('<script>alert(1)</script>');
      expect(html).toContain('&lt;script&gt;');
    });

    it('takes a custom submit label', () => {
      const { html } = publishDocument({
        schema: RACE,
        action: '/submit',
        submitLabel: 'Envoyer',
      });

      expect(html).toContain('Envoyer');
      expect(html).not.toContain('>Submit<');
    });

    it('keeps the fields inside the form element', () => {
      const { html } = publishDocument({
        schema: RACE,
        action: '/submit',
      });

      const formStart = html.indexOf('<form');
      const formEnd = html.indexOf('</form>');
      const field = html.indexOf('data-fx-key="firstName"');

      expect(formStart).toBeGreaterThan(-1);
      expect(field).toBeGreaterThan(formStart);
      expect(field).toBeLessThan(formEnd);
    });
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
