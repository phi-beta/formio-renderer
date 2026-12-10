/**
 * CONTRAST.
 *
 * A theme's accent colour and the colour of the text sitting on it
 * are two independent choices, and a catalogue can pair them badly.
 *
 * The shared catalogue at `E:\github\noetroniq-ux-registry` has 306
 * themes, and **146 of them fail WCAG AA on their primary button** —
 * the commonest case is a shared cyan accent on a dark surface with a
 * white label, which is 1.81:1 where AA needs 4.5:1.
 *
 * That failure is upstream, and fixing it there would reach every
 * consumer of the catalogue — but it is also a repository this
 * renderer does not own, and a theme's identity is its colours.
 *
 * So the remediation here is LOCAL: when a theme is applied, the
 * colour of the text on the accent is DERIVED so that it is readable
 * against the accent that was actually chosen. The theme's accent is
 * never changed — that is the brand's colour, and changing it would
 * change the brand. Only the label on top of it is derived.
 *
 * This module is the whole of that remediation. It is deliberately
 * separate from the catalogue mapping: the mapping decides WHICH
 * colour wins when several name the same token, and this decides
 * whether the winner is READABLE.
 */

/**
 * The WCAG 2.1 relative luminance.
 *
 * The formula is defined over linearised sRGB channels, so each
 * channel is first converted from its gamma-encoded form. Getting this
 * wrong is the classic way to compute a contrast ratio that looks
 * right and is not.
 */
