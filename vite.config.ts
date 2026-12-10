import { defineConfig } from 'vite';
import { resolve } from 'node:path';

import { standaloneRuntimePlugin } from './vite.standalone-runtime.js';

/**
 * The dev server's config.
 *
 * The dev server serves BOTH entry points from one port:
 *
 *   /            the renderer demo - what a form looks like to
 *                someone filling it in;
 *   /studio.html the studio - the management interface.
 *
 * Vite serves any HTML file in the project root, so both work
 * without any configuration here. What this config DOES add is the
 * stand-alone runtime plugin, because the studio's "download the
 * file" button needs the runtime's source and the dev server has to
 * be able to supply it - just as the build does.
 *
 * The build side is a different config: `vite.studio.config.ts` builds
 * the studio for the service to serve, and this one builds the demo.
 * The studio's build has its own output directory and its own entry
 * point, so the two builds do not overwrite each other.
 */
export default defineConfig({
  root: resolve(process.cwd()),
  plugins: [standaloneRuntimePlugin()],
});
