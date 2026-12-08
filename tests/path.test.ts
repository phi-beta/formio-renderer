import { describe, expect, it } from 'vitest';

import {
  flattenSubmission,
  getPath,
  isSafePath,
  parsePath,
  setPath,
} from '../src/core/submission/path.js';

describe('parsePath', () => {
  it('reads a plain key as one segment', () => {
    expect(parsePath('firstName')).toEqual([{ kind: 'key', name: 'firstName' }]);
  });

  it('splits a dotted key', () => {
    expect(parsePath('contact.email')).toEqual([
      { kind: 'key', name: 'contact' },
      { kind: 'key', name: 'email' },
    ]);
  });

  it('reads a bracketed index as an index segment', () => {
    expect(parsePath('items[0]')).toEqual([
      { kind: 'key', name: 'items' },
      { kind: 'index', index: 0 },
    ]);
  });

  it('reads a bracketed index after a dotted key', () => {
    expect(parsePath('items[0].name')).toEqual([
      { kind: 'key', name: 'items' },
      { kind: 'index', index: 0 },
      { kind: 'key', name: 'name' },
    ]);
  });

  it('treats a non-numeric bracket as a property name', () => {
    expect(parsePath('a[b]')).toEqual([
      { kind: 'key', name: 'a' },
      { kind: 'key', name: 'b' },
    ]);
  });

  it('does not lose the tail of an unterminated bracket', () => {
    expect(parsePath('a[0')).toEqual([
      { kind: 'key', name: 'a' },
      { kind: 'key', name: '0' },
    ]);
  });
});

describe('isSafePath', () => {
  it('accepts ordinary keys', () => {
    expect(isSafePath('firstName')).toBe(true);
    expect(isSafePath('contact.email')).toBe(true);
    expect(isSafePath('items[0].name')).toBe(true);
  });

  it('refuses a __proto__ segment', () => {
    expect(isSafePath('__proto__')).toBe(false);
    expect(isSafePath('__proto__.polluted')).toBe(false);
    expect(isSafePath('a.__proto__')).toBe(false);
  });

  it('refuses constructor and prototype segments', () => {
    expect(isSafePath('constructor')).toBe(false);
    expect(isSafePath('a.prototype.b')).toBe(false);
  });
});

describe('getPath', () => {
  it('reads a flat value', () => {
    expect(getPath({ firstName: 'Ada' }, 'firstName')).toBe('Ada');
  });

  it('reads a nested value', () => {
    expect(getPath({ contact: { email: 'a@b.c' } }, 'contact.email')).toBe('a@b.c');
  });

  it('reads an indexed value', () => {
    expect(getPath({ items: [{ name: 'first' }] }, 'items[0].name')).toBe('first');
  });

  it('returns undefined when a segment is missing', () => {
    expect(getPath({ contact: {} }, 'contact.email')).toBeUndefined();
    expect(getPath({}, 'a.b.c')).toBeUndefined();
  });

  it('returns undefined for an unsafe path', () => {
    expect(getPath({ a: 1 }, '__proto__')).toBeUndefined();
  });
});

describe('setPath', () => {
  it('writes a flat value', () => {
    const target: Record<string, unknown> = {};
    expect(setPath(target, 'firstName', 'Ada')).toBe(true);
    expect(target).toEqual({ firstName: 'Ada' });
  });

  it('nests a dotted key', () => {
    const target: Record<string, unknown> = {};
    setPath(target, 'contact.email', 'a@b.c');
    expect(target).toEqual({ contact: { email: 'a@b.c' } });
  });

  it('nests deeply', () => {
    const target: Record<string, unknown> = {};
    setPath(target, 'a.b.c', 1);
    expect(target).toEqual({ a: { b: { c: 1 } } });
  });

  it('creates an array when the next segment is an index', () => {
    const target: Record<string, unknown> = {};
    setPath(target, 'items[0].name', 'first');
    expect(target).toEqual({ items: [{ name: 'first' }] });
  });

  it('fills earlier indices of an array', () => {
    const target: Record<string, unknown> = {};
    setPath(target, 'items[1]', 'second');
    expect(Array.isArray(target['items'])).toBe(true);
    expect((target['items'] as unknown[])[1]).toBe('second');
  });

  it('merges into an existing object rather than replacing it', () => {
    const target: Record<string, unknown> = { contact: { phone: '123' } };
    setPath(target, 'contact.email', 'a@b.c');
    expect(target).toEqual({ contact: { phone: '123', email: 'a@b.c' } });
  });

  it('refuses to write through a prototype-polluting path', () => {
    const target: Record<string, unknown> = {};
    expect(setPath(target, '__proto__.polluted', true)).toBe(false);
    expect(setPath(target, 'a.__proto__', true)).toBe(false);
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
  });

  it('round-trips with getPath', () => {
    const target: Record<string, unknown> = {};
    setPath(target, 'contact.email', 'a@b.c');
    expect(getPath(target, 'contact.email')).toBe('a@b.c');
  });
});

describe('flattenSubmission', () => {
  it('leaves a flat submission alone', () => {
    expect(flattenSubmission({ firstName: 'Ada', age: 36 })).toEqual({
      firstName: 'Ada',
      age: 36,
    });
  });

  it('flattens a nested object into dotted columns', () => {
    expect(flattenSubmission({ contact: { email: 'a@b.c' } })).toEqual({
      'contact.email': 'a@b.c',
    });
  });

  it('flattens deeply nested objects', () => {
    expect(flattenSubmission({ a: { b: { c: 1 } } })).toEqual({ 'a.b.c': 1 });
  });

  it('keeps an array as a single column', () => {
    expect(flattenSubmission({ tags: ['x', 'y'] })).toEqual({ tags: ['x', 'y'] });
  });

  it('keeps null as a column value', () => {
    expect(flattenSubmission({ a: null })).toEqual({ a: null });
  });
});
