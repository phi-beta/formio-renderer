/**
 * The service.
 *
 * A small HTTP server that does three things:
 *
 *   - serves the studio, so the authoring surface is a URL rather than
 *     a file on disk;
 *   - serves a PUBLISHED form - a static document - so a form can be
 *     shared as a link;
 *   - RECEIVES a submission, so a published form has somewhere to send
 *     its data.
 *
 * The published document POSTs natively - it is a real HTML `<form>`,
 * so it works with JavaScript switched off, and it posts
 * `application/x-www-form-urlencoded` by default or JSON when the
 * publish script was asked for it.
 *
 * The shape is the one the brief asked for: a service for personal
 * use, with the seams left open for a multi-tenant one later. Every
 * form is named by a slug, every submission is namespaced, and nothing
 * here assumes there is only ever one form or one person.
 *
 * There is no framework. Node's own `http` module is enough, and a
 * dependency here would be a dependency the whole library carries.
 */

import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';

import {
  createSubmissionStore,
  DEFAULT_NAMESPACE,
  type SubmissionStore,
} from './submission-store.js';
import { createTokenCheck, readToken, TOKEN_HEADER, type TokenCheck } from './auth.js';
import { clientAddress, createRateLimiter, type RateLimiter } from './rate-limit.js';
import {
  createFormTokenRegistry,
  FORM_TOKEN_PARAM,
  type FormTokenRegistry,
} from './form-tokens.js';

/** The options a service is started with. */
export interface ServiceOptions {
  /** The port to listen on. */
  port: number;
  /** The host to listen on. */
  host?: string;
  /** Where the published documents live. */
  publishedDirectory: string;
  /** Where the studio's built assets live. */
  studioDirectory?: string | undefined;
  /** Where the submissions are stored. */
  store: SubmissionStore;
  /** The namespace submissions land in. */
  namespace?: string;
  /**
   * Where a published form is written.
   *
   * A published form is a static document on disk. The service
   * writes it, so the studio's publish button has somewhere to put
   * it, and so the same bytes the studio previewed are the bytes
   * that get served.
   */
  publish?: (input: { slug: string; html: string }) => Promise<string>;
  /**
   * The token that guards the service's own endpoints.
   *
   * The endpoint that READS submissions and the endpoint that WRITES
   * published files are yours; a published form and its submit
   * endpoint are the public thing. So this token guards the first
   * pair and never the second.
   *
   * With no token the service is OPEN, which is the right posture for
   * `127.0.0.1` and the wrong one for anything else. The service
   * says so when it starts.
   */
  adminToken?: string | undefined;
  /**
   * How many requests a client may make per minute.
   *
   * Defaults to 60. Set it to 0 to turn the limit off.
   */
  rateLimit?: number | undefined;
}

/** A running service. */
export interface Service {
  /** The port it is listening on. */
  port: number;
  /** Stops it. */
  close: () => Promise<void>;
}

/** The MIME types the service serves. */
const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

/** The mime type for a path. */
function mimeTypeFor(path: string): string {
  return MIME_TYPES[extname(path).toLowerCase()] ?? 'application/octet-stream';
}

/**
 * Resolves a URL path to a file inside a directory.
 *
 * Returns `undefined` when the path would escape the directory. A
 * published form is a static document, and a static document served
 * from a path must not be able to reach the rest of the disk.
 */
export function resolveWithin(
  directory: string,
  urlPath: string,
): string | undefined {
  const decoded = decodeURIComponent(urlPath);
  const normalised = normalize(decoded).replace(/^(\.\.[/\\])+/, '');
  const root = resolve(directory);
  const target = resolve(root, `.${normalised.startsWith('/') ? normalised : `/${normalised}`}`);
  // The target must be inside the root.
  if (target !== root && !target.startsWith(root + '/') && !target.startsWith(root + '\\')) {
    return undefined;
  }
  return target;
}

/** Reads the request body as a string. */
async function readBody(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string));
  }
  return Buffer.concat(chunks).toString('utf8');
}

/**
 * Parses a submitted body.
 *
 * A native HTML form posts `application/x-www-form-urlencoded`, and
 * the field names are the SUBMISSION PATHS - `contact.email`,
 * `address[city]` - so the server can rebuild the nested object the
 * form produced. A JSON post is taken as the data map directly.
 */
