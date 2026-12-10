/**
 * The studio's PAGE LAYOUT PREVIEW.
 *
 * The preview renders through the SAME engine the published output
 * uses, so what the author sees is what ships. Two things matter and
 * are tested here:
 *
 *   1. The preview renders the form inside its page template, with
 *      the theme applied - so the layout preview and the live preview
 *      are two views of ONE form, not two renderings that disagree.
 *   2. The preview is SANDBOXED. A template is an HTML document, so its
 *      literal text is markup by definition - if the preview were
 *      injected into the studio's DOM, an uploaded template could run
 *      script in the author's session.
 *
 * The preview MOVED. It used to live in the Layout panel, in the
 * inspector column, at 346 px - WIDER than the studio's primary live
 * preview (288 px), so the secondary surface was the bigger one. It
 * now renders in the CENTRE column, beside the live preview, when the
 * Layout section is the one being inspected.
 */

import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PageLayoutPreview } from '../src/studio/PageLayoutPreview.js';
import { NEUTRAL } from '../src/core/theme/templates.js';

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

describe('PageLayoutPreview', () => {
  it('renders the preview in a SANDBOXED iframe', () => {
    render(<PageLayoutPreview schema={schema} title="Contact" />);
    const frame = screen.getByTitle('Page template preview') as HTMLIFrameElement;
    expect(frame).toBeDefined();
    // `sandbox=""` is the strongest sandbox: no scripts, no same-origin.
    expect(frame.getAttribute('sandbox')).toBe('');
    expect(frame.getAttribute('srcdoc')).toBeTruthy();
  });

  it('does NOT inject the preview into the studio DOM', () => {
    const { container } = render(<PageLayoutPreview schema={schema} title="Contact" />);
    // If the preview were inline, the rendered field markup would be
    // findable in the studio's own document.
    expect(container.querySelector('input[name="email"]')).toBeNull();
    expect(container.querySelector('iframe')).not.toBeNull();
  });

  it('renders the form fields into the preview', () => {
    render(<PageLayoutPreview schema={schema} title="Contact" />);
    const frame = screen.getByTitle('Page template preview') as HTMLIFrameElement;
    expect(frame.getAttribute('srcdoc')).toContain('name="email"');
    expect(frame.getAttribute('srcdoc')).toContain('Email address');
  });

  it('reports an unsupported directive instead of rendering nothing', () => {
    render(
      <PageLayoutPreview
        schema={schema}
        pageTemplate="[% MACRO something %]"
        title="Contact"
      />,
    );
    const warnings = screen.getByRole('status');
    expect(warnings.textContent).toContain('MACRO something');
  });

  it('escapes a value that contains markup', () => {
    render(
      <PageLayoutPreview
        schema={{
          ...schema,
          components: [
            {
              type: 'textfield',
              key: 'x',
              label: '<script>alert(1)</script>',
              input: true,
            },
          ],
        }}
        title="Contact"
      />,
    );
    const frame = screen.getByTitle('Page template preview') as HTMLIFrameElement;
    const srcDoc = frame.getAttribute('srcdoc') ?? '';
    expect(srcDoc).not.toContain('<script>alert(1)</script>');
    expect(srcDoc).toContain('&lt;script&gt;');
  });

  it('applies the THEME to the preview', () => {
    // Without the theme the preview renders the library's default
    // light tokens - which is how a person could apply a dark theme
    // in the Design section and see a white page preview in the
    // Layout section: two renderings of the same form, disagreeing.
    const theme = {
      ...NEUTRAL,
      background: '#000f20',
      surface: '#001730',
      text: '#e6eef5',
    };
    render(<PageLayoutPreview schema={schema} title="Contact" theme={theme} />);
    const frame = screen.getByTitle('Page template preview') as HTMLIFrameElement;
    const srcDoc = frame.getAttribute('srcdoc') ?? '';
    expect(srcDoc).toContain('#000f20');
  });
});
