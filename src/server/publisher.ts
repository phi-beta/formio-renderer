/**
 * Writing a published form to disk.
 *
 * A published form is a STATIC DOCUMENT. It is written to a
 * directory, one directory per form, named by its slug, with the
 * document at `index.html` inside it. That is the whole shape of a
 * published form - it can be served by anything, and it never changes
 * once written.
 *
 * The writer refuses a slug that is not a plain path segment, so a
 * slug cannot reach outside the published directory. The service
 * checks that too; checking it in both places means neither alone is
 * load-bearing.
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

/** A publisher that writes a published form to disk. */
export interface Publisher {
  /** Writes a form and returns the path it was written to. */
  publish(input: { slug: string; html: string }): Promise<string>;
}

/** The slugs a publisher will accept. */
const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]*$/;

/**
 * Creates a publisher that writes into a directory.
 */
export function createFilePublisher(directory: string): Publisher {
  const root = resolve(directory);

  return {
    async publish({ slug, html }) {
      if (!SLUG_PATTERN.test(slug)) {
        throw new Error(
          `A slug is lower-case letters, digits and dashes; "${slug}" is not one.`,
        );
      }

      const formDirectory = resolve(root, slug);
      if (!formDirectory.startsWith(root)) {
        throw new Error(`The slug "${slug}" would land outside the published directory.`);
      }

      await mkdir(formDirectory, { recursive: true });
      const path = join(formDirectory, 'index.html');
      await writeFile(path, html, 'utf8');
      return path;
    },
  };
}

/**
 * A publisher that keeps the forms in memory.
 *
 * For a test, and for a service being tried out before a file is
 * wanted.
 */
export function createMemoryPublisher(): Publisher & { documents: Map<string, string> } {
  const documents = new Map<string, string>();
  return {
    documents,
    async publish({ slug, html }) {
      if (!SLUG_PATTERN.test(slug)) {
        throw new Error(`A slug is lower-case letters, digits and dashes; "${slug}" is not one.`);
      }
      documents.set(slug, html);
      return `/memory/${slug}/index.html`;
    },
  };
}
