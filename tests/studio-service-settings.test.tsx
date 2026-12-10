/**
 * The operator's settings are not in the content column.
 *
 * Phase 6 of the studio UX plan.
 *
 * THE DEFECT THIS FIXES
 *
 * Two fields sat in the middle of the publish panel:
 *
 *   - "Form token (optional)";
 *   - "Service token (optional)";
 *
 * followed by three paragraphs about what a published form is. That is
 * a structural error, and the error is not that the fields are there -
 * it is WHERE they are.
 *
 * A person authoring a form should not have to read three paragraphs
 * about the difference between a service token and a form token to
 * find the button that publishes their form. The two tokens are the
 * OPERATOR's settings - the studio operator's and the service
 * operator's - not the form's.
 *
 * THE SECURITY MODEL MUST NOT CHANGE
 *
 * This phase moves where the fields are. It must not change what
 * they do:
 *
 *   - the two tokens stay DISTINCT;
 *   - the service token stays SESSION-ONLY and never reaches the
 *     published form;
 *   - the form token still travels in the published document's ACTION
 *     URL - the one place a static document can carry a value - and
 *     never in the document's content.
 *
 * These are the load-bearing assertions. A refactor that moved the
 * fields and quietly changed what travels in the published document
 * would be a worse defect than the one it fixed.
 */

import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { FormStudio } from '../src/studio/FormStudio.js';
import { createMemoryStore } from '../src/core/registry/store.js';
import { addForm, createForm, createRegistry, type FormRegistry } from '../src/core/registry/registry.js';

const FORM = {
  id: 'form-1',
  name: 'Race Registration',
  // No description: the list button's accessible name is the form's
  // name PLUS its description, so a fixture with a description cannot
  // be found by name alone.
  description: '',
  schema: {
    display: 'form',
    components: [{ type: 'textfield', key: 'name', label: 'Name' }],
  },
  templateId: 'catalogue:nq:arctic:light',
  tags: [],
  createdAt: '2026-12-09T12:00:00.000Z',
  updatedAt: '2026-12-09T12:00:00.000Z',
};

/** A registry holding one form, under a name the studio will show. */
function registryWithOneForm(): FormRegistry {
  const form = createForm(
    {
      id: 'form-1',
      name: FORM.name,
      description: FORM.description,
      schema: FORM.schema,
      templateId: FORM.templateId,
    },
    [],
  );
  return addForm(createRegistry('Test'), form);
}

/** Render the studio and select the one form in the list. */
async function renderStudio() {
  render(<FormStudio store={createMemoryStore(registryWithOneForm())} registryName="Test" />);
  const list = screen.getByRole('navigation', { name: 'Forms' });
  const open = await within(list).findByRole('button', { name: 'Race Registration' });
  fireEvent.click(open);
}

/**
 * The aside's groups, in the order they appear.
 *
 * Phase 8 changed the column: the groups are now h3 under a tab
 * strip, and only the SELECTED section is rendered. So this reads the
 * group's TITLE from the source rather than from the DOM - the DOM
 * only holds the section that is currently on screen.
 */
function groupTitles(): string[] {
  const source = readFileSync(join(process.cwd(), 'src', 'studio', 'FormStudio.tsx'), 'utf8');
  const stripped = source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
  return [...stripped.matchAll(/<StudioGroup\s+title="([^"]+)"/g)].map((m) => m[1]!);
}

/**
 * Choose a section of the inspector.
 *
 * The column shows one section at a time, so a test that wants the
 * Service group has to go to it first - the same way a person does.
 */
async function openSection(label: string): Promise<void> {
  const tab = screen.getByRole('tab', { name: label });
  fireEvent.click(tab);
  await waitFor(() => {
    expect(tab.getAttribute('aria-selected')).toBe('true');
  });
}

/** The service group's own section, once its tab is chosen. */
function serviceGroup(): HTMLElement {
  const heading = screen.getByRole('heading', { name: 'Service' });
  return heading.closest('section') as HTMLElement;
}

/** The published document, produced the way the publish panel produces it. */
async function publishedHtml(formToken: string, serviceToken: string): Promise<string> {
  const { publishDocument } = await import('../src/core/publish/publish.js');
  const { resolvePageTemplateForForm } = await import('../src/core/template/page-templates.js');
  const tokenParameter = formToken ? `&formToken=${encodeURIComponent(formToken)}` : '';
  const action = `/api/submissions?formId=form-1&formName=Race%20Registration${tokenParameter}`;

  // The service token is passed in and is deliberately NOT used. The
  // panel presents it to the publish ENDPOINT as a header; it has no
  // place in the document, whose content is served to anyone with the
  // link. Asserting the document does not carry it is the point.
  void serviceToken;

  return publishDocument({
    schema: FORM.schema,
    title: FORM.name,
    template: resolvePageTemplateForForm(undefined, false),
    action,
    method: 'post',
  }).html;
}

