/**
 * The studio's page template editor.
 *
 * The editor is where a tenant-authored template meets the schema. Two
 * things matter and are tested here:
 *
 *   1. The preview renders through the SAME engine the published output
 *      uses, so what the author sees is what ships.
 *   2. The preview is SANDBOXED. A template is an HTML document, so its
 *      literal text is markup by definition - if the preview were
 *      injected into the studio's DOM, an uploaded template could run
 *      script in the author's session.
 */

import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PageTemplateEditor } from '../src/studio/PageTemplateEditor.js';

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

describe('PageTemplateEditor', () => {
  it('renders the built-in template choices', () => {
    render(<PageTemplateEditor form={{ schema }} onChange={() => {}} />);
    expect(screen.getByRole('button', { name: 'Default' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'With navigation' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Write my own' })).toBeDefined();
  });

  it('renders the preview in a SANDBOXED iframe', () => {
    render(<PageTemplateEditor form={{ schema }} onChange={() => {}} />);
    const frame = screen.getByTitle('Page template preview') as HTMLIFrameElement;
    expect(frame).toBeDefined();
    // `sandbox=""` is the strongest sandbox: no scripts, no same-origin.
    expect(frame.getAttribute('sandbox')).toBe('');
    expect(frame.getAttribute('srcdoc')).toBeTruthy();
  });

  it('does NOT inject the preview into the studio DOM', () => {
    const { container } = render(
      <PageTemplateEditor form={{ schema }} onChange={() => {}} />,
    );
    // If the preview were inline, the rendered field markup would be
    // findable in the studio's own document.
    expect(container.querySelector('input[name="email"]')).toBeNull();
    expect(container.querySelector('iframe')).not.toBeNull();
  });

  it('renders the form fields into the preview', () => {
    render(<PageTemplateEditor form={{ schema }} onChange={() => {}} />);
    const frame = screen.getByTitle('Page template preview') as HTMLIFrameElement;
    expect(frame.getAttribute('srcdoc')).toContain('name="email"');
    expect(frame.getAttribute('srcdoc')).toContain('Email address');
  });

  it('shows the source editor when the author writes their own', async () => {
    render(<PageTemplateEditor form={{ schema }} onChange={() => {}} />);
    await userEvent.click(screen.getByRole('button', { name: 'Write my own' }));
    expect(screen.getByLabelText('Template source')).toBeDefined();
  });

  it('reports a change when the author picks a built-in template', async () => {
    const changes: (string | undefined)[] = [];
    render(
      <PageTemplateEditor
        form={{ schema }}
        onChange={(source) => changes.push(source)}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'With navigation' }));
    expect(changes.length).toBe(1);
    expect(changes[0]).toContain('fx-site__nav');
  });

  it('reports an unsupported directive instead of rendering nothing', () => {
    render(
      <PageTemplateEditor
        form={{ schema, pageTemplate: '[% MACRO something %]' }}
        onChange={() => {}}
      />,
    );
    const warnings = screen.getByRole('status');
    expect(warnings.textContent).toContain('MACRO something');
  });

  it('escapes a value that contains markup', () => {
    render(
      <PageTemplateEditor
        form={{
          schema: {
            ...schema,
            components: [
              {
                type: 'textfield',
                key: 'x',
                label: '<script>alert(1)</script>',
                input: true,
              },
            ],
          },
        }}
        onChange={() => {}}
      />,
    );
    const frame = screen.getByTitle('Page template preview') as HTMLIFrameElement;
    const srcDoc = frame.getAttribute('srcdoc') ?? '';
    expect(srcDoc).not.toContain('<script>alert(1)</script>');
    expect(srcDoc).toContain('&lt;script&gt;');
  });
});
