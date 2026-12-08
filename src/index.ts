/**
 * The library's public entry point.
 *
 * Re-exports the core (framework-agnostic) and the React layer. Consumers
 * who only want server-side validation can import `formio-renderer/core`
 * and avoid the React peer dependency entirely.
 */

export * from './core/index.js';
export * from './react/index.js';
