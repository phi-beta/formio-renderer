/**
 * The submission store.
 *
 * A service needs somewhere for a submitted form to land. This is that
 * somewhere, and it is deliberately the SMALLEST thing that works:
 *
 *   - submissions are appended to a JSONL file, one JSON object per
 *     line, so a new submission never rewrites the old ones and a
 *     crash mid-write loses at most one line;
 *   - each submission carries the FORM it came from, so a service that
 *     holds several forms can tell them apart;
 *   - nothing about the store assumes there is one form, or one
 *     person, or one deployment. The store is keyed by a namespace
 *     that defaults to a single value, so a later tenant can be added
 *     by supplying a different one.
 *
 * It is a store, not a database. A JSONL file is right for "a form I
 * published for myself"; it is not right for thousands of submissions
 * across many people, and saying so here is better than pretending
 * otherwise.
 */

import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

/** One submitted form. */
export interface StoredSubmission {
  /**
   * The namespace the submission belongs to.
   *
   * A single-tenant service leaves this at its default. A
   * multi-tenant one sets it per tenant, which is why it is part of
   * the record rather than part of the file's location.
   */
  namespace: string;
  /** The form's id, as the studio knows it. */
  formId: string;
  /** The form's name, as the studio knows it. */
  formName: string;
  /** When the submission arrived, as an ISO 8601 string. */
  receivedAt: string;
  /** The submitted data, shaped by the form's component paths. */
  data: Record<string, unknown>;
  /** The submission's id. */
  id: string;
}

/** Where submissions are stored. */
export interface SubmissionStoreOptions {
  /** The file submissions are appended to. */
  path: string;
  /** The namespace submissions land in. Defaults to `default`. */
  namespace?: string;
  /** A clock, for tests. */
  now?: () => Date;
  /** An id source, for tests. */
  nextId?: () => string;
}

/** A submission store. */
export interface SubmissionStore {
  /** Appends a submission. */
  record(input: {
    formId: string;
    formName: string;
    data: Record<string, unknown>;
  }): Promise<StoredSubmission>;
  /** Every submission, newest last. */
  list(options?: { namespace?: string; formId?: string }): Promise<StoredSubmission[]>;
  /** One submission by its id. */
  get(id: string): Promise<StoredSubmission | undefined>;
  /** Removes every submission. Used by tests and by a reset. */
  clear(): Promise<void>;
}

/** The default namespace, for a single-tenant service. */
export const DEFAULT_NAMESPACE = 'default';

/**
 * Creates a submission store.
 *
 * The file is created on first use, with its directory, so a service
 * that has never received a submission does not need the directory to
 * exist.
 */
export function createSubmissionStore(options: SubmissionStoreOptions): SubmissionStore {
  const namespace = options.namespace ?? DEFAULT_NAMESPACE;
  const now = options.now ?? (() => new Date());
  let counter = 0;
  const nextId =
    options.nextId ??
    (() => {
      counter += 1;
      return `sub-${now().getTime().toString(36)}-${counter.toString(36)}`;
    });

  const ensureFile = async (): Promise<void> => {
    if (existsSync(options.path)) return;
    await mkdir(dirname(options.path), { recursive: true });
    await writeFile(options.path, '', 'utf8');
  };

  const readAll = async (): Promise<StoredSubmission[]> => {
    if (!existsSync(options.path)) return [];
    const raw = await readFile(options.path, 'utf8');
    const out: StoredSubmission[] = [];
    // A file that was cut short by a crash has a partial last line.
    // It is skipped rather than failing the whole read - the other
    // submissions are still good.
    for (const line of raw.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        out.push(JSON.parse(trimmed) as StoredSubmission);
      } catch {
        // A partial line. Skip it.
      }
    }
    return out;
  };

  return {
    async record(input) {
      await ensureFile();
      const submission: StoredSubmission = {
        namespace,
        formId: input.formId,
        formName: input.formName,
        receivedAt: now().toISOString(),
        data: input.data,
        id: nextId(),
      };
      await appendFile(options.path, `${JSON.stringify(submission)}\n`, 'utf8');
      return submission;
    },

    async list(listOptions = {}) {
      const all = await readAll();
      return all.filter((submission) => {
        if (listOptions.namespace && submission.namespace !== listOptions.namespace) {
          return false;
        }
        if (listOptions.formId && submission.formId !== listOptions.formId) {
          return false;
        }
        return true;
      });
    },

    async get(id) {
      const all = await readAll();
      return all.find((submission) => submission.id === id);
    },

    async clear() {
      await ensureFile();
      await writeFile(options.path, '', 'utf8');
    },
  };
}

/**
 * A submission store held in memory.
 *
 * For a test, and for a service that is being tried out before a file
 * is wanted.
 */
export function createMemoryStore(options: { namespace?: string } = {}): SubmissionStore {
  const namespace = options.namespace ?? DEFAULT_NAMESPACE;
  const submissions: StoredSubmission[] = [];
  let counter = 0;

  return {
    async record(input) {
      counter += 1;
      const submission: StoredSubmission = {
        namespace,
        formId: input.formId,
        formName: input.formName,
        receivedAt: new Date().toISOString(),
        data: input.data,
        id: `sub-${counter}`,
      };
      submissions.push(submission);
      return submission;
    },
    async list(listOptions = {}) {
      return submissions.filter((submission) => {
        if (listOptions.namespace && submission.namespace !== listOptions.namespace) {
          return false;
        }
        if (listOptions.formId && submission.formId !== listOptions.formId) {
          return false;
        }
        return true;
      });
    },
    async get(id) {
      return submissions.find((submission) => submission.id === id);
    },
    async clear() {
      submissions.length = 0;
    },
  };
}

/** The file a store writes to, for a service's data directory. */
export function storePath(dataDirectory: string, namespace = DEFAULT_NAMESPACE): string {
  return join(dataDirectory, `${namespace}.submissions.jsonl`);
}
