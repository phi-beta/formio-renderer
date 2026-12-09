/**
 * The service's own security.
 *
 * The service holds two kinds of thing and they need opposite
 * treatment:
 *
 *   - a PUBLISHED FORM is public. It is a link you share, and the
 *     point of it is that the person you shared it with can fill it
 *     in and send it to you.
 *
 *   - the SERVICE'S STATE is not public. The submissions a form
 *     produces, and the endpoint that writes published files, belong
 *     to the person running it.
 *
 * So the token guards the second kind and never the first. That
 * asymmetry is the design, and these tests are what hold it in place:
 * the submit endpoint must stay open, the read endpoint must not.
 *
 * Every test here is proved non-vacuous by mutation - the guard is
 * reverted and the test is shown to go red. A guard that has never
 * been seen red proves nothing.
 */

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  createTokenCheck,
  readToken,
  timingSafeEqual,
  TOKEN_HEADER,
} from '../src/server/auth.js';
import {
  clientAddress,
  createRateLimiter,
  DEFAULT_RATE_LIMIT,
} from '../src/server/rate-limit.js';
import { startService, type Service } from '../src/server/service.js';
import { createMemoryStore } from '../src/server/submission-store.js';

const TOKEN = 'a-long-enough-secret-value';

describe('comparing a token', () => {
  it('accepts the same value', () => {
    expect(timingSafeEqual('abc', 'abc')).toBe(true);
  });

  it('rejects a different value', () => {
    expect(timingSafeEqual('abc', 'abd')).toBe(false);
  });

  it('rejects a value of a different length', () => {
    expect(timingSafeEqual('abc', 'abcd')).toBe(false);
    expect(timingSafeEqual('abcd', 'abc')).toBe(false);
  });

  it('rejects an empty value against a non-empty one', () => {
    expect(timingSafeEqual('', 'abc')).toBe(false);
  });
});

describe('the token check', () => {
  it('accepts everything when no token is configured', () => {
    const check = createTokenCheck();
    expect(check.configured).toBe(false);
    expect(check(undefined)).toBe(true);
    expect(check('anything')).toBe(true);
  });

  it('accepts only the expected token when one is configured', () => {
    const check = createTokenCheck({ expected: TOKEN });
    expect(check.configured).toBe(true);
    expect(check(TOKEN)).toBe(true);
    expect(check('wrong')).toBe(false);
    expect(check(undefined)).toBe(false);
    expect(check('')).toBe(false);
  });

  it('treats an empty configured token as no token', () => {
    const check = createTokenCheck({ expected: '' });
    expect(check.configured).toBe(false);
    expect(check(undefined)).toBe(true);
  });
});

describe('reading a token off a request', () => {
  it('reads it from the header', () => {
    const params = new URLSearchParams();
    expect(readToken({ [TOKEN_HEADER]: TOKEN }, params)).toBe(TOKEN);
  });

  it('reads it from the query string, as a static form must', () => {
    const params = new URLSearchParams(`token=${TOKEN}`);
    expect(readToken({}, params)).toBe(TOKEN);
  });

  it('prefers the header over the query string', () => {
    const params = new URLSearchParams('token=from-query');
    expect(readToken({ [TOKEN_HEADER]: 'from-header' }, params)).toBe('from-header');
  });

  it('reads nothing when there is nothing to read', () => {
    expect(readToken({}, new URLSearchParams())).toBeUndefined();
  });

  it('takes the first value when a header repeats', () => {
    const params = new URLSearchParams();
    expect(readToken({ [TOKEN_HEADER]: [TOKEN, 'other'] }, params)).toBe(TOKEN);
  });
});

