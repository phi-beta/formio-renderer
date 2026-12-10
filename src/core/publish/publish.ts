/**
 * The published document.
 *
 * Shape 1's server-rendered output: the server renders the template
 * and the form's fields into a complete HTML document, which is then
 * served as a static file.
 *
 * The difference from the standalone export is deliberate:
 *
 *   - the STANDALONE export carries the runtime, so the form
 *     validates live in the browser and submits itself. It is one
 *     file, and it needs no server.
 *   - the PUBLISHED document is static. The form's fields are
 *     rendered on the server, with the template's markup, and the
 *     result is written to disk. It is immutable once published -
 *     the W3C pattern, and the same one StandardsManager uses for
 *     its published standards.
 *
 * A published document has no runtime, so it cannot validate live.
 * It CAN still show the errors from a server-side round trip: post
 * the data to the endpoint that rendered it, and re-render with the
 * errors. The server's rendering is the same one the standalone
 * runtime uses, so the two never disagree.
 */

import { renderForm, renderFormWithValidation } from '../template/render-form.js';
import { resolvePageTemplate, resolvePageTemplateForForm } from '../template/page-templates.js';
import { escapeForHtml } from '../template/engine.js';
import { THEME_VARIABLES } from '../theme/theme.js';
import { NEUTRAL } from '../theme/templates.js';
import type { ValidationIssue } from '../validation/validate.js';
import type { ThemeTokens } from '../theme/theme.js';

/**
 * The submit button of a published document.
 *
 * The standalone export's RUNTIME owns its submit button, because the
 * runtime is what collects the submission. A published document has no
 * runtime - the browser POSTs the form - so the publish layer owns the
 * button instead.
 */
function submitButton(label: string): string {
  return `<button class="fx-button" type="submit" data-submit>${escapeForHtml(label)}</button>`;
}

/** The options for rendering a published document. */
export interface PublishOptions {
  /** The Form.io JSON schema. */
  schema: unknown;
  /** The page template source. Falls back to the default template. */
  template?: string | undefined;
  /** The form's title. Falls back to the schema's title. */
  title?: string | undefined;
  /** The current submission data, for a server-side round trip. */
  data?: Readonly<Record<string, unknown>> | undefined;
  /** The validation issues, for a server-side round trip. */
  errors?: Readonly<Record<string, readonly ValidationIssue[]>> | undefined;
  /** The resolved theme tokens, for the document's CSS variables. */
  theme?: ThemeTokens | undefined;
  /** The document language. */
  lang?: string | undefined;
  /** The id prefix for the form's element ids. */
  idPrefix?: string | undefined;
  /**
   * The URL the form POSTs to.
   *
   * A published document is static, so it has no runtime to collect
   * the submission in JavaScript. Giving it an `action` turns it into
   * an ordinary HTML form: the browser's own validation runs, and the
   * browser POSTs the fields to the URL. That works on any static
   * host with no JavaScript at all.
   *
   * With no action the document is a VIEW - the fields are there, and
   * there is nowhere to send them.
   */
  action?: string | undefined;
  /** The HTTP method the form uses. Defaults to `post`. */
  method?: 'post' | 'get' | undefined;
  /**
   * The label on the submit button.
   *
   * The button only appears when the document has an `action` - a
   * button that goes nowhere is worse than no button. The label is
   * overridable because "Submit" is the default in English but not in
   * every language.
   */
  submitLabel?: string | undefined;
  /** Extra values the template can read. */
  globals?: Readonly<Record<string, unknown>> | undefined;
}

/** The result of rendering a published document. */
export interface PublishResult {
  /** The complete HTML document. */
  html: string;
  /** Whether the submitted data passed validation. */
  valid: boolean;
}

/**
 * Renders a published document.
 *
 * The document is static: no runtime, no bundle, nothing fetched. It
 * is the shape a W3C-style published standard has, and it can be
 * written to disk and served by anything.
 *
 * @param options - The publish options.
 */
