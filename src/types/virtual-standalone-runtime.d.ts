/**
 * The stand-alone runtime's SOURCE, as a string.
 *
 * The module is virtual - it is produced by the Vite plugin from
 * `src/core/export/standalone-entry.ts` at build time, so it is not a
 * file on disk and has no place to be imported from.
 *
 * It is a string rather than a module because the studio INLINES it
 * into the stand-alone document it builds: the exported file has to
 * carry the runtime, so the studio needs its source text, not its
 * exports.
 */
declare module 'virtual:formio-standalone-runtime' {
  const source: string;
  export default source;
}
