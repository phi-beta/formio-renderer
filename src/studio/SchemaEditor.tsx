/**
 * The schema editor — the PASTE authoring path.
 *
 * A textarea holding a Form.io JSON document, with live validation. The
 * validation runs on every change (debounced by the caller through
 * `useMemo` over the text), so the user sees the problems before they try
 * to save.
 *
 * The editor does NOT reformat the user's JSON. What they pasted is what
 * they get; the editor only reports on it.
 */

import { useMemo, useState, type ReactNode } from 'react';
import { validatePastedSchema, type AuthoringIssue } from '../core/authoring/authoring.js';
import type { FormDefinition } from '../core/registry/registry.js';
import type { BUILT_IN_TEMPLATES } from '../core/theme/templates.js';

/** Props for the schema editor. */
export interface SchemaEditorProps {
  /** The form being edited, or undefined for a new form. */
  form: FormDefinition | undefined;
  /** Called with the form's new state when the user saves. */
  onSave: (name: string, schema: unknown, description: string, templateId: string) => void;
  /** Called when the editor's content changes. */
  onDirty: (dirty: boolean) => void;
  /** The available templates. */
  templates: typeof BUILT_IN_TEMPLATES;
}

/** The paste-a-schema editor. */
export function SchemaEditor({ form, onSave, onDirty, templates }: SchemaEditorProps): ReactNode {
  const [name, setName] = useState(form?.name ?? '');
  const [description, setDescription] = useState(form?.description ?? '');
  const [text, setText] = useState(() =>
    form ? JSON.stringify(form.schema, null, 2) : '',
  );

  const validation = useMemo(() => validatePastedSchema(text), [text]);
  const errors = validation.issues.filter((issue) => issue.severity === 'error');
  const warnings = validation.issues.filter((issue) => issue.severity === 'warning');

  const handleText = (value: string): void => {
    setText(value);
    onDirty(value !== (form ? JSON.stringify(form.schema, null, 2) : ''));
  };

  const canSave = name.trim().length > 0 && validation.ok;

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
      </div>

      <label className="fx-field">
        <span className="fx-label">Form.io JSON</span>
        <textarea
          className="fx-input fx-textarea fx-code"
          spellCheck={false}
          rows={18}
          value={text}
          onChange={(event) => handleText(event.target.value)}
          placeholder='{ "title": "My form", "type": "form", "display": "form", "components": [ … ] }'
          aria-describedby={validation.issues.length > 0 ? 'fx-paste-issues' : undefined}
        />
      </label>

      {validation.issues.length > 0 ? (
        <div id="fx-paste-issues" className="fx-issues">
          <h3 className="fx-issues__title">
            {errors.length > 0 ? `${errors.length} problem${errors.length === 1 ? '' : 's'}` : ''}
            {errors.length > 0 && warnings.length > 0 ? ', ' : ''}
            {warnings.length > 0 ? `${warnings.length} warning${warnings.length === 1 ? '' : 's'}` : ''}
          </h3>
          <ul className="fx-issues__list">
            {validation.issues.map((issue, index) => (
              <IssueRow key={`${issue.code}-${index}`} issue={issue} />
            ))}
          </ul>
        </div>
      ) : null}

      <div className="fx-actions">
        <button
          type="button"
          className="fx-button fx-button--primary"
          disabled={!canSave}
          onClick={() => {
            if (!validation.schema) return;
            onSave(name, validation.schema, description, form?.templateId ?? templates[0]!.id);
            onDirty(false);
          }}
        >
          {form ? 'Save form' : 'Create form'}
        </button>
        {form ? (
          <button
            type="button"
            className="fx-button fx-button--secondary"
            onClick={() => {
              setText(JSON.stringify(form.schema, null, 2));
              setName(form.name);
              setDescription(form.description);
              onDirty(false);
            }}
          >
            Revert
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** One issue row. */
export function IssueRow({ issue }: { issue: AuthoringIssue }): ReactNode {
  return (
    <li className="fx-issues__item" data-severity={issue.severity}>
      <span className="fx-issues__severity">{issue.severity === 'error' ? 'Error' : 'Warning'}</span>
      <span className="fx-issues__message">{issue.message}</span>
      {issue.path ? <code className="fx-issues__path">{issue.path}</code> : null}
    </li>
  );
}