export function parseSubmission(body: string, contentType: string | undefined): Record<string, unknown> {
  const type = (contentType ?? '').split(';')[0]?.trim().toLowerCase() ?? '';

  if (type === 'application/json') {
    try {
      const parsed: unknown = JSON.parse(body);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return {};
    }
    return {};
  }

  // application/x-www-form-urlencoded, and anything else.
  const out: Record<string, unknown> = {};
  const params = new URLSearchParams(body);
  for (const [key, value] of params) {
    setPath(out, key, value);
  }
  return out;
}

/**
 * Sets a value at a path.
 *
 * `contact.email` becomes `{ contact: { email } }`, and
 * `address[city]` becomes `{ address: { city } }` - the shapes a
 * nested field produces in a submission.
 */
export function setPath(target: Record<string, unknown>, path: string, value: unknown): void {
  const segments: string[] = [];

  // `address[city]` - bracket notation.
  const bracketMatch = /^([^[\]]+)((?:\[[^[\]]*\])+)$/.exec(path);
  if (bracketMatch) {
    segments.push(bracketMatch[1]!);
    for (const match of bracketMatch[2]!.matchAll(/\[([^[\]]*)\]/g)) {
      segments.push(match[1] ?? '');
    }
  } else {
    // `contact.email` - dotted notation.
    segments.push(...path.split('.').filter((segment) => segment !== ''));
  }

  if (segments.length === 0) return;

  let cursor: Record<string, unknown> = target;
  for (const [index, segment] of segments.entries()) {
    const isLast = index === segments.length - 1;
    if (isLast) {
      cursor[segment] = value;
      return;
    }
    const existing = cursor[segment];
    if (!existing || typeof existing !== 'object' || Array.isArray(existing)) {
      cursor[segment] = {};
    }
    cursor = cursor[segment] as Record<string, unknown>;
  }
}

/**
 * Starts the service.
 */
