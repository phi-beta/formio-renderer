/**
 * The preview pane — the studio's live preview of a form.
 *
 * This is the concrete form of the brief's "clean option that displays no
 * governance or management controls": the preview renders the form through
 * the SAME `<FormRenderer>` a consumer would use standalone. There is no
 * studio chrome inside it, no edit affordances, no authoring controls. The
 * preview and the published form are the same component with the same
 * props.
 */

import { useMemo, useState, type ReactNode } from 'react';
import { FormRenderer } from '../react/FormRenderer.js';
import type { FormDefinition } from '../core/registry/registry.js';
import type { FormTemplate } from '../core/theme/theme.js';
import { resolveFormAppearance } from './appearance.js';

/** Props for the preview pane. */
export interface PreviewPaneProps {
  /** The form to preview. */
  form: FormDefinition;
  /** The available templates. */
  templates: readonly FormTemplate[];
  /** Called when the previewed form is submitted. */
  onSubmit?: (data: Record<string, unknown>) => void;
}

/** The preview pane. */
export function PreviewPane({ form, templates, onSubmit }: PreviewPaneProps): ReactNode {
  const [submitted, setSubmitted] = useState<Record<string, unknown> | undefined>(undefined);

  /*
   * The theme and the template are resolved together, through the
   * appearance model. Resolving the template alone would drop the
   * theme whenever the two disagreed - which is what made the studio
   * show a light preview for a form the person had given a dark
   * theme.
   */
  const { template } = useMemo(
    () => resolveFormAppearance(form, templates),
    [form, templates],
  );

  return (
    <div className="fx-preview">
      {/*
        There is NO heading here, and that is the point.

        The studio's own h1 is the form's name now - the form being
        edited IS the document. The preview group is headed "Preview",
        and the preview shows that form. So a heading repeating the
        name would say the same thing twice, in two places, for a
        person who did not ask for it.

        It used to be an h2 here, which was right at the time: the
        preview was the last thing in the column and the studio's
        title was the app's name, so the name had to be here for a
        person looking at the preview to know which form it was.
        Now that the h1 carries the name, this heading has nothing
        left to say.

        The renderer's own title is suppressed for the same reason -
        it would be a THIRD copy of the name, and a second h1.
      */}

      <FormRenderer
        schema={form.schema}
        template={template}
        /*
         * The form's own name is a heading in a standalone form, but
         * inside the studio it would be a SECOND h1 on the page - the
         * studio's title is already an h1, and the preview is a child
         * of the studio's chrome, not a page of its own.
         *
         * The name is still worth showing, so it is rendered here as
         * an h2 under the studio's heading, and the renderer's own
         * title is suppressed.
         */
        hideTitle
        onSubmit={(data) => {
          setSubmitted(data);
          onSubmit?.(data);
        }}
      />

      {submitted ? (
        <details className="fx-preview__submission" open>
          <summary className="fx-preview__summary">Submitted data</summary>
          <pre className="fx-preview__data">{JSON.stringify(submitted, null, 2)}</pre>
        </details>
      ) : null}
    </div>
  );
}
