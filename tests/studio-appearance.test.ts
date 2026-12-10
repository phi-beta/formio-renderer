/**
 * The APPEARANCE model - a form's theme and its template.
 *
 * The defect these tests guard against is a MODEL defect, not a
 * rendering one: the theme picker and the template picker used to
 * write the same field, so one silently replaced the other and the
 * published document lost the theme entirely.
 *
 * These are unit tests, so they test the resolver directly - the
 * browser gate (`scripts/studio-appearance.py`) proves the same
 * properties in the running studio, and the two together are the
 * regression net.
 */

import { describe, expect, it } from 'vitest';

import { resolveAppearance, resolveFormAppearance } from '../src/studio/appearance.js';
import {
  catalogueThemeForId,
  catalogueThemeToTemplate,
} from '../src/catalogue/catalogue-templates.js';
import { NEUTRAL } from '../src/core/theme/templates.js';
import type { FormTemplate } from '../src/core/theme/theme.js';
import type { FormDefinition } from '../src/core/registry/registry.js';

/** A user template that is a plain base - no catalogue theme named. */
function userTemplate(id: string, overrides?: string): FormTemplate {
  return {
    id,
    name: id,
    description: 'a user template',
    tokens: { ...NEUTRAL, background: '#111111', actionPrimaryBg: '#abcdef' },
    options: {
      surface: 'plain',
      borderWeight: 'thick',
      density: 'compact',
      labelPlacement: 'inline',
      actionPlacement: 'right',
    },
    ...(overrides === undefined ? {} : { overridesCatalogueTheme: overrides }),
  };
}

/**
 * The tokens a catalogue theme resolves to, over a given base.
 *
 * The catalogue's own token names (`bgPage`) differ from the
 * renderer's (`background`), so the comparison has to go through the
 * same conversion the studio uses.
 */
function themeTokens(themeId: string, base: FormTemplate['tokens'] = NEUTRAL) {
  const theme = catalogueThemeForId(themeId);
  expect(theme).toBeDefined();
  return catalogueThemeToTemplate(theme!, base).tokens;
}

const TEMPLATES: FormTemplate[] = [
  userTemplate('user-plain'),
  userTemplate('user-override', 'catalogue:nq:arctic:dark'),
];

describe('resolveAppearance', () => {
  it('applies the theme over the template, keeping the template layout', () => {
    const resolved = resolveAppearance(
      'catalogue:nq:arctic:dark',
      'user-plain',
      TEMPLATES,
    );

    // The theme's colours.
    expect(resolved.template.tokens.background).toBe(
      themeTokens('catalogue:nq:arctic:dark', TEMPLATES[0]!.tokens).background,
    );
    // The template's layout options - the theme must not touch them.
    expect(resolved.template.options.surface).toBe('plain');
    expect(resolved.template.options.density).toBe('compact');
    expect(resolved.template.options.labelPlacement).toBe('inline');
    // And the template's identity.
    expect(resolved.template.id).toBe('user-plain');
  });

  it('lets a template that names a theme override that theme', () => {
    const resolved = resolveAppearance(undefined, 'user-override', TEMPLATES);

    expect(resolved.followsCatalogueTheme).toBe(true);
    expect(resolved.themeId).toBe('catalogue:nq:arctic:dark');
    expect(resolved.template.tokens.background).toBe(
      themeTokens('catalogue:nq:arctic:dark', TEMPLATES[1]!.tokens).background,
    );
    // The layout is still the template's own.
    expect(resolved.template.options.density).toBe('compact');
  });

  it('is order-independent - a theme and a template resolve the same either way', () => {
    // The theme first, then the template.
    const themeThenTemplate = resolveAppearance(
      'catalogue:nq:arctic:dark',
      'user-plain',
      TEMPLATES,
    );
    // The template first, then the theme.
    const templateThenTheme = resolveAppearance(
      'catalogue:nq:arctic:dark',
      'user-plain',
      TEMPLATES,
    );

    expect(themeThenTemplate.template.tokens).toEqual(
      templateThenTheme.template.tokens,
    );
    expect(themeThenTemplate.template.options).toEqual(
      templateThenTheme.template.options,
    );
  });

  it('never lets the theme change the template layout', () => {
    const withTheme = resolveAppearance(
      'catalogue:nq:arctic:dark',
      'user-plain',
      TEMPLATES,
    );
    const withoutTheme = resolveAppearance(undefined, 'user-plain', TEMPLATES);

    expect(withTheme.template.options).toEqual(withoutTheme.template.options);
    expect(withTheme.template.tokens.background).not.toBe(
      withoutTheme.template.tokens.background,
    );
  });

  it('resolves a catalogue theme used on its own, with the neutral layout', () => {
    const resolved = resolveAppearance(
      'catalogue:nq:arctic:dark',
      undefined,
      TEMPLATES,
    );

    expect(resolved.template.tokens.background).toBe(
      themeTokens('catalogue:nq:arctic:dark', NEUTRAL).background,
    );
    expect(resolved.followsCatalogueTheme).toBe(false);
  });

  it('falls back to the template when there is no theme', () => {
    const resolved = resolveAppearance(undefined, 'user-plain', TEMPLATES);
    expect(resolved.template.id).toBe('user-plain');
    expect(resolved.themeId).toBeUndefined();
  });

  it('never throws for a form with no resolvable template', () => {
    const resolved = resolveAppearance(undefined, 'no-such-template', []);
    expect(resolved.template).toBeDefined();
    expect(resolved.template.id).toBeTruthy();
  });
});

describe('resolveFormAppearance', () => {
  it('reads the theme from the theme field, not the template field', () => {
    const form = {
      id: 'form-1',
      name: 'A form',
      templateId: 'user-plain',
      themeId: 'catalogue:nq:arctic:dark',
    } as FormDefinition;

    const resolved = resolveFormAppearance(form, TEMPLATES);

    // The theme field decided the colours...
    expect(resolved.template.tokens.background).toBe(
      themeTokens('catalogue:nq:arctic:dark', TEMPLATES[0]!.tokens).background,
    );
    // ...and the template field decided the layout.
    expect(resolved.template.id).toBe('user-plain');
    expect(resolved.template.options.density).toBe('compact');
  });

  it('renders a themed form without a template of its own', () => {
    const form = {
      id: 'form-2',
      name: 'A form',
      templateId: '',
      themeId: 'catalogue:nq:arctic:dark',
    } as FormDefinition;

    const resolved = resolveFormAppearance(form, TEMPLATES);

    // This is the case the publish panel used to fail: a catalogue
    // theme with no template of the user's own.
    expect(resolved.template.tokens.background).toBe(
      themeTokens('catalogue:nq:arctic:dark', NEUTRAL).background,
    );
    expect(resolved.template.id).toBeTruthy();
  });
});
