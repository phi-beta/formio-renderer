/**
 * Running the service.
 *
 * `node dist/lib/server/cli.js --port 8080`
 *
 * The service serves the studio, the published forms, and the
 * submission endpoint. The published forms live in a directory, one
 * per form, each named by a slug.
 */

import { existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { createSubmissionStore, DEFAULT_NAMESPACE } from './submission-store.js';
import { createFilePublisher } from './publisher.js';
import { startService } from './service.js';

/** Reads a command-line argument. */
function arg(name: string): string | undefined {
  const prefix = `--${name}=`;
  for (const raw of process.argv.slice(2)) {
    if (raw.startsWith(prefix)) return raw.slice(prefix.length);
    if (raw === `--${name}`) {
      const next = process.argv[process.argv.indexOf(raw) + 1];
      if (next && !next.startsWith('--')) return next;
    }
  }
  return undefined;
}

/** The published forms in a directory, by slug. */
export function publishedForms(directory: string): string[] {
  if (!existsSync(directory)) return [];
  const out: string[] = [];
  for (const name of readdirSync(directory)) {
    const path = join(directory, name);
    if (!statSync(path).isDirectory()) continue;
    if (existsSync(join(path, 'index.html'))) out.push(name);
  }
  return out.sort();
}

/** Runs the service. */
async function main(): Promise<void> {
  const port = Number(arg('port') ?? 8080);
  const host = arg('host') ?? '127.0.0.1';
  const publishedDirectory = resolve(arg('published') ?? join(process.cwd(), 'published'));
  const studioDirectory = arg('studio');
  const dataDirectory = resolve(arg('data') ?? join(process.cwd(), '.formio-data'));
  const namespace = arg('namespace') ?? DEFAULT_NAMESPACE;

  if (!existsSync(publishedDirectory)) {
    mkdirSync(publishedDirectory, { recursive: true });
  }
  mkdirSync(dataDirectory, { recursive: true });

  const store = createSubmissionStore({
    path: join(dataDirectory, `${namespace}.submissions.jsonl`),
    namespace,
  });

  const publisher = createFilePublisher(publishedDirectory);

  const service = await startService({
    port,
    host,
    publishedDirectory,
    studioDirectory: studioDirectory ? resolve(studioDirectory) : undefined,
    store,
    namespace,
    publish: (input) => publisher.publish(input),
  });

  const forms = publishedForms(publishedDirectory);
  console.log(`formio-renderer service on http://${host}:${service.port}`);
  console.log(`  submissions -> ${join(dataDirectory, `${namespace}.submissions.jsonl`)}`);
  console.log(`  published   -> ${publishedDirectory}`);
  if (forms.length > 0) {
    for (const form of forms) {
      console.log(`    /f/${form}/`);
    }
  } else {
    console.log('    (no published forms yet)');
  }
  if (studioDirectory) {
    console.log(`  studio      -> http://${host}:${service.port}/`);
  }

  const shutdown = (): void => {
    void service.close().then(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

// Only run when invoked directly, so the module can be imported.
if (process.argv[1] && process.argv[1].endsWith('cli.js')) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
