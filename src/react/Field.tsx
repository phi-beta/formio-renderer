/**
 * The field renderer.
 *
 * One component per input type, all sharing a single accessibility
 * contract:
 *
 *   - Every input has a LABEL associated with it, via `htmlFor`/`id`.
 *   - Errors are announced: `aria-invalid` on the control, and an
 *     `aria-describedby` pointing at the message.
 *   - Error messages live in a `role="alert"` region so a screen reader
 *     announces them when they appear.
 *   - Required fields carry `aria-required` AND the visual asterisk, with
 *     the asterisk hidden from assistive technology (the `required`
 *     attribute already conveys it).
 *   - Help text is referenced by `aria-describedby` too, so a screen reader
 *     reads the hint and the error together.
 *
 * The ids are derived from the node's IR path, so they are STABLE across
 * re-renders and unique within the form — a required property for the
 * label/input association to work at all.
 */

import { useId, type ReactNode } from 'react';
import type { FormNode } from '../core/schema/ir.js';
import { evaluateVisibility } from '../core/conditional/evaluate.js';
import { readValue } from '../core/schema/ir.js';
import type { ValidationIssue } from '../core/validation/validate.js';
import { fieldA11y } from '../core/a11y/field-a11y.js';
import { FileInput, SignatureInput, SurveyInput } from './SpecialInputs.js';

/** Props for a single field. */
export interface FieldProps {
  /** The IR node to render. */
  node: FormNode;
  /** The current submission data. */
  data: Readonly<Record<string, unknown>>;
  /** The errors for this field. */
  errors: ValidationIssue[];
  /** Called when the field's value changes. */
  onChange: (key: string, value: unknown) => void;
  /** Called when the field is touched (for lazy validation). */
  onBlur?: ((key: string) => void) | undefined;
  /** Whether the whole form is disabled. */
  disabled?: boolean | undefined;
}

/** Renders the error list for a field. */
function ErrorList({ inputId, errors }: { inputId: string; errors: ValidationIssue[] }): ReactNode {
  if (errors.length === 0) return null;
  return (
    // The error messages are NOT a list. A <ul> of <li>s looks right,
    // but the three axe-core rules then form a cycle: a <li> needs a
    // list parent, `role="alert"` on the <ul> overrides the implicit
    // `list` role and orphans the items, and moving the alert role to
    // the <li>s makes `role="list"` mandatory on the parent - which
    // then demands `listitem` children that are not there.
    //
    // The messages are a set of paragraphs, not an ordered list, so
    // the region is a plain container with `role="alert"` and each
    // message is its own <p>. The control is associated via
    // `aria-describedby`, and no list semantics are claimed.
    <div className="fx-errors" id={`${inputId}-error`} role="alert">
      {errors.map((issue) => (
        <p key={issue.code} className="fx-error">
          {issue.message}
        </p>
      ))}
    </div>
  );
}

/** Renders the label, the required marker, and the help text. */
function FieldShell({
  node,
  inputId,
  errors,
  children,
  disabled,
}: {
  node: FormNode;
  inputId: string;
  errors: ValidationIssue[];
  children: ReactNode;
  disabled?: boolean | undefined;
}): ReactNode {
  const required = node.validation.required === true;
  const label = node.label ?? node.key ?? '';
  const hasError = errors.length > 0;

  return (
    <div className={`fx-field${hasError ? ' fx-field--invalid' : ''}`} data-fx-type={node.type} data-fx-key={node.key}>
      <label className="fx-label" htmlFor={inputId}>
        {label}
        {required ? (
          <span className="fx-required" aria-hidden="true">
            {' *'}
          </span>
        ) : null}
      </label>

      {node.description ? (
        <p className="fx-help" id={`${inputId}-help`}>
          {node.description}
        </p>
      ) : null}

      {children}

      <ErrorList inputId={inputId} errors={errors} />

      {hasError ? null : disabled ? <span className="fx-sr-only">This field is disabled.</span> : null}
    </div>
  );
}

/** Renders a text-like input. */
function TextInput({
  node,
  inputId,
  type = 'text',
  value,
  onChange,
  onBlur,
  disabled,
  describedBy,
  errors,
}: {
  node: FormNode;
  inputId: string;
  type?: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: (() => void) | undefined;
  disabled?: boolean | undefined;
  describedBy?: string | undefined;
  errors: ValidationIssue[];
}): ReactNode {
  const attributes = node.raw['attributes'];
  const rawSize =
    attributes && typeof attributes === 'object' ? (attributes as Record<string, unknown>)['size'] : undefined;
  const size = typeof rawSize === 'string' && rawSize.trim() !== '' ? Number(rawSize) : undefined;

  return (
    <FieldShell node={node} inputId={inputId} errors={errors} disabled={disabled}>
      <input
        id={inputId}
        className="fx-input"
        type={type}
        name={node.key}
        value={value}
        placeholder={node.placeholder}
        required={node.validation.required === true}
        disabled={disabled}
        aria-required={node.validation.required === true}
        aria-invalid={errors.length > 0}
        aria-describedby={describedBy}
        size={size}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onBlur}
      />
    </FieldShell>
  );
}

