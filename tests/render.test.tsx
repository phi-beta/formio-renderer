/**
 * React rendering tests.
 *
 * These assert the ACCESSIBILITY contract in the real DOM, because that is
 * the part of a form renderer that unit tests on the pure core cannot
 * prove: the label/input association, the error announcement, the
 * conditional hiding, and the wizard's navigation gating.
 */

import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FormRenderer } from '../src/react/FormRenderer.js';
import { parseForm } from '../src/core/schema/parse.js';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const raceRegistration = JSON.parse(
  readFileSync(resolve(process.cwd(), 'examples/race-registration.form.json'), 'utf8'),
) as Record<string, unknown>;

describe('<FormRenderer> — the race-registration sample', () => {
  it('renders the title and every field', () => {
    render(<FormRenderer schema={raceRegistration} />);
    expect(screen.getByRole('heading', { name: 'Race Registration' })).toBeInTheDocument();
    expect(screen.getByLabelText(/First Name/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Last Name/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Age/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Email Address/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Phone Number/)).toBeInTheDocument();
  });

  it('uses the right input types', () => {
    render(<FormRenderer schema={raceRegistration} />);
    expect(screen.getByLabelText(/Email Address/)).toHaveAttribute('type', 'email');
    expect(screen.getByLabelText(/Phone Number/)).toHaveAttribute('type', 'tel');
    expect(screen.getByLabelText(/Age/)).toHaveAttribute('type', 'number');
  });

  it('marks required fields for assistive technology', () => {
    render(<FormRenderer schema={raceRegistration} />);
    expect(screen.getByLabelText(/First Name/)).toBeRequired();
    expect(screen.getByLabelText(/Email Address/)).toBeRequired();
    expect(screen.getByLabelText(/Age/)).not.toBeRequired();
  });

  it('does not submit an incomplete form', async () => {
    const onSubmit = vi.fn();
    const onSubmitInvalid = vi.fn();
    render(<FormRenderer schema={raceRegistration} onSubmit={onSubmit} onSubmitInvalid={onSubmitInvalid} />);

    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(onSubmitInvalid).toHaveBeenCalled();
  });

  it('reports each missing required field', async () => {
    const onSubmitInvalid = vi.fn();
    render(<FormRenderer schema={raceRegistration} onSubmitInvalid={onSubmitInvalid} />);
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));

    const issues = onSubmitInvalid.mock.calls[0]![0] as { key: string }[];
    expect(issues.map((issue) => issue.key).sort()).toEqual(['emailAddress', 'firstName', 'lastName']);
  });

  it('announces the error to assistive technology', async () => {
    render(<FormRenderer schema={raceRegistration} />);
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));

    const alerts = screen.getAllByRole('alert');
    expect(alerts.length).toBeGreaterThan(0);
    const combined = alerts.map((node) => node.textContent).join(' ');
    expect(combined).toMatch(/required/i);
  });

  it('sets aria-invalid on a field that failed', async () => {
    render(<FormRenderer schema={raceRegistration} />);
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));
    expect(screen.getByLabelText(/First Name/)).toHaveAttribute('aria-invalid', 'true');
  });

  it('uses the IR accessibility primitives for its ids', async () => {
    // The React renderer and any template renderer must agree on the ids.
    // This test pins that: the rendered DOM's ids are the ones the IR
    // computes, so the two renderers cannot drift.
    const { ir } = parseForm(raceRegistration);
    const firstName = ir.inputs.find((node) => node.key === 'firstName')!;

    render(<FormRenderer schema={raceRegistration} />);
    const input = screen.getByLabelText(/First Name/);

    // The rendered id must be the IR's id for the same node, modulo the
    // renderer's id prefix (React's useId supplies one). The IR's id is
    // the prefix plus the path with dots replaced by dashes.
    const irIdSuffix = firstName.path.replace(/\./g, '-');
    expect(input.id.endsWith(`-${irIdSuffix}`)).toBe(true);

    // And the label must be bound to it, which is the whole point of
    // computing the id in one place.
    const label = screen.getByText(/First Name/).closest('label');
    expect(label?.getAttribute('for')).toBe(input.id);
  });

  it('wires the error region into aria-describedby', async () => {
    render(<FormRenderer schema={raceRegistration} />);
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));

    const input = screen.getByLabelText(/First Name/);
    const describedBy = input.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();

    // Every id named by aria-describedby must exist in the document.
    for (const id of describedBy!.split(/\s+/)) {
      expect(document.getElementById(id)).not.toBeNull();
    }
  });

  it('submits a valid form', async () => {
    const onSubmit = vi.fn();
    render(<FormRenderer schema={raceRegistration} onSubmit={onSubmit} />);

    await userEvent.type(screen.getByLabelText(/First Name/), 'Ada');
    await userEvent.type(screen.getByLabelText(/Last Name/), 'Lovelace');
    await userEvent.type(screen.getByLabelText(/Email Address/), 'ada@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({
      firstName: 'Ada',
      lastName: 'Lovelace',
      emailAddress: 'ada@example.com',
    });
  });
});

