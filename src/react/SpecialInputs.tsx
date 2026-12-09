/**
 * The three inputs whose value is not a string.
 *
 * A file, a signature and a survey each hold a structured value, and
 * each needs a control that produces it. They live here rather than in
 * `Field.tsx` because they are the only inputs that need state of
 * their own - a file list, a canvas, a set of answers.
 *
 * The value shapes come from `../core/inputs/special-values.js`, which
 * documents where each shape was read from. They are what form.io
 * itself produces, so a form authored here posts a submission form.io
 * would accept.
 */

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { FormNode } from '../core/schema/ir.js';
import type { ValidationIssue } from '../core/validation/validate.js';
import {
  fileValues,
  hasSignature,
  surveyAnswers,
  surveyOptions,
  surveyQuestions,
  type SurveyQuestion,
} from '../core/inputs/special-values.js';

/** The shared props every one of these inputs takes. */
interface SpecialInputProps {
  /** The IR node to render. */
  node: FormNode;
  /** The id of the control. */
  inputId: string;
  /** The current value. */
  value: unknown;
  /** Called with the new value. */
  onChange: (value: unknown) => void;
  /** Whether the control is disabled. */
  disabled?: boolean | undefined;
  /** The id of the description element. */
  describedBy?: string | undefined;
  /** The errors for this field. */
  errors: ValidationIssue[];
}

/**
 * Renders a file input.
 *
 * The value is an array, because a form.io `file` component can hold
 * more than one file (`multiple`). The control is a native
 * `<input type="file">`, which is what gives keyboard access, the
 * platform's own file picker, and the screen reader's announcement of
 * the chosen file for free.
 *
 * A file that was chosen but never uploaded is kept in the value as
 * its name and size - the bytes are NOT held, because a form's
 * submission data is meant to be JSON, and a base64 blob in a JSON
 * submission is a surprise for whoever receives it.
 */
