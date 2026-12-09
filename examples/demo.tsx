/**
 * The demo application.
 *
 * Renders the sample forms so the renderer can be exercised visually. The
 * demo deliberately includes a WIZARD sample and a CONDITIONAL sample,
 * because those are the two behaviours that are hard to judge from a
 * single-page form.
 */

import { StrictMode, useState, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { FormRenderer } from '../src/react/FormRenderer.js';
import raceRegistration from './race-registration.form.json' with { type: 'json' };
import wizardRegistration from './wizard-registration.form.json' with { type: 'json' };
import conditionalSurvey from './conditional-survey.form.json' with { type: 'json' };
import documentsAndFeedback from './documents-and-feedback.form.json' with { type: 'json' };
import './demo.css';

const SAMPLES = [
  { id: 'race', label: 'Race Registration (single page)', schema: raceRegistration },
  { id: 'wizard', label: 'Course Enrolment (wizard)', schema: wizardRegistration },
  { id: 'conditional', label: 'Equipment Survey (conditional)', schema: conditionalSurvey },
  {
    id: 'documents',
    label: 'Documents and Feedback (file, signature, survey)',
    schema: documentsAndFeedback,
  },
] as const;

function Demo(): ReactElement {
  const [sampleId, setSampleId] = useState<string>('race');
  const [submitted, setSubmitted] = useState<Record<string, unknown> | null>(null);

  const sample = SAMPLES.find((entry) => entry.id === sampleId) ?? SAMPLES[0];

  return (
    <div className="demo">
      <header className="demo__header">
        <h1 className="demo__brand">formio-renderer</h1>
        <p className="demo__tagline">
          Rendering Form.io JSON schemas. The schema is the source of truth for layout, validation and
          conditional behaviour.
        </p>
      </header>

      <nav className="demo__samples" aria-label="Sample forms">
        {SAMPLES.map((entry) => (
          <button
            key={entry.id}
            type="button"
            className={`demo__sample${entry.id === sampleId ? ' demo__sample--active' : ''}`}
            aria-current={entry.id === sampleId ? 'true' : undefined}
            onClick={() => {
              setSampleId(entry.id);
              setSubmitted(null);
            }}
          >
            {entry.label}
          </button>
        ))}
      </nav>

      <main className="demo__main">
        <FormRenderer
          schema={sample.schema}
          onSubmit={(data) => {
            setSubmitted(data);
          }}
          onSubmitInvalid={() => setSubmitted(null)}
          showSchemaIssues
        />

        {submitted ? (
          <section className="demo__result" aria-live="polite">
            <h2>Submission</h2>
            <pre>{JSON.stringify(submitted, null, 2)}</pre>
          </section>
        ) : null}
      </main>
    </div>
  );
}

const container = document.getElementById('root');
if (!container) throw new Error('Root container not found');
createRoot(container).render(
  <StrictMode>
    <Demo />
  </StrictMode>,
);
