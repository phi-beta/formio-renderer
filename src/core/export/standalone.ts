/**
 * The standalone export.
 *
 * This is what makes "export and run a form without a web server"
 * possible. A standalone form is ONE HTML file that:
 *
 *   - renders the form's fields with the correct, accessible markup;
 *   - validates as the user types, using the SAME validation rules the
 *     server uses;
 *   - collects the values and hands them to the form's submission
 *     target - a file download, a URL, or nothing at all.
 *
 * Two properties make it worth doing:
 *
 *   1. The exported file carries the SCHEMA and the TEMPLATE, not
 *      pre-rendered HTML. It is still a live form: the validation
 *      rules, the conditional logic and the field markup are all
 *      derived from the schema at run time. That means the exported
 *      form cannot drift from the published one.
 *
 *   2. The runtime it needs is bundled INTO the file. There is no
 *      import, no CDN, no server. Open it from a USB stick on a
 *      machine with no network and it works.
 *
 * The bundle is produced by the caller (a build step), not here. This
 * module owns the DOCUMENT - the shell around the bundle - and the
 * options that shape it.
 */

import type { SubmissionTarget } from '../submission/submission.js';

/** The options for a standalone export. */
export interface StandaloneExportOptions {
  /** The form's title, used for the document title. */
  title: string;
  /**
   * The JavaScript that implements the form's behaviour.
   *
   * This is the bundled runtime: the schema, the template engine, the
   * field renderer, the validation and the submission handler. It is
   * injected rather than imported so this module does not depend on
   * how the bundle is built.
   */
  runtime: string;
  /** The form's JSON schema. */
  schema: unknown;
  /** The page template. */
  template: string;
  /** Where the submitted data goes. */
  submission?: SubmissionTarget | undefined;
  /** The language of the document. */
  lang?: string | undefined;
  /**
   * The CSS for the form.
   *
   * Injected so the export does not depend on a stylesheet pipeline.
   */
  /**
   * The CSS for the form.
   *
   * Injected so the export does not depend on a stylesheet pipeline.
   *
   * This REPLACES the default stylesheet. To ADD to it - to carry a
   * theme's variables alongside the default layout, say - use
   * `extraStyles` instead.
   */
  styles?: string | undefined;
  /**
   * CSS added AFTER the form's own stylesheet.
   *
   * This is how a theme reaches a stand-alone form: the theme's
   * variables are variables, and the stylesheet that USES them is the
   * form's own. Overriding `styles` would throw the layout away and
   * leave an unstyled form, which is the defect this option exists to
   * prevent.
   */
  extraStyles?: string | undefined;
}

/**
 * The runtime's global name.
 *
 * The bundle is emitted as an IIFE that assigns to this name, so the
 * page can call into it without a module loader.
 */
export const STANDALONE_RUNTIME_GLOBAL = '__formioStandalone__';

/**
 * Escapes a string for use inside an HTML attribute or text node.
 *
 * @param value - The value to escape.
 */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Escapes a string for use inside a `<script>` block.
 *
 * A `</script>` inside a JSON payload would end the block early, so
 * the closing tag is broken up. This is the standard mitigation.
 *
 * @param value - The value to escape.
 */
function escapeScript(value: string): string {
  return value.replace(/<\/(script)/gi, '<\\/$1');
}

/**
 * Builds the standalone HTML document.
 *
 * The document is deliberately minimal and dependency-free: one style
 * block, one script block, one mount point. Everything it needs is
 * inside it.
 *
 * @param options - The export options.
 */
export function buildStandaloneDocument(options: StandaloneExportOptions): string {
  const lang = options.lang ?? 'en';

  // Each payload is a JSON VALUE, and the template is a JSON STRING.
  //
  // The template is raw HTML, so it MUST go through JSON.stringify -
  // emitting it bare would put `<article class="...">` into the JSON
  // payload as raw markup, which is not valid JSON and which the
  // HTML parser would additionally read as the script block's content
  // rather than as data. `escapeScript` alone is not enough: it
  // breaks up a `</script>` but leaves the surrounding characters
  // unescaped.
  const schema = escapeScript(JSON.stringify(options.schema));
  const template = escapeScript(JSON.stringify(options.template));
  const submission = escapeScript(JSON.stringify(options.submission ?? { kind: 'none' }));

  // The runtime is JavaScript, so it must not contain a literal
  // `</script>`. Escaping the closing tag keeps it executable while
  // making it inert to the HTML parser.
  const runtime = escapeScript(options.runtime);

  const styles = [options.styles ?? DEFAULT_STANDALONE_STYLES, options.extraStyles]
    .filter((part): part is string => typeof part === 'string' && part.length > 0)
    .join('\n');

  return `<!doctype html>
<html lang="${escapeHtml(lang)}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(options.title)}</title>
    <!--
      An inline, EMPTY favicon. A browser requests /favicon.ico for
      every page, and a 404 for it is noise in the console - it looks
      like a broken export when it is the browser's doing. Declaring an
      empty icon stops the request, so the console stays clean and a
      real 404 stands out.
    -->
    <link rel="icon" href="data:," />
    <style>
${styles}
    </style>
  </head>
  <body>
    <main id="form-root" class="fx-standalone"></main>
    <noscript>
      <p class="fx-standalone__noscript">
        This form needs JavaScript to validate and submit. Please enable it.
      </p>
    </noscript>
    <script id="fx-form-data" type="application/json">
{"schema":${schema},"template":${template},"submission":${submission}}
    </script>
    <script>
${runtime}
    </script>
    <script>
      (function () {
        var payload = document.getElementById('fx-form-data');
        if (!payload || !window.${STANDALONE_RUNTIME_GLOBAL}) return;
        try {
          var config = JSON.parse(payload.textContent || '{}');
          window.${STANDALONE_RUNTIME_GLOBAL}.mount(
            document.getElementById('form-root'),
            config,
          );
        } catch (error) {
          var root = document.getElementById('form-root');
          if (root) {
            root.textContent = 'This form could not be loaded: ' + String(error);
          }
        }
      })();
    </script>
  </body>
</html>
`;
}

