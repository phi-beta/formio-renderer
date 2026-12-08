/**
 * The standalone export.
 *
 * The export is the surface with the FEWEST dependencies - no server,
 * no React, no build step at run time - so it is the surface where a
 * mistake is hardest to see. These tests pin the properties that
 * matter:
 *
 *   - the document is SELF-CONTAINED: no external references, so it
 *     can be opened from a file:// URL or emailed to someone;
 *   - the schema, template and submission target survive the
 *     round-trip through the document's JSON payload intact;
 *   - nothing in the payload can break out of the script block;
 *   - the runtime bundle is present and the page calls it.
 */

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildStandaloneDocument } from '../src/core/export/standalone.js';
import type { StandaloneExportOptions } from '../src/core/export/standalone.js';

const RACE = JSON.parse(
  readFileSync(resolve(process.cwd(), 'examples/race-registration.form.json'), 'utf-8'),
) as Record<string, unknown>;

/** A runtime stub with the shape of the real bundle. */
const RUNTIME = '(function(){window.__formioStandalone__={mount:function(){}};})();';

function makeOptions(
  overrides: Partial<StandaloneExportOptions> = {},
): StandaloneExportOptions {
  return {
    schema: RACE,
    template: '<article><h1>[% title %]</h1></article>',
    runtime: RUNTIME,
    title: 'Race Registration',
    ...overrides,
  };
}

describe('the standalone export', () => {
  it('produces a complete HTML document', () => {
    const html = buildStandaloneDocument(makeOptions());
    expect(html.trimStart().toLowerCase().startsWith('<!doctype html>')).toBe(true);
    expect(html).toContain('<title>Race Registration</title>');
    expect(html.trimEnd().endsWith('</html>')).toBe(true);
  });

  it('is self-contained - no external references', () => {
    const html = buildStandaloneDocument(makeOptions());

    // No stylesheet, script or image from anywhere else. An export
    // that references a CDN is not portable: it needs the network to
    // render, which defeats the point of a standalone file.
    expect(html).not.toMatch(/<link[^>]+rel=["']stylesheet["']/i);
    expect(html).not.toMatch(/<script[^>]+src=/i);
    expect(html).not.toMatch(/<img[^>]+src=["']https?:/i);
    expect(html).not.toMatch(/url\(\s*["']?https?:/i);

    // The only external-looking URL would be in a namespace
    // declaration, which is not a fetch.
    const httpRefs = html.match(/https?:\/\/[^\s"']+/g) ?? [];
    for (const ref of httpRefs) {
      expect(ref).toMatch(/^https?:\/\/www\.w3\.org\//);
    }
  });

  it('carries the schema, template and submission target through the payload', () => {
    const html = buildStandaloneDocument(
      makeOptions({
        submission: { kind: 'file', format: 'csv', filename: 'entries.csv' },
      }),
    );

    const match = html.match(
      /<script id="fx-form-data" type="application\/json">([\s\S]*?)<\/script>/,
    );
    expect(match).not.toBeNull();

    const payload = JSON.parse(match?.[1] ?? '{}') as {
      schema: Record<string, unknown>;
      template: string;
      submission: { kind: string; format?: string; filename?: string };
    };

    expect(payload.schema).toEqual(RACE);
    expect(payload.template).toBe('<article><h1>[% title %]</h1></article>');
    expect(payload.submission).toEqual({
      kind: 'file',
      format: 'csv',
      filename: 'entries.csv',
    });
  });

  it('carries a template containing HTML intact', () => {
    // The template is raw HTML. It has to survive the JSON payload
    // as a JSON STRING - emitting it bare puts markup into the
    // payload, which is not valid JSON and which the HTML parser
    // reads as the script block's content rather than as data.
    const template =
      '<article class="fx-page">\n  <h1>[% title %]</h1>\n  <p class="lead">Hello &amp; welcome</p>\n</article>';
    const html = buildStandaloneDocument(makeOptions({ template }));

    const match = html.match(
      /<script id="fx-form-data" type="application\/json">([\s\S]*?)<\/script>/,
    );
    const payload = JSON.parse(match?.[1] ?? '{}') as { template: string };
    expect(payload.template).toBe(template);
  });

  it('cannot be broken out of by a script tag in the schema', () => {
    // A schema value carrying `</script>` must not end the script
    // block early. The payload would then be truncated and the
    // document would not parse - or worse, the remainder would be
    // executed as script.
    const hostile = {
      ...RACE,
      title: '</script><script>window.pwned = 1;</script>',
    };
    const html = buildStandaloneDocument(makeOptions({ schema: hostile }));

    // The payload's script block must still be parseable JSON.
    const match = html.match(
      /<script id="fx-form-data" type="application\/json">([\s\S]*?)<\/script>/,
    );
    expect(match).not.toBeNull();
    const payload = JSON.parse(match?.[1] ?? '{}') as { schema: { title: string } };
    expect(payload.schema.title).toBe('</script><script>window.pwned = 1;</script>');

    // And the injected script must not appear as executable markup.
    expect(html).not.toContain('<script>window.pwned = 1;</script>');
  });

  it('cannot be broken out of by a script tag in the template', () => {
    const hostile = '</script><script>window.pwned = 1;</script>';
    const html = buildStandaloneDocument(makeOptions({ template: hostile }));

    expect(html).not.toContain('<script>window.pwned = 1;</script>');

    const match = html.match(
      /<script id="fx-form-data" type="application\/json">([\s\S]*?)<\/script>/,
    );
    const payload = JSON.parse(match?.[1] ?? '{}') as { template: string };
    expect(payload.template).toBe(hostile);
  });

  it('embeds the runtime and calls it', () => {
    const html = buildStandaloneDocument(makeOptions());

    // The runtime is inlined, not fetched.
    expect(html).toContain('__formioStandalone__');
    expect(html).toContain('.mount(');
  });

  it('escapes the title and the language', () => {
    const html = buildStandaloneDocument(
      makeOptions({ title: '<script>alert(1)</script>' }),
    );
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('declares an empty favicon so the browser makes no extra request', () => {
    // A browser requests /favicon.ico for every page. Declaring an
    // empty inline icon stops the request, so a 404 in the console
    // means something real.
    const html = buildStandaloneDocument(makeOptions());
    expect(html).toMatch(/<link rel="icon" href="data:,"/);
  });

  it('defaults the submission target to none', () => {
    const html = buildStandaloneDocument(makeOptions());
    const match = html.match(
      /<script id="fx-form-data" type="application\/json">([\s\S]*?)<\/script>/,
    );
    const payload = JSON.parse(match?.[1] ?? '{}') as {
      submission: { kind: string };
    };
    expect(payload.submission.kind).toBe('none');
  });
});
