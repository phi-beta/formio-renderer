/**
 * The theme model.
 *
 * A theme is a set of design TOKENS — resolved values, not references. The
 * renderer consumes them by writing CSS custom properties onto the form's
 * root element, so a theme change is a style change, not a re-render.
 *
 * Two layers:
 *
 *   1. The TOKEN layer (`ThemeTokens`) — the resolved values: colours, the
 *      type scale, spacing, radii. This is what a theme IS.
 *   2. The TEMPLATE layer (`FormTemplate`) — a named preset that pairs a
 *      theme with a set of layout choices (chrome, density, borders). This
 *      is what "templating" means for a form: not just different colours,
 *      but a different *shape*.
 *
 * The renderer NEVER reads a theme directly. It writes the tokens as CSS
 * custom properties and the stylesheet consumes them. That means a consumer
 * can theme a form with plain CSS overrides and get the same result — the
 * theme is a convenience, not a requirement.
 *
 * This module has no React and no DOM: it produces plain data, so it can run
 * on a server to generate a static themed form.
 */

/** The resolved design tokens for a form. */
export interface ThemeTokens {
  /** The page background behind the form. */
  background: string;
  /** The form's own surface. */
  surface: string;
  /** A subtly recessed surface, for grouped panels. */
  surfaceSubtle: string;
  /** A raised surface, for cards and popovers. */
  surfaceRaised: string;
  /** An inset surface, for read-only or metadata areas. */
  surfaceInset: string;
  /** The surface behind an error message. */
  surfaceDanger: string;
  /** The surface behind a warning message. */
  surfaceWarning: string;

  /** Primary body text. */
  textPrimary: string;
  /** Secondary text — subtitles, field help. */
  textSecondary: string;
  /** De-emphasised text — placeholders, metadata. */
  textMuted: string;
  /** Heading text. */
  textHeading: string;
  /** Text on top of the primary action's background. */
  textOnAccent: string;
  /** Error text. */
  dangerText: string;
  /** Link text. */
  linkDefault: string;

  /** The default border. */
  border: string;
  /** A subtle border, for dividers. */
  borderSubtle: string;
  /** A strong border, for inputs and emphasis. */
  borderStrong: string;

  /** The primary action's background. */
  actionPrimaryBg: string;
  /** The primary action's foreground. */
  actionPrimaryFg: string;
  /** The focus ring colour. */
  focusRing: string;
  /** The focus ring width. */
  focusRingWidth: string;
  /** The error border. */
  dangerBorder: string;

  /** The heading font family. */
  fontHeading: string;
  /** The body font family. */
  fontBody: string;
  /** The monospace font family. */
  fontMono: string;

  /** The base font size. */
  fontSize: string;
  /** The base line height. */
  lineHeight: string;

  /** The small spacing step. */
  space1: string;
  /** The standard spacing step. */
  space2: string;
  /** The medium spacing step. */
  space3: string;
  /** The large spacing step. */
  space4: string;
  /** The extra-large spacing step. */
  space5: string;

  /** The small corner radius. */
  radiusSm: string;
  /** The standard corner radius. */
  radiusMd: string;
  /** The large corner radius. */
  radiusLg: string;

  /** The minimum touch target size. */
  targetTouchMin: string;
}

/**
 * The layout options a template controls.
 *
 * These are the choices that change the SHAPE of a form without changing its
 * content. They are deliberately few — a template that controlled everything
 * would be a theme, and a theme that controlled layout would be a template.
 */
export interface TemplateOptions {
  /**
   * Whether the form renders inside a bordered card. `card` draws a surface
   * with a border and a shadow; `plain` floats on the page background.
   */
  surface: 'card' | 'plain';
  /** The border weight for panels and cards. */
  borderWeight: 'none' | 'thin' | 'thick';
  /** How tightly the form is packed. */
  density: 'comfortable' | 'compact';
  /** Whether the field labels sit above the inputs or beside them. */
  labelPlacement: 'above' | 'inline';
  /** Whether the submit action is a full-width bar or a right-aligned button. */
  actionPlacement: 'left' | 'right' | 'full-width';
}

