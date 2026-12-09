/**
 * The template registry hook — the studio's state binding for templates.
 *
 * The mirror image of `useRegistry`: it loads from a store, exposes the
 * current registry, and exposes the mutating operations. Every mutation
 * persists through the store, so the studio and the store never
 * disagree.
 *
 * The one thing it does that the form hook does not is SEED. A studio
 * with no templates has nothing to pick, so the built-in templates are
 * seeded on first load - once, and never over a registry that already
 * has content. A person who deletes a template in the studio has
 * really deleted it; it does not come back on reload.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  addTemplate,
  createTemplate,
  createTemplateRegistry,
  duplicateTemplate,
  removeTemplate,
  seedTemplateRegistry,
  toFormTemplates,
  updateTemplate,
  type TemplateDefinition,
  type TemplateRegistry,
} from '../core/registry/templates.js';
import { createMemoryTemplateStore, type TemplateStore } from '../core/registry/template-store.js';
import { BUILT_IN_TEMPLATES } from '../core/theme/templates.js';
import type { FormTemplate } from '../core/theme/theme.js';

/** The options for the hook. */
export interface UseTemplateRegistryOptions {
  /** The store to persist through. */
  store?: TemplateStore;
  /** The registry's name, used when the store has no registry yet. */
  name?: string;
  /** Whether to seed the library's built-in templates on first load. */
  seed?: boolean;
}

/** The value of the hook. */
export interface UseTemplateRegistryValue {
  /** The current registry. */
  registry: TemplateRegistry;
  /** The templates in the registry. */
  templates: TemplateDefinition[];
  /**
   * The templates as the renderer takes them.
   *
   * The pickers and the preview consume this, so the renderer sees one
   * flat list of presentations however they are stored.
   */
  formTemplates: FormTemplate[];
  /** True while the registry is loading. */
  loading: boolean;
  /** The last error, if any. */
  error: string | undefined;
  /** Creates a template. */
  create: (input: {
    name: string;
    tokens: TemplateDefinition['tokens'];
    options: TemplateDefinition['options'];
    description?: string;
    builtIn?: boolean;
  }) => Promise<TemplateDefinition>;
  /** Updates a template. */
  update: (
    id: string,
    changes: Partial<Omit<TemplateDefinition, 'id' | 'createdAt'>>,
  ) => Promise<void>;
  /** Removes a template. */
  remove: (id: string) => Promise<void>;
  /** Duplicates a template, returning the copy. */
  duplicate: (id: string) => Promise<TemplateDefinition | undefined>;
  /** Replaces the whole registry. */
  replace: (registry: TemplateRegistry) => Promise<void>;
}

/**
 * Binds a template registry to a store.
 *
 * The load happens once. A store that changes identity mid-session is a
 * new store, and the studio should be remounted rather than silently
 * reload.
 */
export function useTemplateRegistry(
  options: UseTemplateRegistryOptions = {},
): UseTemplateRegistryValue {
  const { store, name = 'Templates', seed = true } = options;

  const resolvedStore = useMemo(() => store ?? createMemoryTemplateStore(), [store]);

  const [registry, setRegistry] = useState<TemplateRegistry>(() => createTemplateRegistry(name));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    resolvedStore
      .load()
      .then((loaded) => {
        if (cancelled) return;
        // Seed only a registry that has never been populated. A
        // registry with content is the user's, not ours - seeding it
        // would put back a template they deliberately deleted.
        const next =
          seed && loaded.templates.length === 0
            ? seedTemplateRegistry(loaded, BUILT_IN_TEMPLATES)
            : loaded;
        setRegistry(next);
        setError(undefined);
        if (seed && loaded.templates.length === 0) {
          void resolvedStore.save(next);
        }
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
  }, [resolvedStore, seed]);

  const persist = useCallback(
    async (next: TemplateRegistry): Promise<void> => {
      setRegistry(next);
      try {
        await resolvedStore.save(next);
        setError(undefined);
      } catch (cause: unknown) {
        setError(cause instanceof Error ? cause.message : String(cause));
      }
    },
    [resolvedStore],
  );

  const create = useCallback(
    async (input: {
      name: string;
      tokens: TemplateDefinition['tokens'];
      options: TemplateDefinition['options'];
      description?: string;
      builtIn?: boolean;
      overridesCatalogueTheme?: string;
    }): Promise<TemplateDefinition> => {
      const template = createTemplate(
        {
          name: input.name,
          tokens: input.tokens,
          options: input.options,
          description: input.description,
          builtIn: input.builtIn,
          ...(input.overridesCatalogueTheme
            ? { overridesCatalogueTheme: input.overridesCatalogueTheme }
            : {}),
        },
        registry.templates.map((existing) => existing.id),
      );
      await persist(addTemplate(registry, template));
      return template;
    },
    [registry, persist],
  );

  const update = useCallback(
    async (
      id: string,
      changes: Partial<Omit<TemplateDefinition, 'id' | 'createdAt'>>,
    ): Promise<void> => {
      await persist(updateTemplate(registry, id, changes));
    },
    [registry, persist],
  );

  const remove = useCallback(
    async (id: string): Promise<void> => {
      await persist(removeTemplate(registry, id));
    },
    [registry, persist],
  );

  const duplicate = useCallback(
    async (id: string): Promise<TemplateDefinition | undefined> => {
      const result = duplicateTemplate(registry, id);
      if (!result) return undefined;
      await persist(result.registry);
      return result.template;
    },
    [registry, persist],
  );

  const replace = useCallback(
    async (next: TemplateRegistry): Promise<void> => {
      await persist(next);
    },
    [persist],
  );

  const formTemplates = useMemo(() => toFormTemplates(registry), [registry]);

  return {
    registry,
    templates: registry.templates,
    formTemplates,
    loading,
    error,
    create,
    update,
    remove,
    duplicate,
    replace,
  };
}
