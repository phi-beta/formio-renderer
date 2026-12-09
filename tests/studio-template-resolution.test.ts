/**
 * Choosing a catalogue theme must change what the form renders as.
 *
 * The catalogue themes are library built-ins, not records in the
 * studio's template registry - a person cannot delete them, and they
 * do not need seeding. So they are resolved from the catalogue
 * itself, and the resolution has to happen where the catalogue is
 * visible: the studio, not `core`.
 */

import { describe, expect, it } from 'vitest';

import { resolveStudioTemplate } from '../src/studio/resolveTemplate.js';
import { catalogueThemeForId } from '../src/catalogue/catalogue-templates.js';
import { BUILT_IN_TEMPLATES, DEFAULT_TEMPLATE_ID } from '../src/core/theme/templates.js';
import type { FormDefinition } from '../src/core/registry/registry.js';

function formWith(templateId: string): FormDefinition {
  return {
    id: 'f1',
    name: 'A form',
    schema: { title: 'A form', components: [] },
    templateId,
  } as unknown as FormDefinition;
}

describe('the studio resolves a template', () => {
  it('resolves a catalogue theme to that theme\'s own colours', () => {
    const theme = catalogueThemeForId('catalogue:nq:arctic:light');
    expect(theme).toBeDefined();

    const resolved = resolveStudioTemplate(
      formWith('catalogue:nq:arctic:light'),
      BUILT_IN_TEMPLATES,
    );

    expect(resolved.tokens.background).toBe(theme?.tokens.bgPage);
    expect(resolved.tokens.actionPrimaryBg).toBe(theme?.tokens.accentPrimary);
  });

  it('resolves a catalogue theme in dark mode to the DARK colours', () => {
    // REGRESSION. The light and dark modes of one theme have
    // different backgrounds, so a resolver that ignored the mode
    // would give the same answer for both.
    const light = resolveStudioTemplate(
      formWith('catalogue:nq:arctic:light'),
      BUILT_IN_TEMPLATES,
    );
    const dark = resolveStudioTemplate(
      formWith('catalogue:nq:arctic:dark'),
      BUILT_IN_TEMPLATES,
    );

    expect(light.tokens.background).not.toBe(dark.tokens.background);
  });

  it('still resolves a user template from the user list', () => {
    const resolved = resolveStudioTemplate(
      formWith(BUILT_IN_TEMPLATES[0]!.id),
      BUILT_IN_TEMPLATES,
    );
    expect(resolved.id).toBe(BUILT_IN_TEMPLATES[0]!.id);
  });

  it('falls back to the default when the template is unknown', () => {
    const resolved = resolveStudioTemplate(formWith('nope'), BUILT_IN_TEMPLATES);
    expect(resolved.id).toBe(DEFAULT_TEMPLATE_ID);
  });

  it('does not mistake a user template for a catalogue one', () => {
    // A user template whose id starts with "catalogue:" would be
    // shadowed by the catalogue lookup - and the catalogue would
    // return nothing, so the form would lose its template entirely.
    const shadowed = { ...BUILT_IN_TEMPLATES[0]!, id: 'catalogue:nq:arctic:light' };
    const resolved = resolveStudioTemplate(formWith(shadowed.id), [shadowed]);
    expect(resolved.tokens.background).toBe(shadowed.tokens.background);
  });
});
