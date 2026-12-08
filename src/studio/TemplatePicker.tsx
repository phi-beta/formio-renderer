/**
 * The template picker — choosing how a form is presented.
 *
 * The picker shows each template with its name, description and a SWATCH —
 * a small preview built from the template's own tokens. The swatch is not
 * decoration: it is generated from the template being previewed, so it can
 * never drift from the template it represents.
 */

import type { ReactNode } from 'react';
import type { FormDefinition } from '../core/registry/registry.js';
import type { FormTemplate } from '../core/theme/theme.js';

/** Props for the template picker. */
export interface TemplatePickerProps {
  /** The form whose template is being picked. */
  form: Pick<FormDefinition, 'templateId'>;
  /** The available templates. */
  templates: readonly FormTemplate[];
  /** Called with the chosen template id. */
  onChange: (templateId: string) => void;
  /** The field label. */
  label?: string;
}

/** The template picker. */
export function TemplatePicker({
  form,
  templates,
  onChange,
  label = 'Template',
}: TemplatePickerProps): ReactNode {
  return (
    <fieldset className="fx-fieldset fx-fieldset--inline">
      <legend className="fx-legend">{label}</legend>
      <div className="fx-template-grid" role="radiogroup" aria-label={label}>
        {templates.map((template) => {
          const selected = template.id === form.templateId;
          return (
            <label
              key={template.id}
              className={`fx-template${selected ? ' fx-template--selected' : ''}`}
            >
              <input
                type="radio"
                name="fx-template"
                value={template.id}
                checked={selected}
                onChange={() => onChange(template.id)}
                className="fx-template__radio"
              />
              <TemplateSwatch template={template} />
              <span className="fx-template__name">{template.name}</span>
              <span className="fx-template__description">{template.description}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

/**
 * A small preview of a template's colours.
 *
 * Built from the template's own tokens, so it is always accurate.
 */
export function TemplateSwatch({ template }: { template: FormTemplate }): ReactNode {
  const { tokens } = template;
  return (
    <span
      className="fx-swatch"
      aria-hidden="true"
      style={{
        background: tokens.background,
        borderColor: tokens.border,
      }}
    >
      <span className="fx-swatch__bar" style={{ background: tokens.actionPrimaryBg }} />
      <span className="fx-swatch__line" style={{ background: tokens.textPrimary }} />
      <span className="fx-swatch__line fx-swatch__line--short" style={{ background: tokens.textMuted }} />
      <span className="fx-swatch__field" style={{ borderColor: tokens.borderStrong, background: tokens.surface }} />
    </span>
  );
}
