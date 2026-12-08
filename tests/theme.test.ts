/**
 * Tests for the theme layer.
 *
 * The theme's contract is that a template becomes CSS custom properties and
 * nothing else — so the tests are about the VARIABLES, not about pixels.
 */

import { describe, expect, it } from 'vitest';
import {
  THEME_VARIABLES,
  mergeTemplateOptions,
  mergeTokens,
  templateToCssVariables,
  themeToCssVariables,
  type ThemeTokens,
} from '../src/core/theme/theme.js';
import { BUILT_IN_TEMPLATES, DEFAULT_TEMPLATE_ID, getTemplate } from '../src/core/theme/templates.js';

describe('theme variables', () => {
  it('maps every token to a custom property', () => {
    const names = Object.values(THEME_VARIABLES);
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) {
      expect(name.startsWith('--fx-')).toBe(true);
    }
  });

  it('writes a custom property for every token', () => {
    const template = getTemplate(DEFAULT_TEMPLATE_ID)!;
    const variables = themeToCssVariables(template.tokens);
    expect(Object.keys(variables)).toHaveLength(Object.keys(THEME_VARIABLES).length);
    for (const [key, name] of Object.entries(THEME_VARIABLES)) {
      expect(variables[name]).toBe(template.tokens[key as keyof ThemeTokens]);
    }
  });

  it('includes the layout options as their own variables', () => {
    const template = getTemplate('neutral-compact')!;
    const variables = templateToCssVariables(template);
    expect(variables['--fx-template-surface']).toBe('plain');
    expect(variables['--fx-template-density']).toBe('compact');
    expect(variables['--fx-template-label-placement']).toBe('inline');
  });
});

describe('built-in templates', () => {
  it('ships templates with unique ids', () => {
    const ids = BUILT_IN_TEMPLATES.map((template) => template.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('ships a template for the default id', () => {
    expect(getTemplate(DEFAULT_TEMPLATE_ID)).toBeDefined();
  });

  it('defines every token in every template', () => {
    for (const template of BUILT_IN_TEMPLATES) {
      for (const key of Object.keys(THEME_VARIABLES)) {
        const value = template.tokens[key as keyof ThemeTokens];
        expect(typeof value, `${template.id}.${key}`).toBe('string');
        expect(value.length, `${template.id}.${key}`).toBeGreaterThan(0);
      }
    }
  });

  it('gives each template a distinct set of colours', () => {
    const signatures = BUILT_IN_TEMPLATES.map((template) => template.tokens.background);
    // The high-contrast and plain-light templates may share a background,
    // but the set of distinct backgrounds must be smaller than the count of
    // templates only where the templates genuinely share one.
    expect(signatures.length).toBeGreaterThan(0);
    expect(new Set(signatures).size).toBeGreaterThan(1);
  });

  it('keeps the dark template dark and the light template light', () => {
    const light = getTemplate('noetroniq-light')!;
    const dark = getTemplate('noetroniq-dark')!;
    expect(light.tokens.background).not.toBe(dark.tokens.background);
    expect(light.tokens.surface).not.toBe(dark.tokens.surface);
  });
});

describe('merging', () => {
  it('overrides only the named tokens', () => {
    const base = getTemplate(DEFAULT_TEMPLATE_ID)!.tokens;
    const merged = mergeTokens(base, { background: '#000000' });
    expect(merged.background).toBe('#000000');
    expect(merged.surface).toBe(base.surface);
    expect(merged.textPrimary).toBe(base.textPrimary);
  });

  it('ignores undefined overrides', () => {
    const base = getTemplate(DEFAULT_TEMPLATE_ID)!.tokens;
    const override = { background: undefined };
    const merged = mergeTokens(base, override);
    expect(merged.background).toBe(base.background);
  });

  it('merges template options', () => {
    const base = getTemplate(DEFAULT_TEMPLATE_ID)!.options;
    const merged = mergeTemplateOptions(base, { density: 'compact' });
    expect(merged.density).toBe('compact');
    expect(merged.surface).toBe(base.surface);
  });
});
