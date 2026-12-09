/**
 * The bundle's contract.
 *
 * The bundle is two files - a Dockerfile and a compose file - and
 * they are code. A change to either can break the deployment in a way
 * no unit test sees, so the things that must be true of them are
 * checked here.
 *
 * What is checked:
 *
 *   - the compose file mounts VOLUMES for the published forms and the
 *     submissions, so `docker compose down` does not take the data
 *     with it. This is the difference between a bundle and a demo.
 *   - the container runs as a user that is not root.
 *   - the service's data directories are set, so the service writes
 *     to the volumes rather than to the image.
 *   - the studio's assets are COPIED into the image, so the studio
 *     is not a blank page. The studio's shell references hashed asset
 *     names, so an image with the shell but not the assets produces a
 *     studio that loads and shows nothing.
 *   - the service is bound to LOCALHOST by default. The compose file
 *     is the first thing anyone runs, and the service is not safe to
 *     expose without a token.
 */

import { describe, expect, it } from 'vitest';

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();

const compose = readFileSync(join(ROOT, 'docker-compose.yml'), 'utf8');
const dockerfile = readFileSync(join(ROOT, 'Dockerfile'), 'utf8');

describe('the compose bundle', () => {
  it('has a service', () => {
    expect(compose).toMatch(/^services:/m);
  });

  it('keeps the published forms on a volume', () => {
    // A volume, not a bind mount into the source tree and not nothing
    // at all - nothing at all means the forms die with the container.
    expect(compose).toMatch(/published:\/app\/published/);
    expect(compose).toMatch(/^volumes:/m);
    expect(compose).toMatch(/^\s+published:$/m);
  });

  it('keeps the submissions on a volume', () => {
    expect(compose).toMatch(/submissions:\/app\/data/);
    expect(compose).toMatch(/^\s+submissions:$/m);
  });

  it('tells the service where its directories are', () => {
    expect(compose).toMatch(/FORMIO_PUBLISHED_DIR:\s*\/app\/published/);
    expect(compose).toMatch(/FORMIO_DATA_DIR:\s*\/app\/data/);
    expect(compose).toMatch(/FORMIO_STUDIO_DIR:/);
  });

  it('binds to localhost by default', () => {
    // The compose file is what someone runs first. The service is
    // not safe to expose without a token, so the default binding must
    // be the safe one.
    expect(compose).toMatch(/127\.0\.0\.1:\$\{FORMIO_PORT:-8080\}:8080/);
  });

  it('offers the service token and the rate limit as settings', () => {
    expect(compose).toMatch(/FORMIO_ADMIN_TOKEN:/);
    expect(compose).toMatch(/FORMIO_RATE_LIMIT:/);
  });

  it('restarts the container if it dies', () => {
    expect(compose).toMatch(/restart:\s*unless-stopped/);
  });
});

describe('the image', () => {
  it('runs as a user that is not root', () => {
    expect(dockerfile).toMatch(/^USER\s+formio$/m);
    expect(dockerfile).toMatch(/useradd/);
  });

  it('copies the studio\'s assets into the image', () => {
    // The shell and the assets are separate things. The shell names
    // the assets by a HASH, so a shell without the assets is a blank
    // studio, and an assets directory without the shell is nothing.
    expect(dockerfile).toMatch(/COPY --from=build \/build\/dist\/studio \.\/dist\/studio/);
  });

  it('copies the compiled service into the image', () => {
    expect(dockerfile).toMatch(/COPY --from=build \/build\/dist\/lib \.\/dist\/lib/);
  });

  it('installs only the runtime dependencies in the runtime stage', () => {
    expect(dockerfile).toMatch(/npm ci --omit=dev/);
  });

  it('builds the studio in the build stage', () => {
    expect(dockerfile).toMatch(/vite build --config vite\.studio\.config\.ts/);
  });

  it('has a health check', () => {
    expect(dockerfile).toMatch(/^HEALTHCHECK/m);
  });

  it('exposes the port the service listens on', () => {
    expect(dockerfile).toMatch(/^EXPOSE 8080$/m);
  });
});

describe('the runtime image carries only what ships', () => {
  /**
   * The Dockerfile's CODE, with its comments removed.
   *
   * The Dockerfile explains WHY `npm ci` is wrong, and that
   * explanation contains the literal text `npm ci` - so a text search
   * cannot tell the comment from the command. The comments are
   * stripped first.
   */
  const code = (text: string): string =>
    text
      .split('\n')
      .filter((line) => !line.trim().startsWith('#'))
      .join('\n');

  const runtime = code(
    dockerfile.slice(dockerfile.indexOf('FROM node:22-bookworm-slim AS runtime')),
  );

  it('does not install the lock file in the runtime stage', () => {
    // `npm ci` installs the tree the LOCK records, and `--omit=dev`
    // only prunes when the tree is rebuilt. npm 10 installs all 326
    // locked packages - the whole vitest/jsdom/vite toolchain - even
    // with the flag. So the runtime stage must NOT use the lock.
    expect(runtime).not.toMatch(/npm ci/);
    expect(runtime).not.toMatch(/package-lock\.json/);
  });

  it('removes the devDependencies before installing', () => {
    // A `npm install --omit=dev` WITH the lock file still installs the
    // dev tree, because the lock is what npm resolves against. The
    // devDependencies have to be GONE from the manifest.
    expect(runtime).toMatch(/delete p\.devDependencies/);
    expect(runtime).toMatch(/npm install --omit=dev/);
  });

  it('still uses the lock in the BUILD stage', () => {
    // The compiled output is built against exactly the pinned
    // versions, so the build stage keeps the lock.
    const build = code(
      dockerfile.slice(
        dockerfile.indexOf('FROM node:22-bookworm-slim AS build'),
        dockerfile.indexOf('FROM node:22-bookworm-slim AS runtime'),
      ),
    );
    expect(build).toMatch(/npm ci/);
    expect(build).toMatch(/COPY package\.json package-lock\.json/);
  });

  it('declares only a production dependency in package.json', () => {
    // The whole production surface. If this grows, the image grows
    // with it, and the growth is deliberate rather than accidental.
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>;
    };
    expect(Object.keys(pkg.dependencies ?? {})).toEqual(['json-logic-js']);
  });
});
