/**
 * The standalone bundle entry point.
 *
 * This module is the bridge between the generic runtime and the real
 * core. The build step bundles this file into an IIFE and inlines it
 * into the exported document.
 *
 * The wiring lives here rather than in the runtime so the runtime stays
 * free of imports - that is what makes it bundleable into a single
 * self-contained file.
 */

import { parseForm } from '../schema/parse.js';
import { collectInputs, type FormIR } from '../schema/ir.js';
import { validateSubmission } from '../validation/validate.js';
import { renderForm } from '../template/render-form.js';
import {
  collectSubmission,
  serialiseSubmission,
  submissionFilename,
  type SubmissionValue,
} from '../submission/submission.js';
import { createStandaloneRuntime } from './runtime.js';
import { STANDALONE_RUNTIME_GLOBAL } from './standalone.js';

/**
 * The field keys, in document order.
 *
 * @param ir - The form's IR.
 */
function fieldKeys(ir: FormIR): string[] {
  return collectInputs(ir.inputs)
    .map((node) => node.key)
    .filter((key): key is string => Boolean(key));
}

/**
 * Builds the runtime with the real core wired in.
 */
export function buildRuntime() {
  return createStandaloneRuntime({
    parse: (schema) => {
      const parsed = parseForm(schema);
      return { ir: parsed.ir, issues: parsed.issues };
    },
    render: (options) => ({ html: renderForm(options).html }),
    validate: (ir, data) => {
      // The runtime groups issues by the field's DATA key, which is
      // what the field renderer looks up. The validation issue
      // carries both `key` (the data key) and `path` (the node's
      // path in the IR), and it is the data key that matters here.
      const result = validateSubmission(ir as FormIR, data);
      return { valid: result.valid, issues: result.issues };
    },
    collect: (keys, values) =>
      // The runtime holds values as `unknown` because a form control's
      // value is whatever the browser gave us. The submission layer
      // wants a NARROWER type, so the narrowing happens here, at the
      // seam, rather than being forced through the runtime's own
      // types. A value that is not a primitive is dropped here -
      // there is no meaningful serialisation of an object in a
      // submission payload.
      collectSubmission(keys, values as Record<string, SubmissionValue>),
    serialise: serialiseSubmission,
    filename: submissionFilename,
    fieldKeys: (ir) => fieldKeys(ir as FormIR),
  });
}

// The global the exported page calls into.
(globalThis as unknown as Record<string, unknown>)[STANDALONE_RUNTIME_GLOBAL] =
  buildRuntime();