/**
 * The default styles for a standalone export.
 *
 * Deliberately plain and self-contained. A standalone file should be
 * legible without a design system, and should still look deliberate
 * rather than unstyled.
 */
export const DEFAULT_STANDALONE_STYLES = `:root {
  color-scheme: light dark;
  --fx-fg: #1b2430;
  --fx-muted: #55606d;
  --fx-bg: #ffffff;
  --fx-surface: #f6f7f9;
  --fx-border: #c9d0d8;
  --fx-accent: #1c3057;
  --fx-error: #a11b1b;
}
@media (prefers-color-scheme: dark) {
  :root {
    --fx-fg: #e8ecf1;
    --fx-muted: #a8b3c0;
    --fx-bg: #11161d;
    --fx-surface: #1a212a;
    --fx-border: #3a444f;
    --fx-accent: #9db8e8;
    --fx-error: #ff9d9d;
  }
}
body {
  margin: 0;
  padding: 2rem 1rem;
  background: var(--fx-bg);
  color: var(--fx-fg);
  font: 16px/1.55 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
}
.fx-standalone {
  max-width: 44rem;
  margin: 0 auto;
}
.fx-standalone h1 { font-size: 1.5rem; margin: 0 0 1.25rem; }
.fx-standalone h2 { font-size: 1.15rem; margin: 1.5rem 0 0.75rem; }
/* The field markup's class names.
 *
 * These MUST match the ones the field renderer emits. They changed
 * when the renderer was rewritten to carry the accessibility contract,
 * and this stylesheet was not updated - so the export shipped an
 * UNSTYLED form: default browser inputs, unaligned labels, a stray
 * quotation mark above the first field.
 *
 * A stylesheet that has drifted from the markup does not fail - it
 * simply stops applying, and the form looks like a form that was
 * never styled at all. The check that catches it is to compare the
 * class names the renderer emits against the ones the stylesheet
 * styles.
 */
.fx-field { margin-bottom: 1.1rem; }
/*
 * The page template's own layout.
 *
 * These classes come from the shared page templates, which the export
 * uses for a wizard form's pages. Neither stylesheet covered them, so a
 * wizard page rendered with no header rule and no body rule - the
 * layout simply did not exist.
 */
.fx-page { margin: 0; }
.fx-page__header { margin: 0 0 1.25rem; }
.fx-page__title { font-size: 1.5rem; margin: 0 0 0.35rem; }
.fx-page__subtitle { font-size: 1.15rem; margin: 0 0 1rem; }
.fx-page__body { margin: 0; }
.fx-page__slot { margin: 0; }
.fx-page__progress { margin: 0 0 1rem; color: var(--fx-fg-muted); font-size: 0.875rem; }
.fx-label { display: block; font-weight: 600; margin-bottom: 0.3rem; }
.fx-required { color: var(--fx-error); margin-left: 0.15rem; }
.fx-input {
  width: 100%;
  box-sizing: border-box;
  padding: 0.55rem 0.65rem;
  font: inherit;
  color: inherit;
  background: var(--fx-surface);
  border: 1px solid var(--fx-border);
  border-radius: 6px;
}
.fx-input:focus-visible {
  outline: 3px solid var(--fx-accent);
  outline-offset: 2px;
}
.fx-textarea { min-height: 7rem; resize: vertical; }
.fx-select { appearance: auto; }
.fx-field--invalid .fx-input { border-color: var(--fx-error); }
.fx-fieldset {
  border: 1px solid var(--fx-border);
  border-radius: 6px;
  padding: 0.9rem 1rem;
}
.fx-choice { display: flex; gap: 0.4rem; align-items: baseline; margin: 0.3rem 0; }
.fx-choice-label { font-weight: 400; }
.fx-checkbox { width: 1.05rem; height: 1.05rem; margin-right: 0.4rem; }
.fx-help { color: var(--fx-fg); font-size: 0.9rem; margin: 0.25rem 0 0; }
.fx-errors { color: var(--fx-error); font-size: 0.9rem; margin: 0.3rem 0 0; }
.fx-error { margin: 0.15rem 0; }
.fx-unsupported { color: var(--fx-error); font-size: 0.9rem; margin: 0.25rem 0 0; }
.fx-standalone__actions {
  margin-top: 1.5rem;
  /* The buttons are concatenated without a separator, so the spacing
   * between them is the LAYOUT's job. Without this they butt against
   * each other and read as one malformed control. */
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
  align-items: center;
}
.fx-button {
  padding: 0.6rem 1.1rem;
  font: inherit;
  font-weight: 600;
  color: #ffffff;
  background: var(--fx-accent);
  border: 1px solid transparent;
  border-radius: 6px;
  cursor: pointer;
}
.fx-button:focus-visible { outline: 3px solid var(--fx-bg); outline-offset: 2px; }
.fx-status { margin-top: 1rem; font-weight: 600; }
.fx-status--ok { color: var(--fx-fg); }
.fx-status--error { color: var(--fx-error); }
.fx-standalone__noscript {
  padding: 0.75rem 1rem;
  background: var(--fx-surface);
  border: 1px solid var(--fx-border);
  border-radius: 6px;
}
`;
