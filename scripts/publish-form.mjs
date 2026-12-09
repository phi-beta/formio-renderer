/**
 * Publishes a form as a static HTML document.
 *
 * Usage:
 *   node scripts/publish-form.mjs <form.json> <out.html> [--template <file>] [--theme <id>]
 *                                 [--action <url>] [--method <post|get>]
 *
 * The output is a STATIC document: the form's fields are rendered on
 * the server, with the template's markup, and the result is written
 * to disk. It carries no runtime and fetches nothing, so it can be
 * served by anything - and it is immutable once written, which is
 * the W3C pattern.
 *
 * With `--action`, the document is wrapped in a `<form>` element that
 * POSTs to that URL. The browser's own validation runs and the browser
 * sends the fields - no JavaScript involved. Without it, the document
 * is a view: the fields are there and there is nowhere to send them.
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
import {
  catalogueThemeForId,
  catalogueThemeToTemplate,
} from '../dist/lib/catalogue/catalogue-templates.js';
import { NEUTRAL } from '../dist/lib/core/theme/templates.js';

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

/*
 * The theme.
 *
 * `--theme` names a built-in template OR a catalogue theme
 * (`catalogue:nq:arctic:light`). The catalogue themes are the
 * workspace's own, so they are the same themes the studio's picker
 * offers - a document published from the command line looks the same
 * as one published from the studio.
 */
const themeId = arg('--theme');
const catalogueTheme = themeId ? catalogueThemeForId(themeId) : undefined;
const theme = catalogueTheme
  ? catalogueThemeToTemplate(catalogueTheme, NEUTRAL).tokens
  : themeId
    ? getTemplate(themeId)?.tokens
    : BUILT_IN_TEMPLATES.find((t) => t.id === 'noetroniq-light')?.tokens;

if (themeId && !theme) {
  console.error(
    `unknown theme "${themeId}" - use a built-in template id, or a catalogue id like catalogue:nq:arctic:light`,
  );
  process.exit(2);
}

const action = arg('--action');
const method = arg('--method');
if (method && method !== 'post' && method !== 'get') {
  console.error(`--method must be "post" or "get", got "${method}"`);
  process.exit(2);
}

// The submitted data, for a SERVER-SIDE ROUND TRIP.
//
// A server that has received a POST re-renders the form with what it
// got, and the validation errors are rendered into the document. The
// data is given as JSON on the command line or in a file.
//
// Without it, the document is served for the FIRST time, and it shows
// no errors at all: a form that opens with "First Name is required"
// before anyone has typed anything reads as broken rather than ready.
const dataArg = arg('--data');
const dataFile = arg('--data-file');
let data = {};
if (dataFile) {
  data = JSON.parse(readFileSync(resolve(dataFile), 'utf-8'));
} else if (dataArg) {
  data = JSON.parse(dataArg);
}

const { html, valid } = publishDocument({
  schema,
  template,
  theme,
  action,
  method: method === 'get' ? 'get' : method === 'post' ? 'post' : undefined,
  submitLabel: arg('--submit-label'),
  data,
  title: typeof schema.title === 'string' ? schema.title : basename(formPath, '.json'),
});

writeFileSync(resolve(outPath), html, 'utf-8');

console.log(
  `published: ${(Buffer.byteLength(html) / 1024).toFixed(1)} KB -> ${resolve(outPath)}` +
    (valid ? '' : ' (validation errors are rendered in)'),
);
