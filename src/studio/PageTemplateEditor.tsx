/**
 * The page template editor.
 *
 * A page template lays out the page AROUND the form: the chrome, the
 * navigation, where each field sits. It is separate from the visual
 * template, which selects the design tokens.
 *
 * The editor gives the author:
 *
 *   - a textarea for the template source;
 *   - a live preview rendered through the SAME engine the published
 *     output uses, so what the author sees is what ships;
 *   - the list of problems the engine found (unsupported directives),
 *     because a template that silently renders nothing is worse than
 *     one that reports a bad directive.
 *
 * The preview is rendered from the form's own schema, so the author sees
 * the real fields in the real order, not placeholders.
 */

import { useMemo, useState, type ReactNode } from 'react';
import { renderForm } from '../core/template/render-form.js';
import { previewDocument } from '../core/publish/publish.js';
import { resolvePageTemplate, PAGE_TEMPLATES } from '../core/template/page-templates.js';
import type { FormDefinition } from '../core/registry/registry.js';
import type { ThemeTokens } from '../core/theme/theme.js';

/**
 * The title to put on the preview document.
 *
 * The preview is showing the author's page template, so the title comes
 * from the SCHEMA - the same source the published document reads it
 * from, so the preview's heading matches what will be published.
 */
function previewTitle(schema: unknown): string {
  if (typeof schema === 'object' && schema !== null) {
    const title = (schema as { title?: unknown }).title;
    if (typeof title === 'string' && title.length > 0) return title;
  }
  return 'Preview';
}

/** Props for the page template editor. */
export interface PageTemplateEditorProps {
  /** The form being edited. */
  form: Pick<FormDefinition, 'schema' | 'pageTemplate'>;
  /** Called when the template source changes. */
  onChange: (source: string | undefined) => void;
  /** The id prefix for the preview. */
  idPrefix?: string;
  /**
   * The theme the preview renders in.
   *
   * Without it the preview is always the library's default light
   * tokens, which is how a person could apply a dark theme in the
   * Design section and see a white page preview in the Layout
   * section - two renderings of the same form, disagreeing.
   */
  theme?: ThemeTokens | undefined;
}

/**
 * The page template editor.
 *
 * The author can pick one of the built-in page templates or write their
 * own. Writing their own is stored as the form's own template source,
 * which takes precedence over the built-ins.
 */
export function PageTemplateEditor({
  form,
  onChange,
  idPrefix = 'preview',
  theme,
}: PageTemplateEditorProps): ReactNode {
  const [custom, setCustom] = useState(false);

  const source = form.pageTemplate ?? resolvePageTemplate(undefined);

  const preview = useMemo(() => {
    try {
      const result = renderForm({
        schema: form.schema,
        template: source,
        idPrefix,
      });
      // The preview is a DOCUMENT, not a fragment: a fragment carries no
      // stylesheet, so the author would see the template's structure
      // but not how it would actually look.
      return {
        html: previewDocument(result.html, previewTitle(form.schema), theme),
        unsupported: result.unsupported,
        error: undefined,
      };
    } catch (error) {
      return {
        html: '',
        unsupported: [] as string[],
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }, [form.schema, source, idPrefix, theme]);

  return (
    <section className="fx-page-template" aria-label="Page template">
      {/*
        The heading is NOT here any more.

        The editor now sits inside a "Layout" group, and the group
        owns the heading. A "Page template" heading underneath a
        "Layout" heading is the outline describing two levels of
        nesting that does not exist.

        The PREVIEW heading below stays - that one is a real
        sub-part of the page template, and it is what a person needs
        to see to know which of the two parts of the panel they are
        looking at.

        It says "Page preview" rather than "Preview" because the
        column's top group is called "Preview" - the live preview of
        the form - and two headings in the same column saying
        "Preview" is exactly the ambiguity this phase is removing.
        This one is the preview of the PAGE TEMPLATE, which is a
        different thing.
      */}

      <fieldset className="fx-fieldset">
        <legend className="fx-legend">Starting point</legend>
        <div className="fx-page-template__choices">
          {PAGE_TEMPLATES.map((template) => {
            const isBuiltIn = form.pageTemplate === undefined || form.pageTemplate === '';
            const selected = isBuiltIn && !custom;
            return (
              <button
                key={template.id}
                type="button"
                className={`fx-page-template__choice${selected ? ' fx-page-template__choice--active' : ''}`}
                aria-pressed={selected}
                onClick={() => {
                  setCustom(false);
                  onChange(template.source);
                }}
                title={template.description}
              >
                {template.name}
              </button>
            );
          })}
          <button
            type="button"
            className={`fx-page-template__choice${custom ? ' fx-page-template__choice--active' : ''}`}
            aria-pressed={custom}
            onClick={() => {
              setCustom(true);
              onChange(source);
            }}
          >
            Write my own
          </button>
        </div>
      </fieldset>

      {custom ? (
        <div className="fx-page-template__editor">
          <label className="fx-label" htmlFor="fx-page-template-source">
            Template source
          </label>
          <textarea
            id="fx-page-template-source"
            className="fx-textarea fx-textarea--code"
            rows={10}
            spellCheck={false}
            value={source}
            onChange={(event) => onChange(event.target.value)}
          />
          <p className="fx-hint">
            Place a field with <code>[% field &apos;key&apos; %]</code>. Every value is
            HTML-escaped unless you use <code>[% RAW %]</code>.
          </p>
        </div>
      ) : null}

      {preview.error ? (
        <p className="fx-studio__error" role="alert">
          {preview.error}
        </p>
      ) : null}

      {preview.unsupported.length > 0 ? (
        <div className="fx-page-template__warnings" role="status">
          <p className="fx-page-template__warnings-title">Unsupported directives:</p>
          <ul>
            {preview.unsupported.map((directive) => (
              <li key={directive}>
                <code>[% {directive} %]</code>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="fx-page-template__preview">
        <h3 className="fx-page-template__preview-title">Page preview</h3>
        {/*
          The preview renders in a SANDBOXED IFRAME, not inline.

          The engine escapes every interpolated VALUE, but a template's
          LITERAL text is markup by definition - a template is an HTML
          document. So a template containing `<script>` would execute if
          the preview were injected into the studio's own DOM, which
          would let an uploaded template run script in the author's
          session.

          The iframe with `sandbox=""` (no allow-scripts, no
          allow-same-origin) renders the markup visually while giving
          it an opaque origin: no script execution, no access to the
          studio's DOM, cookies or storage. It is a preview, so nothing
          in it needs to be interactive.
        */}
        <iframe
          className="fx-page-template__preview-frame"
          title="Page template preview"
          sandbox=""
          srcDoc={preview.html}
        />
      </div>
    </section>
  );
}
