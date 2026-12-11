/**
 * The published document and conditional fields.
 *
 * A published document has to stay a static, script-free artefact: it is
 * cached, it is served from a file, and it cannot run code to reveal a
 * field. So it publishes EVERY field, including the ones whose condition
 * is unmet, and marks the conditional ones so the service can drop the
 * answers that do not apply.
 *
 * The runtime behaves the other way round: it re-renders as the answers
 * change, so a field that does not apply is simply not there.
 *
 * These tests pin both halves, because getting them the wrong way round
 * makes a legitimate submission impossible.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseForm } from '../src/core/schema/parse.js';
import { publishDocument } from '../src/core/publish/publish.js';
import { renderForm } from '../src/core/template/render-form.js';
import { resolvePageTemplateForForm } from '../src/core/template/page-templates.js';
import { evaluateVisibility } from '../src/core/conditional/evaluate.js';

const WIZARD = JSON.parse(
  readFileSync('examples/citizenone-onboarding-wizard.form.json', 'utf8'),
);
const template = resolvePageTemplateForForm(undefined, true);
const published = publishDocument({ schema: WIZARD, template }).html;

/** The conditional fields in the CitizenOne wizard, and whether they are required. */
const CONDITIONAL_FIELDS = [
  'externalProviders',
  'identityIntegrationPlan',
  'identityStakeholders',
  'internetAccess',
  'networkConstraints',
  'adapterManagement',
  'adapterConnectivity',
  'adapterConstraints',
];

/** The wrapper for a field in the published document. */
function wrapperFor(html: string, key: string): string {
  const at = html.indexOf(`data-fx-key="${key}"`);
  if (at < 0) return '';
  const start = html.lastIndexOf('<div class="fx-field', at);
  const end = html.indexOf('</div>', at);
  return html.slice(start, end + 6);
}

describe('the published document and conditional fields', () => {
  it('publishes every conditional field, not just the ones that apply', () => {
    for (const key of CONDITIONAL_FIELDS) {
      expect(published, `${key} should be published`).toContain(`data-fx-key="${key}"`);
    }
  });

  it('marks each conditional field with the rule that decides it', () => {
    const marked = [...published.matchAll(/data-fx-conditional="([^"]*)"/g)];
    expect(marked.length).toBeGreaterThanOrEqual(CONDITIONAL_FIELDS.length);
    for (const match of marked) {
      const raw = match[1];
      expect(raw, 'a marker must carry a rule').toBeTruthy();
      const rule = JSON.parse((raw ?? '').replace(/&quot;/g, '"'));
      expect(rule).toBeTypeOf('object');
    }
  });

  it('does not ask the browser to enforce `required` on a conditional field', () => {
    // A person who does not qualify for a field must still be able to
    // submit. The browser has no way to know the condition is unmet, so
    // the document must not hand it a `required` attribute to enforce.
    const { ir } = parseForm(WIZARD);
    const data = { apiRequired: 'no', integrationApproach: 'none', loginModel: 'internal' };

    const hiddenButRequired: string[] = [];
    for (const node of ir.inputs) {
      if (!node.key || !node.conditional) continue;
      if (node.validation?.required !== true) continue;
      if (!evaluateVisibility(node, data).visible) hiddenButRequired.push(node.key);
    }

    // The scenario must actually exercise the case.
    expect(hiddenButRequired.length).toBeGreaterThan(0);

    for (const key of hiddenButRequired) {
      const wrapper = wrapperFor(published, key);
      expect(wrapper, `${key} should be published`).not.toBe('');
      expect(wrapper, `${key} should not carry required`).not.toMatch(/\srequired(\s|=|>|\/)/);
    }
  });

  it('still asks the browser to enforce `required` on an unconditional field', () => {
    // The rule above must be scoped to conditional fields only.
    for (const key of ['organization', 'loginModel', 'serviceAccess']) {
      const wrapper = wrapperFor(published, key);
      expect(wrapper, `${key} should be published`).not.toBe('');
      expect(wrapper, `${key} should carry required`).toMatch(/\srequired(\s|=|>|\/)/);
    }
  });

  it('still ANNOUNCES that a conditional field is required', () => {
    // Not asking the BROWSER to enforce `required` is not the same as
    // saying the field is optional. A person who DOES qualify for the
    // field still needs to be told it is required, so the accessibility
    // announcement stays in both paths.
    //
    // How a field announces requiredness depends on its control:
    //
    //   - a text control announces it with `aria-required`;
    //   - a group of choices (a radio or checkbox group) announces it
    //     with the visible marker on its LEGEND. The group itself may
    //     NOT carry `aria-required`: a `fieldset` has the implicit role
    //     `group`, and `aria-required` is not an attribute a group may
    //     carry - putting it there is a critical axe-core violation.
    const { ir } = parseForm(WIZARD);
    const data = { apiRequired: 'no', integrationApproach: 'none', loginModel: 'internal' };

    const hiddenButRequired: string[] = [];
    for (const node of ir.inputs) {
      if (!node.key || !node.conditional) continue;
      if (node.validation?.required !== true) continue;
      if (!evaluateVisibility(node, data).visible) hiddenButRequired.push(node.key);
    }
    expect(hiddenButRequired.length).toBeGreaterThan(0);

    for (const key of hiddenButRequired) {
      const wrapper = wrapperFor(published, key);
      const isGroup = /data-fx-type="(radio|selectboxes)"/.test(wrapper);
      if (isGroup) {
        expect(wrapper, `${key} should mark its legend as required`).toContain('fx-required');
      } else {
        expect(wrapper, `${key} should announce required`).toContain('aria-required="true"');
      }
    }
  });
});

describe('the runtime and conditional fields', () => {
  it('omits a conditional field whose condition is unmet', () => {
    const html = renderForm({ schema: WIZARD, template, data: { apiRequired: 'no' }, page: 4 }).html;
    expect(html).not.toContain('data-fx-key="internetAccess"');
  });

  it('keeps a conditional field whose condition is met, and keeps it required', () => {
    const html = renderForm({ schema: WIZARD, template, data: { apiRequired: 'yes' }, page: 4 }).html;
    expect(html).toContain('data-fx-key="internetAccess"');
    const wrapper = wrapperFor(html, 'internetAccess');
    expect(wrapper).toMatch(/\srequired(\s|=|>|\/)/);
  });

  it('never marks a field with the conditional marker', () => {
    // The marker belongs to the published document. In the runtime the
    // condition is live, so a marker would be misleading.
    const html = renderForm({ schema: WIZARD, template, data: { apiRequired: 'yes' }, page: 4 }).html;
    expect(html).not.toContain('data-fx-conditional');
  });
});
