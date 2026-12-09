/**
 * The new-template dialog.
 *
 * Creating a template means answering two questions: what does it look
 * like, and how is it laid out. Asking for all 39 tokens one colour
 * picker at a time would be a form nobody fills in, so the dialog
 * starts from a BASE template - its tokens are copied - and lets the
 * person change the handful that carry the identity.
 *
 * The colours that carry a template's identity are the background, the
 * surface, the text, the accent and the border. The rest - the type
 * scale, the spacing steps, the radii - are rarely what someone means
 * by "make this one different", and they are still editable through the
 * token API for whoever needs them.
 *
 * The layout options are all in the dialog, because there are only five
 * of them and each one changes the shape of the form visibly.
 */

import { useState, type ReactNode } from 'react';
import { NEUTRAL } from '../core/theme/templates.js';
import type { TemplateOptions, ThemeTokens } from '../core/theme/theme.js';

/** The colour tokens a person is most likely to want to change. */
const EDITABLE_COLOURS = [
  { key: 'background', label: 'Page background' },
  { key: 'surface', label: 'Form surface' },
  { key: 'textPrimary', label: 'Body text' },
  { key: 'actionPrimaryBg', label: 'Action background' },
  { key: 'actionPrimaryFg', label: 'Action text' },
  { key: 'border', label: 'Border' },
] as const;

/** Props for the new-template dialog. */
export interface NewTemplateDialogProps {
  /**
   * The templates a new one can be based on.
   *
   * A base that came from a catalogue theme carries that theme's id,
   * so the new template can OVERRIDE the theme rather than freeze a
   * copy of it.
   */
  bases: readonly {
    id: string;
    name: string;
    tokens: ThemeTokens;
    options: TemplateOptions;
    overridesCatalogueTheme?: string | undefined;
  }[];
  /** Called with the new template's name, tokens and options. */
  onCreate: (input: {
    name: string;
    tokens: ThemeTokens;
    options: TemplateOptions;
    description: string;
    /** The catalogue theme this template overrides, if it was made from one. */
    overridesCatalogueTheme?: string | undefined;
  }) => void;
  /** Called when the dialog is dismissed. */
  onCancel: () => void;
}

