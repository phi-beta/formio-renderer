/**
 * A rate limit, in memory, with no dependency.
 *
 * The service accepts anonymous submissions from the public, so it is
 * a spam target by construction. A rate limit is the cheapest thing
 * that blunts a script: it does not stop a determined attacker, but it
 * makes the obvious approach - a loop - slow enough to notice.
 *
 * It is deliberately crude. A fixed window per client address, counted
 * in memory, reset when the window passes. No distributed state, no
 * timers running in the background, nothing to keep alive.
 *
 * The default is GENEROUS, because this is a personal service and not a
 * public API. The point is to stop a script, not to queue a real form
 * behind a busy neighbour.
 */

/** The options a rate limiter is configured with. */
export interface RateLimitOptions {
  /**
   * How many requests are allowed per window, per client.
   *
   * Defaults to 60. A real person filling in a form makes a handful of
   * requests; a script makes thousands.
   */
  limit?: number | undefined;
  /**
   * The window's length in milliseconds.
   *
   * Defaults to a minute.
   */
  windowMs?: number;
  /** A clock, for tests. */
  now?: () => number;
}

/** The result of a rate-limit check. */
export interface RateLimitResult {
  /** Whether the request is allowed. */
  allowed: boolean;
  /** How many requests remain in the current window. */
  remaining: number;
  /** How many seconds until the window resets. */
  retryAfterSeconds: number;
}

/** A rate limiter. */
export interface RateLimiter {
  /** Counts a request against a client and says whether it is allowed. */
  /** (client: string) => RateLimitResult */
  (client: string): RateLimitResult;
  /** Forgets every client. Used by tests. */
  reset: () => void;
}

/** The default number of requests per window. */
export const DEFAULT_RATE_LIMIT = 60;

/** The default window, in milliseconds. */
export const DEFAULT_RATE_WINDOW_MS = 60_000;

/**
 * Creates a rate limiter.
 *
 * The window is FIXED, not sliding: a client's counter resets when the
 * window passes, rather than decaying. A fixed window lets a client
 * send twice the limit across a boundary, which is acceptable here and
 * much simpler than a sliding window.
 */
export function createRateLimiter(options: RateLimitOptions = {}): RateLimiter {
  const limit = options.limit ?? DEFAULT_RATE_LIMIT;
  const windowMs = options.windowMs ?? DEFAULT_RATE_WINDOW_MS;
  const now = options.now ?? (() => Date.now());

  /** Each client's window start and its count within it. */
  const windows = new Map<string, { startedAt: number; count: number }>();

  const check = ((client: string): RateLimitResult => {
    const time = now();
    const existing = windows.get(client);

    if (existing === undefined || time - existing.startedAt >= windowMs) {
      windows.set(client, { startedAt: time, count: 1 });
      return {
        allowed: true,
        remaining: Math.max(0, limit - 1),
        retryAfterSeconds: 0,
      };
    }

    existing.count += 1;
    const allowed = existing.count <= limit;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((windowMs - (time - existing.startedAt)) / 1000),
    );

    return {
      allowed,
      remaining: Math.max(0, limit - existing.count),
      retryAfterSeconds: allowed ? 0 : retryAfterSeconds,
    };
  }) as { (client: string): RateLimitResult; reset: () => void };

  check.reset = (): void => {
    windows.clear();
  };

  return check;
}

/**
 * The client address a request came from.
 *
 * The socket's address, not a forwarded header: a forwarded header is
 * set by the client and would let anyone choose their own key.
 */
export function clientAddress(
  remoteAddress: string | undefined,
): string {
  return remoteAddress ?? 'unknown';
}
