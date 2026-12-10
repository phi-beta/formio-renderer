/**
 * The standalone RUNTIME - the code that makes a stand-alone form work.
 *
 * The exported DOCUMENT is tested in `standalone-export.test.ts`. This
 * file tests the RUNTIME: the code that reads the form out of the
 * DOM, keeps it in step with the values, and collects what was
 * answered.
 *
 * The runtime is the surface with the fewest dependencies, so a
 * mistake in it is the hardest to see: the document still builds, the
 * page still opens, and the form still LOOKS right. What is wrong is
 * the DATA - and the data is what a submission is made of.
 *
 * The defect this file exists for: a `selectboxes` component is ONE
 * field made of several checkboxes. Its value is the LIST of the
 * options that were ticked, not the checked state of any one of
 * them. Reading one box at a time collapses the group to a boolean,
 * and a submission then carries `true` where it should carry
 * `['nist']` - which is not a value the form's own validation can
 * accept, and is not a value anyone downstream can read.
 */

import { describe, expect, it } from 'vitest';
import { createStandaloneRuntime } from '../src/core/export/runtime.js';
import type { StandaloneDeps } from '../src/core/export/runtime.js';
import type { SubmissionData } from '../src/core/submission/submission.js';

/**
 * A form with a checkbox GROUP and a single checkbox.
 *
 * The group is a `selectboxes` and the single is a `checkbox`, so
 * the two are told apart by the TYPE on the wrapper - not by the DOM
 * shape, which is the same for both.
 */
const SCHEMA = {
  components: [
    {
      type: 'selectboxes',
      key: 'standards',
      label: 'Standards',
      values: [
        { label: 'NIST', value: 'nist' },
        { label: 'SOC 2', value: 'soc2' },
        { label: 'ISO 27001', value: 'iso27001' },
      ],
    },
    {
      type: 'checkbox',
      key: 'newsletter',
      label: 'Newsletter',
    },
  ],
};

/**
 * The markup the field renderer emits.
 *
 * It is written out rather than rendered, because the runtime's
 * contract is with THIS markup - the wrapper carries the field's type
 * and the control carries the field's name.
 */
const MARKUP = `
  <div class="fx-field" data-fx-key="standards" data-fx-type="selectboxes">
    <fieldset>
      <legend>Standards</legend>
      <div class="fx-choice">
        <input type="checkbox" id="standards-nist" name="standards" value="nist" />
        <label for="standards-nist">NIST</label>
      </div>
      <div class="fx-choice">
        <input type="checkbox" id="standards-soc2" name="standards" value="soc2" />
        <label for="standards-soc2">SOC 2</label>
      </div>
      <div class="fx-choice">
        <input type="checkbox" id="standards-iso" name="standards" value="iso27001" />
        <label for="standards-iso">ISO 27001</label>
      </div>
    </fieldset>
  </div>
  <div class="fx-field" data-fx-key="newsletter" data-fx-type="checkbox">
    <input type="checkbox" id="newsletter" name="newsletter" value="yes" />
    <label for="newsletter">Newsletter</label>
  </div>
`;

/** A template. The runtime renders through it; this test does not check what it produces. */
const TEMPLATE = '<article>[% title %]</article>';

/** The values the runtime collected, for the test to read. */
let collected: Record<string, unknown> = {};

/**
 * A runtime with the core behaviours stubbed.
 *
 * Only the DOM reading is exercised, so the parsing, rendering and
 * validation are stubs. The COLLECT is not a stub: it is what the
 * runtime hands the values to, and it is the thing under test.
 */