/** Renders a textarea. */
function TextArea({
  node,
  inputId,
  value,
  onChange,
  disabled,
  describedBy,
  errors,
}: {
  node: FormNode;
  inputId: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean | undefined;
  describedBy?: string | undefined;
  errors: ValidationIssue[];
}): ReactNode {
  return (
    <FieldShell node={node} inputId={inputId} errors={errors} disabled={disabled}>
      <textarea
        id={inputId}
        className="fx-input fx-textarea"
        name={node.key}
        value={value}
        placeholder={node.placeholder}
        required={node.validation.required === true}
        disabled={disabled}
        aria-required={node.validation.required === true}
        aria-invalid={errors.length > 0}
        aria-describedby={describedBy}
        onChange={(event) => onChange(event.target.value)}
      />
    </FieldShell>
  );
}

/** Renders a number input. */
function NumberInput({
  node,
  inputId,
  value,
  onChange,
  disabled,
  describedBy,
  errors,
}: {
  node: FormNode;
  inputId: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean | undefined;
  describedBy?: string | undefined;
  errors: ValidationIssue[];
}): ReactNode {
  const min = typeof node.validation.min === 'number' ? node.validation.min : node.validation.minValue;
  const max = typeof node.validation.max === 'number' ? node.validation.max : node.validation.maxValue;
  return (
    <FieldShell node={node} inputId={inputId} errors={errors} disabled={disabled}>
      <input
        id={inputId}
        className="fx-input"
        type="number"
        name={node.key}
        value={value}
        placeholder={node.placeholder}
        required={node.validation.required === true}
        disabled={disabled}
        aria-required={node.validation.required === true}
        aria-invalid={errors.length > 0}
        aria-describedby={describedBy}
        min={min}
        max={max}
        onChange={(event) => onChange(event.target.value)}
      />
    </FieldShell>
  );
}

/** Renders a checkbox. */
function Checkbox({
  node,
  inputId,
  checked,
  onChange,
  disabled,
  describedBy,
  errors,
}: {
  node: FormNode;
  inputId: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean | undefined;
  describedBy?: string | undefined;
  errors: ValidationIssue[];
}): ReactNode {
  const required = node.validation.required === true;
  return (
    <div className={`fx-field fx-field--checkbox${errors.length > 0 ? ' fx-field--invalid' : ''}`}>
      <input
        id={inputId}
        className="fx-checkbox"
        type="checkbox"
        name={node.key}
        checked={checked}
        required={required}
        disabled={disabled}
        aria-required={required}
        aria-invalid={errors.length > 0}
        aria-describedby={describedBy}
        onChange={(event) => onChange(event.target.checked)}
      />
      <label className="fx-label fx-label--inline" htmlFor={inputId}>
        {node.label ?? node.key}
        {required ? (
          <span className="fx-required" aria-hidden="true">
            {' *'}
          </span>
        ) : null}
      </label>
      {node.description ? (
        <p className="fx-help" id={`${inputId}-help`}>
          {node.description}
        </p>
      ) : null}
      <ErrorList inputId={inputId} errors={errors} />
    </div>
  );
}

/** Renders a group of radio buttons. */
function RadioGroup({
  node,
  inputId,
  value,
  onChange,
  disabled,
  describedBy,
  errors,
}: {
  node: FormNode;
  inputId: string;
  value: string;
  onChange: (value: unknown) => void;
  disabled?: boolean | undefined;
  describedBy?: string | undefined;
  errors: ValidationIssue[];
}): ReactNode {
  const groupId = `${inputId}-group`;
  return (
    <fieldset className={`fx-fieldset${errors.length > 0 ? ' fx-field--invalid' : ''}`}>
      <legend className="fx-label">
        {node.label ?? node.key}
        {node.validation.required === true ? (
          <span className="fx-required" aria-hidden="true">
            {' *'}
          </span>
        ) : null}
      </legend>
      {node.options.map((option, index) => {
        const optionId = `${groupId}-${index}`;
        const optionValue = String(option.value ?? option.label ?? '');
        return (
          <div className="fx-choice" key={optionId}>
            <input
              id={optionId}
              className="fx-radio"
              type="radio"
              name={node.key}
              value={optionValue}
              checked={value === optionValue}
              disabled={disabled}
              required={node.validation.required === true}
              aria-invalid={errors.length > 0}
              aria-describedby={describedBy}
              onChange={() => onChange(option.value ?? optionValue)}
            />
            <label className="fx-label fx-label--inline" htmlFor={optionId}>
              {option.label ?? optionValue}
            </label>
          </div>
        );
      })}
      <ErrorList inputId={inputId} errors={errors} />
    </fieldset>
  );
}

