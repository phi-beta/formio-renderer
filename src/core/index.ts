/**
 * The core barrel — the framework-agnostic surface.
 *
 * Nothing here imports React or touches the DOM, so this module can be used
 * in a browser, a Node server, a worker or a build script. That is what
 * makes server-side validation possible: the same code that validates in the
 * browser validates on the server.
 */

export * from './schema/component-types.js';
export * from './schema/raw-schema.js';
export * from './schema/ir.js';
export * from './schema/parse.js';
export * from './a11y/field-a11y.js';
export * from './conditional/evaluate.js';
export * from './validation/validate.js';
export * from './layout/wizard.js';
export * from './template/engine.js';
export * from './template/render-field.js';
export * from './template/render-form.js';
export * from './template/page-templates.js';
export * from './submission/path.js';
export * from './submission/submission.js';
export * from './submission/submit.js';
export * from './export/standalone.js';
export * from './publish/publish.js';
export * from './theme/theme.js';
export * from './theme/templates.js';
export * from './registry/registry.js';
export * from './registry/store.js';
export * from './registry/templates.js';
export * from './registry/template-store.js';
export * from './authoring/authoring.js';
