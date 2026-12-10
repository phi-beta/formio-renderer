/**
 * The save state, shown next to the work.
 *
 * THE DEFECT THIS FIXES
 *
 * The unsaved-changes banner was rendered as a SIBLING of the studio's
 * grid, after `</div>`. So it landed below the entire page - at
 * y = 6,266 on a 6,274 px page, while the Save button it describes was
 * at y = 651. A person who edited a field and looked for the warning
 * found it 5,615 px below the thing it was warning about.
 *
 * THE FIX
 *
 * The banner is a child of the editor's own header, directly above the
 * Save button. It is adjacent to the thing it describes.
 *
 * There are two pieces, and they belong in two places:
 *
 *   - `SaveStateView` - the banner, the confirmation, the failure and
 *     the live region. It goes directly above the Save button,
 *     because that is where the person is looking when they ask "did
 *     that work?".
 *
 *   - `LastSavedLabel` - the persistent "Last saved HH:MM". It goes
 *     beside the form's NAME, because that is the answer to a
 *     different question: not "did that work?" but "is this the
 *     version I want?".
 *
 * Splitting them is what keeps the save state in one place without
 * putting the timestamp at the bottom of the page.
 */

import type { ReactNode } from 'react';
import { formatSavedTime, saveAnnouncement, type EditorSaveState } from './save-state.js';

/** Props for the save state. */
export interface SaveStateViewProps extends EditorSaveState {
  /**
   * The name of the form being edited.
   *
   * Used in the announcement, so a screen-reader user hears WHICH
   * form was saved rather than a bare "Saved".
   */
  formName?: string | undefined;
}

/**
 * The save state.
 *
 * Three things, all in one place:
 *
 *   - the banner, when there is unsaved work;
 *   - the outcome, when a save has just happened;
 *   - the live region, which announces the outcome.
 *
 * The live region is ALWAYS rendered, even when it is empty. A region
 * that is added to the DOM only when it has something to say is a
 * region that assistive technology may not have observed yet, so the
 * first announcement can be missed.
 */
export function SaveStateView({
  state,
  dirty,
  formName,
}: SaveStateViewProps): ReactNode {
  const announcement = saveAnnouncement(state);
  const named = formName ? `${formName}. ` : '';

  return (
    <div className="fx-save-state">
      {/*
        The banner. It carries `role="status"` so it is announced when
        it appears - and it is VISIBLE, because a warning nobody can
        see is not a warning.
      */}
      {dirty ? (
        <p className="fx-studio__dirty" role="status">
          Unsaved changes.
        </p>
      ) : null}

      {/*
        The outcome of a save. "Saved" is BRIEF - the studio moves it
        to the settled state after a moment - while "Last saved HH:MM"
        persists, because the question "is this the version I want?"
        needs an answer that survives the next thing you do.
      */}
      {state.status === 'saved' ? (
        <p className="fx-save-state__saved" data-testid="save-saved">
          <span className="fx-save-state__tick" aria-hidden="true">
            ✓
          </span>{' '}
          Saved
        </p>
      ) : null}

      {state.status === 'error' ? (
        <p className="fx-save-state__error" role="alert" data-testid="save-error">
          Save failed: {state.message}
        </p>
      ) : null}

      {/*
        The live region. It is empty when there is nothing to say, and
        it carries the outcome when there is.
      */}
      <span className="fx-sr-only" role="status" aria-live="polite" data-testid="save-live">
        {named}
        {announcement}
      </span>
    </div>
  );
}

/** Props for the last-saved label. */
export interface LastSavedLabelProps {
  /**
   * When the form was last saved, as an ISO string.
   *
   * Undefined for a form that has never been saved - and then the
   * label is not rendered at all, because "never saved" is better
   * said by the absence of the label than by the words "never saved".
   */
  lastSavedAt?: string | undefined;
}

/**
 * The persistent "Last saved HH:MM".
 *
 * It sits beside the form's NAME, at the top of the editor, so the
 * answer to "is this the version I want?" is where the name is.
 */
export function LastSavedLabel({ lastSavedAt }: LastSavedLabelProps): ReactNode {
  if (!lastSavedAt) return null;
  const when = formatSavedTime(lastSavedAt);
  if (!when) return null;
  return (
    <p className="fx-save-state__time" data-testid="last-saved">
      Last saved {when}
    </p>
  );
}
