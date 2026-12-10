import { useCallback, useState, type ReactNode } from 'react';

import type { FormDefinition } from '../core/registry/registry.js';
import type { FormTemplate } from '../core/theme/theme.js';
import type { SubmissionTarget } from '../core/submission/submission.js';
import {
  buildStandaloneForm,
  downloadStandaloneForm,
  standaloneFilename,
} from './standalone.js';

/**
 * Lets the author take the form away as ONE file.
 *
 * A published form is a static document that POSTs to the service. A
 * STAND-ALONE form is different: it carries its own runtime, so it
 * works with no service and no network, and saves what it collects as
 * a file the person can send on.
 *
 * The choice offered here is where the collected data goes:
 *
 *   - "Save as a file" - the person gets a JSON file. Nothing leaves
 *     the machine, and nothing is stored anywhere. This is the
 *     default, because it is the only option that works offline;
 *   - "Send to a URL" - the data is POSTed to an endpoint the author
 *     names. Useful when the person wants the data to arrive
 *     somewhere;
 *   - "Discard" - the form is a demonstration and collects nothing.
 *
 * The file is produced in the BROWSER. There is no server to write it
 * to, so the browser's own download is what offers it.
 */
export interface StandaloneExportProps {
  /** The form to export. */
  form: FormDefinition | undefined;
  /** The template the form renders with, for its theme. */
  template: FormTemplate | undefined;
}

type Destination = 'file' | 'url' | 'none';

export function StandaloneExport({
  form,
  template,
}: StandaloneExportProps): ReactNode {
  const [destination, setDestination] = useState<Destination>('file');
  const [url, setUrl] = useState('');
  const [building, setBuilding] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const [built, setBuilt] = useState<string | undefined>(undefined);

  const build = useCallback(async () => {
    if (!form) return;
    setBuilding(true);
    setError(undefined);
    setBuilt(undefined);
    try {
      const submission: SubmissionTarget =
        destination === 'url'
          ? { kind: 'url', url, method: 'POST' }
          : destination === 'none'
            ? { kind: 'none' }
            : { kind: 'file' };
      const html = buildStandaloneForm({
        schema: form.schema,
        title: form.name,
        submission,
        theme: template?.tokens,
      });
      downloadStandaloneForm(html, standaloneFilename(form.name));
      setBuilt(html);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBuilding(false);
    }
  }, [destination, form, template, url]);

  if (!form) return null;

  return (
    <section className="fx-standalone-export" aria-labelledby="fx-standalone-export-heading">
      <h3 id="fx-standalone-export-heading" className="fx-standalone-export__heading">
        Stand-alone file
      </h3>

      <p className="fx-publish__note">
        A stand-alone file is the whole form in one HTML file &mdash; the schema, the
        styles and the code that makes it work. It needs no server and no network,
        so it can be emailed, put on a USB stick, or opened on a machine with no
        network at all.
      </p>

      <label className="fx-field">
        <span className="fx-label">Where the answers go</span>
        <select
          className="fx-input"
          value={destination}
          onChange={(event) => setDestination(event.target.value as Destination)}
        >
          <option value="file">Save as a file</option>
          <option value="url">Send to a URL</option>
          <option value="none">Discard them</option>
        </select>
      </label>

      {destination === 'url' ? (
        <label className="fx-field">
          <span className="fx-label">The URL</span>
          <input
            className="fx-input"
            type="url"
            value={url}
            placeholder="https://example.org/submissions"
            onChange={(event) => setUrl(event.target.value)}
          />
        </label>
      ) : null}

      <button
        type="button"
        className="fx-button fx-button--secondary"
        onClick={() => void build()}
        disabled={building || (destination === 'url' && url.trim() === '')}
      >
        {building ? 'Building…' : 'Download the file'}
      </button>

      {built ? (
        <p className="fx-publish__ok">
          The file was downloaded ({Math.round(built.length / 1024)} KB). It is one
          file &mdash; open it and the form works.
        </p>
      ) : null}

      {error ? (
        <p className="fx-publish__error" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
