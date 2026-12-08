/**
 * The library's public entry point.
 *
 * Re-exports the core (framework-agnostic), the React layer and the studio.
 * Consumers who only want server-side validation can import
 * `formio-renderer/core` and avoid the React peer dependency entirely.
 *
 * The studio is exported from a SEPARATE entry point (`./studio/index.js`)
 * so that a consumer shipping a published form does not pull the authoring
 * surface into their bundle.
 */

export * from './core/index.js';
export * from './react/index.js';
