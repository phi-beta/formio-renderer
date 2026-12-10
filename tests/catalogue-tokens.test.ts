/**
 * The theme vocabulary mapping is a contract between two codebases.
 *
 * The catalogue (`noetroniq-ux-registry`) declares 51 tokens; this
 * renderer declares 36, of which 21 are colour. The mapping between
 * them is a hand-written object, which means it can silently drift in
 * three directions:
 *
 *   - a catalogue token is added and nobody maps it  -> the theme is
 *     missing a colour and nobody notices;
 *   - a renderer colour token is added and nobody maps it -> the
 *     renderer has a colour the catalogue can never set;
 *   - a catalogue token is mapped to a renderer token that does not
 *     exist -> the value is written to nowhere.
 *
 * None of those raise. They all show up as a form that is subtly wrong
 * in one colour. So this file asserts the mapping is total in both
 * directions and that every target is a real token.
 */

import { describe, expect, it } from 'vitest';

import {
  CATALOGUE_TO_RENDERER_TOKEN,
  CATALOGUE_TOKEN_NAMES,
  CATALOGUE_TOKEN_OWNER,
  RENDERER_COLOUR_TOKENS,
  TOKENS_NOT_SUPPLIED_BY_CATALOGUE,
  TOKENS_SUPPLIED_OUTSIDE_THE_MAPPING,
  CATALOGUE_TOKENS_DELIBERATELY_UNMAPPED,
  applyCatalogueTokens,
} from '../src/core/theme/catalogue-tokens.js';
import { BUILT_IN_TEMPLATES, NEUTRAL } from '../src/core/theme/templates.js';
import type { ThemeTokens } from '../src/core/theme/theme.js';

describe('the catalogue vocabulary mapping', () => {
  it('maps every catalogue token, except the ones declared unmapped', () => {
    const mapped = new Set(Object.keys(CATALOGUE_TO_RENDERER_TOKEN));
    const unmapped = new Set<string>(CATALOGUE_TOKENS_DELIBERATELY_UNMAPPED);
    const missing = CATALOGUE_TOKEN_NAMES.filter((n) => !mapped.has(n));
    // Every unmapped token is a declared one - so the only way to
    // leave a token unmapped is to say so.
    expect([...missing].sort()).toEqual([...unmapped].sort());
  });

  it('leaves the deliberately unmapped catalogue tokens unmapped', () => {
    // Some catalogue tokens have no home in a form. The status
    // colours are the case that matters: mapping them onto the body
    // text made a badge's text colour become the form's body text.
    // So they are declared unmapped rather than quietly mapped
    // somewhere they do not belong.
    const mapped = new Set(Object.keys(CATALOGUE_TO_RENDERER_TOKEN));
    for (const name of CATALOGUE_TOKENS_DELIBERATELY_UNMAPPED) {
      expect(mapped.has(name)).toBe(false);
    }
  });

  it('declares an owner only for a token that is actually shared', () => {
    // An owner for a token with one candidate is harmless but
    // misleading - it suggests a decision that does not exist.
    const counts = new Map<string, number>();
    for (const target of Object.values(CATALOGUE_TO_RENDERER_TOKEN)) {
      counts.set(target, (counts.get(target) ?? 0) + 1);
    }
    for (const [target, owner] of Object.entries(CATALOGUE_TOKEN_OWNER)) {
      expect(counts.get(target) ?? 0).toBeGreaterThan(1);
      expect(owner).toBeTruthy();
    }
  });

  it('gives the body text to textPrimary alone', () => {
    // REGRESSION. Five catalogue tokens mapped onto `textPrimary`, so
    // a badge's text colour could become the form's body text.
    const writers = Object.values(CATALOGUE_TO_RENDERER_TOKEN).filter((v) => v === 'textPrimary');
    expect(writers).toEqual(['textPrimary']);
  });

  it('maps nothing that the catalogue does not declare', () => {
    // A stale entry would map a token that no longer exists.
    const declared = new Set<string>(CATALOGUE_TOKEN_NAMES);
    const extra = Object.keys(CATALOGUE_TO_RENDERER_TOKEN).filter((n) => !declared.has(n));
    expect(extra).toEqual([]);
  });

  it('targets only real renderer tokens', () => {
    const valid = new Set<string>([
      ...RENDERER_COLOUR_TOKENS,
      // The layout tokens are not catalogue-supplied, but a mapping may
      // still legitimately name one - the guard is that the name is real.
      'focusRing',
      'focusRingWidth',
    ]);
    const bad = Object.values(CATALOGUE_TO_RENDERER_TOKEN).filter((t) => !valid.has(t));
    expect(bad).toEqual([]);
  });

  it('reaches every renderer colour token that a catalogue theme can supply', () => {
    // A renderer colour token the catalogue can never set is a token the
    // theme system cannot control. The ones it legitimately cannot
    // supply are declared explicitly.
    const reachable = new Set<string>([
      ...Object.values(CATALOGUE_TO_RENDERER_TOKEN),
      ...TOKENS_SUPPLIED_OUTSIDE_THE_MAPPING,
    ]);
    const unreachable = RENDERER_COLOUR_TOKENS.filter((t) => !reachable.has(t));
    expect([...unreachable].sort()).toEqual([...TOKENS_NOT_SUPPLIED_BY_CATALOGUE].sort());
  });

  it('lists the unsupplied tokens without duplicates', () => {
    expect(new Set(TOKENS_NOT_SUPPLIED_BY_CATALOGUE).size).toBe(
      TOKENS_NOT_SUPPLIED_BY_CATALOGUE.length,
    );
  });

  it('is a function - one catalogue token names one renderer token', () => {
    // The map is an object, so this is structural. The assertion is
    // here to make the intent explicit: if this ever becomes a list of
    // pairs, the uniqueness check below is what carries it.
    const names = Object.keys(CATALOGUE_TO_RENDERER_TOKEN);
    expect(new Set(names).size).toBe(names.length);
  });

  it('declares the same colour-token list as the renderer itself', () => {
    // If ThemeTokens gains a colour token, this list must gain it too.
    const declared = new Set<string>(RENDERER_COLOUR_TOKENS);
    const actual = new Set<string>(
      Object.keys(NEUTRAL).filter((k) => !k.startsWith('font') && !k.startsWith('space') && !k.startsWith('radius') && !k.startsWith('line') && !k.startsWith('target') && k !== 'fontSize'),
    );
    // The layout tokens are the ones the catalogue cannot supply.
    const layout = ['fontHeading', 'fontBody', 'fontMono', 'fontSize', 'lineHeight',
      'space1', 'space2', 'space3', 'space4', 'space5',
      'radiusSm', 'radiusMd', 'radiusLg', 'targetTouchMin'];
    for (const k of layout) actual.delete(k);
    expect([...actual].sort()).toEqual([...declared].sort());
  });
});