export function publishDocument(options: PublishOptions): PublishResult {
  const schema = options.schema;
  const title = options.title ?? readTitle(schema);
  const template = resolvePageTemplateForForm(
    options.template,
    isWizardSchema(schema),
  );
  const lang = options.lang ?? 'en';

  // A published document is STATIC. It has no runtime, so it cannot
  // move between pages - and a static document that showed only the
  // FIRST page of a wizard would be a document that silently dropped
  // most of the form.
  //
  // So the published document renders EVERY page, in order, each as its
  // own section. The whole form is present.
  const pageCount = isWizardSchema(schema) ? countPages(schema) : 1;
  const sections: string[] = [];
  let valid = true;
  // Whether this document is a SERVER-SIDE ROUND TRIP.
  //
  // A published document is served before anyone has filled it in, and
  // a document that greets the visitor with "First Name is required"
  // before they have typed anything reads as broken rather than
  // ready. So the errors are only rendered when there is submitted
  // data to validate - that is, when the server has already received
  // a submission and is re-rendering the form with what it got.
  //
  // The browser's own `required` attribute stops an entirely empty
  // form from being submitted at all, so a submission always carries
  // at least one value and this test is never wrong in practice.
  const hasSubmission = Object.keys(options.data ?? {}).length > 0;

  for (let index = 0; index < pageCount; index += 1) {
    const rendered = hasSubmission
      ? renderFormWithValidation({
          schema,
          template,
          data: options.data ?? {},
          errors: options.errors ?? {},
          idPrefix: options.idPrefix ?? 'fx',
          globals: options.globals ?? {},
          page: index,
        })
      : renderForm({
          schema,
          template,
          data: options.data ?? {},
          idPrefix: options.idPrefix ?? 'fx',
          globals: options.globals ?? {},
          page: index,
        });
    // A document with no submission has nothing to be invalid about.
    // A document with a submission is valid only if that submission
    // passed validation.
    if (hasSubmission && (!('valid' in rendered) || !rendered.valid)) {
      valid = false;
    }
    const heading = pageCount > 1 ? `<h2 class="fx-page__subtitle">${escapeForHtml(pageTitle(schema, index))}</h2>` : '';
    sections.push(
      `<section class="fx-page__section" data-page="${index}">${heading}${rendered.html}</section>`,
    );
  }

  // The form element.
  //
  // With an `action` the document is an ordinary HTML form: the
  // browser's own validation runs and the browser POSTs the fields.
  // That is the whole point of a published document - it works on any
  // static host, with no JavaScript at all.
  //
  // Without one the document is a VIEW. The fields are there, and
  // there is nowhere to send them, so no submit button is rendered
  // either - a button that goes nowhere is worse than no button.
  const action = options.action;
  const method = options.method ?? 'post';
  const formAttrs = action
    ? ` method="${escapeForHtml(method)}" action="${escapeForHtml(action)}"`
    : '';
  const body = sections.join('\n');
  const content = action
    ? `<form class="fx-page__form"${formAttrs}>\n${body}\n${submitButton(options.submitLabel ?? 'Submit')}\n</form>`
    : body;

  const html = `<!doctype html>
<html lang="${escapeForHtml(lang)}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeForHtml(title)}</title>
    <link rel="icon" href="data:," />
    <style>
${themeCss(options.theme)}
${DOCUMENT_CSS}
    </style>
  </head>
  <body>
    <main class="fx-standalone">
${content}
    </main>
  </body>
</html>
`;

  return { html, valid: valid };
}

/**
 * The document's CSS.
 *
 * A published document carries its own styles so it renders the same
 * wherever it is served from. The class names are the library's
 * public theming API, so a consumer can restyle them.
 */
