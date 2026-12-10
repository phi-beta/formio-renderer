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

import { useState, type ReactNode } from 'react';
import { resolvePageTemplate, PAGE_TEMPLATES } from '../core/template/page-templates.js';
import type { FormDefinition } from '../core/registry/registry.js';


/** Props for the page template editor. */
export interface PageTemplateEditorProps {
  /** The form being edited. */
  form: Pick<FormDefinition, 'schema' | 'pageTemplate'>;
  /** Called when the template source changes. */
  onChange: (source: string | undefined) => void;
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
}: PageTemplateEditorProps): ReactNode {
  const [custom, setCustom] = useState(false);

  const source = form.pageTemplate ?? resolvePageTemplate(undefined);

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


      {/*
        THERE IS NO PREVIEW HERE.

        There used to be one - a small page preview at the bottom of
        this panel, in the inspector column, at 346 px wide. That is
        WIDER than the studio's primary live preview (288 px), so the
        secondary surface was the bigger one, and the person editing
        the layout was judging it in a column they were not looking at.

        The page preview is now in the CENTRE column, beside the live
        preview, and it appears when the Layout section is the one
        being inspected. One preview, in the focal area, showing the
        thing the person is working on.
      */}
    </section>
  );
}
