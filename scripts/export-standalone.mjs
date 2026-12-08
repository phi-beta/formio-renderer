/**
 * Exports a form as a standalone HTML file.
 *
 * Usage:
 *   node scripts/export-standalone.mjs <form.json> <out.html> [--template <file>] [--out-dir <dir>]
 *
 * The output is ONE self-contained file: the schema, the template, the
 * runtime bundle and the styles are all inside it. Open it from a USB
 * stick on a machine with no network and it works.
 */

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');

const args = process.argv.slice(2);
if (args.length < 2) {
  console.error(
    'Usage: node scripts/export-standalone.mjs <form.json> <out.html> [--template <file>]',
  );
  process.exit(1);
}

const schemaPath = resolve(args[0]);
const outPath = resolve(args[1]);

const templateFlag = args.indexOf('--template');
const templatePath = templateFlag >= 0 ? resolve(args[templateFlag + 1]) : undefined;

const schema = JSON.parse(readFileSync(schemaPath, 'utf8'));

// The page template: an explicit one, else the one that suits the
// form's shape. A multi-page form gets the multi-page template.
let template;
if (templatePath) {
  template = readFileSync(templatePath, 'utf8');
} else {
  const built = await build({
    entryPoints: [resolve(root, 'src/core/template/page-templates.ts')],
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    write: false,
    logLevel: 'warning',
  });
  const module = await import(
    `data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString('base64')}`
  );
  const isWizard = schema.display === 'wizard';
  template = module.resolvePageTemplateForForm(undefined, isWizard);
}

// The runtime bundle.
const runtimeBuild = await build({
  entryPoints: [resolve(root, 'src/core/export/standalone-entry.ts')],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['es2020'],
  minify: true,
  write: false,
  logLevel: 'warning',
});
const runtime = runtimeBuild.outputFiles[0].text;

// The document builder.
const docBuild = await build({
  entryPoints: [resolve(root, 'src/core/export/standalone.ts')],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  write: false,
  logLevel: 'warning',
});
const docModule = await import(
  `data:text/javascript;base64,${Buffer.from(docBuild.outputFiles[0].text).toString('base64')}`
);

const html = docModule.buildStandaloneDocument({
  title: schema.title ?? basename(schemaPath, '.form.json'),
  runtime,
  schema,
  template,
  submission: schema.submission ?? { kind: 'file' },
});

mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, html, 'utf8');

console.log(
  `standalone export: ${(html.length / 1024).toFixed(1)} KB -> ${outPath}`,
);