describe('the rate limit', () => {
  it('allows a client up to its limit', () => {
    const limiter = createRateLimiter({ limit: 3, windowMs: 1000 });
    expect(limiter('a').allowed).toBe(true);
    expect(limiter('a').allowed).toBe(true);
    expect(limiter('a').allowed).toBe(true);
    expect(limiter('a').allowed).toBe(false);
  });

  it('counts each client separately', () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 1000 });
    expect(limiter('a').allowed).toBe(true);
    expect(limiter('b').allowed).toBe(true);
    expect(limiter('a').allowed).toBe(false);
  });

  it('starts a new window when the old one passes', () => {
    let now = 0;
    const limiter = createRateLimiter({ limit: 1, windowMs: 1000, now: () => now });
    expect(limiter('a').allowed).toBe(true);
    expect(limiter('a').allowed).toBe(false);
    now = 1001;
    expect(limiter('a').allowed).toBe(true);
  });

  it('says how long to wait when it refuses', () => {
    let now = 0;
    const limiter = createRateLimiter({ limit: 1, windowMs: 10_000, now: () => now });
    limiter('a');
    const refused = limiter('a');
    expect(refused.allowed).toBe(false);
    expect(refused.retryAfterSeconds).toBeGreaterThan(0);
  });

  it('defaults to a generous limit', () => {
    const limiter = createRateLimiter();
    for (let index = 0; index < DEFAULT_RATE_LIMIT; index += 1) {
      expect(limiter('a').allowed).toBe(true);
    }
    expect(limiter('a').allowed).toBe(false);
  });

  it('falls back to a name for a missing address', () => {
    expect(clientAddress(undefined)).toBe('unknown');
    expect(clientAddress('127.0.0.1')).toBe('127.0.0.1');
  });
});

describe('the service, with a token', () => {
  let service: Service | undefined;
  let temporaryDirectory: string | undefined;

  beforeEach(async () => {
    temporaryDirectory = await mkdtemp(join(tmpdir(), 'formio-auth-'));
  });

  afterEach(async () => {
    if (service) await service.close();
    service = undefined;
    if (temporaryDirectory) await rm(temporaryDirectory, { recursive: true, force: true });
  });

  const start = async (adminToken?: string): Promise<Service> => {
    service = await startService({
      port: 0,
      publishedDirectory: temporaryDirectory ?? '.',
      store: createMemoryStore(),
      adminToken,
    });
    return service;
  };

  it('still accepts a submission from the public', async () => {
    const running = await start(TOKEN);
    const response = await fetch(`http://127.0.0.1:${running.port}/api/submissions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        'x-form-id': 'race-registration',
      },
      body: 'name=Philippe',
    });
    expect(response.status).toBe(201);
  });

  it('refuses to LIST the submissions without the token', async () => {
    const running = await start(TOKEN);
    const response = await fetch(`http://127.0.0.1:${running.port}/api/submissions`);
    expect(response.status).toBe(401);
    const body = (await response.json()) as { error: string };
    expect(body.error).toBe('unauthorized');
  });

  it('refuses to READ one submission without the token', async () => {
    const running = await start(TOKEN);
    const response = await fetch(`http://127.0.0.1:${running.port}/api/submissions/sub-1`);
    expect(response.status).toBe(401);
  });

  it('lists the submissions with the token in the header', async () => {
    const running = await start(TOKEN);
    const response = await fetch(`http://127.0.0.1:${running.port}/api/submissions`, {
      headers: { [TOKEN_HEADER]: TOKEN },
    });
    expect(response.status).toBe(200);
  });

  it('lists the submissions with the token in the query string', async () => {
    const running = await start(TOKEN);
    const response = await fetch(
      `http://127.0.0.1:${running.port}/api/submissions?token=${TOKEN}`,
    );
    expect(response.status).toBe(200);
  });

  it('refuses a WRONG token', async () => {
    const running = await start(TOKEN);
    const response = await fetch(`http://127.0.0.1:${running.port}/api/submissions`, {
      headers: { [TOKEN_HEADER]: 'not-the-token' },
    });
    expect(response.status).toBe(401);
  });

  it('refuses to publish without the token', async () => {
    const running = await start(TOKEN);
    const response = await fetch(`http://127.0.0.1:${running.port}/api/publish`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ slug: 'x', html: '<p>hi</p>' }),
    });
    expect(response.status).toBe(401);
  });

  it('publishes with the token', async () => {
    const running = await start(TOKEN);
    const response = await fetch(`http://127.0.0.1:${running.port}/api/publish`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', [TOKEN_HEADER]: TOKEN },
      body: JSON.stringify({ slug: 'x', html: '<p>hi</p>' }),
    });
    // The service has no publisher in this setup, so it answers 501
    // rather than 401 - which is the point: it got past the guard.
    expect(response.status).not.toBe(401);
  });

  it('leaves the service open when no token is configured', async () => {
    const running = await start(undefined);
    const response = await fetch(`http://127.0.0.1:${running.port}/api/submissions`);
    expect(response.status).toBe(200);
  });

  it('serves a published form without a token - the form is public', async () => {
    const running = await start(TOKEN);
    const response = await fetch(`http://127.0.0.1:${running.port}/f/anything/`);
    // 404 rather than 401: the guard did not fire on the public path.
    expect(response.status).toBe(404);
  });
});

