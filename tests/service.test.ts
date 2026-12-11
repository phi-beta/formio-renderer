/**
 * The service must actually receive a submission.
 *
 * The published document is a static HTML form. It posts natively,
 * with JavaScript switched off. So the thing to prove is that a POST
 * of `application/x-www-form-urlencoded` - which is what a browser
 * sends for a native form - arrives as the data map the form
 * produced, with its nested shapes intact.
 */

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { parseSubmission, setPath, startService, type Service } from '../src/server/service.js';
import { createMemoryStore } from '../src/server/submission-store.js';
import { createMemoryPublisher } from '../src/server/publisher.js';

describe('parsing a submission body', () => {
  it('reads a urlencoded body', () => {
    const data = parseSubmission(
      'name=Philippe&email=philippe%40example.com',
      'application/x-www-form-urlencoded',
    );
    expect(data).toEqual({ name: 'Philippe', email: 'philippe@example.com' });
  });

  it('reads a JSON body', () => {
    const data = parseSubmission('{"name":"Philippe"}', 'application/json');
    expect(data).toEqual({ name: 'Philippe' });
  });

  it('survives a malformed JSON body', () => {
    const data = parseSubmission('{not json', 'application/json');
    expect(data).toEqual({});
  });

  it('rebuilds a dotted path as a nested object', () => {
    const data = parseSubmission('contact.email=philippe%40example.com', 'application/x-www-form-urlencoded');
    expect(data).toEqual({ contact: { email: 'philippe@example.com' } });
  });

  it('rebuilds a bracket path as a nested object', () => {
    const data = parseSubmission('address[city]=Montreal', 'application/x-www-form-urlencoded');
    expect(data).toEqual({ address: { city: 'Montreal' } });
  });

  it('rebuilds a numeric bracket as an array, the way form.io does', () => {
    // form.io resolves a field's key with lodash, and `_.set(data,
    // 'items[0].name', v)` produces an ARRAY at `items`. The service has to
    // agree with that shape, because a nested field's key is a path.
    const data = parseSubmission('items[0].name=first', 'application/x-www-form-urlencoded');
    expect(data).toEqual({ items: [{ name: 'first' }] });
  });

  it('does not lose a field when another one nests', () => {
    const data = parseSubmission(
      'contact.email=a%40b.com&name=Philippe',
      'application/x-www-form-urlencoded',
    );
    expect(data).toEqual({ contact: { email: 'a@b.com' }, name: 'Philippe' });
  });

  it('sets a path without clobbering a sibling', () => {
    const target: Record<string, unknown> = {};
    setPath(target, 'a.b', 1);
    setPath(target, 'a.c', 2);
    expect(target).toEqual({ a: { b: 1, c: 2 } });
  });
});

