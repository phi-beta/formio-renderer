/**
 * The catalogue picker — choosing a theme from the workspace catalogue.
 *
 * The catalogue holds 51 themes in two brands, each in three modes.
 * Showing all 306 at once would be a wall, so the picker is a
 * three-step narrowing:
 *
 *   BRAND  ->  MODE  ->  a swatch grid of that brand's themes
 *
 * The swatches are built from each theme's OWN tokens, so they cannot
 * drift from the theme they represent.
 *
 * The catalogue themes are ordinary `FormTemplate`s, so choosing one
 * sets the form's `templateId` exactly as choosing a user template
 * does. Everything downstream - the renderer, the export, the publish
 * path - works without knowing that the catalogue exists.
 */

import { useEffect, useMemo, useState, type ReactNode } from 'react';

import {
  CATALOGUE_BRANDS,
  CATALOGUE_HUES,
  CATALOGUE_MODES,
  type CatalogueBrand,
  type ThemeMode,
} from '../catalogue/index.js';
import { catalogueTemplatesFor, catalogueThemeForId } from '../catalogue/catalogue-templates.js';
import { NEUTRAL } from '../core/theme/templates.js';
import type { FormTemplate } from '../core/theme/theme.js';

/** Props for the catalogue picker. */
export interface CataloguePickerProps {
  /** The form whose template is being picked. */
  form: { templateId: string };
  /** Called with the chosen template id. */
  onChange: (templateId: string) => void;
  /** The field label. */
  label?: string;
  /**
   * The brand the grid shows.
   *
   * Optional. When it is not given, the picker keeps its own - and
   * remembers it between openings, because someone comparing themes
   * will want to look at the same one in the dark variant next.
   *
   * The studio passes it so the new-template dialog's bases match
   * the grid the person is looking at.
   */
  brand?: CatalogueBrand;
  /** Called when the person changes the brand. */
  onBrandChange?: (brand: CatalogueBrand) => void;
  /** The mode the grid shows. Optional, for the same reason as `brand`. */
  mode?: ThemeMode;
  /** Called when the person changes the mode. */
  onModeChange?: (mode: ThemeMode) => void;
}

/**
 * The catalogue picker.
 *
 * The brand and the mode are remembered between openings, because
 * someone comparing themes will want to look at the same one in the
 * dark variant next.
 */
