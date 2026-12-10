/**
 * "You are here" — the editor says what it is.
 *
 * THE DEFECT THIS FIXES
 *
 * The centre column is where the work happens: it is the widest
 * column, and the only one with an input in it. It had no heading
 * of its own. The only headings in it were "Problems" — an h3 that
 * appears when something is wrong, under nothing.
 *
 * So the three columns had no names of their own in the outline: the
 * studio's h1 (the form's name) was followed by the RIGHT column's
 * h2 groups, and the centre column's editors started at h3. A
 * screen-reader person navigating by heading reached the whole
 * presentation column before reaching the thing they were typing in.
 *
 * WHAT THIS IS, AND WHAT IT IS NOT
 *
 * The heading says "Editing <the form's name>", not the bare name.
 * That is a deliberate difference:
 *
 *   h1  "Race Registration"        WHICH form
 *   h2  "Editing Race Registration" what you are doing to it
 *
 * The studio's header is NOT sticky, so a person who scrolls down a
 * long centre column loses the h1 — and with it, the answer to
 * "which form am I editing?". The editor's heading stays.
 *
 * It is not the bare name, because the bare name would be a second
 * heading with the same accessible name as the h1. Two headings
 * called "Race Registration" on one page are worse than one: a
 * screen-reader person hears the same name twice and cannot tell
 * whether they have moved. "Editing Race Registration" is a
 * different name, so it answers the question without adding a second
 * copy of the same one.
 *
 * The generator is not an editor at all — it is a way to START a
 * form — so it says so.
 *
 * The heading level is fixed at h2. Every editor is mounted in the
 * same place — the centre column, under the studio's h1 — so the
 * level is a property of that position, not of the editor, and it
 * does not need to be configurable.
 */

/** Props for the editor's heading. */
export interface EditorFormHeadingProps {
  /** The form being edited, or undefined for a new form. */
  form: { name: string } | undefined;
  /**
   * Which editor this is.
   *
   * The generator is not an editor — it starts a form rather than
   * changing one — so it says so.
   */
  mode: 'editor' | 'generator';
}

/**
 * The heading that says what the centre column is for.
 */
export function EditorFormHeading({ form, mode }: EditorFormHeadingProps): React.ReactNode {
  if (mode === 'generator') {
    return <h2 className="fx-author__heading">Start a new form</h2>;
  }
  return (
    <h2 className="fx-author__heading">
      {form ? `Editing ${form.name}` : 'Editing a new form'}
    </h2>
  );
}
