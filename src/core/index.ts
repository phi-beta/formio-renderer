/**
 * Core barrel — the framework-agnostic half of the library.
 *
 * Everything exported here runs in Node, in a browser, or in a worker: no
 * React, no DOM. That is what makes server-side validation against the
 * same schema possible, and it is why the React layer is a separate entry
 * point rather than the only one.
 */

export * from './schema/component-types.js';
export * from './schema/raw-schema.js';
export * from './schema/ir.js';
export * from './schema/parse.js';
export * from './conditional/evaluate.js';
export * from './validation/validate.js';
export * from './layout/wizard.js';
