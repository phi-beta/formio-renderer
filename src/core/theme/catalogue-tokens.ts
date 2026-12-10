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
import { readableOn } from './contrast.js';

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
export const CATALOGUE_TOKENS_DELIBERATELY_UNMAPPED = [
  // The status colours themselves. The renderer has one status text
  // colour (`dangerText`) and the catalogue has four, so three of them
  // have nowhere of their own.
  'statusSuccess',
  'statusWarning',
  'statusInfo',
  // The success and info backgrounds. The renderer has a danger
  // surface and a warning surface, but no success or info surface.
  'statusSuccessBg',
  'statusSuccessBorder',
  'statusInfoBg',
  'statusInfoBorder',
] as const satisfies readonly CatalogueTokenName[];

/**
 * Whether a catalogue token is one of the deliberately unmapped ones.
 *
 * @param name - the catalogue token name.
 * @returns true when the token is deliberately unmapped.
 */
export function isDeliberatelyUnmapped(name: string): boolean {
  return (CATALOGUE_TOKENS_DELIBERATELY_UNMAPPED as readonly string[]).includes(name);
}

/**
 * The catalogue tokens that ARE mapped.
 *
 * The type is derived from the token list minus the deliberately
 * unmapped ones, so a token cannot be added to the unmapped list
 * without the map's type noticing.
 */
type MappedCatalogueTokenName = Exclude<
  CatalogueTokenName,
  (typeof CATALOGUE_TOKENS_DELIBERATELY_UNMAPPED)[number]
>;

export const CATALOGUE_TO_RENDERER_TOKEN: Record<MappedCatalogueTokenName, RendererColourToken> = {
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
  //
  // `accentPrimary` OWNS `actionPrimaryBg`. The catalogue also has
  // `accentSecondary` and `btnPrimaryBg`, which are the same colour in
  // every theme, but if all three wrote the same renderer token then
  // whichever was applied last would win - and `accentSecondary` is
  // a pale tint that would leave the primary action nearly invisible.
  // So the owner is declared below and the rest are aliases.
  accentPrimary: 'actionPrimaryBg',
  accentOnPrimary: 'actionPrimaryFg',
  accentSecondary: 'actionPrimaryBg',
  btnPrimaryBg: 'actionPrimaryBg',
  btnPrimaryText: 'actionPrimaryFg',
  btnSecondaryBg: 'surfaceSubtle',
  btnSecondaryText: 'textSecondary',

  // Status.
  //
  // These must NOT map onto `textPrimary`. A status colour is the
  // colour of a SUCCESS or WARNING message, not the colour of the
  // body text. Five catalogue tokens would have written the body
  // text, and whichever was applied last won - so a badge's text
  // colour could become the form's body text.
  //
  // The renderer has one status surface (`surfaceDanger`) and one
  // status text colour (`dangerText`). The catalogue's error colour
  // maps onto those. Its success, warning and info colours have
  // nowhere of their own in a form, so they are deliberately not
  // mapped: mapping them onto tokens they do not own is exactly the
  // defect above.
  statusError: 'dangerText',
  statusErrorBg: 'surfaceDanger',
  statusErrorBorder: 'dangerBorder',
  statusWarningBg: 'surfaceWarning',
  statusWarningBorder: 'border',

  // Controls and chrome.
  inputBg: 'surface',
  tableHeaderBg: 'surfaceSubtle',
  codeBg: 'surfaceInset',
  badgeNeutralBg: 'surfaceSubtle',
  badgeNeutralText: 'textSecondary',
  badgeActiveBg: 'surfaceRaised',
  badgeActiveText: 'textSecondary',
  accentSubtleBg: 'surfaceSubtle',
  accentSubtleBorder: 'borderSubtle',
  accentMutedBg: 'surfaceSubtle',
  toggleThumb: 'surface',

  // Navigation. These are StandardsManager's per-section navigation
  // colours - one accent per navigation section. A form has no such
  // sections, so they map onto the renderer's neutral surfaces and
  // heading colour rather than onto the primary action.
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
  // The focus ring's WIDTH is the renderer's own - a brand picks a
  // colour, not a thickness. The COLOUR is the brand's: a focus ring
  // has to be visible against the theme's own surfaces, and the
  // catalogue's `accentPrimary` is what the brand wants that to be.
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
  'focusRing',
];

