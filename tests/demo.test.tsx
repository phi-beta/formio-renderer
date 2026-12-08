/**
 * The demo app's own smoke test.
 *
 * This renders the demo — the same code the dev server serves — so a
 * broken sample file or a broken demo entry point fails here rather than
 * only showing up as a blank browser page.
 */

import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FormRenderer } from '../src/react/FormRenderer.js';
import raceRegistration from '../examples/race-registration.form.json' with { type: 'json' };
import wizardRegistration from '../examples/wizard-registration.form.json' with { type: 'json' };
import conditionalSurvey from '../examples/conditional-survey.form.json' with { type: 'json' };

describe('the demo samples', () => {
  it('renders the race registration sample', () => {
    render(<FormRenderer schema={raceRegistration} />);
    expect(screen.getByRole('heading', { name: 'Race Registration' })).toBeInTheDocument();
    expect(screen.getByLabelText(/First Name/)).toBeInTheDocument();
  });

  it('renders the wizard sample with its breadcrumb', () => {
    render(<FormRenderer schema={wizardRegistration} />);
    expect(screen.getByRole('navigation', { name: 'Form progress' })).toBeInTheDocument();
    expect(screen.getByLabelText(/First Name/)).toBeInTheDocument();
    // The SECOND page's fields are not on the first page. The course radio
    // group is the marker — the breadcrumb also contains the text "Your
    // course", so the assertion must target the radio group itself.
    expect(screen.queryByRole('radiogroup', { name: /Course/ })).not.toBeInTheDocument();
  });

  it('reveals the conditional field in the survey sample', async () => {
    render(<FormRenderer schema={conditionalSurvey} />);
    expect(screen.queryByLabelText(/Which screen reader/)).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('radio', { name: 'Yes' }));
    expect(screen.getByLabelText(/Which screen reader/)).toBeInTheDocument();
  });

  it('reveals the magnification field only when the checkbox is ticked', async () => {
    render(<FormRenderer schema={conditionalSurvey} />);
    expect(screen.queryByLabelText(/Magnification factor/)).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('checkbox', { name: /Do you use a screen magnifier/ }));
    expect(screen.getByLabelText(/Magnification factor/)).toBeInTheDocument();
  });

  it('submits the wizard sample end to end', async () => {
    const onSubmit = vi.fn();
    render(<FormRenderer schema={wizardRegistration} onSubmit={onSubmit} />);

    await userEvent.type(screen.getByLabelText(/First Name/), 'Ada');
    await userEvent.type(screen.getByLabelText(/Last Name/), 'Lovelace');
    await userEvent.type(screen.getByLabelText(/Email Address/), 'ada@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));

    await userEvent.click(screen.getByRole('radio', { name: 'WCAG auditing' }));
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));

    await userEvent.click(screen.getByRole('checkbox', { name: /Terms and conditions/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({
      firstName: 'Ada',
      lastName: 'Lovelace',
      email: 'ada@example.com',
      course: 'audit',
      acceptTerms: true,
    });
  });

  it('reports schema issues instead of failing silently', () => {
    render(<FormRenderer schema={{ components: [{ type: 'notARealType', key: 'x' }] }} showSchemaIssues />);
    expect(screen.getByText(/schema issue/)).toBeInTheDocument();
  });
});
