/**
 * Built-in page templates.
 *
 * A page template lays out the PAGE around a form: the chrome, the
 * navigation, where the form goes. It is separate from the visual
 * theme (`templateId`), which selects the resolved design tokens.
 *
 * The templates here are deliberately plain. A tenant's own page
 * template is authored in the studio; these are the starting points and
 * the reference for what the template language can do.
 *
 * The directive reference:
 *
 *   [% var.path %]                Read a value. Dotted paths.
 *   [% var | raw %]               Read a value, unescaped.
 *   [% IF cond %]...[% END %]     Branch. With an optional [% ELSE %].
 *   [% FOREACH x IN col %]        Iterate. With [% END %].
 *   [% SET var = expr %]          Assign a local.
 *   [% RAW %]...[% END %]         Emit a block unescaped.
 *   [% field 'key' %]             Render a form field's complete markup.
 *
 * Everything interpolated is HTML-escaped unless the template opts out
 * with `[% RAW %]`.
 */

/** A page template. */
export interface PageTemplate {
  /** The template's stable identifier. */
  id: string;
  /** The template's display name. */
  name: string;
  /** A description of what the template is for. */
  description: string;
  /** The template source. */
  source: string;
}

/**
 * The default page template.
 *
 * It renders a single-column form with a heading, and places every
 * field in document order. It is the shape most forms want, and it is
 * the reference for the `[% field %]` directive.
 */
export const DEFAULT_PAGE_TEMPLATE: PageTemplate = {
  id: 'default',
  name: 'Default',
  description: 'A single-column page with the form fields in document order.',
  source: `<article class="fx-page">
  <header class="fx-page__header">
    <h1 class="fx-page__title">[% title %]</h1>
  </header>

  <div class="fx-page__body">
    [% FOREACH field IN currentPage.fields %]
    <div class="fx-page__slot">
      [% field field.key %]
    </div>
    [% END %]
  </div>
</article>
`,
};

/**
 * A page template with a navigation region.
 *
 * It shows the shape a site chrome takes: the navigation is a list of
 * links in the data, and the form sits in the main region. A tenant
 * supplies `nav` as an array of `{ href, label }`.
 */
export const NAVIGATED_PAGE_TEMPLATE: PageTemplate = {
  id: 'navigated',
  name: 'With navigation',
  description: 'A site navigation region with the form in the main region.',
  source: `<div class="fx-site">
  <nav class="fx-site__nav" aria-label="Site">
    <ul class="fx-site__nav-list">
      [% FOREACH item IN nav %]
      <li class="fx-site__nav-item">
        <a class="fx-site__nav-link" href="[% item.href %]">[% item.label %]</a>
      </li>
      [% END %]
    </ul>
  </nav>

  <main class="fx-site__main">
    <article class="fx-page">
      <header class="fx-page__header">
        <h1 class="fx-page__title">[% title %]</h1>
      </header>
      <div class="fx-page__body">
        [% FOREACH field IN currentPage.fields %]
        <div class="fx-page__slot">
          [% field field.key %]
        </div>
        [% END %]
      </div>
    </article>
  </main>
</div>
`,
};

/**
 * A page template that renders each field with its own heading.
 *
 * It shows that a template can choose the presentation of a field
 * around the field's own markup - the label, help text and error
 * region are still produced by the renderer, so the accessibility
 * contract holds.
 */
export const SECTIONED_PAGE_TEMPLATE: PageTemplate = {
  id: 'sectioned',
  name: 'Sectioned',
  description: 'Each field in its own section, with a heading per field.',
  source: `<article class="fx-page fx-page--sectioned">
  <header class="fx-page__header">
    <h1 class="fx-page__title">[% title %]</h1>
  </header>

  <div class="fx-page__body">
    [% FOREACH field IN currentPage.fields %]
    <section class="fx-page__section">
      [% field field.key %]
    </section>
    [% END %]
  </div>
</article>
`,
};

/**
 * A multi-page (wizard) page template.
 *
 * It renders ONE page at a time and puts the navigation between the
 * pages. The template iterates every page's fields, but only the
 * CURRENT page's fields produce markup - the renderer decides that, so
 * the template and the renderer can never disagree about which page is
 * showing.
 *
 * The navigation buttons are rendered by the RUNTIME, not by the
 * template, for the same reason the submit button is: a template author
 * should not have to remember to add them, and their behaviour (page
 * validation, focus management) is not template's business.
 */
export const WIZARD_PAGE_TEMPLATE: PageTemplate = {
  id: 'wizard',
  name: 'Multi-page',
  description: 'One page at a time, with the form fields of the current page.',
  source: `<article class="fx-page fx-page--wizard">
  <header class="fx-page__header">
    <h1 class="fx-page__title">[% currentPage.title %]</h1>
    [% IF isWizard %]
    <p class="fx-page__progress" role="status">Step [% pageNumber %] of [% pageCount %]</p>
    [% END %]
  </header>

  <div class="fx-page__body">
    [% FOREACH field IN currentPage.fields %]
    <div class="fx-page__slot">
      [% field field.key %]
    </div>
    [% END %]
  </div>
</article>
`,
};

/** The built-in page templates. */
export const PAGE_TEMPLATES: readonly PageTemplate[] = [
  DEFAULT_PAGE_TEMPLATE,
  NAVIGATED_PAGE_TEMPLATE,
  SECTIONED_PAGE_TEMPLATE,
  WIZARD_PAGE_TEMPLATE,
];

/** The id of the default page template. */
export const DEFAULT_PAGE_TEMPLATE_ID = 'default';

/** Finds a page template by id. */
export function getPageTemplate(id: string): PageTemplate | undefined {
  return PAGE_TEMPLATES.find((template) => template.id === id);
}

/**
 * The page template source for a form, falling back to the default.
 *
 * A form with no page template of its own uses the library default, so
 * a consumer never has to supply one.
 */
export function resolvePageTemplate(
  source: string | undefined,
  fallbackId: string = DEFAULT_PAGE_TEMPLATE_ID,
): string {
  if (source && source.trim() !== '') return source;
  return getPageTemplate(fallbackId)?.source ?? DEFAULT_PAGE_TEMPLATE.source;
}

/**
 * The page template for a form, chosen to suit its SHAPE.
 *
 * A form whose display is `wizard` is multi-page, so it gets the
 * multi-page template unless the caller named one. Any other form gets
 * the default.
 *
 * The choice is made here rather than in each caller so the export, the
 * published document and the studio cannot disagree about it.
 */
export function resolvePageTemplateForForm(
  source: string | undefined,
  isWizard: boolean,
): string {
  if (source && source.trim() !== '') return source;
  if (isWizard) return WIZARD_PAGE_TEMPLATE.source;
  return DEFAULT_PAGE_TEMPLATE.source;
}