const DOCUMENT_CSS = `
body {
  margin: 0;
  padding: 2rem 1rem;
  background: var(--fx-background);
  color: var(--fx-text);
  font: var(--fx-font-size, 16px)/var(--fx-line-height, 1.55) var(--fx-font, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif);
}
.fx-standalone { max-width: 44rem; margin: 0 auto; }
/*
 * The page template's own layout.
 *
 * These classes come from the shared page templates, which both the
 * standalone export and the published document use. Neither stylesheet
 * covered them, so a wizard page rendered with no header rule and no
 * body rule - the layout simply did not exist.
 */
.fx-page { margin: 0; }
.fx-page__header { margin: 0 0 1.25rem; }
.fx-page__title { font-size: 1.5rem; margin: 0 0 0.35rem; }
.fx-page__subtitle { font-size: 1.15rem; margin: 0 0 1rem; }
.fx-page__body { margin: 0; }
.fx-page__slot { margin: 0; }
.fx-page__progress { margin: 0 0 1rem; color: var(--fx-text-muted); font-size: 0.875rem; }
/*
 * A multi-page form publishes as one document with one SECTION per
 * page. The section is what separates them visually - without a rule
 * for it, two consecutive pages run together and the reader cannot tell
 * where one ends and the next begins.
 */
.fx-page__section { margin: 0 0 2.5rem; }
.fx-page__section:last-child { margin-bottom: 0; }
/*
 * A SECTIONED page puts each field in its own bordered card. The
 * sections were in the markup but carried no rule at all, so
 * "Sectioned" looked EXACTLY like "Default" - the selection changed
 * the document and nothing about how it looked.
 */
.fx-page--sectioned .fx-page__body { display: flex; flex-direction: column; gap: 1rem; }
.fx-page--sectioned .fx-page__section {
  margin: 0;
  padding: 1rem 1.15rem;
  border: 1px solid var(--fx-border);
  border-radius: 8px;
  background: var(--fx-surface);
}
.fx-page--sectioned .fx-page__section .fx-field:last-child { margin-bottom: 0; }
/*
 * A NAVIGATED page puts a site bar above the content. The bar was
 * an empty element - the studio has no site pages to list - so it
 * rendered as nothing. It is given a visible frame so the choice
 * reads as "this page has navigation" rather than "this page has
 * an invisible 0px strip".
 */
.fx-site { display: flex; flex-direction: column; min-height: 100%; }
.fx-site__nav {
  display: block;
  padding: 0.75rem 0;
  border-bottom: 1px solid var(--fx-border);
  background: var(--fx-surface);
}
.fx-site__nav-list {
  display: flex;
  flex-wrap: wrap;
  gap: 1.25rem;
  list-style: none;
  margin: 0;
  padding: 0;
}
.fx-site__nav-item { margin: 0; }
.fx-site__nav-link { color: inherit; text-decoration: none; font-weight: 600; }
.fx-site__nav-link:hover { text-decoration: underline; }
.fx-site__main { flex: 1 1 auto; padding-top: 1.5rem; }
/*
 * A WIZARD page shows its progress. The step counter is only there
 * for a wizard, so on an ordinary form the page must still look
 * right.
 */
.fx-page--wizard .fx-page__body { display: flex; flex-direction: column; gap: 1rem; }
.fx-page--wizard .fx-page__progress {
  display: inline-block;
  padding: 0.25rem 0.6rem;
  border-radius: 999px;
  background: var(--fx-surface);
  border: 1px solid var(--fx-border);
  font-size: 0.8rem;
  font-weight: 600;
  letter-spacing: 0.01em;
}
.fx-page__form { margin: 0; }
.fx-field { margin-bottom: 1.1rem; }
.fx-label { display: block; font-weight: 600; margin-bottom: 0.3rem; }
.fx-required { color: var(--fx-danger); margin-left: 0.15rem; }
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
.fx-input:focus-visible { outline: 2px solid var(--fx-focus); outline-offset: 1px; }
.fx-help { color: var(--fx-text-muted); font-size: 0.9rem; margin: 0.25rem 0 0; }
.fx-errors { color: var(--fx-danger); font-size: 0.9rem; margin: 0.3rem 0 0; }
.fx-error { margin: 0.15rem 0; }
.fx-choice { display: flex; gap: 0.4rem; align-items: baseline; }
.fx-choice-label { font-weight: 400; }
.fx-checkbox { width: 1.05rem; height: 1.05rem; margin-right: 0.4rem; }
.fx-unsupported { color: var(--fx-danger); font-size: 0.9rem; margin: 0.25rem 0 0; }
/*
 * A survey is a set of questions, and each question is answered
 * from a shared list of options. The question is a LEGEND - the
 * fieldset's own label - so it has to sit INSIDE the fieldset's
 * border, not on it. Without the padding the legend straddles the
 * border and reads as a rendering fault.
 */
.fx-survey { display: flex; flex-direction: column; gap: 0.9rem; }
.fx-survey__question {
  border: 1px solid var(--fx-border);
  border-radius: 6px;
  padding: 0.75rem 0.9rem 0.9rem;
  margin: 0;
}
.fx-survey__question-label {
  display: block;
  padding: 0 0.3rem;
  font-weight: 600;
  margin-bottom: 0.45rem;
}
.fx-survey__options { display: flex; flex-direction: column; gap: 0.3rem; }
/*
 * A signature is a drawing surface. It needs an explicit height -
 * a canvas with no height constraint renders as a collapsed sliver,
 * and a canvas with no width constraint stretches to whatever the
 * container allows.
 */
.fx-signature { display: flex; flex-direction: column; gap: 0.5rem; }
.fx-signature__canvas {
  display: block;
  width: 100%;
  max-width: 32rem;
  height: 11rem;
  box-sizing: border-box;
  touch-action: none;
  cursor: crosshair;
  background: var(--fx-surface);
  border: 1px solid var(--fx-border);
  border-radius: 6px;
}
.fx-signature__canvas:focus-visible { outline: 2px solid var(--fx-focus); outline-offset: 1px; }
.fx-signature__actions { display: flex; align-items: center; gap: 0.75rem; }
.fx-signature__hint { color: var(--fx-text-muted); font-size: 0.9rem; }
.fx-field--invalid .fx-input { border-color: var(--fx-danger); }
.fx-textarea { min-height: 7rem; resize: vertical; }
.fx-select { appearance: auto; }
.fx-fieldset { border: 1px solid var(--fx-border); border-radius: 6px; padding: 0.9rem 1rem; }
.fx-button {
  font: inherit;
  font-weight: 600;
  padding: 0.6rem 1.1rem;
  color: var(--fx-accent-contrast);
  background: var(--fx-accent);
  border: 1px solid var(--fx-accent);
  border-radius: 6px;
  cursor: pointer;
}
.fx-button:focus-visible { outline: 2px solid var(--fx-focus); outline-offset: 2px; }
`;

