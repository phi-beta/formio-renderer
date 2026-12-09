/**
 * The discard-confirmation dialog.
 *
 * WHY THIS EXISTS
 *
 * The studio's dirty flag worked; it was thrown away without being
 * consulted. Switching to another form, or switching authoring method,
 * unmounted the editor and discarded whatever was in it — silently.
 * The person who had spent ten minutes building a form found it gone
 * with no warning and no undo.
 *
 * So the studio now asks before it throws work away. This dialog is
 * that question.
 *
 * WHY IT IS A COMPONENT AND NOT A `window.confirm`
 *
 * `window.confirm` is a blocking modal the browser paints, which means
 * it cannot be styled, cannot be translated with the rest of the studio,
 * and — on some platforms — silently returns `false` when the page is
 * not the foreground tab. It also cannot carry the form's name, and the
 * form's name is the thing that makes the question answerable: "you have
 * unsaved changes to Race Registration" is a different question from
 * "you have unsaved changes".
 *
 * WHY THE DIALOG DOES NOT RENDER ITS OWN FOCUS TRAP
 *
 * It follows the same shape as `NewTemplateDialog`: a `role="dialog"`
 * with `aria-modal="true"`. That dialog does not trap focus either, and
 * adding a trap to one dialog and not the other would make the studio
 * inconsistent. Focus management for the whole studio is Phase 5's
 * business; this dialog at least takes focus on open, which is the
 * part that matters most — a keyboard user's next keystroke should not
 * land on the form behind the dialog.
 */

import { useEffect, useRef, type ReactNode } from 'react';

export interface DiscardChangesDialogProps {
  /** The name of the form whose changes would be lost. */
  formName: string | undefined;
  /** Proceed with the discard. */
  onDiscard: () => void;
  /** Keep editing; stay where you are. */
  onKeep: () => void;
}

export function DiscardChangesDialog({
  formName,
  onDiscard,
  onKeep,
}: DiscardChangesDialogProps): ReactNode {
  const keepRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  /*
   * Move focus to the safe action when the dialog opens.
   *
   * "Keep editing" is the safe action — it is the one that loses
   * nothing — so it is the one that should receive focus by default.
   * A dialog that focuses the destructive action by default is a
   * dialog that gets dismissed by reflex.
   */
  useEffect(() => {
    keepRef.current?.focus();
  }, []);

  /*
   * Escape keeps editing.
   *
   * Escape conventionally dismisses a dialog, and dismissing this one
   * must mean "do not throw the work away". Escape is wired to the
   * panel rather than the document so it only fires while the dialog
   * is up.
   */
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return undefined;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onKeep();
      }
    };
    panel.addEventListener('keydown', onKeyDown);
    return () => panel.removeEventListener('keydown', onKeyDown);
  }, [onKeep]);

  const subject = formName ? `“${formName}”` : 'this form';

  return (
    <div className="fx-modal" role="dialog" aria-modal="true" aria-labelledby="fx-discard-title">
      <div className="fx-modal__panel fx-modal__panel--narrow" ref={panelRef}>
        {/*
          The title is a heading in the page's outline. The studio's
          title is an h1, so this is an h2 — a heading that skipped a
          level would break the outline a screen-reader person
          navigates by.
        */}
        <h2 className="fx-modal__title" id="fx-discard-title">
          Discard unsaved changes?
        </h2>

        <p className="fx-modal__body">
          You have unsaved changes to {subject}. If you continue, they will be
          lost and there is no undo.
        </p>

        <div className="fx-modal__actions">
          {/*
            The testids are the gate's handle on these buttons. The
            studio's other dialogs do the same thing: a stable hook so
            a check does not have to find a button by its label.
          */}
          <button
            type="button"
            className="fx-button fx-button--secondary"
            data-testid="discard-keep"
            ref={keepRef}
            onClick={onKeep}
          >
            Keep editing
          </button>
          <button
            type="button"
            className="fx-button fx-button--danger"
            data-testid="discard-confirm"
            onClick={onDiscard}
          >
            Discard changes
          </button>
        </div>
      </div>
    </div>
  );
}
