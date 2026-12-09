/**
 * A user template made from a catalogue theme OVERRIDES it.
 *
 * The distinction matters. A COPY of a catalogue theme freezes the
 * theme's colours at the moment of copying, and then drifts: the
 * catalogue changes, the copy does not, and the two disagree without
 * anybody noticing. An OVERRIDE names the theme, so the colours are
 * resolved from the catalogue each time the template is read.
 *
 * The layout is the user's either way - that is what they change.
 */

import { describe, expect, it } from 'vitest';

import {
  catalogueThemeForId,
  catalogueThemeToTemplate,
  catalogueTemplatesFor,
} from '../src/catalogue/catalogue-templates.js';
import { CATALOGUE_THEMES } from '../src/catalogue/index.js';
import { resolveStudioTemplate } from '../src/studio/resolveTemplate.js';
import {
  createTemplate,
  createTemplateRegistry,
  addTemplate,
  duplicateTemplate,
  toFormTemplate,
  toFormTemplates,
} from '../src/core/registry/templates.js';
import { NEUTRAL } from '../src/core/theme/templates.js';
import type { FormTemplate } from '../src/core/theme/theme.js';

const aTheme = CATALOGUE_THEMES.find((theme) => theme.brand === 'nq' && theme.mode === 'light');
const itsTemplateId = aTheme ? `catalogue:${aTheme.brand}:${aTheme.slug}:${aTheme.mode}` : '';

/** A template that overrides a catalogue theme, with the layout changed. */
function anOverride(): FormTemplate {
  return {
    id: 'my-template',
    name: 'My template',
    description: '',
    tokens: NEUTRAL,
    options: {
      surface: 'card',
      borderWeight: 'thick',
      density: 'compact',
      labelPlacement: 'inline',
      actionPlacement: 'full-width',
    },
    overridesCatalogueTheme: itsTemplateId,
  };
}

describe('a template that overrides a catalogue theme', () => {
  it('takes the catalogue theme\'s colours', () => {
    expect(aTheme).toBeDefined();

    const resolved = resolveStudioTemplate(
      { id: 'form', name: 'Form', schema: {}, templateId: 'my-template' } as never,
      [anOverride()],
    );

    const catalogue = catalogueThemeToTemplate(aTheme!, NEUTRAL);
    expect(resolved.tokens.background).toBe(catalogue.tokens.background);
    expect(resolved.tokens.actionPrimaryBg).toBe(catalogue.tokens.actionPrimaryBg);
  });

  it('keeps its own layout', () => {
    const resolved = resolveStudioTemplate(
      { id: 'form', name: 'Form', schema: {}, templateId: 'my-template' } as never,
      [anOverride()],
    );

    expect(resolved.options).toEqual(anOverride().options);
    expect(resolved.options.density).toBe('compact');
  });

  it('follows the catalogue rather than freezing a copy of it', () => {
    // The template's OWN tokens are a stale snapshot - deliberately
    // wrong. The resolved colours must come from the catalogue, not
    // from the template.
    const stale = { ...anOverride(), tokens: { ...NEUTRAL, background: '#ff0000' } };

    const resolved = resolveStudioTemplate(
      { id: 'form', name: 'Form', schema: {}, templateId: 'my-template' } as never,
      [stale],
    );

    const catalogue = catalogueThemeToTemplate(aTheme!, NEUTRAL);
    expect(resolved.tokens.background).not.toBe('#ff0000');
    expect(resolved.tokens.background).toBe(catalogue.tokens.background);
  });

  it('leaves a template with no override alone', () => {
    const plain: FormTemplate = {
      id: 'plain',
      name: 'Plain',
      description: '',
      tokens: NEUTRAL,
      options: anOverride().options,
    };

    const resolved = resolveStudioTemplate(
      { id: 'form', name: 'Form', schema: {}, templateId: 'plain' } as never,
      [plain],
    );

    expect(resolved.tokens.background).toBe(NEUTRAL.background);
  });

  it('falls back to the template when the catalogue theme is gone', () => {
    const orphan: FormTemplate = { ...anOverride(), overridesCatalogueTheme: 'catalogue:nq:gone:light' };

    const resolved = resolveStudioTemplate(
      { id: 'form', name: 'Form', schema: {}, templateId: 'orphan' } as never,
      [orphan],
    );

    // The template still renders - with its own tokens. A missing
    // catalogue theme must not make a form unrenderable.
    expect(resolved.tokens.background).toBe(NEUTRAL.background);
  });
});

describe('the override survives the registry', () => {
  it('is recorded when the template is created', () => {
    const template = createTemplate(
      {
        name: 'My template',
        tokens: NEUTRAL,
        options: anOverride().options,
        overridesCatalogueTheme: itsTemplateId,
      },
      [],
    );

    expect(template.overridesCatalogueTheme).toBe(itsTemplateId);
  });

  it('is absent when the template overrides nothing', () => {
    const template = createTemplate(
      { name: 'Plain', tokens: NEUTRAL, options: anOverride().options },
      [],
    );

    expect(template.overridesCatalogueTheme).toBeUndefined();
  });

  it('survives the conversion to a form template', () => {
    const template = createTemplate(
      {
        name: 'My template',
        tokens: NEUTRAL,
        options: anOverride().options,
        overridesCatalogueTheme: itsTemplateId,
      },
      [],
    );

    expect(toFormTemplate(template).overridesCatalogueTheme).toBe(itsTemplateId);
  });

  it('survives a duplication - the copy follows the same theme', () => {
    const registry = addTemplate(
      createTemplateRegistry('Templates'),
      createTemplate(
        {
          name: 'My template',
          tokens: NEUTRAL,
          options: anOverride().options,
          overridesCatalogueTheme: itsTemplateId,
        },
        [],
      ),
    );

    const result = duplicateTemplate(registry, 'my-template');
    expect(result?.template.overridesCatalogueTheme).toBe(itsTemplateId);
  });

  it('survives a round trip through the registry', () => {
    const registry = addTemplate(
      createTemplateRegistry('Templates'),
      createTemplate(
        {
          name: 'My template',
          tokens: NEUTRAL,
          options: anOverride().options,
          overridesCatalogueTheme: itsTemplateId,
        },
        [],
      ),
    );

    const templates = toFormTemplates(registry);
    expect(templates[0]?.overridesCatalogueTheme).toBe(itsTemplateId);
  });
});

describe('the catalogue themes are usable as bases', () => {
  it('each carries its own id as the theme it overrides', () => {
    const templates = catalogueTemplatesFor('nq', 'light', NEUTRAL);
    expect(templates.length).toBeGreaterThan(0);

    for (const template of templates) {
      expect(template.overridesCatalogueTheme).toBeUndefined();

      // The id IS the catalogue template id, so a base built from it
      // names the theme it came from.
      expect(catalogueThemeForId(template.id)).toBeDefined();
    }
  });
});
