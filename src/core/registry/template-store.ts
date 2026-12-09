/**
 * The template store — the persistence seam for managed templates.
 *
 * It mirrors the form store exactly: a store is anything that can load
 * and save a registry, the interface is deliberately tiny and async,
 * and the studio does not care where templates live. A consumer can
 * keep templates in the same place as forms, or somewhere else
 * entirely.
 *
 * The shape is the same for a reason: the studio manages TWO kinds of
 * record, and having one persistence concept for both is simpler than
 * having two that differ in ways nobody can remember.
 */

import type { TemplateRegistry } from './templates.js';

/** A store that can persist a template registry. */
export interface TemplateStore {
  /** A short name for the store, for diagnostics. */
  readonly name: string;
  /** Loads the registry. Resolves to an empty registry when there is none. */
  load(): Promise<TemplateRegistry>;
  /** Saves the registry. */
  save(registry: TemplateRegistry): Promise<void>;
}

/**
 * An in-memory template store.
 *
 * Useful for tests, and for a studio that starts empty and never
 * persists. It keeps its own copy so a caller mutating the returned
 * registry cannot corrupt the store's state.
 */
export function createMemoryTemplateStore(initial?: TemplateRegistry): TemplateStore & { snapshot(): TemplateRegistry } {
  let current: TemplateRegistry | undefined = initial;
  return {
    name: 'memory',
    async load() {
      return current
        ? structuredClone(current)
        : { name: 'Templates', templates: [], updatedAt: new Date().toISOString() };
    },
    async save(registry) {
      current = structuredClone(registry);
    },
    snapshot() {
      return current
        ? structuredClone(current)
        : { name: 'Templates', templates: [], updatedAt: new Date().toISOString() };
    },
  };
}

/**
 * A template store backed by `localStorage`.
 *
 * The browser storage area throws rather than returning `null` when it
 * is unavailable (private browsing, a quota, a disabled-cookies
 * setting), so every access is guarded. A store that silently loses a
 * template is worse than one that reports it could not save.
 *
 * The key is SEPARATE from the form store's, so a consumer can keep
 * forms and templates in different places if they want to.
 */
export function createLocalStorageTemplateStore(key = 'formio-renderer.templates'): TemplateStore {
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
        return { name: 'Templates', templates: [], updatedAt: new Date().toISOString() };
      }
      const raw = storage.getItem(key);
      if (!raw) {
        return { name: 'Templates', templates: [], updatedAt: new Date().toISOString() };
      }
      try {
        const parsed = JSON.parse(raw) as TemplateRegistry;
        if (typeof parsed !== 'object' || parsed === null || !Array.isArray(parsed.templates)) {
          throw new Error('the stored value is not a template registry');
        }
        return parsed;
      } catch (error) {
        throw new Error(
          `The stored templates at "${key}" could not be read: ${(error as Error).message}`,
        );
      }
    },
    async save(registry) {
      const storage = area();
      if (!storage) {
        throw new Error('Local storage is not available, so the templates could not be saved.');
      }
      storage.setItem(key, JSON.stringify(registry, null, 2));
    },
  };
}
