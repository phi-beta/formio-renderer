/**
 * The vocabulary bridge between the workspace theme catalogue and this
 * renderer's token names.
 *
 * `E:\GitHub\noetroniq-ux-registry` is the workspace's theme catalogue:
 * two brands (NOETRONIQ, Treasury Board Secretariat), 51 themes each, in
 * three modes (light, dark, high-contrast). Its themes carry a 51-token
 * map whose names are the ones StandardsManager uses.
 *
 * This renderer's `ThemeTokens` carries 36 tokens - 21 colour and 15
 * layout - and shares only FOUR names with the catalogue: `textPrimary`,
 * `textSecondary`, `textMuted` and `borderStrong`.
 *
 * The two sets are therefore SEMANTICALLY PARALLEL but differently
 * named (`bgPage` here, `background` there). Importing a catalogue
 * theme needs an explicit mapping, not a rename. That mapping lives
 * here, and nowhere else, so there is exactly one place to look when a
 * token is added on either side.
 *
 * The renderer's 15 LAYOUT tokens - fonts, spacing, radii, the touch
 * target - are deliberately NOT in this map. A brand does not have an
 * opinion about a form's typography or its spacing; those are the
 * form's concern, and they keep their current values.
 */

import type { ThemeTokens } from './theme.js';

/**
 * The catalogue's token names, in the order the catalogue declares them.
 *
 * Declared as a literal tuple rather than derived, so that adding a token
 * to the catalogue is a deliberate act here rather than a silent
 * addition to the map.
 */
export const CATALOGUE_TOKEN_NAMES = [
  'bgPage',
  'bgSurface',
  'bgSurfaceAlt',
  'bgHover',
  'bgHighlight',
  'borderDefault',
  'borderStrong',
  'textPrimary',
  'textSecondary',
  'textMuted',
  'textLink',
  'accentPrimary',
  'accentOnPrimary',
  'accentSecondary',
  'btnPrimaryBg',
  'btnPrimaryText',
  'btnSecondaryBg',
  'btnSecondaryText',
  'statusSuccess',
  'statusWarning',
  'statusError',
  'statusInfo',
  'navDotColor',
  'navLabelColor',
  'tableHeaderBg',
  'inputBg',
  'codeBg',
  'badgeNeutralBg',
  'badgeNeutralText',
  'toggleThumb',
  'badgeActiveBg',
  'badgeActiveText',
  'accentSubtleBg',
  'accentSubtleBorder',
  'accentMutedBg',
  'statusSuccessBg',
  'statusSuccessBorder',
  'statusWarningBg',
  'statusWarningBorder',
  'statusErrorBg',
  'statusErrorBorder',
  'statusInfoBg',
  'statusInfoBorder',
  'navAuthSourcePanelBg',
  'navAuthSourceAccent',
  'navDeptPanelBg',
  'navDeptAccent',
  'navSystemPanelBg',
  'navSystemAccent',
  'bgElevation1',
  'bgElevation2',
] as const;

/** A token name as the catalogue spells it. */
export type CatalogueTokenName = (typeof CATALOGUE_TOKEN_NAMES)[number];

/**
 * The renderer's colour tokens - the ones a catalogue theme can supply.
 *
 * The 15 layout tokens are excluded, and this list is the set the
 * mapping is required to cover. A test asserts the two lists agree, so
 * adding a colour token to `ThemeTokens` without mapping it is an
 * error rather than a silent gap.
 */
export const RENDERER_COLOUR_TOKENS = [
  'background',
  'surface',
  'surfaceSubtle',
  'surfaceRaised',
  'surfaceInset',
  'surfaceDanger',
  'surfaceWarning',
  'textPrimary',
  'textSecondary',
  'textMuted',
  'textHeading',
  'textOnAccent',
  'dangerText',
  'linkDefault',
  'border',
  'borderSubtle',
  'borderStrong',
  'actionPrimaryBg',
  'actionPrimaryFg',
  'focusRing',
  'focusRingWidth',
  'dangerBorder',
] as const;

/** A colour token on the renderer side. */
export type RendererColourToken = (typeof RENDERER_COLOUR_TOKENS)[number];

/**
 * Maps every catalogue token onto the renderer token it supplies.
 *
 * Total in both directions, and a function: one catalogue token names
 * exactly one renderer token. Several catalogue tokens may share a
 * renderer token - `bgPage` and `bgSurfaceAlt` are both "the page
 * background" - because the catalogue is finer-grained than the form
 * needs. What must never happen is one catalogue token naming two
 * different renderer tokens, which is why this is a plain object and
 * not a list.
 */
