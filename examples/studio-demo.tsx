/**
 * The studio demo application.
 *
 * A second entry point, beside the renderer demo. The renderer demo
 * (`demo.tsx`) shows what a form looks like to a person filling it in;
 * this one shows the management interface - the studio.
 *
 * They are deliberately SEPARATE pages. The studio is authoring chrome
 * and it carries management controls; a published form carries neither.
 * Putting them behind one URL with a toggle would blur exactly the
 * separation the studio exists to keep.
 */

import { StrictMode, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { FormStudio } from '../src/studio/index.js';
import { createLocalStorageStore } from '../src/core/registry/store.js';
import { createLocalStorageTemplateStore } from '../src/core/registry/template-store.js';
import { createSeededStore } from './studio-seed.js';
import '../src/studio/studio.css';

/**
 * The store the studio persists into.
 *
 * localStorage, so a form authored here survives a reload. The store
 * SEAM is the point: swapping this for a REST-backed store is a
 * one-line change, and the studio does not know or care.
 *
 * The seeding is what puts the library's sample forms in the list. The
 * studio starts empty, which is right for a management interface and
 * useless for a demo - so the first run seeds the four example
 * schemas, once, and never over a registry that already has content.
 */
const store = createSeededStore(createLocalStorageStore());

/**
 * The store the templates persist into.
 *
 * Separate from the forms' store, so a consumer can keep them in
 * different places. It holds the library's built-in templates after the
 * first run, and anything the template manager adds after that.
 */
const templateStore = createLocalStorageTemplateStore();

/**
 * Where the SERVICE is.
 *
 * The studio publishes forms; the service serves them. In development
 * the service runs on 8080 (see `npm run serve`), and the studio is
 * on 5196. When the studio is served BY the service, this is the
 * service's own origin.
 */
const SERVICE_URL =
  (globalThis as { __FORMIO_SERVICE_URL__?: string }).__FORMIO_SERVICE_URL__ ??
  (window.location.port === '5196' ? 'http://127.0.0.1:8080' : undefined);

function StudioDemo(): ReactElement {
  return (
    <FormStudio
      store={store}
      templateStore={templateStore}
      registryName="Forms"
      serviceUrl={SERVICE_URL}
    />
  );
}

const container = document.getElementById('root');
if (!container) throw new Error('Root container not found');
createRoot(container).render(
  <StrictMode>
    <StudioDemo />
  </StrictMode>,
);
