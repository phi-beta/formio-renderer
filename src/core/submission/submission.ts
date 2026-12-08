/**
 * The submission contract.
 *
 * A form that renders is only half a form - the other half is where
 * the filled-in data goes. This module defines that half, and it is
 * the piece that decides whether a form can be exported and run
 * WITHOUT a web server.
 *
 * Three destinations, in increasing order of capability:
 *
 *   - `none`   - the form collects data and nothing else happens.
 *                 Useful for a preview, or when the HOST application
 *                 reads the values itself.
 *   - `file`   - the data is written to a file. In a browser that is a
 *                 download; in a Node runner it is a real file on disk.
 *                 This is what makes a standalone form genuinely
 *                 standalone: no server, no endpoint, no network.
 *   - `url`    - the data is POSTed to an endpoint. The form needs no
 *                 server of its own, but the endpoint has to exist
 *                 somewhere.
 *
 * The destination is part of the FORM's definition, not of the
 * template. A template lays out a page; it does not decide where data
 * goes. That separation is what lets the same form be published
 * server-side and exported standalone without changing the schema.
 *
 * The payload format is always the same - the data map, shaped by the
 * components' paths - regardless of destination. The destination only
 * decides what happens to it.
 */

import { flattenSubmission, getPath, setPath } from './path.js';

/** Where a form's submitted data goes. */
export type SubmissionTarget =
  | { kind: 'none' }
  | {
      kind: 'file';
      /** The file name to offer. Defaults to the form's `name`. */
      filename?: string;
      /** The serialisation format. */
      format?: 'json' | 'csv';
    }
  | {
      kind: 'url';
      /** Where to POST. Must be absolute. */
      url: string;
      /** The HTTP method. */
      method?: 'POST' | 'PUT';
      /** Extra headers. */
      headers?: Record<string, string>;
    };

/**
 * A value in a submission.
 *
 * A submission's value is a scalar at the leaves, but a nested object
 * wherever a component path addresses one - a `nesteddata` group, or a
 * dotted key. The shape mirrors the paths in the schema.
 */
export type SubmissionValue =
  | string
  | number
  | boolean
  | null
  | SubmissionData
  | SubmissionValue[];

/** The data a form produces when submitted. */
export interface SubmissionData {
  /** Path to value. Only fields with a value are present. */
  [key: string]: SubmissionValue;
}

/** The result of a submission attempt. */
export type SubmissionResult =
  | { ok: true }
  | { ok: false; reason: 'invalid'; errors: Record<string, string[]> }
  | { ok: false; reason: 'unreachable'; message: string }
  | { ok: false; reason: 'unsupported'; message: string };

/**
 * Collects the submission data for a form.
 *
 * The paths are the field PATHS from the schema, NOT the DOM names. A
 * form.io component's `key` is its identity; `name` may be absent or
 * may differ, and nested components produce dotted paths in the DOM
 * that are an implementation detail of the renderer.
 *
 * The values are collected through the path, so a nested field lands in
 * a nested object rather than under a literal dotted key. The result
 * has the shape the schema describes.
 *
 * Values are taken from the data map the renderer already maintains,
 * keyed by the same field key. An empty string is treated as absent,
 * matching what the validation layer does - a field the user left
 * blank and a field that was never rendered are the same thing to the
 * recipient of the data.
 *
 * @param fieldPaths - The field paths to collect, in document order.
 * @param values - The current values, keyed by field path.
 */
export function collectSubmission(
  fieldPaths: readonly string[],
  values: Readonly<Record<string, unknown>>,
): SubmissionData {
  const data: SubmissionData = {};
  for (const path of fieldPaths) {
    const value = getPath(values, path);
    if (value === undefined || value === null || value === '') continue;
    setPath(data, path, value as SubmissionValue);
  }
  return data;
}

/**
 * Serialises submission data.
 *
 * @param data - The data to serialise.
 * @param format - The output format.
 */
export function serialiseSubmission(
  data: SubmissionData,
  format: 'json' | 'csv',
): string {
  if (format === 'json') {
    return JSON.stringify(data, null, 2);
  }

  // CSV. One header row and ONE data row: a submission is a single
  // record, even when the form was filled in over several wizard
  // pages. A long format (one row per field) would read as one record
  // per field, which is a different thing.
  //
  // Values containing a comma, a quote or a newline are quoted, and a
  // quote inside a quoted value is doubled - RFC 4180. A form's values
  // are user-entered, so this matters: an address like "Ottawa, ON"
  // would otherwise split the row across columns.
  const escape = (value: string): string => {
    if (!/[",\r\n]/.test(value)) return value;
    return `"${value.replace(/"/g, '""')}"`;
  };

  // CSV has no nesting, so the nested shape is FLATTENED to dotted
  // paths - `address.city` - rather than to JSON. A CSV row is one
  // record, so a nested object contributes one column per leaf.
  const flat = flattenSubmission(data);
  const keys = Object.keys(flat);
  const header = keys.map(escape).join(',');
  const row = keys.map((key) => escape(String(flat[key]))).join(',');
  return `${header}\n${row}`;
}

/**
 * The file name to offer for a `file` target.
 *
 * @param filename - The explicit file name, if any.
 * @param formName - The form's name, used as the default.
 * @param format - The serialisation format.
 */
export function submissionFilename(
  filename: string | undefined,
  formName: string,
  format: 'json' | 'csv',
): string {
  const base = (filename ?? formName ?? 'form').replace(/[^\w.-]+/g, '-');
  const trimmed = base.replace(/-\.+$/, '');
  return `${trimmed || 'form'}.${format}`;
}

/**
 * Checks that a target is usable before a submission is attempted.
 *
 * A `url` target with a relative URL is rejected here rather than at
 * fetch time: a standalone form has no server to resolve a relative
 * URL against, so a relative URL is always a mistake in that context.
 *
 * @param target - The target to check.
 */
export function validateSubmissionTarget(
  target: SubmissionTarget,
): SubmissionResult {
  if (target.kind === 'url') {
    if (!/^https?:\/\//i.test(target.url)) {
      return {
        ok: false,
        reason: 'unsupported',
        message: `A URL target needs an absolute http(s) URL; got "${target.url}".`,
      };
    }
    if (target.method && target.method !== 'POST' && target.method !== 'PUT') {
      return {
        ok: false,
        reason: 'unsupported',
        message: `Unsupported method "${target.method}".`,
      };
    }
  }
  if (target.kind === 'file') {
    const format = target.format ?? 'json';
    if (format !== 'json' && format !== 'csv') {
      return {
        ok: false,
        reason: 'unsupported',
        message: `Unsupported format "${format}".`,
      };
    }
  }
  return { ok: true };
}
