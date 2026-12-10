/**
 * The freeform editor — the FREEFORM authoring path.
 *
 * A structured field list, rather than raw JSON. Each row is a field
 * with a label, a type, a section and the properties that type
 * supports; the rows are assembled into a schema by the deterministic
 * builder in `core/authoring`.
 *
 * The editor's contract with the builder is that the builder is the
 * single source of truth for how a field list becomes a schema. The
 * editor never writes JSON itself — it writes a `FormSpec` and lets
 * the builder produce the schema, so the freeform path and the LLM path
 * cannot diverge.
 *
 * This is NOT a WYSIWYG canvas. There are no draggable boxes and no
 * free positioning. What there is instead:
 *
 *   - every field type the renderer can actually draw;
 *   - a section per field, so a form has structure;
 *   - the properties each type supports (rows on a textarea, options
 *     on a select, a prefix on a number);
 *   - a condition per field, so a field can appear only when another
 *     field says so.
 *
 * The condition editor emits form.io's own conditional - the simple
 * form for one comparison, JSON Logic for more - so a form authored
 * here and one authored in form.io are the same thing.
 */

import { useMemo, useState, type ReactNode } from 'react';
import {
  buildSchemaFromSpec,
  CONDITION_OPERATORS,
  operatorNeedsValue,
  type ConditionOperator,
  type ConditionSpec,
  type FieldSpec,
  type FormSpec,
} from '../core/authoring/authoring.js';
import {
  LAYOUT_COMPONENT_TYPES,
  SUPPORTED_COMPONENT_TYPES,
  type SupportedComponentType,
} from '../core/schema/component-types.js';
import type { FormDefinition } from '../core/registry/registry.js';
import { IssueRow } from './SchemaEditor.js';
import type { BUILT_IN_TEMPLATES } from '../core/theme/templates.js';
import { LastSavedLabel, SaveStateView } from './SaveStateView.js';
import { EditorFormHeading } from './EditorFormHeading.js';
import { componentTypeDescription, componentTypeLabel } from './component-type-labels.js';
import { IDLE_SAVE_STATE, type EditorSaveState } from './save-state.js';

/**
 * The field types the editor offers.
 *
 * Only types the renderer can actually DRAW. A type that renders an
 * "not yet implemented" notice is not offered - offering it would
 * promise a field the form cannot show.
 */
const OFFERED_TYPES: SupportedComponentType[] = [
  'textfield',
  'textarea',
  'email',
  'password',
  'url',
  'phoneNumber',
  'number',
  'currency',
  'checkbox',
  'radio',
  'selectboxes',
  'select',
  'datetime',
  'day',
  'time',
  'file',
  'signature',
  'survey',
  'hidden',
];

/** The types whose values are chosen from a list. */
const CHOICE_TYPES: readonly SupportedComponentType[] = ['select', 'radio', 'selectboxes'];

/** The types that carry a number of rows. */
const ROW_TYPES: readonly SupportedComponentType[] = ['textarea'];

/** The types that carry a prefix and a suffix. */
const PREFIX_TYPES: readonly SupportedComponentType[] = ['number', 'currency'];

/** The types that carry a minimum and a maximum. */
export const NUMBER_TYPES: readonly SupportedComponentType[] = ['number', 'currency'];

/** Props for the freeform editor. */
export interface FreeformEditorProps {
  /** The form being edited, or undefined for a new form. */
  form: FormDefinition | undefined;
  /** Called when the user saves. */
  onSave: (name: string, schema: unknown, description: string, templateId: string) => void;
  /** Called when the editor's content changes. */
  onDirty: (dirty: boolean) => void;
  /** The available templates. */
  templates: typeof BUILT_IN_TEMPLATES;
  /**
   * What the save is doing, and whether there is unsaved work.
   *
   * The studio owns the write, so it owns the outcome. The editor
   * renders it next to the Save button, because that is where the
   * person is looking when they ask "did that work?".
   *
   * Optional, so the editor can still be used on its own.
   */
  saveState?: EditorSaveState;
}

