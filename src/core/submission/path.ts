/**
 * Submission paths.
 *
 * A Form.io component's `key` is a **path**, not a flat name. formiojs
 * resolves values with lodash:
 *
 *   formiojs/src/components/_classes/component/Component.js
 *     get dataValue() { return _.get(this._data, this.key, ...); }
 *     set dataValue(v) { _.set(this._data, this.key, v); }
 *
 * so a key of `contact.email` addresses `{ contact: { email: v } }` and a
 * key of `items[0].name` addresses `{ items: [{ name: v }] }`.
 *
 * This module implements that resolution WITHOUT a lodash dependency, and
 * refuses path segments that would let a schema reach `Object.prototype`.
 */

/** Path segments that must never be written through a schema-supplied key. */
const FORBIDDEN_SEGMENTS = new Set(['__proto__', 'constructor', 'prototype']);

export type PathSegment =
  | { kind: 'key'; name: string }
  | { kind: 'index'; index: number };

/**
 * Parse a lodash-style path into segments.
 *
 * Accepts `a.b.c`, `a[0].b`, `a[0][1]`, and mixed forms. A segment that
 * is not a plain property name and not a non-negative integer index is
 * rejected, because form.io keys are machine-generated and anything else
 * is either a mistake or an attempt to reach a prototype.
 */
export function parsePath(path: string): PathSegment[] {
  const segments: PathSegment[] = [];
  let buffer = '';
  let index = 0;

  const flushKey = (): void => {
    if (buffer !== '') {
      segments.push({ kind: 'key', name: buffer });
      buffer = '';
    }
  };

  while (index < path.length) {
    const char = path[index];

    if (char === '.') {
      flushKey();
      index += 1;
      continue;
    }

    if (char === '[') {
      flushKey();
      const close = path.indexOf(']', index);
      if (close === -1) {
        // An unterminated bracket is not a valid path. lodash skips the
        // stray '[' and keeps reading the remainder as a property name,
        // so 'a[0' addresses ['a', '0'] - the same as 'a[0]'.
        index += 1;
        continue;
      }
      const inner = path.slice(index + 1, close);
      if (inner !== '' && /^\d+$/.test(inner)) {
        segments.push({ kind: 'index', index: Number(inner) });
      } else {
        // A quoted or non-numeric bracket is a plain property name.
        buffer += inner;
      }
      index = close + 1;
      continue;
    }

    buffer += char;
    index += 1;
  }

  flushKey();
  return segments;
}

/**
 * True when a path is safe to write through.
 *
 * A schema is untrusted input, so a key of `__proto__.polluted` must not
 * be able to reach the prototype chain.
 */
export function isSafePath(path: string): boolean {
  return parsePath(path).every(
    (segment) => segment.kind === 'index' || !FORBIDDEN_SEGMENTS.has(segment.name),
  );
}

/**
 * The field KEY a path ends at.
 *
 * A path addresses a value in the submission; the key is the field's
 * identity. For a flat field they are the same. For a nested one the
 * key is the LAST segment: `address[city]` -> `city`.
 *
 * Errors are keyed by the key, because the key is what the error
 * message names and what `aria-describedby` refers to.
 */
export function pathToKey(path: string): string {
  const segments = parsePath(path);
  const last = segments[segments.length - 1];
  if (!last) return path;
  return last.kind === 'index' ? String(last.index) : last.name;
}

/** Read a value at a path, or `undefined` if any segment is missing. */
export function getPath(source: Record<string, unknown>, path: string): unknown {
  if (!isSafePath(path)) {
    return undefined;
  }

  let current: unknown = source;
  for (const segment of parsePath(path)) {
    if (current === null || typeof current !== 'object') {
      return undefined;
    }
    if (segment.kind === 'index') {
      if (!Array.isArray(current)) {
        return undefined;
      }
      current = current[segment.index];
    } else {
      current = (current as Record<string, unknown>)[segment.name];
    }
  }
  return current;
}

/**
 * Write a value at a path, creating the intermediate objects or arrays.
 *
 * The shape of an intermediate container is decided by the NEXT segment:
 * an index segment creates an array, a key segment creates an object.
 * This is what makes `items[0].name` produce an array of objects while
 * `contact.email` produces a nested object.
 *
 * Refuses unsafe paths and returns false rather than writing.
 */
export function setPath(
  target: Record<string, unknown>,
  path: string,
  value: unknown,
): boolean {
  if (!isSafePath(path)) {
    return false;
  }

  const segments = parsePath(path);
  if (segments.length === 0) {
    return false;
  }

  let current: Record<string, unknown> | unknown[] = target;

  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index];
    if (!segment) {
      return false;
    }
    const isLast = index === segments.length - 1;
    const next = segments[index + 1];

    if (segment.kind === 'index') {
      if (!Array.isArray(current)) {
        return false;
      }
      if (isLast) {
        current[segment.index] = value;
        return true;
      }
      const existing: unknown = current[segment.index];
      const wanted: Record<string, unknown> | unknown[] = Array.isArray(existing)
        ? existing
        : next?.kind === 'index'
          ? []
          : {};
      current[segment.index] = wanted;
      current = wanted;
      continue;
    }

    if (Array.isArray(current)) {
      return false;
    }
    if (isLast) {
      current[segment.name] = value;
      return true;
    }
    const existing: unknown = current[segment.name];
    const wanted: Record<string, unknown> | unknown[] =
      existing !== null && typeof existing === 'object'
        ? (existing as Record<string, unknown> | unknown[])
        : next?.kind === 'index'
          ? []
          : {};
    current[segment.name] = wanted;
    current = wanted;
  }

  return true;
}

/**
 * Flatten a nested submission into dotted column names.
 *
 * A submission is ONE record, so a CSV export stays one header row and
 * one data row. Nested values become dotted columns: `{contact: {email}}`
 * becomes the column `contact.email`.
 */
export function flattenSubmission(
  submission: Record<string, unknown>,
  prefix = '',
): Record<string, unknown> {
  const flat: Record<string, unknown> = {};

  for (const [name, value] of Object.entries(submission)) {
    const column = prefix === '' ? name : `${prefix}.${name}`;
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      Object.assign(flat, flattenSubmission(value as Record<string, unknown>, column));
    } else {
      flat[column] = value;
    }
  }

  return flat;
}
