import { describe, expect, it } from 'vitest';

import { buildWizard } from '../src/core/layout/wizard.js';
import { parseForm } from '../src/core/schema/parse.js';
import { createFieldRenderer } from '../src/core/template/render-field.js';
import {
  renderForm,
  renderFormWithValidation,
} from '../src/core/template/render-form.js';
import {
  resolvePageTemplateForForm,
  WIZARD_PAGE_TEMPLATE,
} from '../src/core/template/page-templates.js';
import type { FormIR } from '../src/core/schema/ir.js';

/** A wizard form: two panels, each with fields. */
const WIZARD_SCHEMA = {
  title: 'Course Registration',
  name: 'courseRegistration',
  type: 'form',
  display: 'wizard',
  components: [
    {
      type: 'panel',
      key: 'aboutYou',
      title: 'About You',
      components: [
        {
          type: 'textfield',
          key: 'firstName',
          label: 'First Name',
          input: true,
          validate: { required: true },
        },
        {
          type: 'textfield',
          key: 'lastName',
          label: 'Last Name',
          input: true,
        },
      ],
    },
    {
      type: 'panel',
      key: 'theCourse',
      title: 'The Course',
      components: [
        {
          type: 'textfield',
          key: 'courseCode',
          label: 'Course Code',
          input: true,
          validate: { required: true },
        },
      ],
    },
  ],
};

/** A single-page form. */
const FLAT_SCHEMA = {
  title: 'Simple',
  name: 'simple',
  type: 'form',
  display: 'form',
  components: [
    {
      type: 'textfield',
      key: 'name',
      label: 'Name',
      input: true,
      validate: { required: true },
    },
  ],
};

function ir(schema: unknown): FormIR {
  const parsed = parseForm(schema);
  expect(parsed.issues).toEqual([]);
  return parsed.ir;
}

describe('the wizard page template', () => {
  it('is chosen for a wizard form and not for a flat one', () => {
    expect(resolvePageTemplateForForm(undefined, true)).toBe(
      WIZARD_PAGE_TEMPLATE.source,
    );
    expect(resolvePageTemplateForForm(undefined, false)).not.toBe(
      WIZARD_PAGE_TEMPLATE.source,
    );
  });

  it('never overrides an explicitly named template', () => {
    expect(resolvePageTemplateForForm('CUSTOM', true)).toBe('CUSTOM');
    expect(resolvePageTemplateForForm('CUSTOM', false)).toBe('CUSTOM');
  });
});

describe('rendering one page of a wizard', () => {
  it('renders only the first page by default', () => {
    const html = renderForm({
      schema: WIZARD_SCHEMA,
      template: WIZARD_PAGE_TEMPLATE.source,
    }).html;

    expect(html).toContain('firstName');
    expect(html).toContain('lastName');
    // The second page's field is NOT on the first page.
    expect(html).not.toContain('courseCode');
  });

  it('renders only the second page when asked for it', () => {
    const html = renderForm({
      schema: WIZARD_SCHEMA,
      template: WIZARD_PAGE_TEMPLATE.source,
      page: 1,
    }).html;

    expect(html).toContain('courseCode');
    expect(html).not.toContain('firstName');
    expect(html).not.toContain('lastName');
  });

  it('exposes the page structure to the template', () => {
    const html = renderForm({
      schema: WIZARD_SCHEMA,
      template: WIZARD_PAGE_TEMPLATE.source,
    }).html;

    // The template's progress line reads the page count.
    expect(html).toContain('Step 1 of 2');
  });

  it('renders every field of a flat form, because it has one page', () => {
    const html = renderForm({
      schema: FLAT_SCHEMA,
      template: WIZARD_PAGE_TEMPLATE.source,
    }).html;

    expect(html).toContain('name');
  });
});

describe('the field renderer page filter', () => {
  it('renders nothing for a field that is not on the page', () => {
    const formIr = ir(WIZARD_SCHEMA);
    const render = createFieldRenderer({ ir: formIr, pageKeys: ['firstName'] });

    expect(render('firstName')).toContain('firstName');
    expect(render('courseCode')).toBe('');
  });

  it('renders a field whose key is on the page even if it is not the page title', () => {
    const formIr = ir(WIZARD_SCHEMA);
    const render = createFieldRenderer({
      ir: formIr,
      pageKeys: ['firstName', 'lastName'],
    });

    expect(render('lastName')).toContain('lastName');
  });
});

describe('buildWizard', () => {
  it('gives a wizard form one page per panel', () => {
    const wizard = buildWizard(ir(WIZARD_SCHEMA), {});

    expect(wizard.pages).toHaveLength(2);
    expect(wizard.pages[0]?.title).toBe('About You');
    expect(wizard.pages[1]?.title).toBe('The Course');
  });

  it('gives a flat form a single page', () => {
    const wizard = buildWizard(ir(FLAT_SCHEMA), {});

    expect(wizard.pages).toHaveLength(1);
  });

  it('reports the current page', () => {
    const wizard = buildWizard(ir(WIZARD_SCHEMA), {}, 1);

    expect(wizard.current).toBe(1);
  });
});

describe('validation in a wizard', () => {
  it('reports the issue against the field on the page it belongs to', () => {
    const result = renderFormWithValidation({
      schema: WIZARD_SCHEMA,
      template: WIZARD_PAGE_TEMPLATE.source,
      data: {},
    });

    // The issue is keyed by the field's key, so the runtime can tell
    // which page it belongs to.
    expect(result.valid).toBe(false);
    // The validation covers the WHOLE form, not just the page being
    // shown - a field on a later page is just as invalid as one on this
    // one. The RUNTIME decides which page's issues to display.
    expect(result.validationIssues.map((issue) => issue.key)).toEqual(
      expect.arrayContaining(['firstName', 'courseCode']),
    );

    // But the RENDERED page carries only its own page's errors, so a
    // user on page 1 is not told about a field they cannot even see.
    const html = renderFormWithValidation({
      schema: WIZARD_SCHEMA,
      template: WIZARD_PAGE_TEMPLATE.source,
      data: {},
    }).html;
    expect(html).toContain('First Name is required.');
    expect(html).not.toContain('Course Code is required.');
  });
});
