/**
 * The PAGE LAYOUT preview - the form rendered inside its page template.
 *
 * This is the surface that answers "what will the published page look
 * like". It is deliberately NOT the live preview: the live preview is
 * the interactive form, and the page preview is the page AROUND the
 * form - the chrome, the navigation, where the form sits.
 *
 * It used to live only in the Layout panel, in the inspector column,
 * at 346 px wide - WIDER than the studio's primary live preview, which
 * was 288 px. The hierarchy was inverted on screen: the secondary
 * surface was the bigger one.
 *
 * Now it renders in the CENTRE column, beside the live preview, when
 * the Layout section is the one being inspected. One preview per
 * question, in the focal area, rather than two previews of different
 * sizes in two different columns.
 *
 * The markup renders in a SANDBOXED IFRAME, not inline. The engine
 * escapes every interpolated VALUE, but a template's LITERAL text is
 * markup by definition - a template is an HTML document. So a template
 * containing `<script>` would execute if the preview were injected into
 * the studio's own DOM, which would let an uploaded template run
 * script in the author's session.
 *
 * The iframe with `sandbox=""` (no allow-scripts, no allow-same-origin)
 * renders the markup visually while giving it an opaque origin: no
 * script execution, no access to the studio's DOM, cookies or storage.
 * It is a preview, so nothing in it needs to be interactive.
 */

import { useMemo, type ReactNode } from 'react';
import { renderForm } from '../core/template/render-form.js';
import { previewDocument } from '../core/publish/publish.js';
import { resolvePageTemplateForForm } from '../core/template/page-templates.js';
import type { ThemeTokens } from '../core/theme/theme.js';

/** Props for the page layout preview. */
export interface PageLayoutPreviewProps {
  /** The form.io schema to render. */
  schema: unknown;
  /** The page template source, or undefined for the form's default. */
  pageTemplate?: string | undefined;
  /** The theme's tokens, so the preview matches the live preview. */
  theme?: ThemeTokens | undefined;
  /** The id prefix for the rendered fields. */
  idPrefix?: string;
  /** The title shown at the top of the page. */
  title: string;
  /** Whether the form is a multi-page (wizard) form. */
  isWizard?: boolean;
}

/** The result of rendering the page layout. */
export interface PageLayoutPreviewResult {
  /** The rendered document. */
  html: string;
  /** Directives the engine could not honour. */
  unsupported: string[];
  /** The error, if the template could not be rendered. */
  error: string | undefined;
}

/**
 * Renders the form inside its page template.
 *
 * Exported separately from the component so the studio can decide
 * WHERE to show the result - the centre pane, or the Layout panel -
 * without rendering it twice.
 */
/**
 * Sample navigation for the preview.
 *
 * The "With navigation" page template renders a list of links from
 * `nav`, which a tenant supplies when it publishes. The studio has no
 * site pages to list, so the preview supplies a representative set.
 *
 * These are PREVIEW ONLY - they are not part of the published
 * document, and they are not links out of the studio.
 */
const SAMPLE_NAV: ReadonlyArray<{ href: string; label: string }> = [
  { href: '#home', label: 'Home' },
  { href: '#about', label: 'About' },
  { href: '#contact', label: 'Contact' },
];

export function renderPageLayout(options: PageLayoutPreviewProps): PageLayoutPreviewResult {
  const { schema, pageTemplate, theme, idPrefix = 'preview', title, isWizard = false } = options;
  try {
    const source = resolvePageTemplateForForm(pageTemplate, isWizard);
    const result = renderForm({
      schema,
      template: source,
      idPrefix,
      /*
        SAMPLE NAVIGATION.

        The "With navigation" template renders a list of links from
        `nav`, which a TENANT supplies. The studio has no site pages,
        so without this the nav region rendered EMPTY - a 0px strip
        with no links - and the choice looked like it did nothing at
        all.

        The sample shows the SHAPE of the region, so the author can
        see that the template produces a navigation bar and where the
        form sits in relation to it. It is clearly a sample: the links
        are inert and say so.
      */
      globals: { nav: SAMPLE_NAV },
    });
    return {
      // The preview is a DOCUMENT, not a fragment: a fragment carries no
      // stylesheet, so the author would see the template's structure but
      // not how it would actually look.
      html: previewDocument(result.html, title, theme),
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
}

/**
 * The page layout preview.
 *
 * Renders the form inside its page template, in a sandboxed iframe.
 */
export function PageLayoutPreview(props: PageLayoutPreviewProps): ReactNode {
  const { schema, pageTemplate, theme, idPrefix = 'preview', title, isWizard = false } = props;

  const preview = useMemo(
    () => renderPageLayout({ schema, pageTemplate, theme, idPrefix, title, isWizard }),
    [schema, pageTemplate, theme, idPrefix, title, isWizard],
  );

  return (
    <div className="fx-page-template__preview">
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

      <iframe
        className="fx-page-template__preview-frame"
        title="Page template preview"
        sandbox=""
        srcDoc={preview.html}
      />
    </div>
  );
}