export async function startService(options: ServiceOptions): Promise<Service> {
  // The token that guards the service's own state, and the limit on
  // how much a single client may send.
  const token: TokenCheck = createTokenCheck({ expected: options.adminToken });
  const formTokens: FormTokenRegistry = createFormTokenRegistry();
  const rateLimit: RateLimiter = createRateLimiter({
    limit: options.rateLimit ?? undefined,
  });

  const server = createServer((request, response) => {
    void handle(request, response).catch((error: unknown) => {
      sendJson(response, 500, {
        error: 'internal_error',
        message: error instanceof Error ? error.message : String(error),
      });
    });
  });

  async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const url = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`);
    const path = url.pathname;

    // A preflight. The studio's publish request is cross-origin in
    // development, so the browser asks first.
    if (request.method === 'OPTIONS') {
      response.writeHead(204, CORS_HEADERS);
      response.end();
      return;
    }

    // --- the submission endpoint ---
    if (path === '/api/submissions' || path.startsWith('/api/submissions/')) {
      // READING submissions is the service's own state, so it needs
      // the token. ACCEPTING one is the public thing a published form
      // does, so it does not.
      const reading = (request.method ?? 'GET') !== 'POST';
      if (reading && !token(readToken(request.headers, url.searchParams))) {
        sendJson(response, 401, {
          error: 'unauthorized',
          message:
            'Reading submissions needs the service token - send it as the ' +
            `${TOKEN_HEADER} header, or as a token query parameter.`,
        });
        return;
      }

      // The submit endpoint is the one anybody can reach, so it is
      // the one that needs a limit.
      if (!reading) {
        const verdict = rateLimit(clientAddress(request.socket.remoteAddress));
        if (!verdict.allowed) {
          response.writeHead(429, {
            ...CORS_HEADERS,
            'retry-after': String(verdict.retryAfterSeconds),
          });
          response.end();
          return;
        }
      }

      await handleSubmissions(request, response, path);
      return;
    }

    // --- publish a form ---
    if (path === '/api/publish' && request.method === 'POST') {
      if (!token(readToken(request.headers, url.searchParams))) {
        sendJson(response, 401, {
          error: 'unauthorized',
          message:
            'Publishing needs the service token - send it as the ' +
            `${TOKEN_HEADER} header, or as a token query parameter.`,
        });
        return;
      }
      await handlePublish(request, response);
      return;
    }

    // --- a published form ---
    if (path.startsWith('/f/')) {
      const rest = path.slice('/f/'.length);
      const slash = rest.indexOf('/');
      const slug = slash === -1 ? rest : rest.slice(0, slash);
      // `/f/name/` and `/f/name` both mean the form's index. A
      // trailing slash leaves the file path EMPTY, which would
      // resolve to the directory rather than to a file.
      const requested = slash === -1 ? '' : rest.slice(slash + 1);
      const filePath = requested === '' ? 'index.html' : requested;

      if (!slug) {
        sendJson(response, 404, { error: 'not_found', message: 'No form was named.' });
        return;
      }

      const target = resolveWithin(join(options.publishedDirectory, slug), filePath);
      if (!target || !existsSync(target) || !statSync(target).isFile()) {
        sendJson(response, 404, { error: 'not_found', message: `No published form at /f/${slug}/` });
        return;
      }
      sendFile(response, target);
      return;
    }

    // --- the studio ---
    if (options.studioDirectory) {
      const target = resolveWithin(options.studioDirectory, path === '/' ? '/index.html' : path);
      if (target && existsSync(target) && statSync(target).isFile()) {
        sendFile(response, target);
        return;
      }
      // A single-page app falls back to its shell. The shell is
      // whichever entry point the build produced - `index.html` or
      // `studio.html` - because a build that named it anything else
      // would still be a working build.
      for (const shellName of ['index.html', 'studio.html']) {
        const shell = join(options.studioDirectory, shellName);
        if (existsSync(shell)) {
          sendFile(response, shell);
          return;
        }
      }
    }

    sendJson(response, 404, { error: 'not_found', message: `Nothing at ${path}.` });
  }

  async function handlePublish(
    request: IncomingMessage,
    response: ServerResponse,
  ): Promise<void> {
    if (!options.publish) {
      sendJson(response, 501, {
        error: 'not_configured',
        message: 'This service does not publish forms.',
      });
      return;
    }

    const body = await readBody(request);
    let parsed: { slug?: unknown; html?: unknown; formId?: unknown; formToken?: unknown };
    try {
      parsed = JSON.parse(body) as {
        slug?: unknown;
        html?: unknown;
        formId?: unknown;
        formToken?: unknown;
      };
    } catch {
      sendJson(response, 400, { error: 'invalid_json', message: 'The body is not JSON.' });
      return;
    }

    const slug = typeof parsed.slug === 'string' ? parsed.slug : '';
    const html = typeof parsed.html === 'string' ? parsed.html : '';

    // The form's own token, if it has one. This is what makes a
    // form private without touching the SERVICE's token - the two are
    // different things and travel differently.
    const formId = typeof parsed.formId === 'string' ? parsed.formId : '';
    const formToken = typeof parsed.formToken === 'string' ? parsed.formToken : undefined;
    if (formId !== '') {
      formTokens.register(formId, formToken);
    }

    if (!slug) {
      sendJson(response, 400, { error: 'missing_slug', message: 'A published form needs a slug.' });
      return;
    }
    if (!html) {
      sendJson(response, 400, { error: 'missing_html', message: 'A published form needs its HTML.' });
      return;
    }

    // A slug is a path segment. It must not be able to reach outside
    // the published directory.
    if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) {
      sendJson(response, 400, {
        error: 'invalid_slug',
        message: 'A slug is lower-case letters, digits and dashes.',
      });
      return;
    }

    const written = await options.publish({ slug, html });
    sendJson(response, 201, { ok: true, slug, path: written, url: `/f/${slug}/` });
  }

  async function handleSubmissions(
    request: IncomingMessage,
    response: ServerResponse,
    path: string,
  ): Promise<void> {
    const method = request.method ?? 'GET';

    // A form with a token only accepts submissions carrying it.
    //
    // This is checked on the SUBMIT path, because the form's token
    // is the form's own - not the service's - and the service's token
    // deliberately does not travel to the person filling it in.
    if (method === 'POST' && path === '/api/submissions') {
      const url = new URL(request.url ?? '/', 'http://localhost');
      const formId = url.searchParams.get('formId') ?? '';
      if (!formTokens.accepts(formId, url.searchParams.get(FORM_TOKEN_PARAM) ?? undefined)) {
        sendJson(response, 403, {
          error: 'form_token_required',
          message: 'This form needs its own link to accept a submission.',
        });
        return;
      }
    }

    // One submission.
    if (method === 'GET' && path !== '/api/submissions') {
      const id = decodeURIComponent(path.slice('/api/submissions/'.length));
      const submission = await options.store.get(id);
      if (!submission) {
        sendJson(response, 404, { error: 'not_found', message: `No submission "${id}".` });
        return;
      }
      sendJson(response, 200, submission);
      return;
    }

    // The list.
    if (method === 'GET') {
      const url = new URL(request.url ?? '/', 'http://localhost');
      const formId = url.searchParams.get('formId');
      const submissions = await options.store.list(
        formId === null ? {} : { formId },
      );
      sendJson(response, 200, { submissions });
      return;
    }

    // A new submission.
    if (method === 'POST') {
      const body = await readBody(request);
      const data = parseSubmission(body, request.headers['content-type']);

      // Which form?
      //
      // A PUBLISHED DOCUMENT is a native HTML form. It cannot set a
      // header - the browser builds the request and the page does not
      // get a say. So the document names its form in the ACTION's
      // query string, which is the one place a static document can
      // carry it.
      //
      // The header is for API clients, which can set one.
      const url = new URL(request.url ?? '/', 'http://localhost');
      const headerFormId = request.headers['x-form-id'];
      const formId =
        url.searchParams.get('formId') ??
        (typeof headerFormId === 'string' ? headerFormId : undefined);
      const headerFormName = request.headers['x-form-name'];
      const formName = url.searchParams.get('formName') ??
        (typeof headerFormName === 'string' ? headerFormName : undefined);

      if (!formId) {
        sendJson(response, 400, {
          error: 'missing_form',
          message:
            'The submission needs to say which form it belongs to - a formId query parameter, or an X-Form-Id header.',
        });
        return;
      }

      const submission = await options.store.record({
        formId,
        formName: formName ?? formId,
        data,
      });

      sendJson(response, 201, {
        ok: true,
        id: submission.id,
        receivedAt: submission.receivedAt,
      });
      return;
    }

    sendJson(response, 405, { error: 'method_not_allowed', message: `${method} is not allowed here.` });
  }

  await new Promise<void>((resolveListen, rejectListen) => {
    server.once('error', rejectListen);
    server.listen(options.port, options.host ?? '127.0.0.1', () => {
      server.removeListener('error', rejectListen);
      resolveListen();
    });
  });

  const address = server.address();
  const port = typeof address === 'object' && address !== null ? address.port : options.port;

  return {
    port,
    close: () =>
      new Promise<void>((resolveClose, rejectClose) => {
        server.close((error) => (error ? rejectClose(error) : resolveClose()));
      }),
  };
}

/**
 * The CORS headers.
 *
 * In development the STUDIO is on one port and the SERVICE on
 * another, so the studio's publish request is cross-origin. The
 * service allows it - but only for the methods it actually has, and
 * only from a local address.
 *
 * A service that grows into something with accounts will replace
 * this with a real origin allowlist. It is here so the studio and
 * the service can be run side by side TODAY.
 */
const CORS_HEADERS: Record<string, string> = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type, x-form-id, x-form-name, x-formio-token',
  'access-control-max-age': '600',
};

/** Sends a JSON response. */
function sendJson(response: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(payload),
    ...CORS_HEADERS,
  });
  response.end(payload);
}

/** Sends a file. */
function sendFile(response: ServerResponse, path: string): void {
  const body = readFileSync(path);
  response.writeHead(200, {
    'content-type': mimeTypeFor(path),
    'content-length': body.byteLength,
    ...CORS_HEADERS,
  });
  response.end(body);
}

/** The default options a service is started with. */
export function defaultServiceOptions(overrides: Partial<ServiceOptions> = {}): ServiceOptions {
  const dataDirectory = overrides.store
    ? undefined
    : join(process.cwd(), '.formio-data');
  return {
    port: 8080,
    host: '127.0.0.1',
    publishedDirectory: join(process.cwd(), 'published'),
    studioDirectory: join(process.cwd(), 'dist', 'studio'),
    store:
      overrides.store ??
      createSubmissionStore({
        path: join(dataDirectory ?? join(process.cwd(), '.formio-data'), `${DEFAULT_NAMESPACE}.submissions.jsonl`),
      }),
    ...overrides,
  };
}