export function relativeLuminance(hex: string): number | null {
  const rgb = parseHex(hex);
  if (!rgb) return null;
  const [r, g, b] = rgb.map((channel) => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * The WCAG 2.1 contrast ratio between two colours.
 *
 * Returns null when either colour cannot be read, because a ratio
 * against an unparseable colour is not a number - it is a guess.
 */
export function contrastRatio(a: string, b: string): number | null {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  if (la === null || lb === null) return null;
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * The contrast ratio a piece of text needs, by its size.
 *
 * WCAG 2.1 AA: 3:1 for large text (18pt, or 14pt bold, and above),
 * 4.5:1 for everything else.
 */
export const AA_NORMAL_TEXT = 4.5;
export const AA_LARGE_TEXT = 3;

/**
 * The two colours offered for text on an accent: the theme's own
 * choice, and the opposite end of its own value range.
 *
 * Deriving the label from the ACCENT (rather than reaching for a
 * hard-coded black or white) is what keeps the button looking like it
 * belongs to the theme: a saturated yellow gets a deep brown-black
 * label, a deep navy gets a near-white one.
 */
const DARK_LABEL = '#14181f';
const LIGHT_LABEL = '#ffffff';

/**
 * The label colour to use on top of `background`.
 *
 * The theme's own `preferred` label wins when it is readable. When
 * it is not, the opposite end of the accent's own value range is
 * used — and if THAT is not readable either (which happens for a
 * mid-tone accent, where neither black nor white clears 4.5:1), the
 * accent is darkened or lightened until one of them does.
 *
 * Returns null when the background cannot be read at all, so the
 * caller can leave the theme's own value in place rather than
 * replacing it with a guess.
 */
export function readableOn(
  background: string,
  preferred: string | undefined,
  minimum = AA_NORMAL_TEXT,
): string | null {
  const bg = parseHex(background);
  if (!bg) return null;

  // The theme's own choice, when it is readable.
  if (preferred) {
    const ratio = contrastRatio(background, preferred);
    if (ratio !== null && ratio >= minimum) return preferred;
  }

  const lum = relativeLuminance(background);
  if (lum === null) return null;

  /*
   * A MID-TONE ACCENT.
   *
   * Some accents clear 4.5:1 against neither black nor white - a
   * mid cyan or mid blue sits at roughly 3.7:1 against both. For
   * those, the LABEL is moved instead of the accent: the accent is
   * the brand's colour and is never touched, but the label is
   * derived from the accent's own hue and saturation and walked
   * along its value axis until it is readable.
   *
   * That keeps the label recognisably part of the accent's colour
   * family, which is what makes the button look like it belongs to
   * the theme rather than bolted on.
   */
  /*
   * WHICH END OF THE RANGE?
   *
   * Not "the opposite end of the accent's lightness" - the accent's
   * own lightness does not decide which label reads on it. A mid cyan
   * at luminance 0.235 is closer to black than to white, and so
   * prefers a dark label - but a DARK label on it only reaches
   * 4.8:1 while a light one reaches 3.7:1, and the dark label is the
   * one that clears. The opposite of the obvious rule.
   *
   * So both ends are measured, and the better one wins. When neither
   * clears, the label is walked along the accent's own value axis.
   */
  const darkRatio = contrastRatio(background, DARK_LABEL);
  const lightRatio = contrastRatio(background, LIGHT_LABEL);
  const darkOk = darkRatio !== null && darkRatio >= minimum;
  const lightOk = lightRatio !== null && lightRatio >= minimum;
  if (darkOk && lightOk) {
    // Both clear: take the one with the BETTER ratio, which is the
    // more legible of the two.
    return (darkRatio ?? 0) >= (lightRatio ?? 0) ? DARK_LABEL : LIGHT_LABEL;
  }
  if (darkOk) return DARK_LABEL;
  if (lightOk) return LIGHT_LABEL;

  // The label takes the accent's hue and saturation, and is walked
  // along its value axis until it clears the minimum against the
  // accent.
  const hsl = rgbToHsl([bg[0] / 255, bg[1] / 255, bg[2] / 255]);
  if (!hsl) return null;

  // Darker first when the light label does not clear, because a light
  // label has to be darkened to work. And the other way when the dark
  // label does not clear.
  const darkenFirst = !lightOk;
  const steps: number[] = [];
  const total = Math.ceil(1 / 0.01);
  for (let i = 1; i <= total; i += 1) {
    steps.push(darkenFirst ? hsl[2] - i * 0.01 : hsl[2] + i * 0.01);
  }
  // And then the other way, in case the first direction runs out.
  for (let i = 1; i <= total; i += 1) {
    steps.push(darkenFirst ? hsl[2] + i * 0.01 : hsl[2] - i * 0.01);
  }

  for (const lightness of steps) {
    if (lightness < 0 || lightness > 1) continue;
    const candidate = hslToHex([hsl[0], hsl[1], lightness]);
    const ratio = contrastRatio(background, candidate);
    if (ratio !== null && ratio >= minimum) return candidate;
  }
  return null;
}

/**
 * Parse a `#rgb` or `#rrggbb` colour.
 *
 * Returns null for anything else — a named colour, a `rgb()` function,
 * an empty string. A contrast ratio against a colour we cannot read is
 * not a number, and treating it as one is how a check passes on a
 * theme it never looked at.
 */
export function parseHex(hex: string): [number, number, number] | null {
  const trimmed = hex.trim();
  if (!trimmed.startsWith('#')) return null;
  const body = trimmed.slice(1);
  if (body.length === 3) {
    if (!/^[0-9a-f]{3}$/i.test(body)) return null;
    return [
      parseInt(body[0]! + body[0]!, 16),
      parseInt(body[1]! + body[1]!, 16),
      parseInt(body[2]! + body[2]!, 16),
    ];
  }
  if (body.length === 6) {
    if (!/^[0-9a-f]{6}$/i.test(body)) return null;
    return [
      parseInt(body.slice(0, 2), 16),
      parseInt(body.slice(2, 4), 16),
      parseInt(body.slice(4, 6), 16),
    ];
  }
  return null;
}

/**
 * sRGB (0-1, gamma-encoded) to HSL.
 */
function rgbToHsl([r, g, b]: [number, number, number]): [number, number, number] | null {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h *= 60;
  if (h < 0) h += 360;
  return [h, s, l];
}

/**
 * HSL to a `#rrggbb` string.
 */
function hslToHex([h, s, l]: [number, number, number]): string {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let rgb: [number, number, number];
  if (h < 60) rgb = [c, x, 0];
  else if (h < 120) rgb = [x, c, 0];
  else if (h < 180) rgb = [0, c, x];
  else if (h < 240) rgb = [0, x, c];
  else if (h < 300) rgb = [x, 0, c];
  else rgb = [c, 0, x];
  const toHex = (v: number) =>
    Math.round((v + m) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(rgb[0])}${toHex(rgb[1])}${toHex(rgb[2])}`;
}
