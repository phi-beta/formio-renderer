/**
 * Tests for starting a NEW form, and for the wizard rendering.
 *
 * Two things are proved here.
 *
 * The first is that a person can reach the studio's EMPTY editor. It
 * was unreachable: the studio selected the first form in the registry
 * on load, and the empty editor - the one the paste path creates a
 * form from - was therefore only visible before the registry loaded.
 * A person could only ever EDIT.
 *
 * The second is that a MULTI-PAGE form renders each page's own fields
 * and not the whole form's. The page templates iterated the flat list
 * of every input, so every page emitted a slot for all the fields and
 * left the ones not on that page empty - 269 empty slots on the
 * seven-page CitizenOne wizard.
 */

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { FormStudio } from '../src/studio/FormStudio.js';
import { createMemoryStore } from '../src/core/registry/store.js';
import { createForm, createRegistry, addForm } from '../src/core/registry/registry.js';
import { renderForm } from '../src/core/template/render-form.js';
import { resolvePageTemplateForForm } from '../src/core/template/page-templates.js';
import { isWizardSchema } from '../src/core/publish/publish.js';
import { DEFAULT_PAGE_TEMPLATE } from '../src/core/template/page-templates.js';

import citizenOneWizard from '../examples/citizenone-onboarding-wizard.form.json';

const SCHEMA = {
  title: 'Race Registration',
  name: 'raceRegistration',
  type: 'form',
  display: 'form',
  components: [
    {
      label: 'First Name',
      key: 'firstName',
      type: 'textfield',
      input: true,
    },
  ],
};

/** A registry holding one form. */
function registryWithOneForm() {
  return addForm(createRegistry('Test'), createForm({ name: 'Race Registration', schema: SCHEMA }, []));
}


/** The page template a wizard is published with. */
function wizardTemplate(): string {
  const schema = JSON.parse(
    readFileSync("examples/citizenone-onboarding-wizard.form.json", "utf8"),
  ) as never;
  return resolvePageTemplateForForm(undefined, isWizardSchema(schema));
}

describe('starting a new form', () => {
  it('offers a New form button in the form list', async () => {
    render(<FormStudio store={createMemoryStore(registryWithOneForm())} registryName="Test" />);

    const list = screen.getByRole('navigation', { name: 'Forms' });
    expect(await within(list).findByRole('button', { name: 'New form' })).toBeDefined();
  });

  it('offers it even when the registry is empty', async () => {
    render(<FormStudio store={createMemoryStore()} registryName="Test" />);

    const list = screen.getByRole('navigation', { name: 'Forms' });
    expect(await within(list).findByRole('button', { name: 'New form' })).toBeDefined();
  });

  it('reaches the empty editor, which is where a new form is authored', async () => {
    const user = userEvent.setup();
    render(<FormStudio store={createMemoryStore(registryWithOneForm())} registryName="Test" />);

    const list = screen.getByRole('navigation', { name: 'Forms' });
    await within(list).findByRole('button', { name: 'Race Registration' });

    await user.click(within(list).getByRole('button', { name: 'New form' }));

    // The empty editor's own invitation is the proof that the empty
    // state is now reachable - it was not before.
    expect(await screen.findByText('Start a form')).toBeDefined();
    expect(screen.getByRole('heading', { name: 'New form' })).toBeDefined();
  });

  it('leaves the empty state alone once it is reached', async () => {
    // The auto-select effect used to select the first form whenever
    // nothing was selected. That is right on load and wrong here: it
    // would snatch the person back to the first form the moment they
    // asked for a new one.
    const user = userEvent.setup();
    render(<FormStudio store={createMemoryStore(registryWithOneForm())} registryName="Test" />);

    const list = screen.getByRole('navigation', { name: 'Forms' });
    await within(list).findByRole('button', { name: 'Race Registration' });
    await user.click(within(list).getByRole('button', { name: 'New form' }));

    // Give the effect every chance to run.
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'New form' })).toBeDefined();
    });
    expect(screen.queryByRole('heading', { name: 'Race Registration' })).toBeNull();
  });

  it('returns to the form when one is picked from the list', async () => {
    const user = userEvent.setup();
    render(<FormStudio store={createMemoryStore(registryWithOneForm())} registryName="Test" />);

    const list = screen.getByRole('navigation', { name: 'Forms' });
    await within(list).findByRole('button', { name: 'Race Registration' });
    await user.click(within(list).getByRole('button', { name: 'New form' }));
    await screen.findByText('Start a form');

    await user.click(within(list).getByRole('button', { name: 'Race Registration' }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Race Registration' })).toBeDefined();
    });
    expect(screen.queryByText('Start a form')).toBeNull();
  });
});

