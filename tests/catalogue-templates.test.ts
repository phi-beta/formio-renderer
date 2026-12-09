/**
 * A catalogue theme must behave like any other template.
 *
 * The catalogue holds 306 theme-modes. They become usable through
 * `FormTemplate`s, which means the existing registry, the existing
 * picker and the existing renderer work with them unchanged. These
 * tests hold that bridge in place.
 */

import { describe, expect, it } from 'vitest';

import {
  CATALOGUE_TEMPLATE_OPTIONS,
  catalogueTemplateId,
  catalogueTemplates,
  catalogueTemplatesFor,
  catalogueThemeForId,
  catalogueThemeToTemplate,
  isCatalogueTemplateId,
} from '../src/catalogue/index.js';
import { NEUTRAL } from '../src/core/theme/templates.js';

describe('catalogue templates', () => {
  it('builds one template per catalogue theme', () => {
    const templates = catalogueTemplates(NEUTRAL);
    expect(templates.length).toBe(306);
  });

  it('builds 51 templates for one brand and mode', () => {
    const templates = catalogueTemplatesFor('nq', 'light', NEUTRAL);
    expect(templates.length).toBe(51);
  });

  it('gives every template a unique id', () => {
    const ids = catalogueTemplates(NEUTRAL).map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('names a template so its brand, theme and mode are distinguishable', () => {
    const template = catalogueTemplatesFor('nq', 'dark', NEUTRAL)[0];
    expect(template).toBeDefined();
    // The same theme in two modes is two different templates, so the
    // mode has to be visible in the name.
    expect(template?.name).toContain('Dark');
  });

  it('gives a template the catalogue\'s colours', () => {
    // The expected values are read from the catalogue rather than
    // written out, so a catalogue change does not turn this into a
    // stale assertion - it turns it into a different, still-true
    // statement about the mapping.
    const theme = catalogueThemeForId('catalogue:nq:steel-blue:light');
    expect(theme).toBeDefined();
    const template = catalogueTemplatesFor('nq', 'light', NEUTRAL).find(
      (t) => t.id === 'catalogue:nq:steel-blue:light',
    );
    expect(template).toBeDefined();
    expect(template?.tokens.actionPrimaryBg).toBe(theme!.tokens['accentPrimary']);
    expect(template?.tokens.background).toBe(theme!.tokens['bgPage']);
    expect(template?.tokens.textPrimary).toBe(theme!.tokens['textPrimary']);
  });

  it('leaves the layout tokens to the base theme', () => {
    const template = catalogueTemplatesFor('nq', 'light', NEUTRAL)[0];
    expect(template?.tokens.fontHeading).toBe(NEUTRAL.fontHeading);
    expect(template?.tokens.radiusMd).toBe(NEUTRAL.radiusMd);
    expect(template?.tokens.space2).toBe(NEUTRAL.space2);
    expect(template?.tokens.targetTouchMin).toBe(NEUTRAL.targetTouchMin);
  });

  it('gives every template the same layout options', () => {
    const template = catalogueTemplatesFor('nq', 'light', NEUTRAL)[0];
    expect(template?.options).toEqual(CATALOGUE_TEMPLATE_OPTIONS);
  });

  it('carries the mode in the template id', () => {
    const light = catalogueTemplatesFor('nq', 'light', NEUTRAL)[0];
    const dark = catalogueTemplatesFor('nq', 'dark', NEUTRAL)[0];
    expect(light?.id).not.toBe(dark?.id);
    expect(light?.id).toContain('light');
    expect(dark?.id).toContain('dark');
  });

  it('recognises its own template ids', () => {
    expect(isCatalogueTemplateId('catalogue:nq:steel-blue:light')).toBe(true);
    expect(isCatalogueTemplateId('noetroniq-light')).toBe(false);
    expect(isCatalogueTemplateId(undefined)).toBe(false);
  });

  it('finds the theme a template id names', () => {
    const theme = catalogueThemeForId('catalogue:nq:steel-blue:light');
    expect(theme?.name).toBe('Steel Blue');
    expect(theme?.brand).toBe('nq');
    expect(catalogueThemeForId('noetroniq-light')).toBeUndefined();
  });

  it('round-trips a template id through the theme', () => {
    const template = catalogueTemplatesFor('tbs', 'high-contrast', NEUTRAL)[0];
    expect(template).toBeDefined();
    const theme = catalogueThemeForId(template!.id);
    expect(theme).toBeDefined();
    expect(catalogueTemplateId(theme!)).toBe(template!.id);
  });

  it('builds the same template id as the theme does', () => {
    const theme = catalogueThemeForId('catalogue:nq:steel-blue:light');
    expect(catalogueTemplateId(theme!)).toBe('catalogue:nq:steel-blue:light');
  });

  it('builds a template from a theme directly', () => {
    const theme = catalogueThemeForId('catalogue:tbs:crown-gold:light');
    expect(theme).toBeDefined();
    const template = catalogueThemeToTemplate(theme!, NEUTRAL);
    expect(template.id).toBe('catalogue:tbs:crown-gold:light');
    expect(template.tokens.actionPrimaryBg).toBe(theme!.tokens['accentPrimary']);
  });
});
