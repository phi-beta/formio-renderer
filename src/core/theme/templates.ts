/**
 * The built-in templates.
 *
 * These are derived from the workspace design system
 * (`noetroniq-design-system/02_tokens/noetroniq.design-tokens.v3_1.json`) —
 * the NOETRONIQ light, dark and high-contrast semantic modes, plus a neutral
 * one for consumers with no brand.
 *
 * The values are COPIED, not imported: the design-system package is not a
 * dependency of this library, and a published renderer should not drag in a
 * design system. The provenance is recorded in `TOKEN_PROVENANCE` so a
 * consumer can verify where a value came from, and a script can re-derive
 * these when the design system changes.
 */

import type { FormTemplate, ThemeTokens } from './theme.js';

/**
 * Where each token family came from.
 *
 * The design system is the source of truth; these files are a snapshot. If
 * the design system changes, these must be re-derived — the `verify-tokens`
 * script does that check.
 */
export const TOKEN_PROVENANCE = {
  colorSource: 'noetroniq-design-system/02_tokens/noetroniq.design-tokens.v3_1.json',
  fontSource: 'noetroniq-design-system/02_tokens/noetroniq.design-tokens.v3_1.json',
  semanticModes: ['light', 'dark', 'highContrast'],
  derivedOn: '2026-12-08',
} as const;

/** The shared non-colour tokens, common to every theme. */
const SHARED: Pick<
  ThemeTokens,
  | 'fontHeading'
  | 'fontBody'
  | 'fontMono'
  | 'fontSize'
  | 'lineHeight'
  | 'space1'
  | 'space2'
  | 'space3'
  | 'space4'
  | 'space5'
  | 'radiusSm'
  | 'radiusMd'
  | 'radiusLg'
  | 'targetTouchMin'
  | 'focusRingWidth'
> = {
  fontHeading: "'Montserrat', ui-sans-serif, system-ui, sans-serif",
  fontBody: "'Inter', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif",
  fontMono: "'Fira Code', ui-monospace, 'SF Mono', Menlo, monospace",
  fontSize: '16px',
  lineHeight: '1.55',
  space1: '4px',
  space2: '8px',
  space3: '12px',
  space4: '16px',
  space5: '24px',
  radiusSm: '4px',
  radiusMd: '8px',
  radiusLg: '12px',
  targetTouchMin: '44px',
  focusRingWidth: '3px',
};

/** The NOETRONIQ brand light mode. */
const NOETRONIQ_LIGHT: ThemeTokens = {
  ...SHARED,
  background: '#f2f5f9',
  surface: '#ffffff',
  surfaceSubtle: '#eef2f7',
  surfaceRaised: '#ffffff',
  surfaceInset: '#e9edf3',
  surfaceDanger: '#ffebe9',
  surfaceWarning: '#fff4e5',

  textPrimary: '#1a1a1a',
  textSecondary: '#173d75',
  textMuted: '#48627f',
  textHeading: '#001f3f',
  textOnAccent: '#001f3f',
  dangerText: '#721817',
  linkDefault: '#001f3f',

  border: '#c8ced8',
  borderSubtle: '#d5dbe4',
  borderStrong: '#9daabc',

  actionPrimaryBg: '#d4af37',
  actionPrimaryFg: '#001f3f',
  focusRing: '#721817',
  dangerBorder: '#721817',
};

/** The NOETRONIQ brand dark mode. */
const NOETRONIQ_DARK: ThemeTokens = {
  ...SHARED,
  background: '#001f3f',
  surface: '#0b2545',
  surfaceSubtle: '#102c4d',
  surfaceRaised: '#13305a',
  surfaceInset: '#0a2444',
  surfaceDanger: '#3a1512',
  surfaceWarning: '#3a2a10',

  textPrimary: '#f7f9fc',
  textSecondary: '#dbe4f0',
  textMuted: '#a9b8cc',
  textHeading: '#d4af37',
  textOnAccent: '#001f3f',
  dangerText: '#f3a29e',
  linkDefault: '#d4af37',

  border: '#33507a',
  borderSubtle: '#24406a',
  borderStrong: '#6d819a',

  actionPrimaryBg: '#d4af37',
  actionPrimaryFg: '#001f3f',
  focusRing: '#d4af37',
  dangerBorder: '#b04a47',
};