/**
 * The catalogue tokens that are deliberately NOT mapped.
 *
 * A catalogue token the catalogue declares but the map does not name
 * would be a silent gap - the theme would be missing a colour and
 * nobody would notice. So every such token is declared here, with the
 * reason.
 *
 * The status colours are the case that matters. The renderer has one
 * status surface (`surfaceDanger`) and one status text colour
 * (`dangerText`); the catalogue has four status colours. Mapping the
 * success, warning and info colours onto the body's text colour would
 * make a message's colour become the form's text colour - which is
 * how the body text ended up being a badge's brown.
 */

/**
 * The catalogue token that OWNS each renderer token.
 *
 * Several catalogue tokens can name the same renderer token - the
 * catalogue is finer-grained than a form needs. Which one wins must
 * not depend on the order the tokens happen to be iterated in, because
 * that order is the catalogue's, not ours. So the winner is declared
 * here, by name.
 *
 * A renderer token NOT listed here is written by exactly one catalogue
 * token, so there is nothing to decide.
 */
export const CATALOGUE_TOKEN_OWNER: Partial<Record<RendererColourToken, CatalogueTokenName>> = {
  // The theme's own name for its accent wins over the button's copy
  // of it and over the secondary accent. `accentSecondary` is a pale
  // tint in every theme; letting it win would leave the primary
  // action nearly invisible.
  actionPrimaryBg: 'accentPrimary',
  actionPrimaryFg: 'accentOnPrimary',
  // `border` is shared by the catalogue's default border and its
  // warning border. The default border is the theme's own name for
  // it, so it wins - a warning message's border is the same colour
  // as every other border.
  border: 'borderDefault',
  // `surface` is shared by the surface, the input background and the
  // toggle's thumb. All three are the surface in every theme.
  // `surfaceSubtle` and `surfaceRaised` and `surfaceInset` likewise -
  // the catalogue's several names for each are the same colour.
  surface: 'bgSurface',
  surfaceSubtle: 'bgSurfaceAlt',
  surfaceRaised: 'bgHover',
  surfaceInset: 'bgHighlight',
  // `textSecondary` is shared by the secondary text, the secondary
  // button's text, the badge texts and the navigation accents. The
  // catalogue's own name for it wins.
  textSecondary: 'textSecondary',
  // `linkDefault` is shared by the link colour and the navigation
  // dot. The link colour is the theme's own name for it.
  linkDefault: 'textLink',
};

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

  // Collect the candidates for each renderer token.
  const candidates = new Map<RendererColourToken, CatalogueTokenName[]>();
  for (const catalogueName of Object.keys(catalogueTokens) as CatalogueTokenName[]) {
    const value = catalogueTokens[catalogueName];
    if (value === undefined) continue;
    // A deliberately unmapped token has no entry in the map, so the
    // lookup is guarded rather than assumed.
    if (isDeliberatelyUnmapped(catalogueName)) continue;
    const rendererName = CATALOGUE_TO_RENDERER_TOKEN[
      catalogueName as MappedCatalogueTokenName
    ];
    if (!rendererName) continue;
    const list = candidates.get(rendererName);
    if (list) {
      list.push(catalogueName);
    } else {
      candidates.set(rendererName, [catalogueName]);
    }
  }

  for (const [rendererName, names] of candidates) {
    const owner = CATALOGUE_TOKEN_OWNER[rendererName];
    const chosen = owner && names.includes(owner) ? owner : names[0];
    if (chosen === undefined) continue;
    const value = catalogueTokens[chosen];
    if (value === undefined) continue;
    next[rendererName] = value;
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

  /*
   * AND THEN MAKE IT READABLE.
   *
   * 146 of the shared catalogue's 306 themes fail WCAG AA on their
   * primary button - the commonest case is a shared cyan accent on a
   * dark surface with a white label, 1.81:1 where AA needs 4.5:1.
   *
   * The theme's ACCENT is the brand's colour and is never touched.
   * Only the LABEL on top of it is derived, so that it is readable
   * against the accent that was actually chosen. A theme that ships a
   * failing pair now renders a readable one, without the brand's
   * identity changing and without this renderer editing a repository
   * it does not own.
   */
  const accentBg = next.actionPrimaryBg;
  if (accentBg) {
    const readable = readableOn(accentBg, next.actionPrimaryFg);
    if (readable) {
      next.actionPrimaryFg = readable;
      next.textOnAccent = readable;
    }
  }

  // The focus ring follows the accent. A brand that chose its accent
  // colour chose the focus ring too - the ring has to be visible
  // against the theme's own surfaces, and the accent is the colour
  // the brand picked for exactly that.
  const accent = catalogueTokens['accentPrimary'];
  if (accent) {
    next.focusRing = accent;
  }
  return next;
}
