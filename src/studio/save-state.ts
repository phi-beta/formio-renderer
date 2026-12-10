/**
 * The save state.
 *
 * THE DEFECT THIS FIXES
 *
 * Saving had no outcome. After "Save form" the dirty banner vanished
 * and nothing else happened: no confirmation, no announcement, no
 * change to the button. The only evidence that a save worked was
 * that the unsaved warning disappeared - which is exactly what a
 * FAILED save produced too.
 *
 * THE STATES
 *
 *   idle    nothing is happening
 *   saving  the write is in flight
 *   saved   the write landed, and the time is known
 *   error   the write did not land, and the reason is known
 *
 * "error" is a state of its own rather than a flavour of "idle",
 * because a failed save is a different thing from an unsaved edit:
 * the first needs the REASON, the second needs a way to retry.
 *
 * The state lives in the studio, not in the editors, because the
 * studio owns the write. The editors call `onSave` and the studio
 * decides what happened - which is also what makes the outcome
 * announceable from a single place.
 */

/** The state of the studio's save. */
export type SaveState =
  | { readonly status: 'idle' }
  | { readonly status: 'saving' }
  | { readonly status: 'saved'; readonly at: string }
  | { readonly status: 'error'; readonly message: string };

/** The state of a save that has not been attempted. */
export const IDLE_SAVE_STATE: SaveState = { status: 'idle' };

/**
 * What an editor needs to render the save state.
 *
 * One object rather than three props, because the three travel
 * together and a prop list that must be kept in step is a prop list
 * that will get out of step.
 */
export interface EditorSaveState {
  /** What the save is doing. */
  readonly state: SaveState;
  /** True when the editor holds changes that are not saved. */
  readonly dirty: boolean;
  /**
   * The time the form was last saved, as an ISO string.
   *
   * Undefined for a form that has never been saved.
   */
  readonly lastSavedAt?: string | undefined;
}

/**
 * The message the live region announces.
 *
 * Empty when there is nothing to say, so the region is silent rather
 * than chatty.
 *
 * The UNSAVED state is NOT here, and that is deliberate. The banner
 * carries `role="status"`, so it announces itself when it appears.
 * Announcing "Unsaved changes." a second time from a second region
 * would say the same thing twice.
 */
export function saveAnnouncement(state: SaveState): string {
  if (state.status === 'saving') return 'Saving.';
  if (state.status === 'error') return `Save failed: ${state.message}`;
  if (state.status === 'saved') return 'Saved.';
  return '';
}

/**
 * A saved-at time as HH:MM.
 *
 * Local time, because the person reading it is local. An ISO string
 * that cannot be parsed yields an empty string rather than "Invalid
 * Date" - a timestamp that cannot be read is not worth showing.
 */
export function formatSavedTime(iso: string): string {
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return '';
  const hours = String(when.getHours()).padStart(2, '0');
  const minutes = String(when.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}
