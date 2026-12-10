/**
 * The registry hook — the studio's state binding.
 *
 * This is the React binding for the registry model: it loads from a store,
 * exposes the current registry, and exposes the mutating operations. Every
 * mutation persists through the store, so the studio and the store never
 * disagree.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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

  /*
   * The CURRENT registry, readable from a closure.
   *
   * The mutators used to close over `registry` directly. That is a
   * stale read waiting to happen: two mutations in the same tick both
   * start from the same registry, so the second overwrites the
   * first's write. A create followed immediately by an update was the
   * shape that lost the create.
   *
   * The ref is written on every render and read by the mutators, so
   * they always start from the latest state. The state variable is
   * still what React renders - the ref is only how the mutators read
   * it.
   */
  const registryRef = useRef(registry);
  registryRef.current = registry;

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

  /*
   * The persistence seam.
   *
   * The write happens first, then the state. A write that FAILED
   * rejects, so the caller can tell "saved" from "not saved".
   *
   * It used to swallow the failure into `error` state and resolve
   * anyway. That made a failed save indistinguishable from a
   * successful one at the call site - and the studio's save outcome
   * is exactly the thing that must not lie. The error is STILL
   * recorded in `error` state, so the studio's own error banner keeps
   * reporting it; the rejection is what carries the news to the
   * code that asked for the write.
   *
   * The ref is advanced HERE, at the moment of the write, rather than
   * only on the next render. React has not necessarily re-rendered
   * when this resolves - and a mutator that then reads the ref would
   * see the registry as it was BEFORE the write it just made.
   */
  const persist = useCallback(
    async (next: FormRegistry): Promise<void> => {
      registryRef.current = next;
      setRegistry(next);
      try {
        await resolvedStore.save(next);
        setError(undefined);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : String(cause));
        throw cause;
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
      const current = registryRef.current;
      const form = createForm(
        {
          name: input.name,
          schema: input.schema,
          description: input.description,
          templateId: input.templateId,
          tags: input.tags,
        },
        current.forms.map((existing) => existing.id),
      );
      await persist(addForm(current, form));
      return form;
    },
    [persist],
  );

  const update = useCallback(
    async (id: string, changes: Partial<Omit<FormDefinition, 'id' | 'createdAt'>>): Promise<void> => {
      await persist(updateForm(registryRef.current, id, changes));
    },
    [persist],
  );

  const remove = useCallback(
    async (id: string): Promise<void> => {
      await persist(removeForm(registryRef.current, id));
    },
    [persist],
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