describe('the service', () => {
  let service: Service | undefined;
  let temporaryDirectory: string | undefined;

  beforeEach(async () => {
    temporaryDirectory = await mkdtemp(join(tmpdir(), 'formio-service-'));
  });

  afterEach(async () => {
    if (service) await service.close();
    service = undefined;
    if (temporaryDirectory) await rm(temporaryDirectory, { recursive: true, force: true });
  });

  it('receives a submission and reports it back', async () => {
    const store = createMemoryStore();
    service = await startService({
      port: 0,
      publishedDirectory: temporaryDirectory ?? '.',
      store,
    });

    const response = await fetch(`http://127.0.0.1:${service.port}/api/submissions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        'x-form-id': 'race-registration',
        'x-form-name': 'Race Registration',
      },
      body: 'name=Philippe&contact.email=philippe%40example.com',
    });

    expect(response.status).toBe(201);
    const body = (await response.json()) as { ok: boolean; id: string };
    expect(body.ok).toBe(true);

    const list = (await (
      await fetch(`http://127.0.0.1:${service.port}/api/submissions`)
    ).json()) as { submissions: Array<{ data: Record<string, unknown> }> };

    expect(list.submissions).toHaveLength(1);
    expect(list.submissions[0]?.data).toEqual({
      name: 'Philippe',
      contact: { email: 'philippe@example.com' },
    });
  });

  it('takes the form identity from the query string, as a native form sends it', async () => {
    const store = createMemoryStore();
    service = await startService({
      port: 0,
      publishedDirectory: temporaryDirectory ?? '.',
      store,
    });

    // A published document is a native HTML form. The browser builds
    // the request, so the form's identity travels in the query
    // string rather than in a header.
    const response = await fetch(
      `http://127.0.0.1:${service.port}/api/submissions?formId=race-registration&formName=Race%20Registration`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: 'name=Philippe',
      },
    );

    expect(response.status).toBe(201);
    const list = (await (
      await fetch(`http://127.0.0.1:${service.port}/api/submissions`)
    ).json()) as { submissions: Array<{ formId: string; formName: string }> };
    expect(list.submissions[0]?.formId).toBe('race-registration');
    expect(list.submissions[0]?.formName).toBe('Race Registration');
  });

  it('refuses a submission that does not say which form it is', async () => {
    const store = createMemoryStore();
    service = await startService({
      port: 0,
      publishedDirectory: temporaryDirectory ?? '.',
      store,
    });

    const response = await fetch(`http://127.0.0.1:${service.port}/api/submissions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });

    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: string };
    expect(body.error).toBe('missing_form');
  });

  it('lists the submissions of one form without the others', async () => {
    const store = createMemoryStore();
    service = await startService({
      port: 0,
      publishedDirectory: temporaryDirectory ?? '.',
      store,
    });

    for (const formId of ['one', 'two']) {
      await fetch(`http://127.0.0.1:${service.port}/api/submissions`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-form-id': formId,
        },
        body: JSON.stringify({ value: formId }),
      });
    }

    const list = (await (
      await fetch(`http://127.0.0.1:${service.port}/api/submissions?formId=one`)
    ).json()) as { submissions: Array<{ formId: string }> };

    expect(list.submissions).toHaveLength(1);
    expect(list.submissions[0]?.formId).toBe('one');
  });

  it('serves a published form', async () => {
    const store = createMemoryStore();
    const { mkdir, writeFile } = await import('node:fs/promises');
    const published = join(temporaryDirectory ?? '.', 'race');
    await mkdir(published, { recursive: true });
    await writeFile(join(published, 'index.html'), '<h1>A published form</h1>', 'utf8');

    service = await startService({
      port: 0,
      publishedDirectory: temporaryDirectory ?? '.',
      store,
    });

    const response = await fetch(`http://127.0.0.1:${service.port}/f/race/`);
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('A published form');
  });

  it('publishes a form and then serves it', async () => {
    const store = createMemoryStore();
    const publisher = createMemoryPublisher();
    service = await startService({
      port: 0,
      publishedDirectory: temporaryDirectory ?? '.',
      store,
      publish: (input) => publisher.publish(input),
    });

    const published = await fetch(`http://127.0.0.1:${service.port}/api/publish`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ slug: 'race-registration', html: '<h1>Race</h1>' }),
    });

    expect(published.status).toBe(201);
    const body = (await published.json()) as { url: string };
    expect(body.url).toBe('/f/race-registration/');
    expect(publisher.documents.get('race-registration')).toBe('<h1>Race</h1>');
  });

  it('refuses a slug that would escape the published directory', async () => {
    const store = createMemoryStore();
    service = await startService({
      port: 0,
      publishedDirectory: temporaryDirectory ?? '.',
      store,
      publish: () => Promise.reject(new Error('should not be called')),
    });

    const response = await fetch(`http://127.0.0.1:${service.port}/api/publish`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ slug: '../escape', html: '<h1>x</h1>' }),
    });

    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: string };
    expect(body.error).toBe('invalid_slug');
  });

  it('will not serve a file from outside the published directory', async () => {
    const store = createMemoryStore();
    service = await startService({
      port: 0,
      publishedDirectory: temporaryDirectory ?? '.',
      store,
    });

    const response = await fetch(
      `http://127.0.0.1:${service.port}/f/..%2F..%2F..%2Fetc%2Fpasswd`,
    );
    expect(response.status).toBe(404);
  });
});