/** Renders a group of checkboxes. */
function CheckboxGroup({
  node,
  inputId,
  values,
  onChange,
  disabled,
  describedBy,
  errors,
}: {
  node: FormNode;
  inputId: string;
  values: string[];
  onChange: (values: string[]) => void;
  disabled?: boolean | undefined;
  describedBy?: string | undefined;
  errors: ValidationIssue[];
}): ReactNode {
  const groupId = `${inputId}-group`;
  return (
    <fieldset className={`fx-fieldset${errors.length > 0 ? ' fx-field--invalid' : ''}`}>
      <legend className="fx-label">
        {node.label ?? node.key}
        {node.validation.required === true ? (
          <span className="fx-required" aria-hidden="true">
            {' *'}
          </span>
        ) : null}
      </legend>
      {node.options.map((option, index) => {
        const optionId = `${groupId}-${index}`;
        const optionValue = String(option.value ?? option.label ?? '');
        return (
          <div className="fx-choice" key={optionId}>
            <input
              id={optionId}
              className="fx-checkbox"
              type="checkbox"
              name={`${node.key}[]`}
              value={optionValue}
              checked={values.includes(optionValue)}
              disabled={disabled}
              aria-invalid={errors.length > 0}
              aria-describedby={describedBy}
              onChange={(event) => {
                const next = event.target.checked
                  ? [...values, optionValue]
                  : values.filter((entry) => entry !== optionValue);
                onChange(next);
              }}
            />
            <label className="fx-label fx-label--inline" htmlFor={optionId}>
              {option.label ?? optionValue}
            </label>
          </div>
        );
      })}
      <ErrorList inputId={inputId} errors={errors} />
    </fieldset>
  );
}

/** Renders a select. */
function Select({
  node,
  inputId,
  value,
  onChange,
  disabled,
  describedBy,
  errors,
}: {
  node: FormNode;
  inputId: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean | undefined;
  describedBy?: string | undefined;
  errors: ValidationIssue[];
}): ReactNode {
  return (
    <FieldShell node={node} inputId={inputId} errors={errors} disabled={disabled}>
      <select
        id={inputId}
        className="fx-input fx-select"
        name={node.key}
        value={value}
        required={node.validation.required === true}
        disabled={disabled}
        aria-required={node.validation.required === true}
        aria-invalid={errors.length > 0}
        aria-describedby={describedBy}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">—</option>
        {node.options.map((option, index) => {
          const optionValue = String(option.value ?? option.label ?? '');
          return (
            <option key={`${optionValue}-${index}`} value={optionValue}>
              {option.label ?? optionValue}
            </option>
          );
        })}
      </select>
    </FieldShell>
  );
}

/** Renders a date or time input. */
function DateInput({
  node,
  inputId,
  value,
  onChange,
  disabled,
  describedBy,
  errors,
}: {
  node: FormNode;
  inputId: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean | undefined;
  describedBy?: string | undefined;
  errors: ValidationIssue[];
}): ReactNode {
  const type = node.type === 'day' ? 'date' : node.type === 'time' ? 'time' : 'datetime-local';
  return (
    <FieldShell node={node} inputId={inputId} errors={errors} disabled={disabled}>
      <input
        id={inputId}
        className="fx-input"
        type={type}
        name={node.key}
        value={value}
        required={node.validation.required === true}
        disabled={disabled}
        aria-required={node.validation.required === true}
        aria-invalid={errors.length > 0}
        aria-describedby={describedBy}
        onChange={(event) => onChange(event.target.value)}
      />
    </FieldShell>
  );
}

/**
 * Renders a single field, dispatching on the node's type.
 *
 * A node whose condition evaluates false renders NOTHING. A node with an
 * unsupported type is not rendered — the parser already dropped it.
 */