describe('the service, with a rate limit', () => {
  let service: Service | undefined;
  let temporaryDirectory: string | undefined;

  beforeEach(async () => {
    temporaryDirectory = await mkdtemp(join(tmpdir(), 'formio-rate-'));
  });

  afterEach(async () => {
    if (service) await service.close();
    service = undefined;
    if (temporaryDirectory) await rm(temporaryDirectory, { recursive: true, force: true });
  });

  it('refuses a client that sends too much', async () => {
    service = await startService({
      port: 0,
      publishedDirectory: temporaryDirectory ?? '.',
      store: createMemoryStore(),
      rateLimit: 2,
    });

    const send = async (): Promise<number> => {
      const response = await fetch(`http://127.0.0.1:${service?.port ?? 0}/api/submissions`, {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          'x-form-id': 'race-registration',
        },
        body: 'name=Philippe',
      });
      return response.status;
    };

    expect(await send()).toBe(201);
    expect(await send()).toBe(201);
    expect(await send()).toBe(429);
  });

  it('says how long to wait', async () => {
    service = await startService({
      port: 0,
      publishedDirectory: temporaryDirectory ?? '.',
      store: createMemoryStore(),
      rateLimit: 1,
    });

    const post = async (): Promise<Response> =>
      fetch(`http://127.0.0.1:${service?.port ?? 0}/api/submissions`, {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          'x-form-id': 'race-registration',
        },
        body: 'name=Philippe',
      });

    await post();
    const refused = await post();
    expect(refused.status).toBe(429);
    expect(refused.headers.get('retry-after')).toBeTruthy();
  });

  it('does not limit the reads - a person reading their inbox is not spam', async () => {
    service = await startService({
      port: 0,
      publishedDirectory: temporaryDirectory ?? '.',
      store: createMemoryStore(),
      rateLimit: 1,
    });

    for (let index = 0; index < 4; index += 1) {
      const response = await fetch(`http://127.0.0.1:${service?.port ?? 0}/api/submissions`);
      expect(response.status).toBe(200);
    }
  });
});

