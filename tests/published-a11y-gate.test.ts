/**
 * The published-document gate's contract.
 *
 * The gate is a Python script, so the unit suite cannot call it. But
 * the gate's SHAPE is code, and a shape can drift in ways nobody
 * notices: a mode that stops reading axe's `incomplete` bucket, a
 * flag that stops being honoured, a scan that starts accepting an
 * error page as a document.
 *
 * So this checks the shape, and the mutation proof in
 * `E:\TEMP\shots-run\published-a11y-mutations.py` checks the
 * behaviour. The two together are the gate.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO = join(__dirname, '..');
const GATE = join(REPO, 'scripts', 'a11y-published-scan.py');

const gate = readFileSync(GATE, 'utf8');

describe('the published-document a11y gate', () => {
  it('reads both of axes buckets, not just violations', () => {
    // A 1:1 contrast lands in `incomplete`, because axe could not
    // determine the background. A gate that reads only `violations`
    // passes a page whose text is the same colour as its background.
    expect(gate).toContain('incomplete');
    expect(gate).toContain('1:1 contrast ratio');
  });

  it('fails on a serious, critical OR moderate violation', () => {
    // A heading level that skips is a real defect, and it is
    // `moderate` - so the broad mode has to keep it.
    expect(gate).toContain('"moderate"');
  });

  it('has a mode that scans contrast alone', () => {
    expect(gate).toContain('color-contrast');
  });

  it('refuses to scan an error page as if it were a form', () => {
    // The service answers a missing form with JSON. Scanning that
    // measures the error page's accessibility, not the form's.
    expect(gate).toContain('surface-unreachable');
  });

  it('publishes through the service, not by copying a file into its directory', () => {
    // The service may be a container, in which case its published
    // directory is a volume inside the container and a file written
    // on the host is invisible to it.
    expect(gate).toContain('/api/publish');
  });

  it('has a --no-publish flag, so the mutation proof can scan a degraded document', () => {
    // Without this flag the gate always overwrites the document with
    // the pristine form, and every mutation measures nothing.
    expect(gate).toContain('--no-publish');
    expect(gate).toContain('args.no_publish');
  });

  it('takes the service token from the environment', () => {
    expect(gate).toContain('FORMIO_ADMIN_TOKEN');
  });

  it('uses the same Chromium path as the sibling gates', () => {
    // The three gates share a browser path; a divergence means one
    // of them silently stops finding a browser.
    expect(gate).toContain('chromium-1243');
    expect(gate).toContain('chrome-win64');
  });

  it('is registered as an npm script', () => {
    const pkg = JSON.parse(readFileSync(join(REPO, 'package.json'), 'utf8'));
    expect(pkg.scripts['a11y:published']).toContain('a11y-published-scan.py');
  });

  it('is NOT part of a11y:all, because it needs a running service', () => {
    // `a11y:all` has to work with no service running. Folding this
    // in would make the whole set fail for a reason that has nothing
    // to do with the two gates it covers.
    const pkg = JSON.parse(readFileSync(join(REPO, 'package.json'), 'utf8'));
    expect(pkg.scripts['a11y:all']).not.toContain('a11y-published-scan.py');
  });
});
