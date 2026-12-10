/**
 * The generate panel — the LLM authoring path.
 *
 * The panel owns the BRIEF and the call; the model is the caller's. The
 * studio never imports an LLM client, never holds a credential and never
 * decides which model to use — the consumer passes a `generate` function and
 * this panel calls it.
 *
 * The draft the model returns is validated by `schemaFromLlmDraft`, which
 * is the SAME validation the paste path uses. A model cannot produce a form
 * that skips the checks.
 */

import { useState, type ReactNode } from 'react';
import { schemaFromLlmDraft, type AuthoringIssue } from '../core/authoring/authoring.js';
import type { FormDefinition } from '../core/registry/registry.js';
import { IssueRow } from './SchemaEditor.js';
import type { BUILT_IN_TEMPLATES } from '../core/theme/templates.js';
import { LastSavedLabel, SaveStateView } from './SaveStateView.js';
import { EditorFormHeading } from './EditorFormHeading.js';
import { IDLE_SAVE_STATE, type EditorSaveState } from './save-state.js';

/** Props for the generate panel. */
export interface GeneratePanelProps {
  /** The form being edited, or undefined for a new form. */
  form: FormDefinition | undefined;
  /** Turns a brief into a form draft. Supplied by the caller. */
  generate?: (brief: string) => Promise<unknown>;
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

/** The generate-with-AI panel. */
export function GeneratePanel({
  form,
  generate,
  onSave,
  onDirty,
  templates,
  saveState = { state: IDLE_SAVE_STATE, dirty: false },
}: GeneratePanelProps): ReactNode {
  const [brief, setBrief] = useState('');
  const [running, setRunning] = useState(false);
  const [issues, setIssues] = useState<AuthoringIssue[]>([]);
  const [error, setError] = useState<string | undefined>(undefined);
  const [draft, setDraft] = useState<{ title: string; schema: unknown } | undefined>(undefined);

  const handleGenerate = async (): Promise<void> => {
    if (!generate || brief.trim().length === 0) return;
    setRunning(true);
    setError(undefined);
    setIssues([]);
    try {
      const raw = await generate(brief);
      const result = schemaFromLlmDraft(raw);
      setIssues(result.issues);
      if (result.schema && result.ok) {
        const title =
          (result.draft?.title as string | undefined) ??
          (typeof raw === 'object' && raw !== null
            ? String((raw as Record<string, unknown>).title ?? 'Generated form')
            : 'Generated form');
        setDraft({ title, schema: result.schema });
        onDirty(true);
      } else {
        setDraft(undefined);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      setDraft(undefined);
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="fx-author">
      <EditorFormHeading form={form} mode="generator" />
      {!generate ? (
        /*
          THE EMPTY STATE IS USER-FACING.

          It used to say: "No generator is configured. Pass a
          `generate` function to the studio to enable this path — the
          studio does not call a model itself, so the caller keeps
          control of the model, the credentials and the cost."

          That is developer-facing prose in a user-facing surface. It
          names a function, a parameter and an architectural
          decision, and it says nothing about what the PERSON can do.
          A person who clicked "Generate with AI" and got that was
          left with the impression that the studio was broken.

          What the person needs to know is that generating needs a
          model, that this studio does not have one, and what they
          can do instead. The developer's note belongs in the
          studio's source, not in its face.
        */
        <div className="fx-notice fx-notice--calm">
          <p className="fx-notice__title">Generating needs a model</p>
          <p>
            This studio has no model connected, so it cannot write a form for you. You can still
            build one by hand — paste a Form.io schema, or use the structured editor.
          </p>
        </div>
      ) : null}

      <label className="fx-field">
        <span className="fx-label">Describe the form you want</span>
        <textarea
          className="fx-input fx-textarea"
          rows={5}
          value={brief}
          placeholder="A race registration form collecting entrant details, contact information and emergency contact."
          onChange={(event) => setBrief(event.target.value)}
        />
      </label>

      <div className="fx-actions">
        <button
          type="button"
          className="fx-button fx-button--primary"
          disabled={!generate || running || brief.trim().length === 0}
          onClick={() => void handleGenerate()}
        >
          {running ? 'Generating…' : 'Generate form'}
        </button>
      </div>

      {error ? (
        <p className="fx-studio__error" role="alert">
          {error}
        </p>
      ) : null}

      {issues.length > 0 ? (
        <div className="fx-issues">
          <h3 className="fx-issues__title">Problems with the generated form</h3>
          <ul className="fx-issues__list">
            {issues.map((issue, index) => (
              <IssueRow key={`${issue.code}-${index}`} issue={issue} />
            ))}
          </ul>
        </div>
      ) : null}

      {draft ? (
        <div className="fx-actions">
          {/*
            THE SAVE STATE, DIRECTLY ABOVE THE BUTTON.

            The banner used to be a sibling of the studio's grid, so
            it landed at the very bottom of the page - 5,615 px below
            the button it describes. It belongs HERE, next to the
            thing it is about.
          */}
          <SaveStateView
            state={saveState.state}
            dirty={saveState.dirty}
            {...(form?.name ? { formName: form.name } : {})}
          />
          {/*
            THE LAST-SAVED TIME. The generate panel has no name field
            of its own - the draft carries the title - so the time
            sits with the save state rather than beside a name.
          */}
          <LastSavedLabel {...(saveState.lastSavedAt ? { lastSavedAt: saveState.lastSavedAt } : {})} />
          <button
            type="button"
            className="fx-button fx-button--primary"
            disabled={saveState.state.status === 'saving'}
            onClick={() => {
              onSave(draft.title, draft.schema, '', templates[0]!.id);
              onDirty(false);
            }}
          >
            {saveState.state.status === 'saving'
              ? 'Saving…'
              : form
                ? 'Replace this form'
                : 'Create form from the draft'}
          </button>
          <span className="fx-notice">
            The generated schema passed validation. Review it in the Paste JSON tab before saving.
          </span>
        </div>
      ) : null}
    </div>
  );
}
