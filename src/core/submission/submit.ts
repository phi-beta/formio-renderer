/**
 * Performing a submission.
 *
 * The submission CONTRACT (where the data goes) lives in
 * `submission.ts`. This module is the browser-side execution of that
 * contract, kept separate so the contract stays testable without a
 * DOM and so a Node runner can implement the same contract its own
 * way.
 */

import {
  collectSubmission,
  serialiseSubmission,
  submissionFilename,
  validateSubmissionTarget,
  type SubmissionData,
  type SubmissionResult,
  type SubmissionTarget,
} from './submission.js';

/** The dependencies a submission needs from its host environment. */
export interface SubmissionEnvironment {
  /**
   * The field keys to collect, in document order.
   *
   * The caller supplies these because the IR knows which fields are
   * actually on the current page, and only the caller knows that.
   */
  /**
   * The field PATHS to collect, in document order.
   *
   * A path is where the value lives in the submission. For a flat field
   * it is the key; for a nested one it is a lodash path.
   */
  fieldKeys: readonly string[];
  /** The current values, keyed by field key. */
  values: Readonly<Record<string, string | number | boolean | null>>;
  /**
   * The form's name, used as the default file name.
   */
  formName: string;
  /**
   * Performs the network request for a `url` target.
   *
   * Injected rather than calling `fetch` directly so the behaviour can
   * be tested without a network, and so a Node runner can substitute
   * its own transport.
   */
  fetchImpl?: typeof fetch;
  /**
   * Offers the data as a download, for a `file` target in a browser.
   *
   * Injected for the same reason, and so a headless renderer can
   * capture the download instead of writing to a real filesystem.
   */
  download?: (filename: string, contents: string, mimeType: string) => void;
}

/**
 * Submits a form.
 *
 * The order of operations is deliberate:
 *
 *   1. The TARGET is checked first. A malformed target is a
 *      configuration error, and reporting it before touching the data
 *      means the user is not told "submitted" when nothing happened.
 *   2. The data is collected. Only fields with a value are present.
 *   3. The data is sent, and the transport's own failure is reported
 *      as a failure rather than swallowed.
 *
 * @param target - Where the data goes.
 * @param environment - The host's field list, values and transports.
 */
export async function submitForm(
  target: SubmissionTarget,
  environment: SubmissionEnvironment,
): Promise<SubmissionResult> {
  const targetCheck = validateSubmissionTarget(target);
  if (!targetCheck.ok) {
    return targetCheck;
  }

  const data = collectSubmission(environment.fieldKeys, environment.values);

  if (target.kind === 'none') {
    return { ok: true };
  }

  if (target.kind === 'file') {
    const format = target.format ?? 'json';
    const filename = submissionFilename(target.filename, environment.formName, format);
    const contents = serialiseSubmission(data, format);
    const mimeType = format === 'json' ? 'application/json' : 'text/csv';

    if (!environment.download) {
      return {
        ok: false,
        reason: 'unsupported',
        message:
          'This environment cannot offer a file download. The form data was collected but not saved.',
      };
    }
    environment.download(filename, contents, mimeType);
    return { ok: true };
  }

  // A `url` target.
  const method = target.method ?? 'POST';
  const payload = serialiseSubmission(data, 'json');
  const fetchImpl = environment.fetchImpl ?? globalThis.fetch;

  if (typeof fetchImpl !== 'function') {
    return {
      ok: false,
      reason: 'unsupported',
      message: 'No HTTP transport is available in this environment.',
    };
  }

  try {
    const response = await fetchImpl(target.url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(target.headers ?? {}),
      },
      body: payload,
    });

    if (!response.ok) {
      return {
        ok: false,
        reason: 'unreachable',
        message: `The server responded ${response.status} ${response.statusText}.`.trim(),
      };
    }
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      reason: 'unreachable',
      message: error instanceof Error ? error.message : String(error),
    };
  }
}

/**
 * The payload a form produces, for a host that wants the data rather
 * than a submission.
 *
 * Some hosts never "submit" - they read the values as the user types
 * and keep them in their own state. This is the same collection the
 * submission path uses, so the two cannot disagree about what the
 * form's data IS.
 *
 * @param environment - The host's field list and values.
 */
export function submissionPayload(
  environment: Pick<SubmissionEnvironment, 'fieldKeys' | 'values'>,
): SubmissionData {
  return collectSubmission(environment.fieldKeys, environment.values);
}
