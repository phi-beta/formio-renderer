/**
 * The publish panel — turning a form into a link.
 *
 * A published form is a STATIC document: the fields are rendered on
 * the server, the result is written to disk, and it carries no
 * runtime. That is the W3C pattern, and it is why a published form
 * can be served by anything, cached forever, and still work.
 *
 * What this panel does:
 *
 *   - publishes the selected form, with the chosen theme and the
 *     chosen page template;
 *   - gives it a POST target, so the document is a real HTML form and
 *     the browser sends the data with no JavaScript at all;
 *   - shows the URL it will be served from.
 *
 * The published document is produced by the SAME `publishDocument`
 * the command-line script uses, so a form published here and a form
 * published from the shell are the same bytes.
 */

import { useMemo, useState, type ReactNode } from 'react';

import { publishDocument } from '../core/publish/publish.js';
import { resolvePageTemplateForForm } from '../core/template/page-templates.js';
import type { FormDefinition } from '../core/registry/registry.js';
import type { FormTemplate } from '../core/theme/theme.js';
import type { PageTemplate } from '../core/template/page-templates.js';

/** Props for the publish panel. */
export interface PublishPanelProps {
  /** The form to publish. */
  form: FormDefinition | undefined;
  /** The template the form renders with. */
  template: FormTemplate | undefined;
  /** The page templates on offer. */
  pageTemplates: readonly PageTemplate[];
  /** The selected page template's id. */
  pageTemplateId: string | undefined;
  /** Called when the page template changes. */
  onPageTemplateChange: (id: string) => void;
  /**
   * Where the published form will be served from.
   *
   * The studio does not serve it - the SERVICE does. This is the
   * base URL the service is reachable at, so the panel can show the
   * URL the form will have.
   */
  baseUrl?: string | undefined;
}

/** The publish panel. */
export function PublishPanel({
  form,
  template,
  pageTemplates,
  pageTemplateId,
  onPageTemplateChange,
  baseUrl,
}: PublishPanelProps): ReactNode {
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const [publishedUrl, setPublishedUrl] = useState<string | undefined>(undefined);
  const [publishing, setPublishing] = useState(false);

  // The published document. It is produced here so the panel can
  // show the form's own URL, and so the person can see what they are
  // publishing.
  const published = useMemo(() => {
    if (!form) return undefined;
    try {
      const pageTemplate = resolvePageTemplateForForm(
        pageTemplates.find((candidate) => candidate.id === pageTemplateId)?.source,
        false,
      );
      // The form POSTs to the service's submission endpoint, naming
      // itself in the query string.
      //
      // A published document is a NATIVE HTML form. It cannot set a
      // header - the browser builds the request - so the one place a
      // static document can carry its identity is the action's query
      // string.
      const action = `/api/submissions?formId=${encodeURIComponent(form.id)}&formName=${encodeURIComponent(form.name)}`;
      const result = publishDocument({
        schema: form.schema,
        title: form.name,
        template: pageTemplate,
        theme: template?.tokens,
        action,
        method: 'post',
      });
      return result;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      return undefined;
    }
  }, [form, template, pageTemplates, pageTemplateId]);

  if (!form) {
    return (
      <div className="fx-publish">
        <p className="fx-studio__empty">Select a form to publish it.</p>
      </div>
    );
  }

  const slug = slugify(form.name);
  const url = baseUrl ? `${baseUrl.replace(/\/$/, '')}/f/${slug}/` : `/f/${slug}/`;

  /**
   * Publishes the form.
   *
   * The document is POSTed to the service, which writes it to disk.
   * The service is the one that owns the published directory - the
   * studio cannot write to it, and should not try.
   */
  const publish = async (): Promise<void> => {
    if (!published) return;
    setPublishing(true);
    setError(undefined);
    try {
      // The POST goes to the SERVICE. In development the studio is on
      // 5196 and the service on 8080, so a relative URL would hit
      // the studio and find nothing.
      const serviceOrigin = baseUrl ? baseUrl.replace(/\/$/, '') : '';
      const response = await fetch(`${serviceOrigin}/api/publish`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ slug, html: published.html }),
      });
      const body = (await response.json()) as { url?: string; message?: string };
      if (!response.ok) {
        throw new Error(body.message ?? `The service refused the form (${response.status}).`);
      }
      setPublishedUrl(body.url ?? `/f/${slug}/`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setPublishing(false);
    }
  };

  const copy = (): void => {
    const clipboard = globalThis.navigator?.clipboard;
    if (!clipboard) return;
    void clipboard.writeText(url).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <div className="fx-publish">
      <h4 className="fx-publish__title">Publish</h4>

      <p className="fx-publish__note">
        A published form is a static document. It carries no runtime, so it can be
        served from anywhere and cached forever. It POSTs to the service's
        submission endpoint with the browser&rsquo;s own form submission &mdash; no
        JavaScript needed.
      </p>

      <label className="fx-field">
        <span className="fx-label">Page template</span>
        <select
          className="fx-input"
          value={pageTemplateId ?? ''}
          onChange={(event) => onPageTemplateChange(event.target.value)}
        >
          {pageTemplates.map((candidate) => (
            <option key={candidate.id} value={candidate.id}>
              {candidate.name}
            </option>
          ))}
        </select>
      </label>

      <label className="fx-field">
        <span className="fx-label">The form will be at</span>
        <div className="fx-publish__url">
          <input className="fx-input" readOnly value={url} aria-label="The form's URL" />
          <button type="button" className="fx-button fx-button--secondary fx-button--small" onClick={copy}>
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      </label>

      <button
        type="button"
        className="fx-button fx-button--primary"
        onClick={() => void publish()}
        disabled={publishing || !published}
      >
        {publishing ? 'Publishing…' : 'Publish this form'}
      </button>

      {publishedUrl ? (
        <p className="fx-publish__ok">
          Published. The form is at <code>{publishedUrl}</code>.
        </p>
      ) : null}

      {error ? (
        <p className="fx-publish__error" role="alert">
          {error}
        </p>
      ) : null}

      {published ? (
        <details className="fx-publish__preview">
          <summary>The document ({Math.round(published.html.length / 1024)} KB)</summary>
          <iframe
            className="fx-publish__frame"
            title={`Preview of ${form.name}`}
            sandbox=""
            srcDoc={published.html}
          />
        </details>
      ) : null}
    </div>
  );
}

/** A form's name as a URL slug. */
function slugify(name: string): string {
  return (
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'form'
  );
}
