import { defineConfig } from 'vite';
import { resolve } from 'node:path';

import { standaloneRuntimePlugin } from './vite.standalone-runtime.js';

/**
 * The studio's build.
 *
 * The studio is served by the SERVICE, so it needs to be BUILT - the
 * service serves files, it does not run a bundler.
 *
 * The studio has its own config because it is a different entry point
 * from the renderer demo. `index.html` is the renderer demo and
 * `studio.html` is the studio; the service serves the studio's build,
 * so the build's output is `dist/studio`.
 *
 * The published forms are NOT built here. A published form is a
 * static document produced by `publishDocument`, and it is written to
 * the published directory as plain HTML - no bundler touches it, which
 * is the point: it is a document, not an application.
 */
export default defineConfig({
  root: resolve(process.cwd()),
  base: './',
  plugins: [standaloneRuntimePlugin()],
  build: {
    outDir: 'dist/studio',
    emptyOutDir: true,
    // Only the studio. The renderer demo has its own build.
    rollupOptions: {
      input: {
        studio: resolve(process.cwd(), 'studio.html'),
      },
    },
  },
});
