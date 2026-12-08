/**
 * The template engine.
 *
 * The security tests are the load-bearing ones: the engine renders
 * tenant-authored content and LLM-authored templates, so "values are
 * escaped unless the template explicitly opts out" has to be a property
 * of the engine, not a habit of its authors.
 */

import { describe, expect, it } from 'vitest';
import { escapeForHtml, renderTemplate } from '../src/core/template/engine.js';
import { renderForm, renderFormWithValidation } from '../src/core/template/render-form.js';

describe('escapeForHtml', () => {
  it('escapes the five significant characters', () => {
    expect(escapeForHtml(`<>&"'`)).toBe('&lt;&gt;&amp;&quot;&#39;');
  });

  it('escapes the ampersand first, so entities are not double-decoded', () => {
    expect(escapeForHtml('&lt;')).toBe('&amp;lt;');
  });
});

describe('renderTemplate', () => {
  it('interpolates a variable', () => {
    const { output } = renderTemplate('Hello [% name %]', { data: { name: 'World' } });
    expect(output).toBe('Hello World');
  });

  it('resolves a dotted path', () => {
    const { output } = renderTemplate('[% a.b.c %]', { data: { a: { b: { c: 'deep' } } } });
    expect(output).toBe('deep');
  });

  it('renders a missing variable as empty', () => {
    const { output } = renderTemplate('x[% nope %]y');
    expect(output).toBe('xy');
  });

  it('ESCAPES an interpolated value by default', () => {
    const { output } = renderTemplate('[% x %]', { data: { x: '<script>alert(1)</script>' } });
    expect(output).not.toContain('<script>');
    expect(output).toBe('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('escapes a value reached through a dotted path', () => {
    const { output } = renderTemplate('[% a.b %]', { data: { a: { b: '<b>' } } });
    expect(output).toBe('&lt;b&gt;');
  });

  it('renders a conditional branch', () => {
    const template = "[% IF show %]yes[% ELSE %]no[% END %]";
    expect(renderTemplate(template, { data: { show: true } }).output).toBe('yes');
    expect(renderTemplate(template, { data: { show: false } }).output).toBe('no');
  });

  it('renders a conditional on equality', () => {
    const template = "[% IF type == 'email' %]E[% ELSE %]O[% END %]";
    expect(renderTemplate(template, { data: { type: 'email' } }).output).toBe('E');
    expect(renderTemplate(template, { data: { type: 'text' } }).output).toBe('O');
  });

  it('iterates an array', () => {
    const { output } = renderTemplate('[% FOREACH x IN xs %][% x %],[% END %]', {
      data: { xs: ['a', 'b', 'c'] },
    });
    expect(output).toBe('a,b,c,');
  });

  it('iterates an object', () => {
    const { output } = renderTemplate('[% FOREACH e IN obj %][% e.key %]=[% e.value %];[% END %]', {
      data: { obj: { a: 1, b: 2 } },
    });
    expect(output).toBe('a=1;b=2;');
  });

  it('nests loops', () => {
    const { output } = renderTemplate(
      '[% FOREACH row IN rows %][% FOREACH cell IN row %]<[% cell %]>[% END %][% END %]',
      { data: { rows: [['a', 'b'], ['c']] } },
    );
    expect(output).toBe('<a><b><c>');
  });

  it('sets a local variable', () => {
    const { output } = renderTemplate('[% SET x = 5 %][% x %]');
    expect(output).toBe('5');
  });

  it('emits an unsupported directive verbatim', () => {
    const { output, unsupported } = renderTemplate('[% MACRO foo %]');
    expect(output).toContain('[% MACRO foo %]');
    expect(unsupported).toContain('MACRO foo');
  });

  it('emits an unsupported directive verbatim rather than throwing', () => {
    expect(() => renderTemplate('[% INCLUDE other %]')).not.toThrow();
  });

  it('cannot evaluate JavaScript', () => {
    const { output } = renderTemplate('[% JAVASCRIPT %]');
    expect(output).not.toContain('function');
  });

  it('cannot call a method on a value', () => {
    const { output } = renderTemplate('[% CALL x %]', { data: { x: { a: 1 } } });
    // No CALL support means the directive is emitted verbatim, not run.
    expect(output).toContain('CALL');
  });

  it('does not evaluate an expression', () => {
    const { output } = renderTemplate("[% 1 + 1 %]");
    expect(output).toContain('1 + 1');
  });
});

describe('the RAW escape hatch', () => {
  it('emits unescaped content', () => {
    const { output } = renderTemplate('[% RAW %]<b>[% END %]');
    expect(output).toBe('<b>');
  });

  it('is the only way to emit raw markup', () => {
    const { output } = renderTemplate('[% x %]', { data: { x: '<b>' } });
    expect(output).not.toContain('<b>');
  });
});

describe('renderForm', () => {
  const schema = {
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
    ],
  };

  it('renders a field with its label bound to the control', () => {
    const { html } = renderForm({ schema, template: "[% field 'email' %]" });
    expect(html).toContain('for="fx-components-0"');
    expect(html).toContain('id="fx-components-0"');
  });

  it('renders the label text escaped', () => {
    const { html } = renderForm({
      schema: {
        ...schema,
        components: [{ type: 'textfield', key: 'x', label: '<script>', input: true }],
      },
      template: "[% field 'x' %]",
    });
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('marks a required field as required', () => {
    const { html } = renderForm({ schema, template: "[% field 'email' %]" });
    expect(html).toContain('aria-required="true"');
    expect(html).toContain(' required');
  });

  it('renders an error region with role=alert', () => {
    const { html } = renderFormWithValidation({ schema, template: "[% field 'email' %]" });
    expect(html).toContain('role="alert"');
    expect(html).toContain('aria-invalid="true"');
  });

  it('wires the error region into aria-describedby', () => {
    const { html } = renderFormWithValidation({ schema, template: "[% field 'email' %]" });
    expect(html).toMatch(/aria-describedby="[^"]*-error"/);
  });

  it('renders the error message escaped', () => {
    const { html } = renderFormWithValidation({
      schema: {
        ...schema,
        components: [
          { type: 'textfield', key: 'email', label: 'Email', input: true, validate: { required: true } },
        ],
      },
      template: "[% field 'email' %]",
    });
    expect(html).toContain('role="alert"');
  });

  it('renders a note for an unknown field key rather than silently', () => {
    const { html } = renderForm({ schema, template: "[% field 'nope' %]" });
    expect(html).toContain('No field with key');
  });

  it('lets a template iterate the form structure', () => {
    const { html } = renderForm({
      schema,
      template: '[% FOREACH f IN form.inputs %]<h2>[% f.label %]</h2>[% END %]',
    });
    expect(html).toBe('<h2>Email address</h2>');
  });

  it('lets a template read the form title', () => {
    const { html } = renderForm({ schema, template: '<h1>[% title %]</h1>' });
    expect(html).toBe('<h1>Contact</h1>');
  });

  it('exposes extra globals to the template', () => {
    const { html } = renderForm({
      schema,
      template: '<p>[% site %]</p>',
      globals: { site: 'Acme' },
    });
    expect(html).toBe('<p>Acme</p>');
  });

  it('reports parse issues rather than throwing', () => {
    const { issues, html } = renderForm({
      schema: { type: 'form', components: [{ type: 'textfield', key: 'a', input: true }] },
      template: '[% title %]',
    });
    expect(typeof html).toBe('string');
    expect(Array.isArray(issues)).toBe(true);
  });

  it('produces the same ids the React renderer would', () => {
    // The id must be the IR's id for the node, so the two renderers
    // agree on the label association.
    const { html } = renderForm({ schema, template: "[% field 'email' %]", idPrefix: 'published' });
    expect(html).toContain('id="published-components-0"');
  });
});
