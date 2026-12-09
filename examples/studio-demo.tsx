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
import '../src/studio/studio.css';

/**
 * The store the studio persists into.
 *
 * localStorage, so a form authored here survives a reload. The store
 * SEAM is the point: swapping this for a REST-backed store is a
 * one-line change, and the studio does not know or care.
 */
const store = createLocalStorageStore();

function StudioDemo(): ReactElement {
  return <FormStudio store={store} registryName="Forms" />;
}

const container = document.getElementById('root');
if (!container) throw new Error('Root container not found');
createRoot(container).render(
  <StrictMode>
    <StudioDemo />
  </StrictMode>,
);