export function FileInput({
  node,
  inputId,
  value,
  onChange,
  disabled,
  describedBy,
  errors,
}: SpecialInputProps): ReactNode {
  const files = fileValues(value);
  const multiple = node.raw['multiple'] === true;
  const filePattern = node.raw['filePattern'];
  const accept =
    typeof filePattern === 'string' && filePattern.trim() !== '' ? filePattern : undefined;

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>): void => {
    const chosen = Array.from(event.target.files ?? []);
    onChange(
      chosen.map((file) => ({
        name: file.name,
        size: file.size,
        type: file.type,
      })),
    );
  };

  const remove = (index: number): void => {
    const next = files.filter((_, position) => position !== index);
    onChange(next);
  };

  const invalid = errors.length > 0;

  return (
    <div className={`fx-field${invalid ? ' fx-field--invalid' : ''}`} data-fx-type={node.type} data-fx-key={node.key}>
      <label className="fx-label" htmlFor={inputId}>
        {node.label ?? node.key ?? ''}
        {node.validation.required === true ? (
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

      <input
        id={inputId}
        className="fx-input fx-file"
        type="file"
        name={node.key}
        multiple={multiple}
        accept={accept}
        disabled={disabled}
        required={node.validation.required === true}
        aria-required={node.validation.required === true}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        onChange={handleChange}
      />

      {files.length > 0 ? (
        <ul className="fx-file-list">
          {files.map((file, index) => (
            <li key={`${file.name ?? 'file'}-${index}`} className="fx-file-list__item">
              <span className="fx-file-list__name">{file.name ?? 'file'}</span>
              {typeof file.size === 'number' ? (
                <span className="fx-file-list__size">{formatSize(file.size)}</span>
              ) : null}
              <button
                type="button"
                className="fx-button fx-button--small"
                onClick={() => remove(index)}
                disabled={disabled}
              >
                Remove
                <span className="fx-sr-only"> {file.name ?? 'file'}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {errors.length > 0 ? (
        <div className="fx-errors" id={`${inputId}-error`} role="alert">
          {errors.map((issue) => (
            <p key={issue.code} className="fx-error">
              {issue.message}
            </p>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** A byte count, in the units a person would say. */
function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Renders a signature input.
 *
 * The control is a canvas the person draws on, plus the value - a
 * data URL of the drawn image, which is what form.io stores.
 *
 * The canvas needs an explicit size, because a canvas with no width
 * and height attributes is 300x150 by default and its drawing
 * surface does not match its CSS size - which means the signature is
 * scaled, and a scaled signature is a blurry one.
 */
export function SignatureInput({
  node,
  inputId,
  value,
  onChange,
  disabled,
  describedBy,
  errors,
}: SpecialInputProps): ReactNode {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawing = useRef(false);
  const [hasDrawn, setHasDrawn] = useState(() => hasSignature(value));

  const width = 480;
  const height = 180;

  // The stored signature is drawn back onto the canvas, so a form
  // that is re-rendered with an existing value shows the signature
  // rather than a blank box.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext('2d');
    if (!context) return;

    context.clearRect(0, 0, canvas.width, canvas.height);
    context.lineWidth = 2;
    context.lineCap = 'round';
    context.strokeStyle = '#1b2733';

    const stored = typeof value === 'string' ? value : '';
    if (!stored) {
      setHasDrawn(false);
      return;
    }

    const image = new Image();
    image.onload = () => {
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      setHasDrawn(true);
    };
    image.src = stored;
  }, [value]);

  const pointAt = (event: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } => {
    const canvas = event.currentTarget;
    const bounds = canvas.getBoundingClientRect();
    // The drawing surface is in the canvas's own pixels; the bounds
    // are in CSS pixels. Scaling by the ratio keeps a signature drawn
    // on a scaled canvas the same size as the stored image.
    const scaleX = canvas.width / bounds.width;
    const scaleY = canvas.height / bounds.height;
    return {
      x: (event.clientX - bounds.left) * scaleX,
      y: (event.clientY - bounds.top) * scaleY,
    };
  };

  const start = (event: React.PointerEvent<HTMLCanvasElement>): void => {
    if (disabled) return;
    const context = canvasRef.current?.getContext('2d');
    if (!context) return;
    drawing.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    const { x, y } = pointAt(event);
    context.beginPath();
    context.moveTo(x, y);
  };

  const move = (event: React.PointerEvent<HTMLCanvasElement>): void => {
    if (!drawing.current || disabled) return;
    const context = canvasRef.current?.getContext('2d');
    if (!context) return;
    const { x, y } = pointAt(event);
    context.lineTo(x, y);
    context.stroke();
    setHasDrawn(true);
  };

  const end = (): void => {
    if (!drawing.current) return;
    drawing.current = false;
    const canvas = canvasRef.current;
    if (!canvas) return;
    onChange(canvas.toDataURL('image/png'));
  };

  const clear = (): void => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (canvas && context) context.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawn(false);
    onChange('');
  };

  const invalid = errors.length > 0;

  return (
    <div className={`fx-field${invalid ? ' fx-field--invalid' : ''}`} data-fx-type={node.type} data-fx-key={node.key}>
      <label className="fx-label" htmlFor={inputId}>
        {node.label ?? node.key ?? ''}
        {node.validation.required === true ? (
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

      {/*
        The canvas is the control, so it carries the id the label
        points at. It is focusable and has a role, so a keyboard user
        can reach it - though drawing with a keyboard needs a
        different affordance, which is why the clear button is a real
        button and the canvas also has a text description.
      */}
      <div className="fx-signature">
        <canvas
          id={inputId}
          className="fx-signature__canvas"
          width={width}
          height={height}
          role="img"
          tabIndex={0}
          aria-label={`${node.label ?? 'Signature'} — draw your signature with a pointer, or a stylus`}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={end}
          onPointerLeave={end}
        />

        <div className="fx-signature__actions">
          <button type="button" className="fx-button fx-button--small" onClick={clear} disabled={disabled || !hasDrawn}>
            Clear signature
          </button>
          {hasDrawn ? (
            <span className="fx-signature__hint">Signature captured.</span>
          ) : (
            <span className="fx-signature__hint">No signature yet.</span>
          )}
        </div>
      </div>

      {errors.length > 0 ? (
        <div className="fx-errors" id={`${inputId}-error`} role="alert">
          {errors.map((issue) => (
            <p key={issue.code} className="fx-error">
              {issue.message}
            </p>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Renders a survey input.
 *
 * A survey is a set of questions, each answered with one of a
 * listed set of values - a rating scale, a satisfaction question, a
 * multiple-choice. The value is a map from each question's VALUE to
 * the chosen answer, which is what form.io produces.
 *
 * Each question is its own radio group, so a screen reader announces
 * the question and the options for each one, and arrow keys move
 * between the options of a question rather than across questions.
 */
export function SurveyInput({
  node,
  inputId,
  value,
  onChange,
  disabled,
  describedBy,
  errors,
}: SpecialInputProps): ReactNode {
  const questions = surveyQuestions(node.raw);
  const answers = surveyAnswers(value);
  const generated = useId();
  const invalid = errors.length > 0;

  const answer = (question: SurveyQuestion, chosen: string): void => {
    onChange({ ...answers, [question.value]: chosen });
  };

  return (
    <div className={`fx-field${invalid ? ' fx-field--invalid' : ''}`} data-fx-type={node.type} data-fx-key={node.key}>
      <label className="fx-label" htmlFor={inputId}>
        {node.label ?? node.key ?? ''}
        {node.validation.required === true ? (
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

      {/*
        The id on the wrapper is the label's target. The wrapper is
        not focusable, so the label does not describe the questions -
        each question has its own legend, which is what carries the
        meaning.
      */}
      <span id={inputId} className="fx-sr-only">
        {questions.length} question{questions.length === 1 ? '' : 's'}
      </span>

      {questions.length === 0 ? (
        <p className="fx-unsupported" role="note">
          This survey has no questions.
        </p>
      ) : (
        <div className="fx-survey" aria-describedby={describedBy}>
          {questions.map((question, questionIndex) => {
            const groupName = `${generated}-${questionIndex}`;
            const chosen = answers[question.value];
            const options = surveyOptions(node.raw);
            return (
              <fieldset key={question.value} className="fx-survey__question">
                <legend className="fx-survey__question-label">{question.label}</legend>
                <div className="fx-survey__options">
                  {options.map((option) => {
                    const optionId = `${groupName}-${option.value}`;
                    return (
                      <div key={option.value} className="fx-choice">
                        <input
                          type="radio"
                          id={optionId}
                          name={groupName}
                          value={option.value}
                          checked={chosen === option.value}
                          disabled={disabled}
                          onChange={() => answer(question, option.value)}
                        />
                        <label className="fx-choice-label" htmlFor={optionId}>
                          {option.label}
                        </label>
                      </div>
                    );
                  })}
                </div>
              </fieldset>
            );
          })}
        </div>
      )}

      {errors.length > 0 ? (
        <div className="fx-errors" id={`${inputId}-error`} role="alert">
          {errors.map((issue) => (
            <p key={issue.code} className="fx-error">
              {issue.message}
            </p>
          ))}
        </div>
      ) : null}
    </div>
  );
}

