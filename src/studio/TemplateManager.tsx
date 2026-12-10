/**
 * The template manager.
 *
 * The template picker could SET a form's template, but there was no way
 * to manage the templates themselves - no way to add one, rename one,
 * duplicate one, or delete one that was no longer wanted. This is that
 * surface: a list of every managed template, with the operations on
 * them.
 *
 * It sits in the studio's aside, above the picker. The picker answers
 * "which template does THIS form use?"; the manager answers "what
 * templates exist, and what can I do to them?". They are different
 * questions and they need different controls.
 *
 * A person who wants to adjust a built-in template DUPLICATES it and
 * edits the copy. The copy is theirs, and deleting it does not affect
 * the original - which is why the built-in templates are marked, and
 * why the manager says so.
 */

import { useState, type ReactNode } from 'react';
import { TemplateSwatch } from './TemplatePicker.js';
import type { TemplateDefinition } from '../core/registry/templates.js';

/** Props for the template manager. */
export interface TemplateManagerProps {
  /** The managed templates. */
  templates: readonly TemplateDefinition[];
  /** Called when a template is renamed. */
  onRename: (id: string, name: string) => void;
  /** Called when a template is duplicated. */
  onDuplicate: (id: string) => void;
  /** Called when a template is deleted. */
  onDelete: (id: string) => void;
  /** Called when a new template is created. */
  onCreate: () => void;
}

/** The template manager. */
export function TemplateManager({
  templates,
  onRename,
  onDuplicate,
  onDelete,
  onCreate,
}: TemplateManagerProps): ReactNode {
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [draftName, setDraftName] = useState('');

  const startRename = (template: TemplateDefinition): void => {
    setEditingId(template.id);
    setDraftName(template.name);
  };

  const commitRename = (): void => {
    if (editingId && draftName.trim() !== '') {
      onRename(editingId, draftName.trim());
    }
    setEditingId(undefined);
    setDraftName('');
  };

  return (
    <section className="fx-template-manager" aria-label="Template library">
      <div className="fx-template-manager__head">
        {/*
          The "Templates" heading is NOT here any more.

          The manager is now inside a "Templates" group, and two
          headings saying the same thing one under the other is
          noise, not hierarchy. The group owns the heading; this
          panel keeps the button that belongs beside it.
        */}
        <button
          type="button"
          className="fx-button fx-button--secondary fx-button--small"
          onClick={onCreate}
        >
          New template
        </button>
      </div>

      <p className="fx-template-manager__hint">
        A template is how a form looks - its colours and its layout. A form
        picks one from the picker below.
      </p>

      <ul className="fx-template-manager__list">
        {templates.map((template) => (
          <li key={template.id} className="fx-template-manager__item">
            {editingId === template.id ? (
              <span className="fx-template-manager__rename">
                <input
                  type="text"
                  className="fx-input fx-input--small"
                  value={draftName}
                  aria-label={`Rename ${template.name}`}
                  onChange={(event) => setDraftName(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') commitRename();
                    if (event.key === 'Escape') setEditingId(undefined);
                  }}
                />
                <button
                  type="button"
                  className="fx-button fx-button--small fx-button--primary"
                  onClick={commitRename}
                >
                  Save
                </button>
              </span>
            ) : (
              <span className="fx-template-manager__row">
                <TemplateSwatch template={template} />
                <span className="fx-template-manager__name">
                  {template.name}
                  {template.builtIn ? (
                    <span className="fx-template-manager__badge">Built-in</span>
                  ) : null}
                </span>
                <span className="fx-template-manager__actions">
                  <button
                    type="button"
                    className="fx-button fx-button--small fx-button--secondary"
                    onClick={() => startRename(template)}
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    className="fx-button fx-button--small fx-button--secondary"
                    onClick={() => onDuplicate(template.id)}
                  >
                    Duplicate
                  </button>
                  <button
                    type="button"
                    className="fx-button fx-button--small fx-button--danger"
                    onClick={() => onDelete(template.id)}
                  >
                    Delete
                  </button>
                </span>
              </span>
            )}
          </li>
        ))}
      </ul>

      {templates.length === 0 ? (
        <p className="fx-template-manager__empty">
          No templates yet. Create one, or restore the built-ins.
        </p>
      ) : null}
    </section>
  );
}
