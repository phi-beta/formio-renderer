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
} from '../submission/submission.js';
import { createStandaloneRuntime } from './runtime.js';
import { STANDALONE_RUNTIME_GLOBAL } from './standalone.js';
import { buildWizard } from '../layout/wizard.js';

/**
 * The field PATHS, in document order.
 *
 * A path is where the field's value lives in the submission. For a flat
 * field it is the key; for a nested one it is a lodash path.
 *
 * @param ir - The form's IR.
 */
function fieldPaths(ir: FormIR): string[] {
  return collectInputs(ir.inputs)
    .map((node) => node.dataPath ?? node.key)
    .filter((path): path is string => Boolean(path));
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
      collectSubmission(keys, values as Record<string, unknown>),
    serialise: serialiseSubmission,
    filename: submissionFilename,
    fieldKeys: (ir) => fieldPaths(ir as FormIR),
    pages: (ir, data) => {
      const wizard = buildWizard(ir as FormIR, data);
      return wizard.pages.map((page) => ({
        index: page.index,
        title: page.title,
        keys: page.nodes
          .filter((node) => node.role === 'input')
          .map((node) => node.dataPath ?? node.key)
          .filter((key): key is string => Boolean(key)),
      }));
    },
    pageKeys: (ir, data, index) => {
      const wizard = buildWizard(ir as FormIR, data, index);
      const current = wizard.pages[wizard.current];
      if (!current) return [];
      return current.nodes
        .filter((node) => node.role === 'input')
        .map((node) => node.dataPath ?? node.key)
        .filter((key): key is string => Boolean(key));
    },
  });
}

// The global the exported page calls into.
(globalThis as unknown as Record<string, unknown>)[STANDALONE_RUNTIME_GLOBAL] =
  buildRuntime();
