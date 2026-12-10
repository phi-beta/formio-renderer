/**
 * The form list — the studio's left pane.
 *
 * Lists the forms in the registry, with the selected one marked. Deleting
 * asks for confirmation, because a form in a registry is usually the result
 * of work.
 */

import { useState, type ReactNode } from 'react';
import type { FormDefinition } from '../core/registry/registry.js';

/** Props for the form list. */
export interface FormListProps {
  /** The forms to list. */
  forms: readonly FormDefinition[];
  /** The id of the selected form. */
  selectedId: string | undefined;
  /** Called when a form is selected. */
  onSelect: (id: string) => void;
  /** Called when a form is deleted. */
  onDelete: (id: string) => void;
}

/** The list of forms. */
export function FormList({ forms, selectedId, onSelect, onDelete }: FormListProps): ReactNode {
  const [pendingDelete, setPendingDelete] = useState<string | undefined>(undefined);
  // Which form's action menu is open, if any.
  const [menuOpen, setMenuOpen] = useState<string | undefined>(undefined);

  if (forms.length === 0) {
    return <p className="fx-studio__empty">No forms yet.</p>;
  }

  return (
    <ul className="fx-form-list">
      {forms.map((form) => {
        const isSelected = form.id === selectedId;
        const isPendingDelete = pendingDelete === form.id;
        return (
          <li key={form.id} className={`fx-form-list__item${isSelected ? ' fx-form-list__item--selected' : ''}`}>
            <button
              type="button"
              className="fx-form-list__button"
              aria-current={isSelected ? 'true' : undefined}
              onClick={() => onSelect(form.id)}
            >
              <span className="fx-form-list__name">{form.name}</span>
              {form.description ? (
                <span className="fx-form-list__description">{form.description}</span>
              ) : null}
              {form.tags.length > 0 ? (
                <span className="fx-form-list__tags">
                  {form.tags.map((tag) => (
                    <span key={tag} className="fx-tag">
                      {tag}
                    </span>
                  ))}
                </span>
              ) : null}
            </button>

            {/*
              THE DELETE BUTTON IS BEHIND A MENU.

              It used to sit next to every name, so the tab order was
              name -> delete -> name -> delete, and every delete was
              one accidental Enter away from every form - and the
              delete is a HARD delete of the form definition, not a
              tombstone.

              Now the only thing in the tab order is the NAME. The
              destructive action lives behind a "..." button that
              opens a menu, and the menu itself asks before it acts.

              Two steps, because one is not enough. The menu keeps the
              delete out of the way; the confirmation keeps it from
              being a single click when you have opened the menu by
              accident.
            */}
            {isPendingDelete ? (
              <span className="fx-form-list__confirm" role="group" aria-label={`Delete ${form.name}?`}>
                <span className="fx-form-list__confirm-text">Delete this form?</span>
                <button
                  type="button"
                  className="fx-button fx-button--danger fx-button--small"
                  onClick={() => {
                    setPendingDelete(undefined);
                    onDelete(form.id);
                  }}
                >
                  Delete
                </button>
                <button
                  type="button"
                  className="fx-button fx-button--secondary fx-button--small"
                  onClick={() => setPendingDelete(undefined)}
                >
                  Cancel
                </button>
              </span>
            ) : menuOpen === form.id ? (
              <span className="fx-form-list__menu" role="menu" aria-label={`${form.name} actions`}>
                <button
                  type="button"
                  role="menuitem"
                  className="fx-form-list__menu-item fx-form-list__menu-item--danger"
                  onClick={() => {
                    setMenuOpen(undefined);
                    setPendingDelete(form.id);
                  }}
                >
                  Delete form
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="fx-button fx-button--secondary fx-button--small"
                  onClick={() => setMenuOpen(undefined)}
                >
                  Cancel
                </button>
              </span>
            ) : (
              <button
                type="button"
                className="fx-form-list__delete"
                aria-label={`Actions for ${form.name}`}
                aria-haspopup="menu"
                aria-expanded={false}
                onClick={() => setMenuOpen(form.id)}
              >
                …
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