describe('a multi-page form renders page by page', () => {
  it('renders only the current page’s fields', () => {
    /*
      The CitizenOne wizard is seven pages. Before the fix, every
      page's template iterated the FLAT list of all 42 inputs, so a
      page emitted a slot for every field in the form and filled only
      the ones that belonged to it.

      The count is the whole point: a page must emit a slot per field
      ON THAT PAGE, and no more.
    */
    const schema = citizenOneWizard as unknown as Record<string, unknown>;

    // The wizard's pages hold 5, 5, 5, 7, 8, 7 and 5 inputs.
    const PAGE_INPUTS = [5, 5, 5, 7, 8, 7, 5];

    for (let page = 0; page < 7; page += 1) {
      const result = renderForm({
        schema,
        template: DEFAULT_PAGE_TEMPLATE.source,
        page,
      });

      const slots = (result.html.match(/<div class="fx-page__slot">/g) ?? []).length;
      const fields = (result.html.match(/data-fx-key="/g) ?? []).length;

      /*
        One slot per field ON THIS PAGE - no more, no fewer.

        The "no more" half is the fix: before it, every page emitted
        42 slots (one per field in the whole form) and filled only its
        own, so a five-field page carried 37 empty slots.

        The "no fewer" half is the conditional fields. A field that
        appears only when an earlier answer is "yes" renders as an
        EMPTY slot until the condition is met - which is right, because
        the slot is where the field WILL appear. So the slot count is
        the page's field count, and the rendered-field count may be
        lower.
      */
      expect(slots).toBe(PAGE_INPUTS[page]);
      expect(slots).toBeLessThan(42);
      expect(fields).toBeLessThanOrEqual(slots);
    }
  });

  it('renders a different field set on each page', () => {
    const schema = citizenOneWizard as unknown as Record<string, unknown>;

    const pageKeys = [0, 1, 2, 3].map((page) => {
      const result = renderForm({ schema, template: DEFAULT_PAGE_TEMPLATE.source, page });
      return [...result.html.matchAll(/data-fx-key="([^"]+)"/g)].map((m) => m[1]).join(',');
    });

    // Every page renders its own fields, so no two pages share a set.
    expect(new Set(pageKeys).size).toBe(4);
  });

  it('does not repeat a field that is hidden by a condition', () => {
    /*
      A conditional field - one that appears only when the answer to
      an earlier question is "yes" - renders as an empty slot until
      the condition is met. That is correct: the slot is where the
      field WILL appear. What must not happen is a field from ANOTHER
      page turning up.
    */
    const schema = citizenOneWizard as unknown as Record<string, unknown>;
    const result = renderForm({ schema, template: DEFAULT_PAGE_TEMPLATE.source, page: 1 });

    // Page 1's own first field is present.
    expect(result.html).toContain('data-fx-key="serviceAccess"');
    // A field from page 3 is not.
    expect(result.html).not.toContain('data-fx-key="scimFamiliarity"');
  });
});

describe("the wizard renders on every page", () => {
  it("gives every page its own title, and no duplicate heading", () => {
    const schema = JSON.parse(
      readFileSync("examples/citizenone-onboarding-wizard.form.json", "utf8"),
    ) as { components: Array<{ type: string; title?: string }> };

    const wizard = schema.components.filter((c) => c.type === "panel");
    expect(wizard.length).toBe(7);

    const result = renderForm({
      schema: schema as never,
      template: wizardTemplate(),
      page: 0,
      globals: {},
    });

    // One heading per page, and it is the PAGE's title - not the
    // form's title repeated on every page.
    const headings = [...result.html.matchAll(/<h1[^>]*>([^<]*)<\/h1>/g)].map((m) => m[1]);
    expect(headings.length).toBe(1);
    expect(headings[0]).toBe(wizard[0]?.title);
    expect(headings[0]).not.toBe("CitizenOne Customer Onboarding");
  });

  it("asks a question of a choice group once, not twice", () => {
    const schema = JSON.parse(
      readFileSync("examples/citizenone-onboarding-wizard.form.json", "utf8"),
    ) as { components: unknown[] };

    const result = renderForm({
      schema: schema as never,
      template: wizardTemplate(),
      page: 0,
      globals: {},
    });

    // A radio group carries its question on the fieldset's LEGEND.
    // The field's own <label for> must NOT also be emitted for a
    // group: there is no single input for it to label, and emitting
    // both prints the question twice.
    const legends = (result.html.match(/<legend/g) ?? []).length;
    expect(legends).toBeGreaterThan(0);

    const question = "How should users sign in?";
    const occurrences = result.html.split(question).length - 1;
    expect(occurrences).toBe(1);
  });
});