describe('the service, with a private form', () => {
  let service: Service | undefined;
  let temporaryDirectory: string | undefined;

  beforeEach(async () => {
    temporaryDirectory = await mkdtemp(join(tmpdir(), 'formio-private-'));
  });

  afterEach(async () => {
    if (service) await service.close();
    service = undefined;
    if (temporaryDirectory) await rm(temporaryDirectory, { recursive: true, force: true });
  });

  /**
   * A publisher, so the publish endpoint actually writes.
   *
   * The token is registered as a side effect of publishing, so a
   * service with no publisher never registers one - which would make
   * every test here vacuous.
   */
  const publisher = async (input: { slug: string; html: string }): Promise<string> => input.slug;

  /** Publishes a form that carries a token. */
  const publishPrivate = async (
    running: Service,
    formId: string,
    formToken?: string,
    serviceToken?: string,
  ): Promise<void> => {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    // A service with a token guards its publish endpoint.
    if (serviceToken) headers['x-formio-token'] = serviceToken;
    const response = await fetch(`http://127.0.0.1:${running.port}/api/publish`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ slug: 'private', html: '<p>hi</p>', formId, formToken }),
    });
    expect(response.status).toBe(201);
  };

  const submit = async (running: Service, query: string): Promise<Response> =>
    fetch(`http://127.0.0.1:${running.port}/api/submissions${query}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        'x-form-id': 'private',
      },
      body: 'name=Philippe',
    });

  it('accepts a submission to an OPEN form', async () => {
    service = await startService({
      port: 0,
      publishedDirectory: temporaryDirectory ?? '.',
      store: createMemoryStore(),
      publish: publisher,
    });
    const running = service;
    await publishPrivate(running, 'open-form');

    const response = await submit(running, '?formId=open-form');
    expect(response.status).toBe(201);
  });

  it('refuses a submission to a PRIVATE form without its token', async () => {
    service = await startService({
      port: 0,
      publishedDirectory: temporaryDirectory ?? '.',
      store: createMemoryStore(),
      publish: publisher,
    });
    const running = service;
    await publishPrivate(running, 'private-form', 'the-secret');

    const response = await submit(running, '?formId=private-form');
    expect(response.status).toBe(403);
    const body = (await response.json()) as { error: string };
    expect(body.error).toBe('form_token_required');
  });

  it('accepts a submission to a PRIVATE form WITH its token', async () => {
    service = await startService({
      port: 0,
      publishedDirectory: temporaryDirectory ?? '.',
      store: createMemoryStore(),
      publish: publisher,
    });
    const running = service;
    await publishPrivate(running, 'private-form', 'the-secret');

    const response = await submit(running, '?formId=private-form&formToken=the-secret');
    expect(response.status).toBe(201);
  });

  it('refuses a submission with the WRONG form token', async () => {
    service = await startService({
      port: 0,
      publishedDirectory: temporaryDirectory ?? '.',
      store: createMemoryStore(),
      publish: publisher,
    });
    const running = service;
    await publishPrivate(running, 'private-form', 'the-secret');

    const response = await submit(running, '?formId=private-form&formToken=not-the-secret');
    expect(response.status).toBe(403);
  });

  it('does not let one form\'s token open another form', async () => {
    service = await startService({
      port: 0,
      publishedDirectory: temporaryDirectory ?? '.',
      store: createMemoryStore(),
      publish: publisher,
    });
    const running = service;
    await publishPrivate(running, 'form-a', 'token-a');
    await publishPrivate(running, 'form-b', 'token-b');

    const response = await submit(running, '?formId=form-b&formToken=token-a');
    expect(response.status).toBe(403);
  });

  it('does not gate the submit endpoint with the SERVICE token', async () => {
    // The service's token is a secret. It must not travel to the
    // person filling in a form, and it must not gate them either.
    service = await startService({
      port: 0,
      publishedDirectory: temporaryDirectory ?? '.',
      store: createMemoryStore(),
      adminToken: 'the-service-token',
    });
    const running = service;

    const response = await submit(running, '?formId=open-form');
    expect(response.status).toBe(201);
  });

  it('does not accept the SERVICE token as a form token', async () => {
    service = await startService({
      port: 0,
      publishedDirectory: temporaryDirectory ?? '.',
      store: createMemoryStore(),
      adminToken: 'the-service-token',
      publish: publisher,
    });
    const running = service;
    await publishPrivate(running, 'private-form', 'the-form-token', 'the-service-token');

    // The service's token is not the form's token.
    const response = await submit(running, '?formId=private-form&token=the-service-token');
    expect(response.status).toBe(403);
  });
});