export function CataloguePicker({
  form,
  onChange,
  label = 'Catalogue',
  brand: controlledBrand,
  onBrandChange,
  mode: controlledMode,
  onModeChange,
}: CataloguePickerProps): ReactNode {
  // The picker keeps its own brand and mode when it is not told
  // otherwise, so it can remember them between openings.
  const [ownBrand, setOwnBrand] = useState<CatalogueBrand>('nq');
  const [ownMode, setOwnMode] = useState<ThemeMode>('light');

  const brand = controlledBrand ?? ownBrand;
  const mode = controlledMode ?? ownMode;

  const setBrand = (next: CatalogueBrand): void => {
    setOwnBrand(next);
    onBrandChange?.(next);
  };
  const setMode = (next: ThemeMode): void => {
    setOwnMode(next);
    onModeChange?.(next);
  };

  // The theme the form is actually wearing, if it is wearing one from
  // the catalogue.
  const active = catalogueThemeForId(form.templateId);

  // Follow the form. If it is wearing a catalogue theme, the picker
  // shows that theme's brand and mode - otherwise the grid would show
  // a different set from the one the form is using, which reads as a
  // stale picker.
  useEffect(() => {
    if (!active) return;
    setBrand(active.brand);
    setMode(active.mode);
  }, [active?.brand, active?.mode]);

  const shownTemplates = useMemo(
    () => catalogueTemplatesFor(brand, mode, NEUTRAL),
    [brand, mode],
  );

  const byHue = useMemo(() => {
    const grouped = new Map<string, FormTemplate[]>();
    for (const hue of CATALOGUE_HUES) {
      grouped.set(hue, []);
    }
    for (const template of shownTemplates) {
      // The catalogue knows each theme's families; the template id
      // carries the slug, so the theme is looked up rather than the
      // family guessed at from the slug's spelling.
      //
      // The CANONICAL family is the bucket, not the brand's. The
      // registry derives a brand's theme-to-hue mapping by
      // nearest-colour match, so the nq brand calls its burgundy
      // themes "orange" - grouping by that would show five orange
      // swatches under "burgundy" in one brand and ten under
      // "orange" in the other.
      const theme = catalogueThemeForId(template.id);
      const bucket = grouped.get(theme?.canonicalHue ?? 'grey');
      if (bucket) {
        bucket.push(template);
      }
    }
    return grouped;
  }, [shownTemplates]);

  return (
    <fieldset className="fx-fieldset">
      <legend className="fx-legend">{label}</legend>

      <div className="fx-catalogue-controls">
        <div className="fx-catalogue-choices" role="radiogroup" aria-label="Brand">
          {CATALOGUE_BRANDS.map((b) => (
            <label
              key={b.slug}
              className={`fx-chip${brand === b.slug ? ' fx-chip--selected' : ''}`}
            >
              <input
                type="radio"
                name="fx-catalogue-brand"
                value={b.slug}
                checked={brand === b.slug}
                onChange={() => setBrand(b.slug)}
                className="fx-chip__radio"
              />
              {b.name}
            </label>
          ))}
        </div>

        <div className="fx-catalogue-choices" role="radiogroup" aria-label="Mode">
          {CATALOGUE_MODES.map((m) => (
            <label
              key={m}
              className={`fx-chip${mode === m ? ' fx-chip--selected' : ''}`}
            >
              <input
                type="radio"
                name="fx-catalogue-mode"
                value={m}
                checked={mode === m}
                onChange={() => setMode(m)}
                className="fx-chip__radio"
              />
              {modeLabel(m)}
            </label>
          ))}
        </div>
      </div>

      <p className="fx-catalogue-count">
        {shownTemplates.length} themes
      </p>

      {CATALOGUE_HUES.map((hue) => {
        const bucket = byHue.get(hue) ?? [];
        if (bucket.length === 0) return null;
        return (
          <div key={hue} className="fx-catalogue-family">
            {/*
              The heading level matters. The family title sits under
              the aside's "Presentation" heading, which is an h2 - so
              this is an h3. A heading that skips a level is a
              WCAG 2.4.10 failure and it breaks the screen-reader
              outline: a person navigating by heading would land on
              a level with nothing above it.
            */}
            <h3 className="fx-catalogue-family-title">{hueLabel(hue)}</h3>
            <div className="fx-template-grid" role="radiogroup" aria-label={`${hueLabel(hue)} themes`}>
              {bucket.map((template) => {
                const selected = template.id === form.templateId;
                return (
                  <label
                    key={template.id}
                    className={`fx-template${selected ? ' fx-template--selected' : ''}`}
                    title={template.name}
                  >
                    <input
                      type="radio"
                      name="fx-catalogue-theme"
                      value={template.id}
                      checked={selected}
                      onChange={() => onChange(template.id)}
                      className="fx-template__radio"
                    />
                    <TemplateSwatch template={template} />
                    <span className="fx-template__name">{template.name}</span>
                  </label>
                );
              })}
            </div>
          </div>
        );
      })}
    </fieldset>
  );
}

/**
 * A small preview of a template's colours.
 *
 * Built from the template's own tokens, so it is always accurate.
 */
export function TemplateSwatch({ template }: { template: FormTemplate }): ReactNode {
  const { tokens } = template;
  return (
    <span
      className="fx-swatch"
      aria-hidden="true"
      style={{
        background: tokens.background,
        borderColor: tokens.border,
      }}
    >
      <span className="fx-swatch__bar" style={{ background: tokens.actionPrimaryBg }} />
      <span className="fx-swatch__line" style={{ background: tokens.textPrimary }} />
      <span className="fx-swatch__line fx-swatch__line--short" style={{ background: tokens.textMuted }} />
      <span className="fx-swatch__field" style={{ borderColor: tokens.borderStrong, background: tokens.surface }} />
    </span>
  );
}

/** A display label for a hue family. */
function hueLabel(hue: string): string {
  return hue.charAt(0).toUpperCase() + hue.slice(1);
}

/** A display label for a mode. */
function modeLabel(mode: ThemeMode): string {
  if (mode === 'high-contrast') return 'High contrast';
  return mode.charAt(0).toUpperCase() + mode.slice(1);
}
