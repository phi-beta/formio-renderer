/**
 * Builds the standalone runtime bundle.
 *
 * The bundle is a single IIFE that assigns the runtime to a global.
 * It has no imports, no CDN references and no network dependency, so
 * the exported document is genuinely self-contained.
 *
 * Usage:
 *   node scripts/build-standalone-runtime.mjs <outfile>
 */

import { build } from 'esbuild';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync } from 'node:fs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');

const outfile = process.argv[2];
if (!outfile) {
  console.error('Usage: node scripts/build-standalone-runtime.mjs <outfile>');
  process.exit(1);
}

const result = await build({
  entryPoints: [resolve(root, 'src/core/export/standalone-entry.ts')],
  bundle: true,
  format: 'iife',
  globalName: '__formioBundle',
  platform: 'browser',
  target: ['es2020'],
  minify: true,
  write: false,
  logLevel: 'warning',
  // The bundle must not reference Node builtins. This asserts it.
  external: [],
});

const code = result.outputFiles[0].text;

// A bundle that mentions `require(` or a Node builtin would break in a
// browser. Check it here rather than discovering it in an exported file.
const nodeOnly = ['node:', "require('fs')", 'require("fs')', '__dirname'];
const offenders = nodeOnly.filter((needle) => code.includes(needle));
if (offenders.length > 0) {
  console.error(`The bundle references Node-only APIs: ${offenders.join(', ')}`);
  process.exit(1);
}

mkdirSync(dirname(resolve(outfile)), { recursive: true });
const { writeFileSync } = await import('node:fs');
writeFileSync(resolve(outfile), code, 'utf8');

console.log(
  `standalone runtime: ${(code.length / 1024).toFixed(1)} KB -> ${outfile}`,
);