export function Field({ node, data, errors, onChange, onBlur, disabled }: FieldProps): ReactNode {
  const reactId = useId();

  if (!evaluateVisibility(node, data).visible) return null;

  // The accessibility primitives come from the IR, not from this
  // component, so a template renderer produces the SAME ids and
  // aria wiring. See src/core/a11y/field-a11y.ts.
  const a11y = fieldA11y(node, { idPrefix: `${reactId}-fx`, errors });
  const inputId = a11y.inputId;
  const describedBy = a11y.describedBy.length > 0 ? a11y.describedBy : undefined;

  const raw = readValue(node, data);
  const stringValue = raw === undefined || raw === null ? '' : String(raw);

  const change = (value: unknown): void => {
    // The value is written at the node's SUBMISSION PATH, not at its
    // key. For a flat field they are the same; for a nested one - a
    // dotted key, or a child of a `nesteddata` group - the path says
    // where the value belongs in the submission.
    const path = node.dataPath ?? node.key;
    if (path) onChange(path, value);
  };

  const blur = onBlur ? () => onBlur(node.key ?? '') : undefined;

  switch (node.type) {
    case 'textfield':
      return (
        <TextInput
          node={node}
          inputId={inputId}
          value={stringValue}
          onChange={change}
          onBlur={blur}
          disabled={disabled}
          describedBy={describedBy}
          errors={errors}
        />
      );
    case 'password':
      return (
        <TextInput
          node={node}
          inputId={inputId}
          type="password"
          value={stringValue}
          onChange={change}
          onBlur={blur}
          disabled={disabled}
          describedBy={describedBy}
          errors={errors}
        />
      );
    case 'email':
      return (
        <TextInput
          node={node}
          inputId={inputId}
          type="email"
          value={stringValue}
          onChange={change}
          onBlur={blur}
          disabled={disabled}
          describedBy={describedBy}
          errors={errors}
        />
      );
    case 'url':
      return (
        <TextInput
          node={node}
          inputId={inputId}
          type="url"
          value={stringValue}
          onChange={change}
          onBlur={blur}
          disabled={disabled}
          describedBy={describedBy}
          errors={errors}
        />
      );
    case 'phoneNumber':
      return (
        <TextInput
          node={node}
          inputId={inputId}
          type="tel"
          value={stringValue}
          onChange={change}
          onBlur={blur}
          disabled={disabled}
          describedBy={describedBy}
          errors={errors}
        />
      );
    case 'textarea':
      return (
        <TextArea
          node={node}
          inputId={inputId}
          value={stringValue}
          onChange={change}
          disabled={disabled}
          describedBy={describedBy}
          errors={errors}
        />
      );
    case 'number':
    case 'currency':
      return (
        <NumberInput
          node={node}
          inputId={inputId}
          value={stringValue}
          onChange={change}
          disabled={disabled}
          describedBy={describedBy}
          errors={errors}
        />
      );
    case 'checkbox':
      return (
        <Checkbox
          node={node}
          inputId={inputId}
          checked={raw === true}
          onChange={(value) => change(value)}
          disabled={disabled}
          describedBy={describedBy}
          errors={errors}
        />
      );
    case 'radio':
      return (
        <RadioGroup
          node={node}
          inputId={inputId}
          value={stringValue}
          onChange={change}
          disabled={disabled}
          describedBy={describedBy}
          errors={errors}
        />
      );
    case 'selectboxes':
      return (
        <CheckboxGroup
          node={node}
          inputId={inputId}
          values={Array.isArray(raw) ? raw.map((entry) => String(entry)) : []}
          onChange={(values) => change(values)}
          disabled={disabled}
          describedBy={describedBy}
          errors={errors}
        />
      );
    case 'select':
      return (
        <Select
          node={node}
          inputId={inputId}
          value={stringValue}
          onChange={change}
          disabled={disabled}
          describedBy={describedBy}
          errors={errors}
        />
      );
    case 'datetime':
    case 'day':
    case 'time':
      return (
        <DateInput
          node={node}
          inputId={inputId}
          value={stringValue}
          onChange={change}
          disabled={disabled}
          describedBy={describedBy}
          errors={errors}
        />
      );
    case 'hidden':
      // A hidden field writes a value but shows nothing.
      return null;
    case 'file':
      return (
        <FileInput
          node={node}
          inputId={inputId}
          value={raw}
          onChange={change}
          disabled={disabled}
          describedBy={describedBy}
          errors={errors}
        />
      );
    case 'signature':
      return (
        <SignatureInput
          node={node}
          inputId={inputId}
          value={raw}
          onChange={change}
          disabled={disabled}
          describedBy={describedBy}
          errors={errors}
        />
      );
    case 'survey':
      return (
        <SurveyInput
          node={node}
          inputId={inputId}
          value={raw}
          onChange={change}
          disabled={disabled}
          describedBy={describedBy}
          errors={errors}
        />
      );
    default:
      return null;
  }
}