/**
 * The CSS custom properties a document carries.
 *
 * The DEFAULTS come first, then the theme's own values on top of them.
 * A document with no theme still has to look right - the tokens its
 * stylesheet references must resolve - and a document with a theme has
 * that theme's values win.
 *
 * The order matters: both blocks are `:root`, so the later one wins on
 * equal specificity.
 */
function themeCss(theme: ThemeTokens | undefined): string {
  const defaults = (NEUTRAL as unknown as Record<string, unknown>);
  const lines: string[] = [];
  // The CSS variable names come from the theme module's own map, so a
  // document's variables are the SAME names the React renderer
  // writes. A consumer that styles one styles the other.
  for (const [token, variable] of Object.entries(THEME_VARIABLES)) {
    const value = defaults[token];
    if (typeof value === 'string') lines.push(`  ${variable}: ${value};`);
  }
  const base = `:root {\n${lines.join('\n')}\n}`;

  if (!theme) return base;
  const themed: string[] = [];
  for (const [token, variable] of Object.entries(THEME_VARIABLES)) {
    const value = (theme as unknown as Record<string, unknown>)[token];
    if (typeof value === 'string') themed.push(`  ${variable}: ${value};`);
  }
  return `${base}\n:root {\n${themed.join('\n')}\n}`;
}

/**
 * Wraps a rendered fragment in a complete, styled document.
 *
 * The studio's page-template preview renders a FRAGMENT - the output of
 * the template engine - and puts it in a sandboxed iframe. A fragment
 * carries no stylesheet, so the author saw the template's structure
 * but not how it would actually look: the preview was a structural
 * diagram, not a preview.
 *
 * This wraps the fragment in the SAME stylesheet the published
 * document uses, so the preview shows the truth.
 *
 * @param fragment - The rendered form fragment.
 * @param title - The document title.
 * @param theme - The resolved theme tokens, if the form has one.
 */
