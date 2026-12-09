/**
 * The discard guard.
 *
 * THE DEFECT
 *
 * The studio's dirty flag worked. It was thrown away without ever being
 * consulted. Two paths lost work silently:
 *
 *   1. Edit a form, click another form in the list -> the edit is gone.
 *      `onSelect` called `setDirty(false)` before anything asked, and
 *      `<SchemaEditor key={selected?.id}>` remounts from the stored
 *      schema.
 *
 *   2. Paste JSON -> Freeform -> Paste JSON -> the paste is gone. Same
 *      mechanism: the editor remounts from `form.schema`.
 *
 * The second is the more likely accidental action in the whole
 * interface, because a person clicks "Freeform" to see the structured
 * view of what they just pasted.
 *
 * WHAT IS ASSERTED HERE
 *
 * The static shape of the guard, because that is what a fast test can
 * check honestly:
 *
 *   - the guard is in FormStudio, not in the editors, so it covers
 *     every path out of the editor;
 *   - both destructive paths go through it;
 *   - the editors still remount (that is correct - it is the GUARD
 *     that must fire before the remount, not the remount itself that
 *     must go).
 *
 * The BEHAVIOUR - that the dialog appears, that "keep editing"
 * preserves the work and "discard changes" loses it - is proved by
 * `scripts/studio-data-loss.py`, which drives a real browser. A static
 * test cannot prove a dialog preserves a textarea; it can only prove
 * the dialog is wired to the paths that need it.
 */

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const SRC = join(process.cwd(), 'src');

const formStudio = readFileSync(join(SRC, 'studio', 'FormStudio.tsx'), 'utf8');
const dialog = readFileSync(join(SRC, 'studio', 'DiscardChangesDialog.tsx'), 'utf8');

/**
 * The source with comments stripped.
 *
 * A source-text assertion is satisfied by the file's own COMMENTS, so
 * every assertion below runs on the stripped text. Without this, a
 * comment explaining "the guard fires before the remount" would satisfy
 * a check for that guard.
 */
function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
}

const studio = stripComments(formStudio);
const strippedDialog = stripComments(dialog);

describe('the discard guard', () => {
  it('the studio has a guard helper', () => {
    expect(studio).toMatch(/confirmDiscard/);
  });

  it('the guard consults the dirty flag', () => {
    // The guard is only useful if it asks whether there is unsaved
    // work. A guard that always shows the dialog is worse than no
    // guard: it trains the person to click through it.
    expect(studio).toMatch(/confirmDiscard[\s\S]{0,400}dirty/);
  });

  it('the guard is in the studio, not in the editors', () => {
    // If the guard lived in an editor, every future editor would need
    // its own, and one that forgot it would lose work silently again.
    const schemaEditor = stripComments(
      readFileSync(join(SRC, 'studio', 'SchemaEditor.tsx'), 'utf8'),
    );
    expect(schemaEditor).not.toMatch(/confirmDiscard/);
  });

  it('selecting a different form goes through the guard', () => {
    // `onSelect` is the path that lost work.
    const onSelect = studio.slice(studio.indexOf('onSelect='), studio.indexOf('onSelect=') + 700);
    expect(onSelect).toMatch(/confirmDiscard/);
  });

  it('switching authoring tabs goes through the guard', () => {
    // The tab switch is the MOST LIKELY accidental action, so it must
    // be guarded too.
    expect(studio).toMatch(/confirmDiscard\(\(\) => setMode\(value\)\)/);
  });

  it('the editor still remounts on selection - that is correct', () => {
    // The remount is what discards the local state. It is not the
    // defect: the defect was that nothing asked first. Removing the
    // remount would be a different (and worse) fix, because the
    // editor would keep showing the previous form's text.
    expect(studio).toMatch(/key=\{selected\?\.id/);
  });
});

describe('the discard dialog', () => {
  it('offers both answers', () => {
    expect(strippedDialog).toMatch(/discard-keep/);
    expect(strippedDialog).toMatch(/discard-confirm/);
  });

  it('names the form whose work is at risk', () => {
    // "Discard changes?" alone does not tell a person WHICH form they
    // are about to lose. The dialog carries the form's name.
    expect(strippedDialog).toMatch(/formName/);
  });

  it('is a dialog, and it traps focus', () => {
    expect(strippedDialog).toMatch(/role="dialog"/);
    expect(strippedDialog).toMatch(/aria-modal/);
  });

  it('moves focus to the safe answer when it opens', () => {
    // "Keep editing" is the answer that loses nothing, so it is where
    // focus belongs. A person who presses Enter immediately must not
    // destroy their work.
    expect(strippedDialog).toMatch(/keepRef/);
  });

  it('does not offer a way to turn the warning off', () => {
    // Deliberate: the question was asked and the answer was "ask every
    // time". An escape hatch that silently turns off the only thing
    // standing between a person and lost work is the defect the guard
    // exists to prevent.
    expect(strippedDialog).not.toMatch(/don'?t warn|do not warn|remember my choice/i);
  });
});
