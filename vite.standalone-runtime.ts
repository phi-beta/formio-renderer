import type { Plugin } from 'vite';
import { resolve } from 'node:path';
import { build } from 'esbuild';

/**
 * The STAND-ALONE RUNTIME, as a virtual module.
 *
 * A stand-alone form is ONE file: the schema, the template, the
 * styles and the runtime that makes the form work are all inside it.
 * The studio can produce that file, so it needs the runtime - but the
 * runtime is not part of the studio's own JavaScript. It is a
 * SEPARATE bundle that gets INLINED into the exported document.
 *
 * It is built with esbuild rather than by Vite's own pipeline because
 * it must be an IIFE that assigns to a global: the exported document
 * loads it with a plain `<script>` tag and no module loader.
 *
 * A virtual module rather than a build asset, because the DEV server
 * has to be able to serve it too. An emitted asset is only produced
 * by a build, so the studio's "download the file" button would fail
 * in development and nowhere else. A virtual module is resolved by
 * the plugin wherever it is used, so dev and build behave the same.
 *
 * It lives in its own module because BOTH the dev config and the
 * studio's build config need it, and the dev server runs the default
 * config - the studio's build config is only used for the build.
 */
export function standaloneRuntimePlugin(): Plugin {
  const VIRTUAL_ID = 'virtual:formio-standalone-runtime';
  const RESOLVED_ID = `\0${VIRTUAL_ID}`;

  const bundle = async (): Promise<string> => {
    const bundled = await build({
      entryPoints: [resolve(process.cwd(), 'src/core/export/standalone-entry.ts')],
      bundle: true,
      format: 'iife',
      platform: 'browser',
      target: ['es2020'],
      minify: true,
      write: false,
      logLevel: 'warning',
    });
    return bundled.outputFiles[0]?.text ?? '';
  };

  return {
    name: 'formio-standalone-runtime',
    resolveId(id) {
      if (id === VIRTUAL_ID) return RESOLVED_ID;
      return undefined;
    },
    async load(id) {
      if (id !== RESOLVED_ID) return undefined;
      const source = await bundle();
      // The module's value is the runtime's SOURCE, as a string.
      // The studio inlines it into the document it builds.
      return `export default ${JSON.stringify(source)};\n`;
    },
  };
}
