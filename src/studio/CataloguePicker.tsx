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
  /** The form whose theme is being picked. */
  form: { themeId?: string | undefined };
  /** Called with the chosen catalogue theme id. */
  onChange: (themeId: string) => void;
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

  // The search text. Empty means "no filter".
  const [query, setQuery] = useState('');

  // Which families are open. A family that is not in here is closed.
  //
  // The families start CLOSED, because 51 swatches in eight open
  // families is a 3,190-px block and the catalogue is the single
  // largest contributor to the column's height. The family holding
  // the current theme is always open - a person who is looking at a
  // theme needs to see where it is.
  const [openFamilies, setOpenFamilies] = useState<ReadonlySet<string>>(() => new Set());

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
  const active = catalogueThemeForId(form.themeId);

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

  /*
    THE SEARCH FILTERS WHAT IS SHOWN, NEVER WHAT IS AVAILABLE.

    `shownTemplates` is the full set for this brand and mode - the
    themes that exist. `filteredTemplates` is a subset of it - the
    themes whose name or family matches the search. The picker keeps
    the full set and renders the subset, so every theme stays
    selectable and the registry's override of the catalogue is
    untouched.

    A search that narrowed the available set would be a different
    feature: it would make a theme unreachable by typing the wrong
    thing, and it would break the form's current template if the
    search did not happen to match it.
  */
  const filteredTemplates = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (needle === '') return shownTemplates;

    return shownTemplates.filter((template) => {
      const theme = catalogueThemeForId(template.id);
      // The theme's NAME is what a person searches for - "Arctic" -
      // and its family is what they search by - "blue".
      const name = theme?.name.toLowerCase() ?? template.name.toLowerCase();
      const slug = theme?.slug.toLowerCase() ?? '';
      // BOTH family namings match. The canonical family is the
      // theme's identity; the brand's own naming is what this
      // particular brand calls it. A brand whose palette has no true
      // burgundy folds its burgundy themes into orange, so a person
      // who searched "burgundy" would find nothing in that brand
      // unless the brand's own name is searched too.
      const canonicalFamily = (theme?.canonicalHue ?? '').toLowerCase();
      const brandFamily = (theme?.hue ?? '').toLowerCase();
      return (
        name.includes(needle) ||
        canonicalFamily.includes(needle) ||
        brandFamily.includes(needle) ||
        slug.includes(needle)
      );
    });
  }, [shownTemplates, query]);

  const byHue = useMemo(() => {
    const grouped = new Map<string, FormTemplate[]>();
    for (const hue of CATALOGUE_HUES) {
      grouped.set(hue, []);
    }
    for (const template of filteredTemplates) {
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
  }, [filteredTemplates]);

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

      {/*
        THE SEARCH BOX.

        It is above the catalogue and it filters on the theme's name
        and its family. It is a plain text input with a label, so
        it is reachable by keyboard and announced by a screen reader.

        It filters what is SHOWN, not what is available: every theme
        stays selectable, and clearing the box brings all of them
        back.
      */}
      <div className="fx-catalogue-search">
        <label className="fx-catalogue-search__label" htmlFor="fx-catalogue-search">
          Search themes
        </label>
        <input
          id="fx-catalogue-search"
          type="search"
          className="fx-catalogue-search__input"
          value={query}
          placeholder="Arctic, blue, high contrast…"
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>

      {/*
        THE COUNT REFLECTS THE FILTER.

        "51 themes" when nothing is filtered, "3 themes" when three
        match. The count is the person's feedback that the search
        did something, so it has to describe what is on screen rather
        than what the catalogue holds.
      */}
      <p className="fx-catalogue-count" role="status">
        {filteredTemplates.length === shownTemplates.length
          ? `${shownTemplates.length} themes`
          : `${filteredTemplates.length} of ${shownTemplates.length} themes`}
      </p>

      {CATALOGUE_HUES.map((hue) => {
        const bucket = byHue.get(hue) ?? [];
        if (bucket.length === 0) return null;

        /*
          A FAMILY IS A DISCLOSURE.

          51 swatches in eight open families is a 3,190-px block, and
          the catalogue is the single largest contributor to the
          column's height. Collapsing the families collapses it.

          Two things force a family open regardless of the person's
          own choices:

            - a SEARCH is active, because a filtered result that is
              hidden behind a closed family is a result nobody can
              see, and
            - the family holds the form's CURRENT theme, because a
              person looking at a theme needs to see where it is.

          The heading is still an h3 - it sits under the "Theme"
          group's h2 - and it is the BUTTON that toggles the family,
          so the disclosure state is on the heading itself and a
          screen reader announces it.
        */
        const searching = query.trim() !== '';
        const holdsCurrent = bucket.some((template) => template.id === form.themeId);
        const open = searching || holdsCurrent || openFamilies.has(hue);
        const panelId = `fx-catalogue-family-${hue}`;

        return (
          <div key={hue} className="fx-catalogue-family">
            {/*
              The heading level matters. The family title sits under
              the "Theme" group's heading, which is an h2 - so this is
              an h3. A heading that skips a level is a WCAG 2.4.10
              failure and it breaks the screen-reader outline: a
              person navigating by heading would land on a level
              with nothing above it.
            */}
            <h3 className="fx-catalogue-family-title">
              <button
                type="button"
                className="fx-catalogue-family-toggle"
                aria-expanded={open}
                aria-controls={panelId}
                onClick={() => {
                  setOpenFamilies((current) => {
                    const next = new Set(current);
                    if (next.has(hue)) {
                      next.delete(hue);
                    } else {
                      next.add(hue);
                    }
                    return next;
                  });
                }}
              >
                <span className="fx-catalogue-family-name">{hueLabel(hue)}</span>
                <span className="fx-catalogue-family-count">{bucket.length}</span>
              </button>
            </h3>
            <div
              id={panelId}
              className="fx-template-grid"
              role="radiogroup"
              aria-label={`${hueLabel(hue)} themes`}
              hidden={!open}
            >
              {bucket.map((template) => {
                const selected = template.id === form.themeId;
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