/** The new-template dialog. */
export function NewTemplateDialog({
  bases,
  onCreate,
  onCancel,
}: NewTemplateDialogProps): ReactNode {
  const firstBase = bases[0];
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [baseId, setBaseId] = useState(firstBase?.id ?? '');
  const [tokens, setTokens] = useState<ThemeTokens>(firstBase?.tokens ?? NEUTRAL);
  const [overridesCatalogueTheme, setOverridesCatalogueTheme] = useState<
    string | undefined
  >(firstBase?.overridesCatalogueTheme);
  const [options, setOptions] = useState<TemplateOptions>(
    firstBase?.options ?? {
      surface: 'card',
      borderWeight: 'thin',
      density: 'comfortable',
      labelPlacement: 'above',
      actionPlacement: 'right',
    },
  );

  const chooseBase = (id: string): void => {
    setBaseId(id);
    const next = bases.find((candidate) => candidate.id === id);
    // Switching the base REPLACES the colours - the new base's
    // identity is the point. It does not merge, because merging would
    // leave a colour from the previous base behind.
    if (next) {
      setTokens(next.tokens);
      setOptions(next.options);
      // A base made from a catalogue theme passes that theme on. The
      // new template OVERRIDES the theme rather than copying it.
      setOverridesCatalogueTheme(next.overridesCatalogueTheme);
    }
  };

  const setColour = (key: keyof ThemeTokens, value: string): void => {
    setTokens((current) => ({ ...current, [key]: value }));
  };

  const setOption = <K extends keyof TemplateOptions>(key: K, value: TemplateOptions[K]): void => {
    setOptions((current) => ({ ...current, [key]: value }));
  };

  const canCreate = name.trim() !== '';

  return (
    <div className="fx-modal" role="dialog" aria-modal="true" aria-label="New template">
      <div className="fx-modal__panel">
        {/*
          The dialog's title is a heading in the page's outline. The
          studio's title is an h1, so this is an h2 - a heading that
          skipped a level would break the outline a screen-reader
          person navigates by.
        */}
        <h2 className="fx-modal__title">New template</h2>

        <div className="fx-field">
          <label className="fx-label" htmlFor="fx-new-template-name">
            Name
          </label>
          <input
            id="fx-new-template-name"
            type="text"
            className="fx-input"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </div>

        <div className="fx-field">
          <label className="fx-label" htmlFor="fx-new-template-description">
            Description
          </label>
          <input
            id="fx-new-template-description"
            type="text"
            className="fx-input"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </div>

        <div className="fx-field">
          <label className="fx-label" htmlFor="fx-new-template-base">
            Based on
          </label>
          <select
            id="fx-new-template-base"
            className="fx-select"
            value={baseId}
            onChange={(event) => chooseBase(event.target.value)}
          >
            {bases.map((candidate) => (
              <option key={candidate.id} value={candidate.id}>
                {candidate.name}
              </option>
            ))}
          </select>
          <p className="fx-help">
            The new template starts with this one's colours and layout.
          </p>
          {overridesCatalogueTheme ? (
            <p className="fx-help" data-overrides-catalogue={overridesCatalogueTheme}>
              This template follows a catalogue theme, so it keeps that theme's
              colours. Change the layout if you want it to look different.
            </p>
          ) : null}
        </div>

        <fieldset className="fx-fieldset">
          <legend className="fx-legend">Colours</legend>
          <div className="fx-template-colours">
            {EDITABLE_COLOURS.map(({ key, label }) => (
              <div key={key} className="fx-field">
                <label className="fx-label" htmlFor={`fx-template-colour-${key}`}>
                  {label}
                </label>
                <input
                  id={`fx-template-colour-${key}`}
                  type="color"
                  className="fx-input fx-input--colour"
                  value={tokens[key]}
                  onChange={(event) => setColour(key, event.target.value)}
                />
              </div>
            ))}
          </div>
        </fieldset>

        <fieldset className="fx-fieldset">
          <legend className="fx-legend">Layout</legend>
          <div className="fx-template-options">
            <div className="fx-field">
              <label className="fx-label" htmlFor="fx-template-option-surface">
                Surface
              </label>
              <select
                id="fx-template-option-surface"
                className="fx-select"
                value={options.surface}
                onChange={(event) => setOption('surface', event.target.value as TemplateOptions['surface'])}
              >
                <option value="card">Card</option>
                <option value="plain">Plain</option>
              </select>
            </div>

            <div className="fx-field">
              <label className="fx-label" htmlFor="fx-template-option-border">
                Border weight
              </label>
              <select
                id="fx-template-option-border"
                className="fx-select"
                value={options.borderWeight}
                onChange={(event) =>
                  setOption('borderWeight', event.target.value as TemplateOptions['borderWeight'])
                }
              >
                <option value="none">None</option>
                <option value="thin">Thin</option>
                <option value="thick">Thick</option>
              </select>
            </div>

            <div className="fx-field">
              <label className="fx-label" htmlFor="fx-template-option-density">
                Density
              </label>
              <select
                id="fx-template-option-density"
                className="fx-select"
                value={options.density}
                onChange={(event) =>
                  setOption('density', event.target.value as TemplateOptions['density'])
                }
              >
                <option value="comfortable">Comfortable</option>
                <option value="compact">Compact</option>
              </select>
            </div>

            <div className="fx-field">
              <label className="fx-label" htmlFor="fx-template-option-labels">
                Labels
              </label>
              <select
                id="fx-template-option-labels"
                className="fx-select"
                value={options.labelPlacement}
                onChange={(event) =>
                  setOption('labelPlacement', event.target.value as TemplateOptions['labelPlacement'])
                }
              >
                <option value="above">Above the input</option>
                <option value="inline">Beside the input</option>
              </select>
            </div>

            <div className="fx-field">
              <label className="fx-label" htmlFor="fx-template-option-action">
                Action
              </label>
              <select
                id="fx-template-option-action"
                className="fx-select"
                value={options.actionPlacement}
                onChange={(event) =>
                  setOption('actionPlacement', event.target.value as TemplateOptions['actionPlacement'])
                }
              >
                <option value="right">Right</option>
                <option value="left">Left</option>
                <option value="full-width">Full width</option>
              </select>
            </div>
          </div>
        </fieldset>

        <div className="fx-modal__actions">
          <button
            type="button"
            className="fx-button fx-button--primary"
            disabled={!canCreate}
            onClick={() => {
              if (!canCreate) return;
              onCreate({
                name: name.trim(),
                tokens,
                options,
                description: description.trim(),
                ...(overridesCatalogueTheme ? { overridesCatalogueTheme } : {}),
              });
            }}
          >
            Create template
          </button>
          <button type="button" className="fx-button fx-button--secondary" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
