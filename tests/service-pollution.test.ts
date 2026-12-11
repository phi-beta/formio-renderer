/**
 * The service must not let a submission reach the prototype chain.
 *
 * A published form is a PUBLIC document. Anyone can POST to it, and the
 * field names in a POST body are attacker-controlled - they are whatever
 * the attacker's HTML says, not whatever the schema says. So the service
 * writes them into a plain object, and a name like
 * `__proto__.polluted` would otherwise reach `Object.prototype`.
 *
 * The shared path writer in `src/core/submission/path.ts` already refuses
 * those segments; the service has to use it rather than a second copy.
 */

import { afterEach, describe, expect, it } from 'vitest';

import { parseSubmission, setPath } from '../src/server/service.js';

const URLENCODED = 'application/x-www-form-urlencoded';

describe('a submission cannot reach the prototype chain', () => {
  // The pollution probes must not leak between tests: once a prototype is
  // polluted, every later assertion in this file is meaningless.
  afterEach(() => {
    delete (Object.prototype as unknown as Record<string, unknown>)['polluted'];
    delete (Object.prototype as unknown as Record<string, unknown>)['injected'];
  });

  it('refuses a dotted __proto__ name', () => {
    const data = parseSubmission('__proto__.polluted=yes', URLENCODED);

    expect((Object.prototype as unknown as Record<string, unknown>)['polluted']).toBeUndefined();
    expect(JSON.stringify(data)).not.toContain('polluted');
  });

  it('refuses a bracket __proto__ name', () => {
    parseSubmission('__proto__[polluted]=yes', URLENCODED);

    expect((Object.prototype as unknown as Record<string, unknown>)['polluted']).toBeUndefined();
  });

  it('refuses a constructor.prototype name', () => {
    parseSubmission('constructor.prototype.injected=yes', URLENCODED);

    expect((Object.prototype as unknown as Record<string, unknown>)['injected']).toBeUndefined();
  });

  it('refuses a bare prototype name', () => {
    parseSubmission('prototype.polluted=yes', URLENCODED);

    expect((Object.prototype as unknown as Record<string, unknown>)['polluted']).toBeUndefined();
  });

  it('keeps the ordinary fields of the same submission', () => {
    const data = parseSubmission(
      '__proto__.polluted=yes&name=Philippe&contact.email=philippe%40example.com',
      URLENCODED,
    );

    expect((Object.prototype as unknown as Record<string, unknown>)['polluted']).toBeUndefined();
    expect(data['name']).toBe('Philippe');
    expect(data['contact']).toEqual({ email: 'philippe@example.com' });
  });

  it('refuses to set an unsafe path through the exported writer', () => {
    const target: Record<string, unknown> = {};

    setPath(target, '__proto__.polluted', 'yes');

    expect((Object.prototype as unknown as Record<string, unknown>)['polluted']).toBeUndefined();
  });

  it('still sets a safe path through the exported writer', () => {
    const target: Record<string, unknown> = {};

    setPath(target, 'a.b', 1);

    expect(target).toEqual({ a: { b: 1 } });
  });
});