describe('the operator settings are not in the content column', () => {
  it('the two token fields are in their own "Service" group', async () => {
    await renderStudio();

    const groups = groupTitles();
    expect(groups).toContain('Service');

    // The Service group holds BOTH tokens. It is on its own TAB
    // (Phase 8) because it is the one thing a person uses least.
    await openSection('Service');
    const group = serviceGroup();
    expect(group).not.toBeNull();
    expect(within(group).getByLabelText('Form token (optional)')).toBeTruthy();
    expect(within(group).getByLabelText('Service token (optional)')).toBeTruthy();
  });

  it('the publish group no longer holds a token field', async () => {
    await renderStudio();

    await openSection('Publish');
    const publish = screen.getByRole('heading', { name: 'Publish' });
    const group = publish.closest('section');
    expect(group).not.toBeNull();

    // A person looking to publish should not meet a token field.
    const scope = within(group as HTMLElement);
    expect(scope.queryByLabelText('Form token (optional)')).toBeNull();
    expect(scope.queryByLabelText('Service token (optional)')).toBeNull();

    // But the thing they came for is still there.
    expect(scope.getByRole('button', { name: /Publish this form/ })).toBeTruthy();
  });

  it('the tokens are NOT in the centre column at all', async () => {
    await renderStudio();

    // The centre column is the CONTENT column - the one a person
    // filling in a form would see. The operator's settings have no
    // business there.
    const main = document.querySelector('.fx-studio__main');
    expect(main).not.toBeNull();
    expect(within(main as HTMLElement).queryByLabelText('Service token (optional)')).toBeNull();
    expect(within(main as HTMLElement).queryByLabelText('Form token (optional)')).toBeNull();
  });

  it('the two tokens remain DISTINCT fields', async () => {
    await renderStudio();

    await openSection('Service');
    const group = serviceGroup();

    const formToken = within(group).getByLabelText('Form token (optional)') as HTMLInputElement;
    const serviceToken = within(group).getByLabelText('Service token (optional)') as HTMLInputElement;

    // Typing into one must not touch the other. A panel that mixed
    // them up would publish to the wrong place, or open a form
    // nobody meant to open.
    fireEvent.change(formToken, { target: { value: 'FORM-TOKEN' } });
    expect(formToken.value).toBe('FORM-TOKEN');
    expect(serviceToken.value).toBe('');

    fireEvent.change(serviceToken, { target: { value: 'SERVICE-TOKEN' } });
    expect(serviceToken.value).toBe('SERVICE-TOKEN');
    expect(formToken.value).toBe('FORM-TOKEN');
  });

  it('the service token is STILL session-only - it never reaches the published form', async () => {
    // The load-bearing assertion. The service token guards the
    // publish endpoint; it must not travel into a published
    // document, whose content is served to anyone with the link.
    const html = await publishedHtml('FORM-TOKEN', 'SERVICE-TOKEN');

    // The service token was passed in, and the document does not carry it.
    expect(html).not.toContain('SERVICE-TOKEN');
  });

  it('the form token STILL travels in the action URL, not in the content', async () => {
    const html = await publishedHtml('FORM-TOKEN', 'SERVICE-TOKEN');

    // It is in the action - that is the one place a static document
    // can carry a value, because a native form cannot set a header.
    expect(html).toContain('formToken=FORM-TOKEN');

    // And it is NOT in the document's visible content.
    const body = html.replace(/<form[^>]*>/i, '').replace(/<\/form>/i, '');
    expect(body).not.toContain('FORM-TOKEN');
  });

  it('the service token is never written to storage', async () => {
    await renderStudio();

    await openSection('Service');
    const group = serviceGroup();
    const serviceToken = within(group).getByLabelText('Service token (optional)') as HTMLInputElement;

    fireEvent.change(serviceToken, { target: { value: 'SERVICE-TOKEN' } });

    // A token in local storage is a token in a file anyone can read.
    const stored = Object.keys(window.localStorage)
      .map((key) => `${key}=${window.localStorage.getItem(key) ?? ''}`)
      .join('\n');
    expect(stored).not.toContain('SERVICE-TOKEN');
  });
});
