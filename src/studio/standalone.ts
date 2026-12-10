/**
 * Builds a stand-alone HTML form from a form's schema.
 *
 * WHAT A STAND-ALONE FORM IS
 *
 * A published form - the thing the studio's Publish panel produces - is
 * a STATIC document. It carries no runtime, so it can be served from
 * anywhere and cached forever. It is a document, not an application.
 *
 * A STAND-ALONE form is a different thing, and the difference matters:
 *
 *   - a published form POSTs to the SERVICE's submission endpoint,
 *     with the browser's own form submission and no JavaScript. It
 *     needs that service to exist;
 *   - a stand-alone form carries its OWN runtime. Open it from a USB
 *     stick on a machine with no network and it still validates, still
 *     moves between pages, and still produces a submission - which it
 *     saves as a file the person can send on.
 *
 * So a stand-alone form is the answer to "give me the form, not a
 * deployment of it".
 *
 * THE RUNTIME IS INLINED
 *
 * The runtime bundle is a SEPARATE build asset - it is an IIFE that
 * assigns to a global, because the exported document loads it with a
 * plain `<script>` tag and no module loader. The studio fetches it
 * once and inlines it into the document it builds, so the result is
 * ONE file with no external references at all.
 *
 * The styles are the form's OWN theme where one is chosen, so a
 * stand-alone file looks like the form rather than like a default.
 */

import { buildStandaloneDocument } from '../core/export/standalone.js';
import { isWizardSchema, themeCss } from '../core/publish/publish.js';
import { resolvePageTemplateForForm } from '../core/template/page-templates.js';
import type { SubmissionTarget } from '../core/submission/submission.js';
import type { ThemeTokens } from '../core/theme/theme.js';
/**
 * The runtime bundle, as a VIRTUAL MODULE.
 *
 * It is not a file the browser fetches. It is bundled into the
 * studio's own JavaScript by a Vite plugin, because the studio needs
 * the runtime's SOURCE - it inlines it into the file it builds - and
 * a source string is something the bundler can carry but a fetched
 * file is not.
 *
 * Doing it this way means the dev server and the built studio behave
 * identically. A build asset would exist only in the build, so the
 * studio's download button would fail in development and nowhere
 * else.
 */
import runtimeSource from 'virtual:formio-standalone-runtime';

/**
 * The runtime bundle's source.
 *
 * @returns The bundle's source.
 */
export function loadStandaloneRuntime(): string {
  return runtimeSource;
}

/** The options for building a stand-alone form. */
export interface StandaloneFormOptions {
  /** The form's JSON schema. */
  schema: unknown;
  /** The form's title, used for the document's title. */
  title: string;
  /**
   * The page template's source.
   *
   * When it is absent the template that suits the form's shape is
   * chosen - a multi-page form gets the multi-page template.
   */
  template?: string | undefined;
  /** Where the submitted data goes. */
  submission?: SubmissionTarget | undefined;
  /** The form's theme, so the file looks like the form. */
  theme?: ThemeTokens | undefined;
  /** The language of the document. */
  lang?: string | undefined;
}

/**
 * The CSS for a stand-alone document.
 *
 * The standalone stylesheet has its OWN variable names - `--fx-fg`,
 * `--fx-bg` and so on - because a stand-alone file has to be legible
 * on its own, without the design system's stylesheet. The theme's
 * tokens are mapped ONTO those names, so a form with a theme produces
 * a stand-alone file that looks like the form rather than like a
 * default.
 *
 * The theme's own variables are also carried, so a consumer that
 * styles a published form's variables styles this one too.
 */
function standaloneStyles(theme: ThemeTokens | undefined): string | undefined {
  if (!theme) return undefined;
  const mapped: Record<string, string | undefined> = {
    '--fx-fg': theme.textPrimary,
    '--fx-muted': theme.textSecondary,
    '--fx-bg': theme.background,
    '--fx-surface': theme.surface,
    '--fx-border': theme.border,
    '--fx-accent': theme.actionPrimaryBg,
    '--fx-error': theme.dangerText,
  };
  const lines: string[] = [];
  for (const [variable, value] of Object.entries(mapped)) {
    if (typeof value === 'string') lines.push(`  ${variable}: ${value};`);
  }
  return `:root {\n${lines.join('\n')}\n}\n${themeCss(theme)}`;
}

/**
 * Builds the stand-alone HTML document for a form.
 *
 * @param options - The form and how the file should behave.
 * @returns The document's HTML.
 */
export function buildStandaloneForm(options: StandaloneFormOptions): string {
  const runtime = loadStandaloneRuntime();
  const template = resolvePageTemplateForForm(
    options.template,
    isWizardSchema(options.schema),
  );
  return buildStandaloneDocument({
    title: options.title,
    runtime,
    schema: options.schema,
    template,
    submission: options.submission ?? { kind: 'file' },
    // The theme is ADDED to the form's own stylesheet, not swapped
    // for it: the theme carries variables, and the stylesheet that
    // uses them is the form's own. Replacing it would leave a
    // completely unstyled file.
    extraStyles: standaloneStyles(options.theme),
    lang: options.lang,
  });
}

/**
 * A file name for a stand-alone form.
 *
 * @param title - The form's title.
 * @returns A file name ending in `.html`.
 */
export function standaloneFilename(title: string): string {
  const stem =
    title
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'form';
  return `${stem}.html`;
}

/**
 * Hands a stand-alone form to the person as a file.
 *
 * The browser's own download is used - a blob URL and a click on a
 * link - because the file is produced in the browser and there is no
 * server to write it to.
 *
 * @param html - The document's HTML.
 * @param filename - The name to offer.
 */
export function downloadStandaloneForm(html: string, filename: string): void {
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    // The URL is released on the next tick - releasing it
    // synchronously can cancel the download in some browsers.
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}