function makeRuntime(): {
  runtime: ReturnType<typeof createStandaloneRuntime>;
  container: HTMLElement;
} {
  const container = document.createElement('div');
  container.innerHTML = MARKUP;

  const deps: StandaloneDeps = {
    parse: (schema: unknown) => ({ ir: schema, issues: [] }),
    render: () => ({ html: MARKUP }),
    validate: () => ({ valid: true, issues: [] }),
    collect: (_keys: readonly string[], values: Record<string, unknown>) => {
      collected = values;
      return values as SubmissionData;
    },
    serialise: () => '{}',
    filename: () => 'submission.json',
    fieldKeys: () => ['standards', 'newsletter'],
  };

  return { runtime: createStandaloneRuntime(deps), container };
}

/** Ticks a checkbox and fires the event the runtime listens for. */
function tick(input: HTMLInputElement): void {
  input.checked = !input.checked;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

/**
 * Submits the form and returns what the runtime collected.
 *
 * The values are the runtime's business until it hands them over,
 * and it hands them over on submit - so the test submits. That is
 * also the moment the values matter: a submission IS the values.
 */
async function submit(container: HTMLElement) {
  collected = {};
  const form = container.querySelector('form');
  expect(form).not.toBeNull();
  form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  // The submit handler is async; let it settle.
  await Promise.resolve();
  await Promise.resolve();
  return collected;
}

describe('the standalone runtime', () => {
  it('collects a checkbox GROUP as the list of the options that were ticked', async () => {
    const { runtime, container } = makeRuntime();
    runtime.mount(container, { schema: SCHEMA, template: TEMPLATE });

    const boxes = container.querySelectorAll<HTMLInputElement>(
      'form [data-fx-type="selectboxes"] input[type=checkbox]',
    );
    expect(boxes).toHaveLength(3);

    // The runtime re-renders the form after every change, so the
    // controls are replaced. Each tick therefore re-queries the
    // control it is about to touch - a handle taken before the
    // re-render points at a node that is no longer in the document.
    tick(boxes[0]!);
    tick(
      container.querySelectorAll<HTMLInputElement>(
        'form [data-fx-type="selectboxes"] input[type=checkbox]',
      )[2]!,
    );

    const values = await submit(container);
    expect(values['standards']).toEqual(['nist', 'iso27001']);
  });

  it('collects a SINGLE checkbox as a boolean', async () => {
    const { runtime, container } = makeRuntime();
    runtime.mount(container, { schema: SCHEMA, template: TEMPLATE });

    const single = container.querySelector<HTMLInputElement>(
      'form [data-fx-type="checkbox"] input[type=checkbox]',
    );
    expect(single).not.toBeNull();

    tick(single!);

    const values = await submit(container);
    // A single checkbox is a yes or a no - NOT a list. The two carry
    // different values and the runtime has to keep them apart.
    expect(values['newsletter']).toBe(true);
  });

  it('collects an UNTICKED checkbox group as an empty list, not as false', async () => {
    const { runtime, container } = makeRuntime();
    runtime.mount(container, { schema: SCHEMA, template: TEMPLATE });

    // Nothing has been ticked, so the group has no value yet. It is
    // still a group, so it is still an empty LIST - `false` would say
    // "the person answered no", which is a different thing.
    const single = container.querySelector<HTMLInputElement>(
      'form [data-fx-type="checkbox"] input[type=checkbox]',
    );
    tick(single!);

    const values = await submit(container);
    expect(values['standards']).toEqual([]);
  });

  it('RESTORES a ticked group when the form is re-rendered', () => {
    const { runtime, container } = makeRuntime();
    runtime.mount(container, { schema: SCHEMA, template: TEMPLATE });

    const boxes = container.querySelectorAll<HTMLInputElement>(
      '[data-fx-type="selectboxes"] input[type=checkbox]',
    );
    tick(boxes[1]!);

    // The runtime re-renders the form after every change, so the
    // controls are replaced. The ticked state has to come back, or
    // the person's answers vanish as they type.
    const after = container.querySelectorAll<HTMLInputElement>(
      '[data-fx-type="selectboxes"] input[type=checkbox]',
    );
    expect(after[1]?.checked).toBe(true);
    expect(after[0]?.checked).toBe(false);
  });
});
