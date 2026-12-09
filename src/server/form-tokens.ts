/**
 * The tokens that guard individual forms.
 *
 * The SERVICE's token (see `auth.ts`) guards the service's own state -
 * your submissions, your published files. That is a service-wide
 * secret, and it never travels to the person filling in a form.
 *
 * A FORM's token is different. It says "only people who have this
 * link may fill this in" - a private form, an internal form, a form
 * you do not want the whole internet posting to.
 *
 * So the form's token travels in the published document's action URL,
 * as a query parameter. A published document is a native HTML form:
 * it cannot set a header, so the query string is the one place it can
 * carry a value.
 *
 * A form with NO token is open. That is the default and it is what
 * most forms want - the whole point of publishing a form is that
 * strangers can fill it in. The token is opt-in.
 *
 * The registry is in memory, like the rest of the service's state. It
 * is rebuilt from the published forms when the service restarts, and
 * a form whose token is lost falls back to open - which is the safe
 * direction for availability but the wrong one for privacy, so
 * `service.ts` warns when it cannot restore one.
 */

import { timingSafeEqual } from './auth.js';

/**
 * The query parameter a published document carries its form token in.
 *
 * It is deliberately NOT the service's token parameter: the service's
 * token is a secret and must never travel to a person filling in a
 * form. This one is the form's own, and it travels in the action URL
 * that the form already has to name itself with.
 */
export const FORM_TOKEN_PARAM = 'formToken';

/** The registry of form tokens. */
export interface FormTokenRegistry {
  /**
   * Records the token for a form.
   *
   * A form with no token is recorded as OPEN, which is different from
   * a form that was never registered at all: the first means "you
   * chose to leave it open", the second means "we do not know".
   */
  register(formId: string, token: string | undefined): void;
  /**
   * Whether a form is registered at all.
   */
  has(formId: string): boolean;
  /**
   * Whether the presented token is the one this form expects.
   *
   * An unregistered form is open - the token cannot be checked
   * against nothing. A registered form with no token is open too.
   */
  accepts(formId: string, presented: string | undefined): boolean;
  /**
   * The form ids that have a token set.
   */
  protectedForms(): string[];
  /** Forgets every form. Used by tests. */
  reset: () => void;
}

/**
 * Creates a form-token registry.
 */
export function createFormTokenRegistry(): FormTokenRegistry {
  /** formId -> the token it expects. `undefined` means open. */
  const tokens = new Map<string, string | undefined>();

  const register = (formId: string, token: string | undefined): void => {
    tokens.set(formId, token === undefined || token === '' ? undefined : token);
  };

  const has = (formId: string): boolean => tokens.has(formId);

  const accepts = (formId: string, presented: string | undefined): boolean => {
    const expected = tokens.get(formId);
    // Not registered, or registered as open: nothing to check against.
    if (expected === undefined) return true;
    if (presented === undefined || presented === '') return false;
    return timingSafeEqual(presented, expected);
  };

  const protectedForms = (): string[] => {
    const found: string[] = [];
    tokens.forEach((token, formId) => {
      if (token !== undefined) found.push(formId);
    });
    return found;
  };

  const reset = (): void => {
    tokens.clear();
  };

  return { register, has, accepts, protectedForms, reset };
}
