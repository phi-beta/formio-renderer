/**
 * The registry hook — the studio's state binding.
 *
 * This is the React binding for the registry model: it loads from a store,
 * exposes the current registry, and exposes the mutating operations. Every
 * mutation persists through the store, so the studio and the store never
 * disagree.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  addForm,
  createForm,
  createRegistry,
  removeForm,
  updateForm,
  type FormDefinition,
  type FormRegistry,
} from '../core/registry/registry.js';
import { createMemoryStore, type FormStore } from '../core/registry/store.js';

/** The options for the hook. */
export interface UseRegistryOptions {
  /** The store to persist through. */
  store?: FormStore;
  /** The registry's name, used when the store has no registry yet. */
  name?: string;
}

/** The value of the hook. */
export interface UseRegistryValue {
  /** The current registry. */
  registry: FormRegistry;
  /** The forms in the registry. */
  forms: FormDefinition[];
  /** True while the registry is loading. */
  loading: boolean;
  /** The last error, if any. */
  error: string | undefined;
  /** Creates a form. */
  create: (input: {
    name: string;
    schema: unknown;
    description?: string;
    templateId?: string;
    tags?: string[];
  }) => Promise<FormDefinition>;
  /** Updates a form. */
  update: (
    id: string,
    changes: Partial<Omit<FormDefinition, 'id' | 'createdAt'>>,
  ) => Promise<void>;
  /** Removes a form. */
  remove: (id: string) => Promise<void>;
  /** Replaces the whole registry. */
  replace: (registry: FormRegistry) => Promise<void>;
}

/**
 * Binds a registry to a store.
 *
 * The load happens once. A store that changes identity mid-session is a new
 * store, and the studio should be remounted rather than silently reload.
 */
export function useRegistry(options: UseRegistryOptions = {}): UseRegistryValue {
  const { store, name = 'Forms' } = options;

  const resolvedStore = useMemo(() => store ?? createMemoryStore(), [store]);

  const [registry, setRegistry] = useState<FormRegistry>(() => createRegistry(name));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    resolvedStore
      .load()
      .then((loaded) => {
        if (cancelled) return;
        setRegistry(loaded);
        setError(undefined);
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setError(cause instanceof Error ? cause.message : String(cause));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [resolvedStore]);

  const persist = useCallback(
    async (next: FormRegistry): Promise<void> => {
      setRegistry(next);
      try {
        await resolvedStore.save(next);
        setError(undefined);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : String(cause));
      }
    },
    [resolvedStore],
  );

  const create = useCallback(
    async (input: {
      name: string;
      schema: unknown;
      description?: string;
      templateId?: string;
      tags?: string[];
    }): Promise<FormDefinition> => {
      const form = createForm(
        {
          name: input.name,
          schema: input.schema,
          description: input.description,
          templateId: input.templateId,
          tags: input.tags,
        },
        registry.forms.map((existing) => existing.id),
      );
      await persist(addForm(registry, form));
      return form;
    },
    [registry, persist],
  );

  const update = useCallback(
    async (id: string, changes: Partial<Omit<FormDefinition, 'id' | 'createdAt'>>): Promise<void> => {
      await persist(updateForm(registry, id, changes));
    },
    [registry, persist],
  );

  const remove = useCallback(
    async (id: string): Promise<void> => {
      await persist(removeForm(registry, id));
    },
    [registry, persist],
  );

  const replace = useCallback(
    async (next: FormRegistry): Promise<void> => {
      await persist(next);
    },
    [persist],
  );

  return {
    registry,
    forms: registry.forms,
    loading,
    error,
    create,
    update,
    remove,
    replace,
  };
}
