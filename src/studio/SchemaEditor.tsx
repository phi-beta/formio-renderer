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
import { nameFromSchema, validatePastedSchema, type AuthoringIssue } from '../core/authoring/authoring.js';
import type { FormDefinition } from '../core/registry/registry.js';
import type { BUILT_IN_TEMPLATES } from '../core/theme/templates.js';
import { LastSavedLabel, SaveStateView } from './SaveStateView.js';
import { EditorFormHeading } from './EditorFormHeading.js';
import { IDLE_SAVE_STATE, type EditorSaveState } from './save-state.js';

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

/** The paste-a-schema editor. */
export function SchemaEditor({
  form,
  onSave,
  onDirty,
  templates,
  saveState = { state: IDLE_SAVE_STATE, dirty: false },
}: SchemaEditorProps): ReactNode {
  const [name, setName] = useState(form?.name ?? '');
  const [description, setDescription] = useState(form?.description ?? '');
  const [text, setText] = useState(() =>
    form ? JSON.stringify(form.schema, null, 2) : '',
  );

  // An EMPTY editor is the starting state, not a mistake.
  //
  // The validator is right that '' is not valid JSON - but reporting
  // that to someone who has not typed anything yet reads as "this is
  // broken", and it puts an error on screen before the user has done
  // anything. The issues appear as soon as there is something to
  // report on.
  const isEmpty = text.trim().length === 0;

  const validation = useMemo(() => validatePastedSchema(text), [text]);
  const shownIssues = isEmpty ? [] : validation.issues;
  const shownErrors = shownIssues.filter((issue) => issue.severity === 'error');
  const shownWarnings = shownIssues.filter((issue) => issue.severity === 'warning');

  const handleText = (value: string): void => {
    setText(value);
    onDirty(value !== (form ? JSON.stringify(form.schema, null, 2) : ''));

    // A pasted form.io schema carries its OWN name and title. If the
    // author has not typed one, take it from the schema.
    //
    // Without this, pasting a complete, valid form still leaves the
    // Save button disabled - and the button gives no reason why. The
    // author is left guessing whether their JSON is wrong when it is
    // not: the missing thing is the form's NAME, which was in the
    // document they pasted all along.
    //
    // Only fills an EMPTY field. Once the author has typed a name, it
    // is theirs and we never overwrite it.
    if (!name.trim()) {
      const fromSchema = nameFromSchema(value);
      if (fromSchema) setName(fromSchema);
    }
  };

  const canSave = name.trim().length > 0 && validation.ok;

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
      </div>

      {/*
        THE FIRST-RUN STATE.

        With no form selected, the editor was an empty textarea with a
        placeholder. It says nothing about what the studio is or what
        to do next, so a person arriving for the first time is looking
        at a blank box and a schema they have to already know.

        This says what to do, and it says the escape hatch is real: the
        PASTE path is the way in, and the structured editor is for
        when the schema is one the paste path cannot express.
      */}
      {!form ? (
        <div className="fx-first-run">
          <h3 className="fx-first-run__title">Start a form</h3>
          <p className="fx-first-run__body">
            Paste a Form.io schema below, or pick one of the sample forms on the
            left to see what a finished form looks like. The paste path is the
            escape hatch: anything the structured editor cannot express, you
            can still paste.
          </p>
        </div>
      ) : null}

      <label className="fx-field">
        <span className="fx-label">Form.io JSON</span>
        <textarea
          className="fx-input fx-textarea fx-code"
          spellCheck={false}
          rows={18}
          value={text}
          onChange={(event) => handleText(event.target.value)}
          placeholder='{ "title": "My form", "type": "form", "display": "form", "components": [ … ] }'
          aria-describedby={shownIssues.length > 0 ? 'fx-paste-issues' : undefined}
        />
      </label>

      {shownIssues.length > 0 ? (
        <div id="fx-paste-issues" className="fx-issues">
          <h3 className="fx-issues__title">
            {shownErrors.length > 0 ? `${shownErrors.length} problem${shownErrors.length === 1 ? '' : 's'}` : ''}
            {shownErrors.length > 0 && shownWarnings.length > 0 ? ', ' : ''}
            {shownWarnings.length > 0 ? `${shownWarnings.length} warning${shownWarnings.length === 1 ? '' : 's'}` : ''}
          </h3>
          <ul className="fx-issues__list">
            {shownIssues.map((issue, index) => (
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
          disabled={!canSave || saveState.state.status === 'saving'}
          onClick={() => {
            if (!validation.schema) return;
            onSave(name, validation.schema, description, form?.templateId ?? templates[0]!.id);
            onDirty(false);
          }}
        >
          {saveState.state.status === 'saving'
            ? 'Saving…'
            : form
              ? 'Save form'
              : 'Create form'}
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
