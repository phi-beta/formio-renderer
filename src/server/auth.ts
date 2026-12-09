/**
 * The service's own authentication.
 *
 * The service has two kinds of thing in it, and they need opposite
 * treatment:
 *
 *   - a PUBLISHED FORM is public. It is a link you share, and the
 *     whole point of it is that the person you shared it with can
 *     fill it in and send it to you.
 *
 *   - the SERVICE'S STATE is not public. The submissions a form
 *     produces, and the endpoint that writes published files, are
 *     yours. A stranger who can read your submissions, or write a
 *     file into your published directory, has your service.
 *
 * So the token guards the second kind and never the first. That
 * asymmetry is the whole design, and it is why the submit endpoint is
 * open while the read endpoint is not.
 *
 * The comparison is CONSTANT TIME. A token check that returns early on
 * the first mismatched character leaks the token's length through
 * timing, and a token is the only thing standing between a stranger and
 * the submissions.
 */

/** How a token may be presented. */
export type TokenSource = 'header' | 'query';

/** The header an API client presents its token in. */
export const TOKEN_HEADER = 'x-formio-token';

/** The query parameter a static document presents its token in. */
export const TOKEN_PARAM = 'token';

/**
 * Compares two strings without leaking their contents through timing.
 *
 * The loop always runs to the end of the longer string, and the
 * difference is accumulated, so the time taken depends on the LENGTH
 * of the two values and not on how many leading characters agree.
 *
 * Length still leaks - two values of different lengths take different
 * time, unavoidably, without a length-independent primitive - so the
 * token is compared against a fixed-length expectation in practice.
 */
export function timingSafeEqual(a: string, b: string): boolean {
  const length = Math.max(a.length, b.length);
  let difference = a.length === b.length ? 0 : 1;

  for (let index = 0; index < length; index += 1) {
    const left = index < a.length ? a.charCodeAt(index) : 0;
    const right = index < b.length ? b.charCodeAt(index) : 0;
    difference |= left ^ right;
  }

  return difference === 0;
}

/** The options a token check is configured with. */
export interface TokenCheckOptions {
  /**
   * The expected token.
   *
   * When this is `undefined` the service has NO token configured, and
   * the check passes for everything. That is the local-development
   * posture, and it is why the service warns when it is reachable
   * from anywhere but `127.0.0.1`.
   */
  expected?: string | undefined;
}

/** A token check. */
export interface TokenCheck {
  /** Whether a token is configured at all. */
  readonly configured: boolean;
  /** Whether the presented token is the expected one. */
  /** (value: string | undefined) => boolean */
  (value: string | undefined): boolean;
}

/**
 * Creates a token check.
 *
 * With no expected token the check accepts everything - the service
 * is open. With an expected token the check accepts only that token.
 */
export function createTokenCheck(options: TokenCheckOptions = {}): TokenCheck {
  const expected = options.expected;

  if (expected === undefined || expected === '') {
    const open = (): boolean => true;
    return Object.assign(open, { configured: false });
  }

  const check = ((value: string | undefined): boolean => {
    if (value === undefined || value === '') return false;
    return timingSafeEqual(value, expected);
  }) as { (value: string | undefined): boolean; configured: boolean };

  check.configured = true;
  return check;
}

/**
 * Reads the token out of a request.
 *
 * The header is for API clients, which can set one. The query
 * parameter is for a published document: it is a native HTML form, so
 * it cannot set a header, and the query string is the one place a
 * static document can carry a value.
 */
export function readToken(
  headers: Record<string, string | string[] | undefined>,
  searchParams: URLSearchParams,
): string | undefined {
  const header = headers[TOKEN_HEADER];
  const fromHeader = Array.isArray(header) ? header[0] : header;
  if (typeof fromHeader === 'string' && fromHeader !== '') return fromHeader;

  const fromQuery = searchParams.get(TOKEN_PARAM);
  if (fromQuery !== null && fromQuery !== '') return fromQuery;

  return undefined;
}
