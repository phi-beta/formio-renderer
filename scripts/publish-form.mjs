/**
 * Publishes a form as a static HTML document.
 *
 * Usage:
 *   node scripts/publish-form.mjs <form.json> <out.html> [--template <file>] [--theme <id>]
 *
 * The output is a STATIC document: the form's fields are rendered on
 * the server, with the template's markup, and the result is written
 * to disk. It carries no runtime and fetches nothing, so it can be
 * served by anything - and it is immutable once written, which is
 * the W3C pattern.
 *
 * The difference from `export-standalone.mjs`: the standalone export
 * carries the runtime so the form validates live in the browser and
 * submits itself. The published document is static; a server-side
 * round trip renders the errors into it.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import {
  BUILT_IN_TEMPLATES,
  getTemplate,
  publishDocument,
} from '../dist/lib/core/index.js';

function arg(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : undefined;
}

const [formPath, outPath] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
if (!formPath || !outPath) {
  console.error('Usage: node scripts/publish-form.mjs <form.json> <out.html> [--template <file>] [--theme <id>]');
  process.exit(2);
}

const schema = JSON.parse(readFileSync(resolve(formPath), 'utf-8'));

const templateFile = arg('--template');
const template = templateFile ? readFileSync(resolve(templateFile), 'utf-8') : undefined;

const themeId = arg('--theme');
const theme = themeId
  ? getTemplate(themeId)?.tokens
  : BUILT_IN_TEMPLATES.find((t) => t.id === 'noetroniq-light')?.tokens;

const { html, valid } = publishDocument({
  schema,
  template,
  theme,
  title: typeof schema.title === 'string' ? schema.title : basename(formPath, '.json'),
});

writeFileSync(resolve(outPath), html, 'utf-8');

console.log(
  `published: ${(Buffer.byteLength(html) / 1024).toFixed(1)} KB -> ${resolve(outPath)}` +
    (valid ? '' : ' (validation errors are rendered in)'),
);