describe('<FormRenderer> — conditional visibility', () => {
  const conditionalSchema = {
    title: 'Conditional',
    components: [
      { type: 'textfield', key: 'country', label: 'Country', input: true },
      {
        type: 'textfield',
        key: 'province',
        label: 'Province',
        input: true,
        conditional: { show: true, when: 'country', eq: 'CA' },
      },
    ],
  };

  it('hides a field whose condition is not met', () => {
    render(<FormRenderer schema={conditionalSchema} />);
    expect(screen.queryByLabelText(/Province/)).not.toBeInTheDocument();
  });

  it('reveals a field when its condition becomes true', async () => {
    render(<FormRenderer schema={conditionalSchema} />);
    await userEvent.type(screen.getByLabelText(/Country/), 'CA');
    expect(screen.getByLabelText(/Province/)).toBeInTheDocument();
  });
});

describe('<FormRenderer> — wizard mode', () => {
  const wizardSchema = {
    title: 'Registration',
    display: 'wizard',
    components: [
      {
        type: 'panel',
        key: 'p1',
        label: 'Personal',
        components: [
          { type: 'textfield', key: 'firstName', label: 'First Name', input: true, validate: { required: true } },
        ],
      },
      {
        type: 'panel',
        key: 'p2',
        label: 'Details',
        components: [
          { type: 'textfield', key: 'lastName', label: 'Last Name', input: true, validate: { required: true } },
        ],
      },
    ],
  };

  it('shows the first page only', () => {
    render(<FormRenderer schema={wizardSchema} />);
    expect(screen.getByLabelText(/First Name/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Last Name/)).not.toBeInTheDocument();
  });

  it('renders a breadcrumb with the current step marked', () => {
    render(<FormRenderer schema={wizardSchema} />);
    const nav = screen.getByRole('navigation', { name: 'Form progress' });
    const current = within(nav).getByRole('button', { name: 'Personal' });
    expect(current).toHaveAttribute('aria-current', 'step');
  });

  it('blocks advancing past an incomplete page', async () => {
    render(<FormRenderer schema={wizardSchema} />);
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByLabelText(/First Name/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Last Name/)).not.toBeInTheDocument();
  });

  it('advances once the page is complete', async () => {
    render(<FormRenderer schema={wizardSchema} />);
    await userEvent.type(screen.getByLabelText(/First Name/), 'Ada');
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByLabelText(/Last Name/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/First Name/)).not.toBeInTheDocument();
  });

  it('shows Submit on the last page', async () => {
    render(<FormRenderer schema={wizardSchema} />);
    await userEvent.type(screen.getByLabelText(/First Name/), 'Ada');
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('button', { name: 'Submit' })).toBeInTheDocument();
  });

  it('goes back without validating', async () => {
    render(<FormRenderer schema={wizardSchema} />);
    await userEvent.type(screen.getByLabelText(/First Name/), 'Ada');
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await userEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByLabelText(/First Name/)).toBeInTheDocument();
  });
});
