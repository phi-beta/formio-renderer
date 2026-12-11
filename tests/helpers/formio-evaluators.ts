/**
 * Installing the browser bits formiojs needs.
 *
 * `formiojs` is the conformance oracle, and it needs a DOM at IMPORT
 * time - jsdom provides the DOM, but not `matchMedia`, which
 * inputmask calls while it loads.
 *
 * Two things make this a shared module rather than a `beforeAll` in
 * each test file:
 *
 *   1. A `beforeAll` in one file does not run for another. The first
 *      corpus attempt failed every case with `matchMedia is not a
 *      function` because the stub lived in the conformance test's
 *      `beforeAll` and this file never ran it.
 *
 *   2. The stub has to be installed BEFORE the dynamic import. A
 *      static `import` is hoisted above any `beforeAll`, so the
 *      import has to stay dynamic - which means the caller has to
 *      remember to await it.
 *
 * So this module installs the stub and then imports formiojs, and
 * the caller awaits one function.
 */

/**
 * form.io's own conditional evaluators.
 *
 * These are the oracle. `checkSimpleConditional` reads form.io's
 * "simple" conditional form, and `checkJsonConditional` reads the
 * JSON Logic form. Using the wrong one is how a non-equality
 * comparison silently downgrades to an equality.
 */
export interface FormioEvaluators {
  checkSimpleConditional: (
    component: unknown,
    condition: unknown,
    row: unknown,
    data: unknown,
    instance: unknown,
  ) => boolean;
  checkJsonConditional: (
    component: unknown,
    json: unknown,
    row: unknown,
    data: unknown,
    form: unknown,
    onError: boolean,
  ) => boolean;
  /**
   * form.io's own `customConditional` evaluator.
   *
   * Form.io wraps the expression as `var show = true; <expr>; return
   * show;` and evaluates it, so this is the exact mechanism a form
   * author relies on. It is the oracle for the translation work.
   */
  checkCustomConditional: (
    component: unknown,
    custom: unknown,
    row: unknown,
    data: unknown,
    form: unknown,
    variable: unknown,
    onError: boolean,
    instance: unknown,
  ) => unknown;
}

let installed = false;

/** Installs `matchMedia`, if jsdom did not. */
function installMatchMedia(): void {
  if (installed) return;
  installed = true;
  if (typeof window === 'undefined') return;
  // The DOM lib declares `matchMedia` as always present, so the type
  // system thinks this check is redundant. The runtime truth is that
  // jsdom does NOT implement it - which is the whole reason this
  // module exists.
  const host = window as unknown as { matchMedia?: unknown };
  if (typeof host.matchMedia === 'function') return;
  host.matchMedia = (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  });
}

let cached: FormioEvaluators | undefined;

/**
 * form.io's evaluators, loaded once.
 *
 * The DYNAMIC import is load-bearing: the stub has to be in place
 * before formiojs is evaluated, and a static import would be hoisted
 * above it.
 */
export async function evaluators(): Promise<FormioEvaluators> {
  if (cached) return cached;
  installMatchMedia();
  const module = (await import('formiojs')) as unknown as {
    Utils: Record<string, unknown>;
  };
  cached = {
    checkSimpleConditional: module.Utils['checkSimpleConditional'] as never,
    checkJsonConditional: module.Utils['checkJsonConditional'] as never,
    checkCustomConditional: module.Utils['checkCustomConditional'] as never,
  };
  return cached;
}
