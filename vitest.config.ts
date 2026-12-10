import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

import { standaloneRuntimePlugin } from './vite.standalone-runtime.js';

export default defineConfig({
  plugins: [
    react(),
    // The studio's stand-alone export imports the runtime as a
    // virtual module. The tests import the studio's modules, so the
    // plugin has to be here too - otherwise the module cannot be
    // resolved and every test file that touches it fails to load.
    standaloneRuntimePlugin(),
  ],
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'],
    setupFiles: ['tests/setup.ts'],
  },
});
