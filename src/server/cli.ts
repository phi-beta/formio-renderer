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
  // The FLAG wins over the ENVIRONMENT.
  //
  // A flag is a deliberate thing someone typed; an environment
  // variable is a default. So the flag is read first and the
  // environment only fills in what the flag left out.
  const port = Number(arg('port') ?? process.env['FORMIO_PORT'] ?? 8080);
  const host = arg('host') ?? process.env['FORMIO_HOST'] ?? '127.0.0.1';
  const publishedDirectory = resolve(
    arg('published') ?? process.env['FORMIO_PUBLISHED_DIR'] ?? join(process.cwd(), 'published'),
  );
  const studioDirectory = arg('studio') ?? process.env['FORMIO_STUDIO_DIR'];
  const dataDirectory = resolve(
    arg('data') ?? process.env['FORMIO_DATA_DIR'] ?? join(process.cwd(), '.formio-data'),
  );
  const namespace = arg('namespace') ?? process.env['FORMIO_NAMESPACE'] ?? DEFAULT_NAMESPACE;
  const adminToken = arg('admin-token') ?? process.env['FORMIO_ADMIN_TOKEN'];
  const rateLimit = arg('rate-limit') ?? process.env['FORMIO_RATE_LIMIT'];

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
    adminToken,
    rateLimit: rateLimit === undefined ? undefined : Number(rateLimit),
  });

  const forms = publishedForms(publishedDirectory);
  console.log(`formio-renderer service on http://${host}:${service.port}`);

  // Say what the service IS and IS NOT, out loud.
  //
  // The plan asked for this explicitly: an anonymous POST endpoint is
  // a spam target, and a service on the internet should be told what
  // it is not. A person reading the startup output is exactly the
  // person who needs to know before they expose it.
  if (!adminToken) {
    console.log('');
    console.log('  NO SERVICE TOKEN.');
    if (host === '127.0.0.1' || host === 'localhost') {
      console.log('  The service is bound to localhost, so nothing outside this');
      console.log('  machine can reach it. That is safe as it stands.');
    } else {
      console.log(`  It is bound to ${host}, so it IS reachable from the network,`);
      console.log('  and anyone who finds it can:');
      console.log('    - read every submission');
      console.log('    - publish a file into the published directory');
      console.log('  Stop it and restart with --admin-token=<a secret> before');
      console.log('  exposing it.');
    }
    console.log('  A published form and its submit endpoint stay open either way -');
    console.log('  that is the point of a published form.');
  }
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