/** The NOETRONIQ brand high-contrast mode. */
const NOETRONIQ_HIGH_CONTRAST: ThemeTokens = {
  ...SHARED,
  background: '#ffffff',
  surface: '#ffffff',
  surfaceSubtle: '#ffffff',
  surfaceRaised: '#ffffff',
  surfaceInset: '#ffffff',
  surfaceDanger: '#ffffff',
  surfaceWarning: '#ffff00',

  textPrimary: '#000000',
  textSecondary: '#001f3f',
  textMuted: '#000000',
  textHeading: '#001f3f',
  textOnAccent: '#000000',
  dangerText: '#721817',
  linkDefault: '#001f3f',

  border: '#000000',
  borderSubtle: '#000000',
  borderStrong: '#000000',

  actionPrimaryBg: '#d4af37',
  actionPrimaryFg: '#000000',
  focusRing: '#000000',
  dangerBorder: '#721817',
};

/**
 * The neutral theme.
 *
 * For consumers with no brand. It is deliberately neutral rather than
 * branded: it should not imply a brand identity it does not have.
 */
/**
 * The unbranded default tokens.
 *
 * A form with no theme of its own still has to look right, so these
 * are the values the stylesheets fall back to. They are deliberately
 * neutral rather than branded: they should not imply a brand identity
 * they do not have.
 */
export const NEUTRAL: ThemeTokens = {
  ...SHARED,
  background: '#f7f8fa',
  surface: '#ffffff',
  surfaceSubtle: '#f1f3f6',
  surfaceRaised: '#ffffff',
  surfaceInset: '#eceff3',
  surfaceDanger: '#fdf1f0',
  surfaceWarning: '#fff8ec',

  textPrimary: '#14181f',
  textSecondary: '#3c4553',
  textMuted: '#59616e',
  textHeading: '#14181f',
  textOnAccent: '#ffffff',
  dangerText: '#b3261e',
  linkDefault: '#1c56b3',

  border: '#c9ced8',
  borderSubtle: '#dde1e8',
  borderStrong: '#9aa3b2',

  actionPrimaryBg: '#1c56b3',
  actionPrimaryFg: '#ffffff',
  focusRing: '#1c56b3',
  dangerBorder: '#b3261e',
};

/** The templates that ship with the library. */
export const BUILT_IN_TEMPLATES: FormTemplate[] = [
  {
    id: 'noetroniq-light',
    name: 'NOETRONIQ Light',
    description: 'The NOETRONIQ brand in light mode. Navy and gold on a cool off-white.',
    tokens: NOETRONIQ_LIGHT,
    options: {
      surface: 'card',
      borderWeight: 'thin',
      density: 'comfortable',
      labelPlacement: 'above',
      actionPlacement: 'right',
    },
  },
  {
    id: 'noetroniq-dark',
    name: 'NOETRONIQ Dark',
    description: 'The NOETRONIQ brand in dark mode. Gold accents on navy.',
    tokens: NOETRONIQ_DARK,
    options: {
      surface: 'card',
      borderWeight: 'thin',
      density: 'comfortable',
      labelPlacement: 'above',
      actionPlacement: 'right',
    },
  },
  {
    id: 'noetroniq-high-contrast',
    name: 'NOETRONIQ High Contrast',
    description: 'Maximum contrast for accessibility review. Black on white, heavy borders.',
    tokens: NOETRONIQ_HIGH_CONTRAST,
    options: {
      surface: 'plain',
      borderWeight: 'thick',
      density: 'comfortable',
      labelPlacement: 'above',
      actionPlacement: 'right',
    },
  },
  {
    id: 'neutral',
    name: 'Neutral',
    description: 'Unbranded and neutral. For consumers with no brand of their own.',
    tokens: NEUTRAL,
    options: {
      surface: 'card',
      borderWeight: 'thin',
      density: 'comfortable',
      labelPlacement: 'above',
      actionPlacement: 'right',
    },
  },
  {
    id: 'neutral-compact',
    name: 'Neutral Compact',
    description: 'Unbranded, tightly packed, inline labels. For dense data-entry screens.',
    tokens: NEUTRAL,
    options: {
      surface: 'plain',
      borderWeight: 'none',
      density: 'compact',
      labelPlacement: 'inline',
      actionPlacement: 'left',
    },
  },
];

/** Finds a template by its id. */
export function getTemplate(id: string): FormTemplate | undefined {
  return BUILT_IN_TEMPLATES.find((template) => template.id === id);
}

/** The template used when none is named. */
export const DEFAULT_TEMPLATE_ID = 'noetroniq-light';