export const CATALOGUE_TO_RENDERER_TOKEN: Record<CatalogueTokenName, RendererColourToken> = {
  // Surfaces.
  bgPage: 'background',
  bgSurface: 'surface',
  bgSurfaceAlt: 'surfaceSubtle',
  bgHover: 'surfaceRaised',
  bgHighlight: 'surfaceInset',
  bgElevation1: 'surfaceRaised',
  bgElevation2: 'surfaceInset',

  // Borders.
  borderDefault: 'border',
  borderStrong: 'borderStrong',

  // Text.
  textPrimary: 'textPrimary',
  textSecondary: 'textSecondary',
  textMuted: 'textMuted',
  textLink: 'linkDefault',

  // The accent - what the primary action and the focus ring use.
  accentPrimary: 'actionPrimaryBg',
  accentOnPrimary: 'actionPrimaryFg',
  accentSecondary: 'actionPrimaryBg',
  btnPrimaryBg: 'actionPrimaryBg',
  btnPrimaryText: 'actionPrimaryFg',
  btnSecondaryBg: 'surfaceSubtle',
  btnSecondaryText: 'textSecondary',

  // Status.
  statusSuccess: 'textPrimary',
  statusWarning: 'textPrimary',
  statusError: 'dangerText',
  statusInfo: 'textPrimary',
  statusSuccessBg: 'surface',
  statusSuccessBorder: 'border',
  statusWarningBg: 'surfaceWarning',
  statusWarningBorder: 'border',
  statusErrorBg: 'surfaceDanger',
  statusErrorBorder: 'dangerBorder',
  statusInfoBg: 'surface',
  statusInfoBorder: 'border',

  // Controls and chrome.
  inputBg: 'surface',
  tableHeaderBg: 'surfaceSubtle',
  codeBg: 'surfaceInset',
  badgeNeutralBg: 'surfaceSubtle',
  badgeNeutralText: 'textSecondary',
  badgeActiveBg: 'surfaceRaised',
  badgeActiveText: 'textPrimary',
  accentSubtleBg: 'surfaceSubtle',
  accentSubtleBorder: 'borderSubtle',
  accentMutedBg: 'surfaceSubtle',
  toggleThumb: 'surface',

  // Navigation. These are StandardsManager's per-section navigation
  // colours - one accent per navigation section. A form has no such
  // sections, so they map onto the renderer's neutral surfaces and
  // heading colour rather than onto the primary action.
  //
  // They deliberately do NOT map onto `actionPrimaryBg`. The catalogue
  // gives each navigation section its own accent, so if they did, the
  // LAST one applied would win and the form's primary action would
  // take the colour of whichever navigation section happened to sort
  // last - a muted grey, in the case of `navSystemAccent`.
  navDotColor: 'linkDefault',
  navLabelColor: 'textHeading',
  navAuthSourcePanelBg: 'surfaceSubtle',
  navAuthSourceAccent: 'textSecondary',
  navDeptPanelBg: 'surfaceSubtle',
  navDeptAccent: 'textSecondary',
  navSystemPanelBg: 'surfaceSubtle',
  navSystemAccent: 'textSecondary',
};

/**
 * The renderer's tokens a catalogue theme does NOT supply.
 *
 * These keep their existing values when a catalogue theme is applied.
 * They are the form's own concerns, not the brand's.
 */
export const TOKENS_NOT_SUPPLIED_BY_CATALOGUE: readonly RendererColourToken[] = [
  // The focus ring is the renderer's own - it must be visible against
  // every surface, so it is not the brand's to choose.
  'focusRing',
  'focusRingWidth',
];

/**
 * Renderer tokens the catalogue supplies, but not through the mapping.
 *
 * `accentOnPrimary` is the colour of text sitting on the accent. The
 * mapping sends it to `actionPrimaryFg` - the primary button's
 * foreground - and `applyCatalogueTokens` copies it to `textOnAccent`
 * as well, so a piece of accented text elsewhere in the form follows
 * the same value. Declaring it here keeps the mapping's coverage
 * assertion honest: `textOnAccent` is reachable, just not through the
 * map.
 */
export const TOKENS_SUPPLIED_OUTSIDE_THE_MAPPING: readonly RendererColourToken[] = [
  'textOnAccent',
];

/**
 * Applies a catalogue theme's tokens to a renderer theme.
 *
 * The catalogue's tokens that map onto a renderer token win; the
 * renderer's own layout tokens, and any colour token the catalogue does
 * not supply, are carried over unchanged.
 *
 * @param base - the renderer theme to start from.
 * @param catalogueTokens - a catalogue theme's token map.
 * @returns a new renderer theme.
 */
export function applyCatalogueTokens(
  base: ThemeTokens,
  catalogueTokens: Record<string, string>,
): ThemeTokens {
  const next: ThemeTokens = { ...base };

  // Several catalogue tokens can name the same renderer token - the
  // accent, the primary button and the button's foreground all
  // describe the same colour in most themes. Which one WINS must not
  // depend on the order the tokens happen to be iterated in, because
  // that order is the catalogue's, not ours.
  //
  // So the tokens are applied in a fixed priority. The list is in
  // ASCENDING priority: the LAST entry is applied last and therefore
  // wins. `accentPrimary` is the theme's own name for its accent
  // colour, so it wins over the button's copy of it and over the
  // secondary accent.
  const PRIORITY: readonly CatalogueTokenName[] = [
    'btnSecondaryBg',
    'accentSecondary',
    'btnPrimaryBg',
    'accentPrimary',
  ];

  const catalogueNames = Object.keys(catalogueTokens);
  const isPrioritised = (n: string): boolean => PRIORITY.includes(n as CatalogueTokenName);
  const ordered = [
    ...catalogueNames.filter((n) => !isPrioritised(n)),
    ...PRIORITY.filter((n) => catalogueNames.includes(n)),
  ];

  for (const catalogueName of ordered) {
    const value = catalogueTokens[catalogueName];
    if (value === undefined) continue;
    const rendererName = (CATALOGUE_TO_RENDERER_TOKEN as Record<string, RendererColourToken>)[
      catalogueName
    ];
    if (rendererName) {
      next[rendererName] = value;
    }
  }
  // The catalogue's `accentOnPrimary` is the colour of text sitting on
  // the accent. The mapping sends it to `actionPrimaryFg` (the primary
  // button's foreground); `textOnAccent` is the general name for the same
  // idea and must follow it, or a piece of accented text elsewhere would
  // keep the old value.
  const accentOn = catalogueTokens['accentOnPrimary'];
  if (accentOn) {
    next.textOnAccent = accentOn;
  }
  return next;
}