/** A named preset: a theme plus its layout options. */
export interface FormTemplate {
  /** The template's identifier. */
  id: string;
  /** The template's display name. */
  name: string;
  /** What the template is for. */
  description: string;
  /** The colour and type tokens. */
  tokens: ThemeTokens;
  /** The layout options. */
  options: TemplateOptions;
  /**
   * The catalogue theme this template overrides, if any.
   *
   * A template made FROM a catalogue theme is an OVERRIDE of it, not
   * a copy. The copy would drift: the catalogue theme changes, the
   * copy does not, and the two silently diverge. Naming the theme
   * means the template's colours are resolved from the catalogue at
   * read time, so they follow it.
   *
   * The tokens are still on the template - they are what a consumer
   * without the catalogue sees. When the catalogue is available, its
   * colours win.
   */
  overridesCatalogueTheme?: string | undefined;
}

/** The CSS custom property names the renderer writes. */
export const THEME_VARIABLES = {
  background: '--fx-background',
  surface: '--fx-surface',
  surfaceSubtle: '--fx-surface-subtle',
  surfaceRaised: '--fx-surface-raised',
  surfaceInset: '--fx-surface-inset',
  surfaceDanger: '--fx-surface-danger',
  surfaceWarning: '--fx-surface-warning',

  textPrimary: '--fx-text',
  textSecondary: '--fx-text-secondary',
  textMuted: '--fx-text-muted',
  textHeading: '--fx-text-heading',
  textOnAccent: '--fx-text-on-accent',
  dangerText: '--fx-danger',
  linkDefault: '--fx-link',

  border: '--fx-border',
  borderSubtle: '--fx-border-subtle',
  borderStrong: '--fx-border-strong',

  actionPrimaryBg: '--fx-accent',
  actionPrimaryFg: '--fx-accent-contrast',
  focusRing: '--fx-focus',
  focusRingWidth: '--fx-focus-width',
  dangerBorder: '--fx-danger-border',

  fontHeading: '--fx-font-heading',
  fontBody: '--fx-font',
  fontMono: '--fx-font-mono',

  fontSize: '--fx-font-size',
  lineHeight: '--fx-line-height',

  space1: '--fx-space-1',
  space2: '--fx-space-2',
  space3: '--fx-space-3',
  space4: '--fx-space-4',
  space5: '--fx-space-5',

  radiusSm: '--fx-radius-sm',
  radiusMd: '--fx-radius',
  radiusLg: '--fx-radius-lg',

  targetTouchMin: '--fx-target-touch-min',
} as const satisfies Record<keyof ThemeTokens, string>;

/**
 * Converts a token set into CSS custom properties.
 *
 * The output is an inline `style` object, ready for React, and also
 * serialisable for server-side rendering.
 */
export function themeToCssVariables(tokens: ThemeTokens): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, variable] of Object.entries(THEME_VARIABLES)) {
    const value = tokens[key as keyof ThemeTokens];
    if (value !== undefined) out[variable] = value;
  }
  return out;
}

/**
 * Converts a template into the full set of CSS custom properties.
 *
 * The layout options become their own variables, so the stylesheet can
 * switch on them rather than the component tree branching on them.
 */
export function templateToCssVariables(template: FormTemplate): Record<string, string> {
  return {
    ...themeToCssVariables(template.tokens),
    '--fx-template-surface': template.options.surface,
    '--fx-template-border-weight': template.options.borderWeight,
    '--fx-template-density': template.options.density,
    '--fx-template-label-placement': template.options.labelPlacement,
    '--fx-template-action-placement': template.options.actionPlacement,
  };
}

/**
 * Merges a token override onto a base token set.
 *
 * A partial override is how a consumer customises a shipped theme without
 * restating all thirty-odd tokens. `undefined` values are ignored, so
 * spreading a partially-filled object is safe.
 *
 * The override type admits `undefined` explicitly (rather than relying on
 * `exactOptionalPropertyTypes`) because "this token is not overridden" and
 * "this token is overridden with undefined" are the same instruction, and
 * callers build overrides from optional config objects where both occur.
 */
export function mergeTokens(
  base: ThemeTokens,
  override: { [K in keyof ThemeTokens]?: ThemeTokens[K] | undefined },
): ThemeTokens {
  const out = { ...base };
  for (const [key, value] of Object.entries(override)) {
    if (value !== undefined) out[key as keyof ThemeTokens] = value as never;
  }
  return out;
}

/** Merges a template's options onto a base set of options. */
export function mergeTemplateOptions(
  base: TemplateOptions,
  override: Partial<TemplateOptions>,
): TemplateOptions {
  return { ...base, ...override };
}
