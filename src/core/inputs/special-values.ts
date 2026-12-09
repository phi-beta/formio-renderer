/**
 * The value shapes for the three inputs form.io handles specially.
 *
 * A file, a signature and a survey each hold a value that is not a
 * string. The shapes are not invented here - they are what form.io
 * itself produces, read off form.io's own components:
 *
 *   file       -> []           an array of { name, size, type, ... }
 *   signature  -> ""           a data URL of the drawn image
 *   survey     -> {}           a map of question value -> chosen value
 *
 * The survey's shape deserves a note, because it is the surprising
 * one. A survey is NOT a list of answers in order. It is a map from
 * each question's VALUE to the answer, so a survey with the questions
 * red and blue, answered red, produces `{ red: 'red' }` - not
 * `['red']` and not `{ question1: 'red' }`. The key is the question's
 * value, which is what makes the answer findable without knowing the
 * question's label.
 *
 * These helpers exist so the React renderer, the static renderer and
 * the validator all agree on the shape. A form that renders in the
 * browser and then posts a different shape is a form that loses data
 * at the boundary, and the bug is invisible until someone reads the
 * submission.
 */

/** A file as form.io records it. */
export interface FileValue {
  /** The file's name. */
  name?: string;
  /** The size in bytes. */
  size?: number;
  /** The MIME type. */
  type?: string;
  /** The URL the file was uploaded to. */
  url?: string;
  /** The storage provider's own identifier. */
  storage?: string;
  /** The raw contents, for a file that was never uploaded. */
  data?: string;
}

/** The shape of a `file` value: an array, possibly empty. */
export function fileValues(value: unknown): FileValue[] {
  if (!Array.isArray(value)) return [];
  const out: FileValue[] = [];
  for (const entry of value) {
    if (entry && typeof entry === 'object') {
      out.push(entry as FileValue);
    }
  }
  return out;
}

/** Whether a file value holds anything. */
export function hasFiles(value: unknown): boolean {
  return fileValues(value).length > 0;
}

/**
 * The shape of a `signature` value.
 *
 * A signature is a data URL - `data:image/png;base64,...` - which is
 * what a canvas produces when it is exported. The empty string means
 * "no signature yet".
 */
export function signatureValue(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** Whether a signature value holds a drawn signature. */
export function hasSignature(value: unknown): boolean {
  return signatureValue(value).length > 0;
}

/**
 * The shape of a `survey` value: a map of question value to answer.
 */
export function surveyAnswers(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

/**
 * The questions of a survey, in order.
 *
 * A survey carries TWO lists, and they are not the same list:
 *
 *   - `values`     the OPTIONS every question is answered from
 *                  ("Very poor", "Good", "Very good");
 *   - `questions`  the QUESTIONS themselves ("Speed", "Service").
 *
 * Reading the questions out of `values` is the natural mistake, and
 * it is wrong in a way that is hard to see: the lists have the same
 * shape - a label and a value each - so the mistake produces a
 * plausible survey rather than an error. The survey would then ask
 * "Very poor" and "Good" as though they were the questions.
 *
 * The shape was read off form.io's own survey component, which keeps
 * the two lists apart.
 */
export interface SurveyQuestion {
  /** The question's value - the key its answer is stored under. */
  value: string;
  /** The question's label, shown to the person. */
  label: string;
}

/** Reads the questions out of a survey component's raw schema. */
export function surveyQuestions(raw: unknown): SurveyQuestion[] {
  if (!raw || typeof raw !== 'object') return [];
  const questions = (raw as { questions?: unknown }).questions;
  if (!Array.isArray(questions)) return [];

  const out: SurveyQuestion[] = [];
  for (const entry of questions) {
    if (!entry || typeof entry !== 'object') continue;
    const question = entry as { value?: unknown; label?: unknown };
    const value = typeof question.value === 'string' ? question.value : String(question.value ?? '');
    if (!value) continue;
    const label = typeof question.label === 'string' ? question.label : value;
    out.push({ value, label });
  }
  return out;
}

/**
 * The options a survey's questions are answered from.
 *
 * These are the survey's `values` - the shared option list every
 * question draws on.
 */
export function surveyOptions(raw: unknown): { value: string; label: string }[] {
  if (!raw || typeof raw !== 'object') return [];
  const values = (raw as { values?: unknown }).values;
  if (!Array.isArray(values)) return [];

  const out: { value: string; label: string }[] = [];
  for (const entry of values) {
    if (!entry || typeof entry !== 'object') continue;
    const option = entry as { value?: unknown; label?: unknown };
    const value = typeof option.value === 'string' ? option.value : String(option.value ?? '');
    if (!value) continue;
    out.push({ value, label: typeof option.label === 'string' ? option.label : value });
  }
  return out;
}

/**
 * Whether a survey has been answered.
 *
 * A survey is answered when every question has an answer. A survey
 * with no questions is NOT answered - there was nothing to answer, so
 * claiming it was answered would let an empty survey satisfy a
 * required rule.
 */
export function isSurveyAnswered(value: unknown, questions: readonly SurveyQuestion[]): boolean {
  if (questions.length === 0) return false;
  const answers = surveyAnswers(value);
  return questions.every((question) => {
    const answer = answers[question.value];
    return answer !== undefined && answer !== null && answer !== '';
  });
}
