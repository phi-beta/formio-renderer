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
import { resolveTemplate } from '../core/registry/registry.js';
import { DEFAULT_TEMPLATE_ID } from '../core/theme/templates.js';
import type { FormTemplate } from '../core/theme/theme.js';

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

  const template = useMemo(
    () => resolveTemplate(form, templates, DEFAULT_TEMPLATE_ID),
    [form, templates],
  );

  return (
    <div className="fx-preview">
      <FormRenderer
        schema={form.schema}
        template={template}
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
