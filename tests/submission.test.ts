/**
 * The submission contract.
 *
 * This is the piece that decides whether a form can be exported and run
 * WITHOUT a web server, so the tests here are about the contract's
 * edges:
 *
 *   - the target is checked BEFORE the data is touched, so a
 *     misconfigured form never reports success;
 *   - the data is the FIELD KEY map, not the DOM's names;
 *   - the CSV is RFC 4180, because the values are user-typed and an
 *     address like "Ottawa, ON" must not split a row.
 */

import { describe, expect, it, vi } from 'vitest';
import {
  collectSubmission,
  serialiseSubmission,
  submissionFilename,
  validateSubmissionTarget,
  type SubmissionTarget,
} from '../src/core/submission/submission.js';
import { submitForm, submissionPayload } from '../src/core/submission/submit.js';

describe('collectSubmission', () => {
  it('collects only the fields with a value', () => {
    const data = collectSubmission(['a', 'b', 'c'], { a: 'x', b: '', c: 'z' });
    expect(data).toEqual({ a: 'x', c: 'z' });
  });

  it('treats an empty string as absent', () => {
    // A field the user left blank and a field that was never rendered
    // are the same thing to the recipient of the data.
    expect(collectSubmission(['a'], { a: '' })).toEqual({});
  });

  it('keeps a false value', () => {
    // A checkbox the user explicitly unticked is not the same as a
    // field they never saw.
    expect(collectSubmission(['a'], { a: false })).toEqual({ a: false });
  });

  it('keeps a zero value', () => {
    expect(collectSubmission(['a'], { a: 0 })).toEqual({ a: 0 });
  });

  it('preserves document order', () => {
    const data = collectSubmission(['z', 'a'], { a: 1, z: 2 });
    expect(Object.keys(data)).toEqual(['z', 'a']);
  });
});

describe('serialiseSubmission', () => {
  it('writes JSON', () => {
    expect(serialiseSubmission({ a: 'x' }, 'json')).toBe('{\n  "a": "x"\n}');
  });

  it('writes a CSV header and one row per field', () => {
    expect(serialiseSubmission({ a: 'x', b: 'y' }, 'csv')).toBe('a,b\nx,y');
  });

  it('quotes a value containing a comma', () => {
    // RFC 4180. An address like "Ottawa, ON" would otherwise split
    // the row across columns.
    expect(serialiseSubmission({ city: 'Ottawa, ON' }, 'csv')).toBe(
      'city\n"Ottawa, ON"',
    );
  });

  it('doubles a quote inside a quoted value', () => {
    expect(serialiseSubmission({ q: 'say "hi"' }, 'csv')).toBe('q\n"say ""hi"""');
  });

  it('quotes a value containing a newline', () => {
    expect(serialiseSubmission({ n: 'a\nb' }, 'csv')).toBe('n\n"a\nb"');
  });
});

describe('submissionFilename', () => {
  it('uses the form name by default', () => {
    expect(submissionFilename(undefined, 'raceRegistration', 'json')).toBe(
      'raceRegistration.json',
    );
  });

  it('uses the explicit file name when given', () => {
    expect(submissionFilename('answers', 'raceRegistration', 'csv')).toBe(
      'answers.csv',
    );
  });

  it('strips characters that are not safe in a file name', () => {
    expect(submissionFilename('a b/c', 'x', 'json')).toBe('a-b-c.json');
  });
});

describe('validateSubmissionTarget', () => {
  it('accepts a none target', () => {
    expect(validateSubmissionTarget({ kind: 'none' }).ok).toBe(true);
  });

  it('accepts an absolute URL', () => {
    expect(validateSubmissionTarget({ kind: 'url', url: 'https://x.test/f' }).ok).toBe(
      true,
    );
  });

  it('rejects a relative URL', () => {
    // A standalone form has no server to resolve a relative URL
    // against, so a relative URL is always a mistake in that context.
    const result = validateSubmissionTarget({ kind: 'url', url: '/submit' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe('unsupported');
  });
});

describe('submitForm', () => {
  const base = { fieldKeys: ['email'], values: { email: 'a@b.test' }, formName: 'f' };

  it('succeeds with a none target', async () => {
    expect(await submitForm({ kind: 'none' }, base)).toEqual({ ok: true });
  });

  it('offers a file for a file target', async () => {
    const download = vi.fn();
    const result = await submitForm(
      { kind: 'file', filename: 'answers' },
      { ...base, download },
    );
    expect(result.ok).toBe(true);
    expect(download).toHaveBeenCalledTimes(1);
    const [filename, contents] = download.mock.calls[0] as [string, string];
    expect(filename).toBe('answers.json');
    expect(JSON.parse(contents)).toEqual({ email: 'a@b.test' });
  });

  it('reports that a file target cannot be honoured without a download', async () => {
    // The data was collected but not saved, so reporting success would
    // be a lie.
    const result = await submitForm({ kind: 'file' }, base);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe('unsupported');
  });

  it('POSTs JSON to a url target', async () => {
    const fetchImpl = vi.fn(async () => new Response('ok', { status: 200 }));
    const result = await submitForm(
      { kind: 'url', url: 'https://x.test/f' },
      { ...base, fetchImpl: fetchImpl as unknown as typeof fetch },
    );
    expect(result.ok).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const call = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    const init = call[1];
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({ email: 'a@b.test' });
  });

  it('reports a non-2xx response as a failure', async () => {
    const fetchImpl = vi.fn(async () => new Response('nope', { status: 500 }));
    const result = await submitForm(
      { kind: 'url', url: 'https://x.test/f' },
      { ...base, fetchImpl: fetchImpl as unknown as typeof fetch },
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe('unreachable');
  });

  it('reports a transport error as a failure', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error('network down');
    });
    const result = await submitForm(
      { kind: 'url', url: 'https://x.test/f' },
      { ...base, fetchImpl: fetchImpl as unknown as typeof fetch },
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe('unreachable');
  });

  it('checks the target before touching the data', async () => {
    // A misconfigured target must not report success.
    const download = vi.fn();
    const result = await submitForm(
      { kind: 'url', url: 'not-absolute' },
      { ...base, download },
    );
    expect(result.ok).toBe(false);
    expect(download).not.toHaveBeenCalled();
  });
});

describe('submissionPayload', () => {
  it('exposes the same data the submission path would send', () => {
    expect(
      submissionPayload({ fieldKeys: ['a', 'b'], values: { a: 'x', b: '' } }),
    ).toEqual({ a: 'x' });
  });
});

describe('the target is part of the form, not the template', () => {
  it('is typed independently of any rendering', () => {
    const targets: SubmissionTarget[] = [
      { kind: 'none' },
      { kind: 'file', format: 'csv' },
      { kind: 'url', url: 'https://x.test/f', method: 'PUT' },
    ];
    expect(targets.map((t) => t.kind)).toEqual(['none', 'file', 'url']);
  });
});
