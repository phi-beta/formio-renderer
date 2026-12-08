/**
 * The freeform editor — the FREEFORM authoring path.
 *
 * A structured field list, rather than raw JSON. Each row is a field with a
 * label, a type and a required flag; the rows are assembled into a schema
 * by the deterministic builder in `core/authoring`.
 *
 * The editor's contract with the builder is that the builder is the single
 * source of truth for how a field list becomes a schema. The editor never
 * writes JSON itself — it writes a `FormSpec` and lets the builder produce
 * the schema, so the freeform path and the LLM path cannot diverge.
 */

import { useMemo, useState, type ReactNode } from 'react';
import {
  buildSchemaFromSpec,
  type FieldSpec,
  type FormSpec,
} from '../core/authoring/authoring.js';
import { SUPPORTED_COMPONENT_TYPES, type SupportedComponentType } from '../core/schema/component-types.js';
import type { FormDefinition } from '../core/registry/registry.js';
import { IssueRow } from './SchemaEditor.js';
import type { BUILT_IN_TEMPLATES } from '../core/theme/templates.js';

/** The field types offered in the freeform editor. */
const OFFERED_TYPES: SupportedComponentType[] = [
  'textfield',
  'textarea',
  'email',
  'phoneNumber',
  'number',
  'password',
  'checkbox',
  'selectboxes',
  'radio',
  'select',
  'datetime',
  'day',
  'url',
];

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
}

/** The freeform editor. */
export function FreeformEditor({ form, onSave, onDirty, templates }: FreeformEditorProps): ReactNode {
  const [name, setName] = useState(form?.name ?? '');
  const [description, setDescription] = useState(form?.description ?? '');
  const [wizard, setWizard] = useState(false);
  const [fields, setFields] = useState<FieldSpec[]>(() => readFieldsFrom(form));

  const spec: FormSpec = useMemo(
    () => ({ title: name || 'Untitled form', description, wizard, fields }),
    [name, description, wizard, fields],
  );

  const built = useMemo(() => buildSchemaFromSpec(spec), [spec]);

  const updateField = (index: number, changes: Partial<FieldSpec>): void => {
    setFields((current) => current.map((field, i) => (i === index ? { ...field, ...changes } : field)));
    onDirty(true);
  };

  return (
    <div className="fx-author">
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
          {fields.map((field, index) => (
            <li key={index} className="fx-field-list__row">
              <label className="fx-field fx-field--grow">
                <span className="fx-label">Label</span>
                <input
                  className="fx-input"
                  value={field.label}
                  onChange={(event) => updateField(index, { label: event.target.value })}
                />
              </label>

              <label className="fx-field">
                <span className="fx-label">Type</span>
                <select
                  className="fx-input"
                  value={field.type ?? 'textfield'}
                  onChange={(event) =>
                    updateField(index, { type: event.target.value as SupportedComponentType })
                  }
                >
                  {OFFERED_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </label>

              <label className="fx-field fx-field--checkbox">
                <input
                  type="checkbox"
                  checked={field.required === true}
                  onChange={(event) => updateField(index, { required: event.target.checked })}
                />
                <span className="fx-label">Required</span>
              </label>

              <button
                type="button"
                className="fx-form-list__delete"
                aria-label={`Remove field ${index + 1}`}
                onClick={() => {
                  setFields((current) => current.filter((_, i) => i !== index));
                  onDirty(true);
                }}
              >
                ×
              </button>
            </li>
          ))}
        </ul>

        <button
          type="button"
          className="fx-button fx-button--secondary fx-button--small"
          onClick={() => {
            setFields((current) => [...current, { label: '', type: 'textfield' }]);
            onDirty(true);
          }}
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

      <div className="fx-actions">
        <button
          type="button"
          className="fx-button fx-button--primary"
          disabled={!built.ok || name.trim().length === 0}
          onClick={() => {
            if (!built.schema) return;
            onSave(name, built.schema, description, form?.templateId ?? templates[0]!.id);
            onDirty(false);
          }}
        >
          {form ? 'Save form' : 'Create form'}
        </button>
      </div>
    </div>
  );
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
function readFieldsFrom(form: FormDefinition | undefined): FieldSpec[] {
  if (!form || typeof form.schema !== 'object' || form.schema === null) return [];
  const schema = form.schema as Record<string, unknown>;
  if (!Array.isArray(schema.components)) return [];

  const out: FieldSpec[] = [];
  const walk = (components: unknown[]): void => {
    for (const item of components) {
      if (typeof item !== 'object' || item === null) continue;
      const component = item as Record<string, unknown>;
      const type = typeof component.type === 'string' ? component.type : '';

      if (type && SUPPORTED_COMPONENT_TYPES.includes(type as SupportedComponentType)) {
        const validate = (component.validate ?? {}) as Record<string, unknown>;
        const values = Array.isArray(component.values) ? component.values : undefined;
        out.push({
          label: typeof component.label === 'string' ? component.label : '',
          type: type as SupportedComponentType,
          key: typeof component.key === 'string' ? component.key : undefined,
          required: validate.required === true,
          description: typeof component.description === 'string' ? component.description : undefined,
          options: values?.map((value) =>
            typeof value === 'object' && value !== null
              ? String((value as Record<string, unknown>).label ?? '')
              : String(value),
          ),
        });
      }

      if (Array.isArray(component.components)) walk(component.components);
      if (Array.isArray(component.columns)) {
        for (const column of component.columns) {
          const col = column as Record<string, unknown>;
          if (Array.isArray(col.components)) walk(col.components);
        }
      }
    }
  };
  walk(schema.components);
  return out;
}