/** The freeform editor. */
export function FreeformEditor({
  form,
  onSave,
  onDirty,
  templates,
  saveState = { state: IDLE_SAVE_STATE, dirty: false },
}: FreeformEditorProps): ReactNode {
  const [name, setName] = useState(form?.name ?? '');
  const [description, setDescription] = useState(form?.description ?? '');
  const [wizard, setWizard] = useState(false);
  const [fields, setFields] = useState<FieldSpec[]>(() => readFieldsFrom(form));
  /** The field whose advanced properties are open. */
  const [expanded, setExpanded] = useState<number | undefined>(undefined);

  const spec: FormSpec = useMemo(
    () => ({ title: name || 'Untitled form', description, wizard, fields }),
    [name, description, wizard, fields],
  );

  const built = useMemo(() => buildSchemaFromSpec(spec), [spec]);

  // The sections offered in the dropdown: the ones already in use,
  // plus the form's own title.
  const sections = useMemo(() => {
    const used = new Set<string>();
    for (const field of fields) {
      if (field.section && field.section.trim()) used.add(field.section.trim());
    }
    return [...used];
  }, [fields]);

  const updateField = (index: number, changes: Partial<FieldSpec>): void => {
    setFields((current) => current.map((field, i) => (i === index ? { ...field, ...changes } : field)));
    onDirty(true);
  };

  const removeField = (index: number): void => {
    setFields((current) => current.filter((_, i) => i !== index));
    if (expanded === index) setExpanded(undefined);
    onDirty(true);
  };

  const moveField = (index: number, delta: number): void => {
    setFields((current) => {
      const next = [...current];
      const target = index + delta;
      if (target < 0 || target >= next.length) return current;
      const [moved] = next.splice(index, 1);
      if (moved === undefined) return current;
      next.splice(target, 0, moved);
      return next;
    });
    onDirty(true);
  };

  const addField = (): void => {
    setFields((current) => [...current, { label: '', type: 'textfield' }]);
    onDirty(true);
  };

  return (
    <div className="fx-author">
      <EditorFormHeading form={form} mode="editor" />
      <div className="fx-author__meta">
        <label className="fx-field">
          <span className="fx-label">Name</span>
          <input
            className="fx-input"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              onDirty(true);
            }}
          />
          {/*
            THE LAST-SAVED TIME, BESIDE THE NAME.

            "Last saved HH:MM" answers a different question from the
            banner: the banner says "you have unsaved work", this says
            "the version below is the one you saved at 14:32". It
            belongs beside the name, because the name is what
            identifies the form.
          */}
          <LastSavedLabel {...(saveState.lastSavedAt ? { lastSavedAt: saveState.lastSavedAt } : {})} />
        </label>

        <label className="fx-field">
          <span className="fx-label">Description</span>
          <input
            className="fx-input"
            value={description}
            onChange={(event) => {
              setDescription(event.target.value);
              onDirty(true);
            }}
          />
        </label>

        <label className="fx-field fx-field--inline">
          <input
            type="checkbox"
            checked={wizard}
            onChange={(event) => {
              setWizard(event.target.checked);
              onDirty(true);
            }}
          />
          <span className="fx-label">Multi-page wizard</span>
        </label>
      </div>

      <fieldset className="fx-fieldset">
        <legend className="fx-legend">Fields</legend>

        {fields.length === 0 ? (
          <p className="fx-studio__empty">No fields yet. Add one below.</p>
        ) : null}

        <ul className="fx-field-list">
          {fields.map((field, index) => {
            const type = field.type ?? 'textfield';
            const isOpen = expanded === index;
            const hasAdvanced =
              CHOICE_TYPES.includes(type) ||
              ROW_TYPES.includes(type) ||
              PREFIX_TYPES.includes(type) ||
              NUMBER_TYPES.includes(type) ||
              (field.conditions?.length ?? 0) > 0;

            return (
              <li key={index} className="fx-field-list__item">
                <div className="fx-field-list__row">
                  <label className="fx-field fx-field--grow fx-field-list__label">
                    <span className="fx-label">Label</span>
                    <input
                      className="fx-input"
                      value={field.label}
                      onChange={(event) => updateField(index, { label: event.target.value })}
                    />
                  </label>

                  <label className="fx-field fx-field-list__type">
                    <span className="fx-label">Type</span>
                    <select
                      className="fx-input"
                      value={type}
                      onChange={(event) =>
                        updateField(index, { type: event.target.value as SupportedComponentType })
                      }
                    >
                      {/*
                        THE LABEL IS HUMAN; THE VALUE IS STILL
                        form.io's KEY.

                        The option's value stays the component type
                        unchanged - that is what goes into the schema,
                        and a form authored here has to be a form
                        form.io can open. Only the text a person reads
                        changes.

                        The description goes in the option's title,
                        so it is available on hover without making the
                        dropdown itself taller than it needs to be.
                      */}
                      {OFFERED_TYPES.map((offered) => (
                        <option
                          key={offered}
                          value={offered}
                          title={componentTypeDescription(offered)}
                        >
                          {componentTypeLabel(offered)}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="fx-field fx-field-list__section">
                    <span className="fx-label">Section</span>
                    <input
                      className="fx-input"
                      list="fx-author-sections"
                      placeholder={name || 'Untitled form'}
                      value={field.section ?? ''}
                      onChange={(event) => updateField(index, { section: event.target.value })}
                    />
                  </label>

                  <label className="fx-field fx-field--checkbox fx-field-list__required">
                    <input
                      type="checkbox"
                      checked={field.required === true}
                      onChange={(event) => updateField(index, { required: event.target.checked })}
                    />
                    <span className="fx-label">Required</span>
                  </label>

                  <div className="fx-field-list__tools">
                    <button
                      type="button"
                      className="fx-form-list__delete"
                      title="Move up"
                      aria-label={`Move field ${index + 1} up`}
                      disabled={index === 0}
                      onClick={() => moveField(index, -1)}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="fx-form-list__delete"
                      title="Move down"
                      aria-label={`Move field ${index + 1} down`}
                      disabled={index === fields.length - 1}
                      onClick={() => moveField(index, 1)}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      className="fx-form-list__delete"
                      title="Remove"
                      aria-label={`Remove field ${index + 1}`}
                      onClick={() => removeField(index)}
                    >
                      ×
                    </button>
                  </div>

                  {hasAdvanced ? (
                    <button
                      type="button"
                      className="fx-button fx-button--secondary fx-button--small fx-field-list__more"
                      aria-expanded={isOpen}
                      onClick={() => setExpanded(isOpen ? undefined : index)}
                    >
                      {isOpen ? 'Fewer options' : 'More options'}
                    </button>
                  ) : null}
                </div>

                {isOpen ? (
                  <div className="fx-field-list__advanced">
                    <FieldOptions
                      field={field}
                      index={index}
                      fields={fields}
                      onChange={(changes) => updateField(index, changes)}
                    />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>

        <datalist id="fx-author-sections">
          {sections.map((section) => (
            <option key={section} value={section} />
          ))}
        </datalist>

        <button
          type="button"
          className="fx-button fx-button--secondary fx-button--small"
          onClick={addField}
        >
          Add field
        </button>
      </fieldset>

      {built.issues.length > 0 ? (
        <div className="fx-issues">
          <h3 className="fx-issues__title">Problems</h3>
          <ul className="fx-issues__list">
            {built.issues.map((issue, index) => (
              <IssueRow key={`${issue.code}-${index}`} issue={issue} />
            ))}
          </ul>
        </div>
      ) : null}

      {/*
        THE SAVE STATE, DIRECTLY ABOVE THE BUTTON.

        The banner used to be a sibling of the studio's grid, so it
        landed at the very bottom of the page - 5,615 px below the
        button it describes. It belongs HERE, next to the thing it is
        about.
      */}
      <SaveStateView
        state={saveState.state}
        dirty={saveState.dirty}
        {...(form?.name ? { formName: form.name } : {})}
      />

      <div className="fx-actions">
        <button
          type="button"
          className="fx-button fx-button--primary"
          disabled={!built.ok || name.trim().length === 0 || saveState.state.status === 'saving'}
          onClick={() => {
            if (!built.schema) return;
            onSave(name, built.schema, description, form?.templateId ?? templates[0]!.id);
            onDirty(false);
          }}
        >
          {saveState.state.status === 'saving'
            ? 'Saving…'
            : form
              ? 'Save form'
              : 'Create form'}
        </button>
      </div>
    </div>
  );
}

/** The advanced properties of one field. */
function FieldOptions({
  field,
  index,
  fields,
  onChange,
}: {
  field: FieldSpec;
  index: number;
  fields: readonly FieldSpec[];
  onChange: (changes: Partial<FieldSpec>) => void;
}): ReactNode {
  const type = field.type ?? 'textfield';
  const conditions = field.conditions ?? [];

  return (
    <>
      <div className="fx-field-list__options">
        <label className="fx-field">
          <span className="fx-label">Help text</span>
          <input
            className="fx-input"
            value={field.description ?? ''}
            onChange={(event) => onChange({ description: event.target.value })}
          />
        </label>

        <label className="fx-field">
          <span className="fx-label">Placeholder</span>
          <input
            className="fx-input"
            value={field.placeholder ?? ''}
            onChange={(event) => onChange({ placeholder: event.target.value })}
          />
        </label>

        {CHOICE_TYPES.includes(type) || type === 'survey' ? (
          <label className="fx-field fx-field--grow">
            <span className="fx-label">Options (one per line)</span>
            <textarea
              className="fx-input fx-textarea"
              rows={3}
              value={(field.options ?? []).join('\n')}
              onChange={(event) =>
                onChange({
                  options: event.target.value
                    .split('\n')
                    .map((option) => option.trim())
                    .filter((option) => option !== ''),
                })
              }
            />
          </label>
        ) : null}

        {type === 'survey' ? (
          <label className="fx-field fx-field--grow">
            <span className="fx-label">Questions (one per line)</span>
            <textarea
              className="fx-input fx-textarea"
              rows={3}
              value={(field.questions ?? []).map((question) => question.label).join('\n')}
              onChange={(event) =>
                onChange({
                  questions: event.target.value
                    .split('\n')
                    .map((label) => label.trim())
                    .filter((label) => label !== '')
                    .map((label) => ({
                      label,
                      value: label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
                    })),
                })
              }
            />
            <span className="fx-label fx-label--hint">
              Each question is answered from the options above.
            </span>
          </label>
        ) : null}

        {CHOICE_TYPES.includes(type) ? (
          <label className="fx-field fx-field--checkbox">
            <input
              type="checkbox"
              checked={field.multiple === true}
              onChange={(event) => onChange({ multiple: event.target.checked })}
            />
            <span className="fx-label">Allow more than one</span>
          </label>
        ) : null}

        {ROW_TYPES.includes(type) ? (
          <label className="fx-field">
            <span className="fx-label">Rows</span>
            <input
              className="fx-input"
              type="number"
              min={1}
              value={field.rows ?? 4}
              onChange={(event) =>
                onChange({ rows: event.target.value ? Number(event.target.value) : undefined })
              }
            />
          </label>
        ) : null}

        {PREFIX_TYPES.includes(type) ? (
          <>
            <label className="fx-field">
              <span className="fx-label">Prefix</span>
              <input
                className="fx-input"
                value={field.prefix ?? ''}
                onChange={(event) => onChange({ prefix: event.target.value })}
              />
            </label>
            <label className="fx-field">
              <span className="fx-label">Suffix</span>
              <input
                className="fx-input"
                value={field.suffix ?? ''}
                onChange={(event) => onChange({ suffix: event.target.value })}
              />
            </label>
          </>
        ) : null}

        {NUMBER_TYPES.includes(type) ? (
          <>
            <label className="fx-field">
              <span className="fx-label">Minimum</span>
              <input
                className="fx-input"
                type="number"
                value={field.min ?? ''}
                onChange={(event) =>
                  onChange({
                    min: event.target.value === '' ? undefined : Number(event.target.value),
                  })
                }
              />
            </label>
            <label className="fx-field">
              <span className="fx-label">Maximum</span>
              <input
                className="fx-input"
                type="number"
                value={field.max ?? ''}
                onChange={(event) =>
                  onChange({
                    max: event.target.value === '' ? undefined : Number(event.target.value),
                  })
                }
              />
            </label>
          </>
        ) : null}

        <label className="fx-field">
          <span className="fx-label">Default value</span>
          <input
            className="fx-input"
            value={field.defaultValue === undefined ? '' : String(field.defaultValue)}
            onChange={(event) =>
              onChange({ defaultValue: event.target.value === '' ? undefined : event.target.value })
            }
          />
        </label>

        <label className="fx-field fx-field--checkbox">
          <input
            type="checkbox"
            checked={field.hidden === true}
            onChange={(event) => onChange({ hidden: event.target.checked })}
          />
          <span className="fx-label">Hidden</span>
        </label>

        <label className="fx-field fx-field--checkbox">
          <input
            type="checkbox"
            checked={field.readOnly === true}
            onChange={(event) => onChange({ readOnly: event.target.checked })}
          />
          <span className="fx-label">Read only</span>
        </label>
      </div>

      {/*
        The CONDITIONS.

        A field's visibility is form.io's own conditional. One
        comparison uses the simple form; more than one needs JSON
        Logic, because the simple form can only express one
        comparison.
      */}
      <fieldset className="fx-fieldset fx-fieldset--nested">
        <legend className="fx-legend">Visible when</legend>

        {conditions.length === 0 ? (
          <p className="fx-studio__empty">Always visible.</p>
        ) : null}

        {conditions.map((condition, conditionIndex) => (
          <div key={conditionIndex} className="fx-field-list__condition">
            <label className="fx-field">
              <span className="fx-label">Field</span>
              <select
                className="fx-input"
                value={condition.field}
                onChange={(event) => updateCondition(conditionIndex, { field: event.target.value })}
              >
                <option value="">Choose a field…</option>
                {fields
                  .filter((_candidate, candidateIndex) => candidateIndex !== index)
                  .map((candidate, candidateIndex) => (
                    <option key={candidateIndex} value={candidate.key ?? slugOf(candidate.label)}>
                      {candidate.label || `Field ${candidateIndex + 1}`}
                    </option>
                  ))}
              </select>
            </label>

            <label className="fx-field">
              <span className="fx-label">is</span>
              <select
                className="fx-input"
                value={condition.operator}
                onChange={(event) =>
                  updateCondition(conditionIndex, {
                    operator: event.target.value as ConditionOperator,
                  })
                }
              >
                {CONDITION_OPERATORS.map((operator) => (
                  <option key={operator} value={operator}>
                    {OPERATOR_LABELS[operator] ?? operator}
                  </option>
                ))}
              </select>
            </label>

            {operatorNeedsValue(condition.operator) ? (
              <label className="fx-field">
                <span className="fx-label">Value</span>
                <input
                  className="fx-input"
                  value={condition.value === undefined ? '' : String(condition.value)}
                  onChange={(event) =>
                    updateCondition(conditionIndex, { value: event.target.value })
                  }
                />
              </label>
            ) : null}

            <button
              type="button"
              className="fx-form-list__delete"
              aria-label={`Remove condition ${conditionIndex + 1}`}
              onClick={() =>
                onChange({ conditions: conditions.filter((_, i) => i !== conditionIndex) })
              }
            >
              ×
            </button>
          </div>
        ))}

        <button
          type="button"
          className="fx-button fx-button--secondary fx-button--small"
          onClick={() =>
            onChange({
              conditions: [
                ...conditions,
                { field: '', operator: '==', value: '' },
              ],
            })
          }
        >
          Add condition
        </button>
      </fieldset>
    </>
  );

  function updateCondition(conditionIndex: number, changes: Partial<ConditionSpec>): void {
    onChange({
      conditions: conditions.map((condition, i) =>
        i === conditionIndex ? { ...condition, ...changes } : condition,
      ),
    });
  }
}

/** How the operators are named in the editor. */
const OPERATOR_LABELS: Record<ConditionOperator, string> = {
  '==': 'is',
  '!=': 'is not',
  '>': 'is greater than',
  '>=': 'is at least',
  '<': 'is less than',
  '<=': 'is at most',
  in: 'is one of',
  contains: 'contains',
  truthy: 'is filled in',
  falsy: 'is empty',
};

/** A label's slug, matching the builder's own derivation. */
function slugOf(label: string): string {
  return label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Reads a form's fields back out of its schema.
 *
 * A form authored as JSON and reopened in the freeform editor should show
 * its fields, not an empty list. This reads the schema's structure — not
 * every Form.io feature — and produces the field list the editor can
 * represent. A form with components the freeform editor cannot express is
 * still listed; it simply loses the parts the editor has no control for.
 */
export function readFieldsFrom(form: FormDefinition | undefined): FieldSpec[] {
  if (!form || typeof form.schema !== 'object' || form.schema === null) return [];
  const schema = form.schema as Record<string, unknown>;
  if (!Array.isArray(schema.components)) return [];

  const out: FieldSpec[] = [];
  const walk = (components: unknown[], section: string | undefined): void => {
    for (const item of components) {
      if (typeof item !== 'object' || item === null) continue;
      const component = item as Record<string, unknown>;
      const type = typeof component.type === 'string' ? component.type : '';

      if (type === 'panel') {
        // A panel is a SECTION. Its title is the section its children
        // sit in, so a form authored as JSON and reopened here keeps its
        // structure.
        const title =
          typeof component.title === 'string' && component.title.trim()
            ? component.title.trim()
            : undefined;
        if (Array.isArray(component.components)) walk(component.components, title);
        continue;
      }

      // A button is an ACTION - it triggers behaviour and holds no
      // data - so it is not a field. The submit button the builder
      // adds would otherwise come back as an empty field.
      const isField =
        type === 'button'
          ? false
          : type !== '' &&
            SUPPORTED_COMPONENT_TYPES.includes(type as SupportedComponentType) &&
            !(LAYOUT_COMPONENT_TYPES as readonly string[]).includes(type);

      if (isField) {
        const validate = (component.validate ?? {}) as Record<string, unknown>;
        const values = Array.isArray(component.values) ? component.values : undefined;
        out.push({
          label: typeof component.label === 'string' ? component.label : '',
          type: type as SupportedComponentType,
          key: typeof component.key === 'string' ? component.key : undefined,
          required: validate.required === true,
          description: typeof component.description === 'string' ? component.description : undefined,
          placeholder:
            typeof component.placeholder === 'string' ? component.placeholder : undefined,
          section,
          options: values?.map((value) =>
            typeof value === 'object' && value !== null
              ? String((value as Record<string, unknown>).label ?? '')
              : String(value),
          ),
          defaultValue:
            typeof component.defaultValue === 'string' ||
            typeof component.defaultValue === 'number' ||
            typeof component.defaultValue === 'boolean'
              ? component.defaultValue
              : undefined,
          multiple: component.multiple === true ? true : undefined,
          rows: typeof component.rows === 'number' ? component.rows : undefined,
          prefix: typeof component.prefix === 'string' ? component.prefix : undefined,
          suffix: typeof component.suffix === 'string' ? component.suffix : undefined,
          hidden: component.hidden === true ? true : undefined,
          readOnly: component.readOnly === true ? true : undefined,
          persistent: component.persistent === false ? false : undefined,
          min: typeof validate.min === 'number' ? validate.min : undefined,
          max: typeof validate.max === 'number' ? validate.max : undefined,
          step: typeof component.step === 'number' ? component.step : undefined,
        });
      }

      if (Array.isArray(component.components)) walk(component.components, section);
      if (Array.isArray(component.columns)) {
        for (const column of component.columns) {
          const col = column as Record<string, unknown>;
          if (Array.isArray(col.components)) walk(col.components, section);
        }
      }
    }
  };
  walk(schema.components, undefined);
  return out;
}
