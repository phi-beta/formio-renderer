/**
 * The studio's page template editor.
 *
 * The editor is where a tenant-authored template meets the schema. The
 * editor itself is a CHOOSER and a SOURCE box - the preview it used to
 * carry now lives in the centre pane, in `PageLayoutPreview`.
 *
 * See `page-template-editor.test.tsx` for the preview's own tests.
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

  it('carries NO preview of its own', () => {
    // The preview moved to the centre pane. If it were still here, the
    // studio would show the page layout twice - once in the inspector
    // column and once in the focal area - and the author would have
    // two things to keep in sync.
    const { container } = render(
      <PageTemplateEditor form={{ schema }} onChange={() => {}} />,
    );
    expect(container.querySelector('iframe')).toBeNull();
  });
});
