/**
 * Rendering a form field's markup.
 *
 * This is where a template's `[% field 'key' %]` directive lands. The
 * markup is produced HERE, not by the template, so a template author
 * cannot emit an input without an id, without a label binding, or
 * without the error wiring.
 *
 * The accessibility primitives come from the IR (see
 * `src/core/a11y/field-a11y.ts`), so the markup this produces is the
 * same contract the React renderer honours. That is the point: a
 * template chooses the LAYOUT, and the layout cannot break
 * accessibility.
 */

import { fieldA11y } from '../a11y/field-a11y.js';
import { surveyAnswers, surveyOptions, surveyQuestions } from '../inputs/special-values.js';
import type { FormNode, FormIR } from '../schema/ir.js';
import { evaluateVisibility } from '../conditional/evaluate.js';
import { getPath } from '../submission/path.js';
import type { ValidationIssue } from '../validation/validate.js';

/** Renders a field's markup for a template. */
export type FieldRenderer = (
  key: string,
  options?: { idPrefix?: string | undefined },
) => string;

/** Options for building a field renderer. */
export interface FieldRendererOptions {
  /** The parsed form. */
  ir: FormIR;
  /** The current submission data, for visibility checks. */
  data?: Readonly<Record<string, unknown>> | undefined;
  /** The validation issues, keyed by field key. */
  errors?: Readonly<Record<string, readonly ValidationIssue[]>> | undefined;
  /** The id prefix. Must be unique per form on a page. */
  idPrefix?: string | undefined;
  /**
   * The keys of the fields that belong on the CURRENT page.
   *
   * When this is set, a field that is not on the current page renders as
   * nothing. That is what makes a multi-page form work through a
   * template: the template iterates every page's fields, and the page
   * filter decides which page is showing.
   *
   * When it is unset, every field renders - the single-page behaviour.
   */
  pageKeys?: readonly string[] | undefined;
  /**
   * Whether a field whose condition is unmet is omitted or rendered.
   *
   * `'omit'` (the default) is the RUNTIME's behaviour: a field the
   * person has not qualified for does not appear. The stand-alone
   * runtime re-renders the form as the answers change, so omission is
   * correct there.
   *
   * `'render'` is the PUBLISHED document's behaviour: every field is
   * published, and the field that does not apply is marked so the
   * service can remove its answer on submit. A published document has
   * to stay a static, script-free artefact, so it cannot reveal a
   * field by running code.
   */
  conditionalFields?: 'omit' | 'render' | undefined;
}

