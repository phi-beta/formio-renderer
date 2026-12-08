/**
 * The form store — the persistence seam.
 *
 * A store is anything that can load and save a registry. The interface is
 * deliberately tiny and async, because the real implementations are: a
 * browser's localStorage (sync underneath, async at the interface), a REST
 * API, a database.
 *
 * The interface exists so the STUDIO does not care where forms live. A
 * consumer can swap the store without touching the studio, and the studio
 * can be tested against an in-memory store with no I/O at all.
 */

import type { FormRegistry } from './registry.js';

/** A store that can persist a registry. */
export interface FormStore {
  /** A short name for the store, for diagnostics. */
  readonly name: string;
  /** Loads the registry. Resolves to an empty registry when there is none. */
  load(): Promise<FormRegistry>;
  /** Saves the registry. */
  save(registry: FormRegistry): Promise<void>;
}

/**
 * An in-memory store.
 *
 * Useful for tests, and for a studio that starts empty and never
 * persists. It keeps its own copy so a caller mutating the returned
 * registry cannot corrupt the store's state.
 */
export function createMemoryStore(initial?: FormRegistry): FormStore & { snapshot(): FormRegistry } {
  let current: FormRegistry | undefined = initial;
  return {
    name: 'memory',
    async load() {
      return current ? structuredClone(current) : { name: 'Forms', forms: [], updatedAt: new Date().toISOString() };
    },
    async save(registry) {
      current = structuredClone(registry);
    },
    snapshot() {
      return current ? structuredClone(current) : { name: 'Forms', forms: [], updatedAt: new Date().toISOString() };
    },
  };
}

/**
 * A store backed by `localStorage`.
 *
 * The browser storage area throws rather than returning `null` when it is
 * unavailable (private browsing, a quota, a disabled-cookies setting), so
 * every access is guarded. A store that silently loses a form is worse than
 * one that reports it could not save.
 */
export function createLocalStorageStore(key = 'formio-renderer.forms'): FormStore {
  const area = (): Storage | undefined => {
    try {
      return typeof localStorage === 'undefined' ? undefined : localStorage;
    } catch {
      return undefined;
    }
  };

  return {
    name: 'localStorage',
    async load() {
      const storage = area();
      if (!storage) {
        return { name: 'Forms', forms: [], updatedAt: new Date().toISOString() };
      }
      const raw = storage.getItem(key);
      if (!raw) {
        return { name: 'Forms', forms: [], updatedAt: new Date().toISOString() };
      }
      try {
        const parsed = JSON.parse(raw) as FormRegistry;
        if (typeof parsed !== 'object' || parsed === null || !Array.isArray(parsed.forms)) {
          throw new Error('the stored value is not a registry');
        }
        return parsed;
      } catch (error) {
        throw new Error(`The stored forms at "${key}" could not be read: ${(error as Error).message}`);
      }
    },
    async save(registry) {
      const storage = area();
      if (!storage) {
        throw new Error('Local storage is not available, so the forms could not be saved.');
      }
      storage.setItem(key, JSON.stringify(registry, null, 2));
    },
  };
}