export function previewDocument(
  fragment: string,
  title: string,
  theme?: ThemeTokens,
): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeForHtml(title)}</title>
    <link rel="icon" href="data:," />
    <style>
${themeCss(theme)}
${DOCUMENT_CSS}
    </style>
  </head>
  <body>
    <main class="fx-standalone">
${fragment}
    </main>
  </body>
</html>`;
}

/**
 * Reads the form's title from its schema.
 *
 * @param schema - The Form.io JSON schema.
 */
function readTitle(schema: unknown): string {
  if (typeof schema === 'object' && schema !== null) {
    const title = (schema as { title?: unknown }).title;
    if (typeof title === 'string' && title.length > 0) return title;
  }
  return 'Form';
}

/**
 * True when the schema is a multi-page form.
 *
 * A schema is a wizard when its display is `wizard`. Form.io's own
 * convention: the top-level panels of a wizard form become its pages.
 *
 * Exported because the studio's live preview has to make the same
 * choice the published document makes - if the preview shows a
 * single-page form and the published document shows a wizard, the
 * preview is not showing the form.
 */
export function isWizardSchema(schema: unknown): boolean {
  return (
    typeof schema === 'object' &&
    schema !== null &&
    (schema as { display?: unknown }).display === 'wizard'
  );
}

/**
 * The number of pages a wizard schema has.
 *
 * A wizard's pages are its top-level panels. A wizard with no panels
 * has one page.
 */
function countPages(schema: unknown): number {
  if (typeof schema !== 'object' || schema === null) return 1;
  const components = (schema as { components?: unknown }).components;
  if (!Array.isArray(components)) return 1;
  const panels = components.filter(
    (component) =>
      typeof component === 'object' &&
      component !== null &&
      (component as { type?: unknown }).type === 'panel',
  );
  return Math.max(1, panels.length);
}

/** The title of a wizard's page. */
function pageTitle(schema: unknown, index: number): string {
  if (typeof schema !== 'object' || schema === null) return `Page ${index + 1}`;
  const components = (schema as { components?: unknown }).components;
  if (!Array.isArray(components)) return `Page ${index + 1}`;
  const panels = components.filter(
    (component) =>
      typeof component === 'object' &&
      component !== null &&
      (component as { type?: unknown }).type === 'panel',
  );
  const panel = panels[index];
  if (panel && typeof panel === 'object' && panel !== null) {
    const title = (panel as { title?: unknown }).title;
    if (typeof title === 'string' && title.length > 0) return title;
  }
  return `Page ${index + 1}`;
}

/**
 * Renders a form's fields without the document wrapper.
 *
 * This is the server-side counterpart to the standalone runtime's
 * render: it produces the same markup from the same core, so a
 * server-rendered form and a standalone form are the same form.
 *
 * @param options - The render options.
 */
export function renderPublishedForm(options: PublishOptions): {
  html: string;
  valid: boolean;
} {
  // The errors are only rendered on a server-side round trip - that
  // is, when there is submitted data. A form served for the first
  // time greets the visitor with its fields, not with complaints
  // about them.
  const hasSubmission = Object.keys(options.data ?? {}).length > 0;

  const rendered =
    hasSubmission && options.errors
      ? renderFormWithValidation({
          schema: options.schema,
          template: resolvePageTemplate(options.template),
          data: options.data ?? {},
          errors: options.errors,
          idPrefix: options.idPrefix ?? 'fx',
          globals: options.globals ?? {},
        })
      : renderForm({
          schema: options.schema,
          template: resolvePageTemplate(options.template),
          data: options.data ?? {},
          idPrefix: options.idPrefix ?? 'fx',
          globals: options.globals ?? {},
        });

  return {
    html: rendered.html,
    valid: 'valid' in rendered ? Boolean(rendered.valid) : true,
  };
}