/** Escapes a value for use in an HTML attribute or text node. */
function escape(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** The HTML input type for a node, if it maps to one. */
function htmlInputType(node: FormNode): string {
  switch (node.type) {
    case 'email':
      return 'email';
    case 'number':
    case 'currency':
      return 'number';
    case 'password':
      return 'password';
    case 'url':
      return 'url';
    case 'datetime':
      return 'datetime-local';
    case 'day':
      return 'date';
    case 'time':
      return 'time';
    default:
      return 'text';
  }
}

/**
 * Builds a field renderer bound to a form.
 *
 * The returned function renders one field's complete markup - label,
 * help text, control, and error region - so a template only has to
 * decide WHERE the field goes, not how it is marked up.
 */
export function createFieldRenderer(options: FieldRendererOptions): FieldRenderer {
  const { ir, data = {}, errors = {}, idPrefix = 'fx', pageKeys, conditionalFields = 'omit' } = options;
  const byKey = new Map<string, FormNode>();
  for (const node of ir.inputs) {
    if (node.key) byKey.set(node.key, node);
  }
  // A page filter is a SET of keys, so the lookup is O(1) rather than a
  // scan per field.
  const onPage = pageKeys ? new Set(pageKeys) : null;

  return (key: string): string => {
    const node = byKey.get(key);
    if (!node) {
      // An unknown key renders as an explicit note rather than
      // silently, so a template typo is visible in the output.
      return `<p class="fx-unsupported" role="note">No field with key <code>${escape(key)}</code>.</p>`;
    }

    // A field that is not on the current page renders as nothing. This
    // is what turns a flat field list into a multi-page form.
    if (onPage && !onPage.has(key)) return '';

    // A field whose condition is unmet either disappears (the runtime) or
    // is published with a marker (the published document). The marker
    // carries the RULE, so the service can evaluate it against the
    // submitted data without needing the schema's other fields.
    const conditional = node.conditional;
    let conditionalMarker = '';
    if (conditional !== undefined) {
      if (conditionalFields === 'omit') {
        if (!evaluateVisibility(node, data).visible) return '';
      } else {
        conditionalMarker = ` data-fx-conditional="${escape(JSON.stringify(conditional))}"`;
      }
    }

    const fieldErrors = errors[key] ?? [];
    const a11y = fieldA11y(node, { idPrefix, errors: fieldErrors });
    // Whether the control carries the BROWSER's `required` attribute.
    //
    // In the runtime, a conditional field that is currently visible is
    // required like any other, and the browser enforcing it is right.
    //
    // In the published document it is different: the document publishes
    // EVERY field, including the ones whose condition is unmet, and the
    // browser has no way to know which those are. So the browser must
    // not enforce `required` on a conditional field - the service does
    // that, per submission, against the answers. Leaving it on would
    // make a legitimate submission impossible: the person would be
    // blocked by a field the form's own logic says does not apply.
    //
    // The ACCESSIBILITY announcement is a different matter. The field is
    // still required for the people who qualify for it, so it keeps its
    // `aria-required` and its visible marker in both paths.
    const browserEnforcesRequired = conditional === undefined || conditionalFields === 'omit';
    const required = a11y.required;
    // The `required` ATTRIBUTE - the browser's own enforcement - is
    // separate from the announcement below.
    const requiredAttribute = browserEnforcesRequired && required ? ' required' : '';
    const describedBy = a11y.describedBy;

    // The current value of the field, read through its SUBMISSION
    // PATH. A published document that re-renders after a submission
    // has to show what the user typed, or the round trip throws it
    // away and asks for it all again.
    const current = getPath(data, node.dataPath ?? key);
    const currentText =
      current === undefined || current === null ? '' : String(current);

    const parts: string[] = [];
    parts.push(`<div class="fx-field${a11y.invalid ? ' fx-field--invalid' : ''}" data-fx-type="${escape(node.type)}" data-fx-key="${escape(key)}"${conditionalMarker}>`);

    // A group of choices carries its label on the fieldset's LEGEND,
    // not on a label bound to an input - there is no single input for
    // the group to label. Emitting both repeats the question twice in
    // the rendered document, and the second copy is the legend the
    // screen reader already announces as the group's name.
    const isChoiceGroup = node.type === 'radio' || node.type === 'selectboxes';
    if (!isChoiceGroup) {
      parts.push(
        `<label class="fx-label" for="${escape(a11y.inputId)}">${escape(a11y.label)}${
          required ? '<span class="fx-required" aria-hidden="true"> *</span>' : ''
        }</label>`,
      );
    }

    if (a11y.help) {
      parts.push(`<p class="fx-help" id="${escape(a11y.helpId!)}">${escape(a11y.help)}</p>`);
    }

    const common = [
      `id="${escape(a11y.inputId)}"`,
      // The control's name is the node's SUBMISSION PATH, not its key.
      // For a flat field they are the same. For a nested one - a dotted
      // key, or a child of a `nesteddata` group - the path says where
      // the value belongs in the submission, and the runtime writes
      // through it.
      `name="${escape(node.dataPath ?? key)}"`,
      `aria-required="${required ? 'true' : 'false'}"`,
      `aria-invalid="${a11y.invalid ? 'true' : 'false'}"`,
    ];
    if (describedBy) common.push(`aria-describedby="${escape(describedBy)}"`);

    switch (node.type) {
      case 'textarea': {
        parts.push(
          `<textarea class="fx-input fx-textarea" ${common.join(' ')}>${escape(currentText)}</textarea>`,
        );
        break;
      }
      case 'checkbox': {
        // A single checkbox: the label is the control's own label, so
        // the id goes on the input and the wrapping label binds to it.
        //
        // A checkbox's value is BOOLEAN, so it is checked when the
        // submission says so - `true`, `"true"`, or `"on"` (what a
        // browser sends for a ticked box).
        const checked =
          current === true || currentText === 'true' || currentText === 'on';
        parts.push(
          `<input class="fx-checkbox" type="checkbox" ${common.join(' ')}${checked ? ' checked' : ''}>`,
        );
        break;
      }
      case 'select': {
        const options = node.options
          .map(
            (option) =>
              `<option value="${escape(String(option.value))}">${escape(String(option.label))}</option>`,
          )
          .join('');
        // A select's current value is the option that is selected, so
        // the round trip shows the choice that was made.
        const selected = currentText
          ? options.replace(
              /(<option value="([^"]*)")/g,
              (match, open: string, value: string) =>
                value === currentText ? `${open} selected` : match,
            )
          : options;
        parts.push(`<select class="fx-input fx-select" ${common.join(' ')}>${selected}</select>`);
        break;
      }
      case 'radio':
      case 'selectboxes': {
        // A group of choices: a fieldset with a legend, and each option
        // is its own input. The group's id is what the control is
        // described by.
        const groupId = `${a11y.inputId}-group`;
        // The legend IS the group's label, so it carries the required
        // marker too - the outer label is not emitted for a group.
        const legend = `<legend class="fx-label">${escape(a11y.label)}${
          required ? '<span class="fx-required" aria-hidden="true"> *</span>' : ''
        }</legend>`;
        const choices = node.options
          .map((option, index) => {
            const optionId = `${a11y.inputId}-${index}`;
            // A radio group holds ONE value, so the option whose value
            // matches is the checked one. A checkbox group holds a
            // set, so a boolean-ish value means the box is ticked.
            const optionValue = String(option.value);
            const checked =
              node.type === 'radio'
                ? currentText === optionValue
                : current === true || currentText === optionValue;
            return (
              `<div class="fx-choice">` +
              `<input type="${node.type === 'radio' ? 'radio' : 'checkbox'}" id="${escape(optionId)}" name="${escape(node.dataPath ?? key)}" value="${escape(optionValue)}"` +
              `${checked ? ' checked' : ''}` +
              `${requiredAttribute}` +
              `${a11y.invalid ? ' aria-invalid="true"' : ''}` +
              `>` +
              `<label class="fx-choice-label" for="${escape(optionId)}">${escape(String(option.label))}</label>` +
              `</div>`
            );
          })
          .join('');
        // The GROUP carries the label and the description. It does NOT
        // carry `aria-invalid` or `aria-required`.
        //
        // A `fieldset` has the implicit role `group`, and `aria-invalid`
        // is not an attribute a group may carry. Putting it there is a
        // critical axe-core violation - and one this project had been
        // carrying without noticing, because the only form the a11y
        // gate scanned had no radio group in it.
        //
        // The invalid state belongs on the INPUTS, which is where
        // `aria-invalid` is defined to apply, and the fieldset can
        // reference the error message with `aria-describedby` - which
        // IS allowed on a group.
        const groupAttrs = [`id="${escape(groupId)}"`, `class="fx-fieldset"`];
        if (describedBy) groupAttrs.push(`aria-describedby="${escape(describedBy)}"`);
        parts.push(`<fieldset ${groupAttrs.join(' ')}>${legend}${choices}</fieldset>`);
        break;
      }
      case 'hidden': {
        // A hidden field carries a value but shows nothing.
        break;
      }
      case 'file': {
        // A static document has no upload endpoint and no JavaScript,
        // so the browser hands the server the FILE'S NAME, not the
        // file. A static form's file field is therefore a way of
        // collecting a file NAME - useful, and honest about what it
        // is, which is more than a text input pretending to be a
        // file input would be.
        const multiple = node.raw['multiple'] === true;
        parts.push(
          `<input class="fx-input fx-file" type="file" ${common.join(' ')}${multiple ? ' multiple' : ''}${requiredAttribute}>`,
        );
        break;
      }
      case 'signature': {
        // A signature needs a drawing surface, which needs
        // JavaScript. A static document cannot draw, so it offers the
        // person's typed name as the signature - the same value, in
        // the same field, without the drawing.
        parts.push(
          `<input class="fx-input fx-signature-input" type="text" ${common.join(' ')} value="${escape(currentText)}"${requiredAttribute}>`,
        );
        break;
      }
      case 'survey': {
        // A survey's answers are a map from each question's value to
        // the chosen answer. Without JavaScript, each question is its
        // own radio group, and the group's NAME is the question's
        // value - which is what the submission carries.
        const questions = surveyQuestions(node.raw);
        const answers = surveyAnswers(current);
        const options = surveyOptions(node.raw);
        const groups = questions
          .map((question, questionIndex) => {
            const groupName = `${a11y.inputId}-q${questionIndex}`;
            const chosen = answers[question.value];
            const choices = options
              .map((option, optionIndex) => {
                const optionId = `${groupName}-${optionIndex}`;
                return (
                  `<div class="fx-choice">` +
                  `<input type="radio" id="${escape(optionId)}" name="${escape(groupName)}" value="${escape(option.value)}"${chosen === option.value ? ' checked' : ''}>` +
                  `<label class="fx-choice-label" for="${escape(optionId)}">${escape(option.label)}</label>` +
                  `</div>`
                );
              })
              .join('');
            return (
              `<fieldset class="fx-survey__question">` +
              `<legend class="fx-survey__question-label">${escape(question.label)}</legend>` +
              `<div class="fx-survey__options">${choices}</div>` +
              `</fieldset>`
            );
          })
          .join('');
        parts.push(
          `<div class="fx-survey"${describedBy ? ` aria-describedby="${escape(describedBy)}"` : ''}>${groups}</div>`,
        );
        break;
      }
      default: {
        const inputType = htmlInputType(node);
        const placeholder = node.placeholder
          ? ` placeholder="${escape(node.placeholder)}"`
          : '';
        const requiredAttr = requiredAttribute;
        // The current value, so a round trip shows what was typed.
        const valueAttr = currentText ? ` value="${escape(currentText)}"` : '';
        parts.push(
          `<input class="fx-input" type="${inputType}" ${common.join(' ')}${valueAttr}${placeholder}${requiredAttr}>`,
        );
        break;
      }
    }

    if (fieldErrors.length > 0) {
      // The error messages are NOT a list.
      //
      // A list of errors looks like it should be a <ul> of <li>s, but
      // the three axe-core rules then form a cycle:
      //
      //   - a <li> needs a list parent, so the <ul> must keep its
      //     `list` role;
      //   - `role="alert"` on the <ul> would OVERRIDE that implicit
      //     role and orphan the items;
      //   - putting `role="alert"` on each <li> instead makes
      //     `role="list"` mandatory on the parent, which then
      //     demands `listitem` children that are not there.
      //
      // The messages are a set of paragraphs, not an ordered list -
      // there is nothing for a screen reader to count. So the region
      // is a plain container with `role="alert"` and each message is
      // its own <p>. The alert is announced, the association with the
      // control is via `aria-describedby`, and no list semantics are
      // claimed.
      const items = fieldErrors
        .map((issue) => `<p class="fx-error">${escape(issue.message)}</p>`)
        .join('');
      parts.push(
        `<div class="fx-errors" id="${escape(a11y.errorId)}" role="alert">${items}</div>`,
      );
    }

    parts.push('</div>');
    return parts.join('');
  };
}
