/**
 * The dev port must be ONE fact, not five.
 *
 * The port appears in `package.json` (four scripts), in `.dev-port`
 * (the one-line file the .bat files read), and in the workspace
 * registry at `E:\GitHub\.dev-ports.json` (the source of truth for
 * the whole workspace).
 *
 * The `.dev-port` file is a MIRROR. A mirror that can drift is a
 * mirror that will drift: someone changes the port in package.json,
 * the .bat keeps starting the old one, and the failure looks like
 * "the server started but nothing is on the port I asked for".
 *
 * So the mirror is pinned to the thing it mirrors, by a test.
 */

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();

interface PackageJson {
  scripts?: Record<string, string>;
}

function readPackageJson(): PackageJson {
  return JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as PackageJson;
}

/** The port a vite script is pinned to. */
function portOf(script: string): number | null {
  const m = /--port\s+(\d+)/.exec(script);
  return m ? Number(m[1]) : null;
}

/** The port `scripts/stop.cjs` is told to kill. */
function stopPortOf(script: string): number | null {
  const m = /stop\.cjs\s+(\d+)/.exec(script);
  return m ? Number(m[1]) : null;
}

describe('the dev port', () => {
  const pkg = readPackageJson();
  const scripts = pkg.scripts ?? {};

  it('has a .dev-port file for the .bat files to read', () => {
    expect(existsSync(join(ROOT, '.dev-port'))).toBe(true);
  });

  it('the .dev-port mirror holds exactly a port number', () => {
    const raw = readFileSync(join(ROOT, '.dev-port'), 'utf8').trim();
    expect(raw).toMatch(/^\d+$/);
  });

  it('every vite script in package.json uses the same port', () => {
    const viteScripts = ['dev', 'start', 'preview'].filter((k) => k in scripts);
    expect(viteScripts.length).toBeGreaterThan(0);

    const ports = viteScripts.map((k) => portOf(scripts[k]!));
    expect(ports.every((p) => p !== null)).toBe(true);

    // Every one of them agrees.
    const unique = new Set(ports);
    expect(unique.size).toBe(1);
  });

  it('the stop script kills the port the dev script serves', () => {
    expect('stop' in scripts).toBe(true);
    const dev = portOf(scripts.dev!);
    const stop = stopPortOf(scripts.stop!);
    expect(dev).not.toBeNull();
    expect(stop).toBe(dev);
  });

  it('the .dev-port mirror agrees with package.json', () => {
    // This is the guard. The mirror is a convenience for the .bat
    // files, which cannot parse JSON; package.json is what npm and
    // the README point at. If they disagree, the .bat starts a
    // server on a port nobody is expecting.
    const mirrored = Number(readFileSync(join(ROOT, '.dev-port'), 'utf8').trim());
    expect(mirrored).toBe(portOf(scripts.dev!));
  });

  it('the .bat files read the port from the mirror', () => {
    // A .bat that hardcodes the port would sidestep the mirror
    // entirely, and the mirror's drift would become invisible.
    const start = readFileSync(join(ROOT, 'start.bat'), 'utf8');
    const stop = readFileSync(join(ROOT, 'stop.bat'), 'utf8');

    for (const [name, source] of [
      ['start.bat', start],
      ['stop.bat', stop],
    ] as const) {
      expect(source, `${name} must read .dev-port`).toContain('.dev-port');
      // The hardcoded fallback is allowed - it is what the .bat uses
      // when the mirror is missing - but it must be the SAME port.
      const fallback = /DEFAULT_PORT=(\d+)/.exec(source);
      expect(fallback, `${name} must declare a DEFAULT_PORT`).not.toBeNull();
      expect(Number(fallback![1])).toBe(portOf(scripts.dev!));
    }
  });

  it('the .bat files exist where the workspace convention expects them', () => {
    expect(existsSync(join(ROOT, 'start.bat'))).toBe(true);
    expect(existsSync(join(ROOT, 'stop.bat'))).toBe(true);
  });
});
