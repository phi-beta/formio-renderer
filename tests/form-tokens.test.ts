/**
 * A form's own token - the private form.
 *
 * The service's token guards the service's state. A FORM's token is
 * different: it says "only people with this link may fill this in",
 * and it travels in the published document's action URL rather than in
 * a header, because a native HTML form cannot set a header.
 *
 * The rule these tests hold in place:
 *
 *   - a form with NO token is open, because that is what most forms
 *     want and it is the default;
 *   - a form WITH a token accepts only a submission carrying it;
 *   - the service's token never gates the submit endpoint, because
 *     the service's token is a secret that must not travel to the
 *     person filling in the form.
 */

import { describe, expect, it } from 'vitest';

import { createFormTokenRegistry, FORM_TOKEN_PARAM } from '../src/server/form-tokens.js';

describe('the form token registry', () => {
  it('opens a form it has never seen', () => {
    const registry = createFormTokenRegistry();
    expect(registry.accepts('unknown', undefined)).toBe(true);
    expect(registry.accepts('unknown', 'anything')).toBe(true);
  });

  it('opens a form registered without a token', () => {
    const registry = createFormTokenRegistry();
    registry.register('open-form', undefined);
    expect(registry.accepts('open-form', undefined)).toBe(true);
    expect(registry.accepts('open-form', 'anything')).toBe(true);
  });

  it('closes a form registered with a token', () => {
    const registry = createFormTokenRegistry();
    registry.register('private', 'secret');
    expect(registry.accepts('private', 'secret')).toBe(true);
    expect(registry.accepts('private', 'wrong')).toBe(false);
    expect(registry.accepts('private', undefined)).toBe(false);
    expect(registry.accepts('private', '')).toBe(false);
  });

  it('treats an empty token as no token', () => {
    const registry = createFormTokenRegistry();
    registry.register('open-form', '');
    expect(registry.accepts('open-form', undefined)).toBe(true);
  });

  it('knows which forms are protected', () => {
    const registry = createFormTokenRegistry();
    registry.register('private', 'secret');
    registry.register('open', undefined);
    expect(registry.protectedForms()).toEqual(['private']);
  });

  it('knows whether a form is registered at all', () => {
    const registry = createFormTokenRegistry();
    expect(registry.has('private')).toBe(false);
    registry.register('private', 'secret');
    expect(registry.has('private')).toBe(true);
  });

  it('forgets everything', () => {
    const registry = createFormTokenRegistry();
    registry.register('private', 'secret');
    registry.reset();
    expect(registry.has('private')).toBe(false);
    expect(registry.accepts('private', 'secret')).toBe(true);
  });

  it('uses a parameter name that is not the service token\'s', () => {
    // The service's token parameter is `token`. The form's must be a
    // different one, so a form's token in the query string is never
    // mistaken for the service's - and never leaks into the service's
    // own check.
    expect(FORM_TOKEN_PARAM).not.toBe('token');
  });
});