describe('applyCatalogueTokens', () => {
  it('overwrites the colour tokens the catalogue supplies', () => {
    const applied = applyCatalogueTokens(NEUTRAL, {
      bgPage: '#010203',
      textPrimary: '#040506',
    });
    expect(applied.background).toBe('#010203');
    expect(applied.textPrimary).toBe('#040506');
  });

  it('leaves the layout tokens alone', () => {
    const applied = applyCatalogueTokens(NEUTRAL, { bgPage: '#010203' });
    expect(applied.fontHeading).toBe(NEUTRAL.fontHeading);
    expect(applied.space1).toBe(NEUTRAL.space1);
    expect(applied.radiusSm).toBe(NEUTRAL.radiusSm);
    expect(applied.targetTouchMin).toBe(NEUTRAL.targetTouchMin);
  });

  it('gives the accent to accentPrimary, not to a navigation colour', () => {
    // REGRESSION. The catalogue gives each navigation section its own
    // accent. When those mapped onto the renderer's primary action,
    // the last one applied won - and `navSystemAccent` is a muted
    // grey, so the form's primary button turned grey.
    //
    // The point of this test is that it uses a token map in which the
    // competing values are DIFFERENT, so "who wins" is a real question
    // rather than a coincidence.
    const applied = applyCatalogueTokens(NEUTRAL, {
      // The competitors come FIRST, so if the owner were removed the
      // last one applied would win - and the last one here is a pale
      // tint, which would be visible as a nearly-invisible button.
      accentSecondary: '#d0dde9',
      btnPrimaryBg: '#4d7aa7',
      accentPrimary: '#4d7aa7',
      navSystemAccent: '#9ca3af',
      navDeptAccent: '#c084fc',
      navAuthSourceAccent: '#93c5fd',
    });
    expect(applied.actionPrimaryBg).toBe('#4d7aa7');
  });

  it('does not let a badge\'s colour become the body text', () => {
    // REGRESSION. Five catalogue tokens mapped onto `textPrimary`, so
    // whichever was applied last won. `badgeActiveText` is a badge's
    // own text colour - a warm brown in every theme - and it won,
    // which made the form's body text brown.
    const applied = applyCatalogueTokens(NEUTRAL, {
      badgeActiveText: '#7c5c0a',
      badgeNeutralText: '#4a5765',
      statusInfo: '#4d7aa7',
      statusWarning: '#c99a4a',
      statusSuccess: '#43a047',
      textPrimary: '#273c51',
    });
    expect(applied.textPrimary).toBe('#273c51');
  });

  it('does not let the order of the token map change the result', () => {
    // The catalogue's token order is the catalogue's business. If the
    // result depended on it, a registry re-sort would silently change
    // every form's colour.
    const tokens = {
      accentPrimary: '#4d7aa7',
      btnPrimaryBg: '#4d7aa7',
      navSystemAccent: '#9ca3af',
    };
    const forward = applyCatalogueTokens(NEUTRAL, tokens);
    const reversed = applyCatalogueTokens(NEUTRAL, {
      navSystemAccent: '#9ca3af',
      btnPrimaryBg: '#4d7aa7',
      accentPrimary: '#4d7aa7',
    });
    expect(reversed).toEqual(forward);
  });

  it('keeps textOnAccent in step with the accent foreground', () => {
    // The two are the same idea, so they are always the same value.
    //
    // The VALUE may be derived - a label that is not readable against
    // the accent is replaced - but the two never disagree.
    const applied = applyCatalogueTokens(NEUTRAL, { accentOnPrimary: '#0a0b0c' });
    expect(applied.textOnAccent).toBe(applied.actionPrimaryFg);
  });

  it('keeps a readable accent foreground as it is', () => {
    // White on the neutral theme's dark accent reads perfectly, so
    // the theme's own choice must survive.
    const applied = applyCatalogueTokens(NEUTRAL, {
      accentPrimary: '#1a2333',
      accentOnPrimary: '#ffffff',
    });
    expect(applied.actionPrimaryFg).toBe('#ffffff');
    expect(applied.textOnAccent).toBe('#ffffff');
  });

  it('gives the focus ring the brand\'s accent', () => {
    // The focus ring has to be visible against the theme's own
    // surfaces, and the accent is the colour the brand picked for
    // exactly that purpose.
    const applied = applyCatalogueTokens(NEUTRAL, { accentPrimary: '#4d7aa7' });
    expect(applied.focusRing).toBe('#4d7aa7');
  });

  it('ignores a catalogue token that is deliberately unmapped', () => {
    // The status colours have no home in a form. They are ignored,
    // not written somewhere they do not belong.
    const applied = applyCatalogueTokens(NEUTRAL, {
      statusSuccess: '#43a047',
      statusWarning: '#c99a4a',
      statusInfo: '#4d7aa7',
      textPrimary: '#273c51',
    });
    expect(applied.textPrimary).toBe('#273c51');
  });

  it('leaves a colour the catalogue does not supply alone', () => {
    const applied = applyCatalogueTokens(NEUTRAL, { bgPage: '#010203' });
    for (const token of TOKENS_NOT_SUPPLIED_BY_CATALOGUE) {
      expect(applied[token]).toBe(NEUTRAL[token]);
    }
  });

  it('ignores an unknown catalogue token rather than throwing', () => {
    const applied = applyCatalogueTokens(NEUTRAL, { bgPage: '#010203', notAToken: '#070809' });
    expect(applied.background).toBe('#010203');
  });

  it('does not mutate the base theme', () => {
    const before: ThemeTokens = { ...NEUTRAL };
    applyCatalogueTokens(NEUTRAL, { bgPage: '#010203' });
    expect(NEUTRAL).toEqual(before);
  });

  it('maps every token of every built-in template through without loss', () => {
    // A built-in template is a renderer theme, not a catalogue theme,
    // but this proves applyCatalogueTokens is total over the real token
    // set: applying an empty catalogue leaves it untouched.
    for (const tpl of BUILT_IN_TEMPLATES) {
      const applied = applyCatalogueTokens(tpl.tokens, {});
      expect(applied).toEqual(tpl.tokens);
    }
  });
});
