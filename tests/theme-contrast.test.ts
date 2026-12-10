/**
 * CONTRAST - the derived on-accent colour.
 *
 * The shared catalogue at `E:\github\noetroniq-ux-registry` has 306
 * theme-modes, and **146 of them fail WCAG AA on their primary
 * button**: the commonest case is a shared cyan accent on a dark
 * surface with a white label, 1.81:1 where AA needs 4.5:1.
 *
 * The failure is upstream. The remediation here is LOCAL: the theme's
 * accent is the brand's colour and is never touched, but the LABEL
 * sitting on it is derived so that it is readable.
 *
 * These tests pin the maths (which is easy to get subtly wrong) and
 * the property that matters: **every catalogue theme ships a readable
 * primary button.**
 */

import { describe, expect, it } from 'vitest';
import {
  AA_NORMAL_TEXT,
  contrastRatio,
  parseHex,
  readableOn,
  relativeLuminance,
} from '../src/core/theme/contrast.js';
import { CATALOGUE_THEMES } from '../src/catalogue/index.js';
import { catalogueThemeToTemplate } from '../src/catalogue/catalogue-templates.js';
import { NEUTRAL } from '../src/core/theme/templates.js';

describe('the contrast maths', () => {
  it('computes the WCAG reference ratios', () => {
    // These are the canonical examples from WCAG 2.1.
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#ffffff', '#ffffff')).toBeCloseTo(1, 5);
    expect(contrastRatio('#777777', '#ffffff')).toBeCloseTo(4.48, 1);
  });

  it('is symmetric', () => {
    expect(contrastRatio('#0891b2', '#ffffff')).toBeCloseTo(
      contrastRatio('#ffffff', '#0891b2') ?? 0,
      10,
    );
  });

  it('returns null for a colour it cannot read', () => {
    // A ratio against an unparseable colour is not a number, and
    // treating it as one is how a check passes on a theme it never
    // looked at.
    expect(contrastRatio('rebeccapurple', '#ffffff')).toBeNull();
    expect(contrastRatio('rgb(1,2,3)', '#ffffff')).toBeNull();
    expect(contrastRatio('', '#ffffff')).toBeNull();
    expect(contrastRatio('#12345', '#ffffff')).toBeNull();
  });

  it('parses both hex forms', () => {
    expect(parseHex('#fff')).toEqual([255, 255, 255]);
    expect(parseHex('#0891b2')).toEqual([8, 145, 178]);
    expect(parseHex('#ABC')).toEqual([170, 187, 204]);
  });

  it('computes relative luminance in the right range', () => {
    expect(relativeLuminance('#000000')).toBeCloseTo(0, 10);
    expect(relativeLuminance('#ffffff')).toBeCloseTo(1, 10);
  });
});

describe('readableOn', () => {
  it('keeps the theme\'s own label when it is readable', () => {
    // White on a near-black accent reads perfectly; the theme's
    // choice must survive.
    expect(readableOn('#0b1220', '#ffffff')).toBe('#ffffff');
  });

  it('replaces a label that is not readable', () => {
    // White on this cyan is 3.68:1 - below AA. It must be replaced.
    const result = readableOn('#0891b2', '#ffffff');
    expect(result).not.toBe('#ffffff');
    expect(contrastRatio('#0891b2', result ?? '')).toBeGreaterThanOrEqual(AA_NORMAL_TEXT);
  });

  it('measures both ends of the range and takes the better one', () => {
    // This cyan is CLOSER to black than to white, which suggests a
    // dark label - but a dark label reaches 4.83:1 here while a light
    // one reaches only 3.68:1. The opposite of the obvious rule.
    expect(readableOn('#0891b2', '#ffffff')).toBe('#14181f');
  });

  it('walks the accent\'s own hue when neither end clears', () => {
    // A mid-tone accent where neither black nor white reaches AA:
    // 3.96:1 against the dark label and 4.49:1 against the light one.
    const accent = '#0070f8';
    const dark = contrastRatio(accent, '#14181f') ?? 0;
    const light = contrastRatio(accent, '#ffffff') ?? 0;
    expect(Math.max(dark, light)).toBeLessThan(AA_NORMAL_TEXT);

    const result = readableOn(accent, undefined);
    expect(result).not.toBeNull();
    expect(contrastRatio(accent, result ?? '')).toBeGreaterThanOrEqual(AA_NORMAL_TEXT);
  });

  it('returns null for a background it cannot read', () => {
    expect(readableOn('not-a-colour', '#ffffff')).toBeNull();
  });
});

describe('every catalogue theme ships a readable primary button', () => {
  it('all 306 themes clear WCAG AA on the primary action', () => {
    const failures: string[] = [];
    for (const theme of CATALOGUE_THEMES) {
      const template = catalogueThemeToTemplate(theme, NEUTRAL);
      const bg = template.tokens.actionPrimaryBg;
      const fg = template.tokens.actionPrimaryFg;
      const ratio = contrastRatio(bg, fg);
      if (ratio === null || ratio < AA_NORMAL_TEXT) {
        failures.push(`${theme.brand}/${theme.slug}/${theme.mode}: ${bg} on ${fg} = ${ratio}`);
      }
    }
    expect(failures).toEqual([]);
  });

  it('the accent itself is never changed', () => {
    // The accent is the brand's colour. Only the label on top of it is
    // derived - so the derived label must not have changed the
    // background.
    for (const theme of CATALOGUE_THEMES) {
      const template = catalogueThemeToTemplate(theme, NEUTRAL);
      expect(template.tokens.actionPrimaryBg.toLowerCase()).toBe(
        String(theme.tokens['accentPrimary']).toLowerCase(),
      );
    }
  });

  it('the label and the general on-accent text agree', () => {
    // `textOnAccent` is the general name for "text on the accent".
    // If the button's label was derived and this was not, a piece of
    // accented text elsewhere would keep the unreadable value.
    for (const theme of CATALOGUE_THEMES) {
      const template = catalogueThemeToTemplate(theme, NEUTRAL);
      expect(template.tokens.textOnAccent.toLowerCase()).toBe(
        template.tokens.actionPrimaryFg.toLowerCase(),
      );
    }
  });
});
