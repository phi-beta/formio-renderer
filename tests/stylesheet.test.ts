import { describe, expect, it } from 'vitest';

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { publishDocument } from '../src/core/publish/publish.js';
import { buildStandaloneDocument } from '../src/core/export/standalone.js';
import { parseForm } from '../src/core/schema/parse.js';
import { resolvePageTemplateForForm } from '../src/core/template/page-templates.js';
import { renderForm } from '../src/core/template/render-form.js';

const here = (p: string): string => fileURLToPath(new URL(p, import.meta.url));

/**
 * The class names the field renderer emits.
 *
 * This is read from the SOURCE rather than hard-coded, because a hard-coded
 * list is a claim about the renderer that goes stale exactly when the
 * renderer changes - which is how the export's stylesheet drifted.
 */
function emittedClasses(): string[] {
  const source = readFileSync(here('../src/core/template/render-field.ts'), 'utf-8');
  const found = new Set<string>();
  for (const match of source.matchAll(/class="([^"$]*)"/g)) {
    for (const cls of (match[1] ?? '').split(/\s+/)) {
      if (cls.startsWith('fx-')) found.add(cls);
    }
  }
  // The invalid modifier is added by a template expression, so it is not
  // in the literal class list above.
  found.add('fx-field--invalid');
  return [...found].sort();
}

/**
 * The class names a stylesheet styles.
 *
 * A class counts as styled when it appears as a CSS SELECTOR - the start
 * of a rule, or a compound in one - and not merely as a substring.
 *
 * The distinction matters: `.fx-field--invalid .fx-input { ... }` styles
 * `.fx-input`, but `.fx-field__control { ... }` styles nothing the
 * renderer emits. A plain substring search cannot tell those apart, so
 * the selector is matched in the position a selector can appear.
 */
function styledClasses(css: string): Set<string> {
  const found = new Set<string>();
  for (const match of css.matchAll(/(?:^|[,{}\s])\.([a-zA-Z0-9_-]+)/g)) {
    found.add(match[1] ?? '');
  }
  return found;
}

/**
 * A class that is a MODIFIER rather than an element.
 *
 * `fx-field--invalid` is applied to an existing field when it is
 * invalid - it is never the class of a thing on its own, so it has no
 * unconditional rule and does not need one.
 */
function isModifierClass(cls: string): boolean {
  return cls.includes('--');
}

/**
 * The class names that have a rule which applies UNCONDITIONALLY.
 *
 * A compound selector like `.fx-field--invalid .fx-input` mentions the
 * class but only styles it in one state - so a rename that leaves only
 * the compound rule behind passes a naive check and still ships an
 * unstyled form for every VALID field. This is the check that sees it.
 */
function unconditionallyStyled(css: string): Set<string> {
  const found = new Set<string>();
  for (const block of css.split('}')) {
    const selector = (block.split('{')[0] ?? '').trim();
    if (!selector) continue;
    for (const part of selector.split(',')) {
      const one = part.trim();
      if (/^\.[a-zA-Z0-9_-]+$/.test(one)) {
        found.add(one.slice(1));
      }
    }
  }
  return found;
}

/** The CSS from a `<style>` block. */
function cssOf(html: string): string {
  const blocks = [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)];
  return blocks.map((m) => m[1] ?? '').join('\n');
}

/** Builds the standalone document for the gate's purposes. */
function standaloneFor(schema: unknown): string {
  return buildStandaloneDocument({
    title: 'Contact',
    runtime: '',
    schema,
    template: resolvePageTemplateForForm(undefined, false),
  });
}

/** A form with one of each kind of control. */
const SCHEMA = {
  title: 'Contact',
  type: 'form',
  display: 'form',
  components: [
    { type: 'textfield', key: 'fullName', label: 'Full name', input: true },
    { type: 'email', key: 'email', label: 'Email', input: true },
    { type: 'checkbox', key: 'accept', label: 'Accept', input: true },
    {
      type: 'radio',
      key: 'choice',
      label: 'Choice',
      input: true,
      values: [{ label: 'One', value: 'one' }],
    },
  ],
};

/** A wizard schema - the one the stray-punctuation defect showed up in. */
const WIZARD_SCHEMA = {
  title: 'Course Enrolment',
  type: 'form',
  display: 'wizard',
  components: [
    {
      type: 'panel',
      key: 'page1',
      title: 'Your details',
      components: [
        { type: 'textfield', key: 'firstName', label: 'First Name', input: true },
      ],
    },
    {
      type: 'panel',
      key: 'page2',
      title: 'Your course',
      components: [
        { type: 'textfield', key: 'course', label: 'Course', input: true },
      ],
    },
  ],
};

describe('the stylesheets follow the markup', () => {
  it('the renderer emits the classes the gate expects', () => {
    // If this fails, the renderer changed and the gate's own list is
    // out of date.
    const classes = emittedClasses();
    expect(classes).toContain('fx-input');
    expect(classes).toContain('fx-label');
    expect(classes.length).toBeGreaterThan(5);
  });

  it('the PUBLISHED document styles every class the renderer emits', () => {
    const { html } = publishDocument({ schema: SCHEMA });
    const css = cssOf(html);
    const styled = styledClasses(css);
    const missing = emittedClasses().filter((cls) => !styled.has(cls));

    expect(missing).toEqual([]);

    // And every class needs a rule that applies UNCONDITIONALLY - a
    // rule that only styles it in one state (`.fx-field--invalid
    // .fx-input`) is not enough, because every VALID field would
    // still be unstyled.
    const unconditional = unconditionallyStyled(css);
    const notUnconditional = emittedClasses().filter(
      (cls) =>
        styled.has(cls) && !unconditional.has(cls) && !isModifierClass(cls),
    );

    expect(notUnconditional).toEqual([]);
  });

  it('the STANDALONE export styles every class the renderer emits', () => {
    const html = standaloneFor(SCHEMA);
    const css = cssOf(html);
    const styled = styledClasses(css);
    const missing = emittedClasses().filter((cls) => !styled.has(cls));

    expect(missing).toEqual([]);

    const unconditional = unconditionallyStyled(css);
    const notUnconditional = emittedClasses().filter(
      (cls) =>
        styled.has(cls) && !unconditional.has(cls) && !isModifierClass(cls),
    );

    expect(notUnconditional).toEqual([]);
  });

  it('the export styles the class names the renderer ACTUALLY emits', () => {
    // A stylesheet that has drifted from the markup does not fail - it
    // simply stops applying, and the form looks like it was never
    // styled at all. This is the check that catches the drift.
    const html = standaloneFor(SCHEMA);
    const styled = styledClasses(cssOf(html));

    expect(styled.has('fx-input')).toBe(true);
    expect(styled.has('fx-label')).toBe(true);
    // The OLD class names must be gone - they are the ones that were
    // left behind and silently stopped applying.
    expect(styled.has('fx-field__control')).toBe(false);
    expect(styled.has('fx-field__label')).toBe(false);
  });

  it('the export styles the controls it renders at runtime', () => {
    const html = standaloneFor(SCHEMA);

    // The export renders its fields at RUNTIME - that is the point of
    // the one-file output - so the static document carries the
    // STYLESHEET but not the field markup. The stylesheet must still
    // carry a rule for the classes the runtime will emit.
    expect(html).toContain('.fx-input');
    expect(html).toContain('.fx-label');
    // And the runtime's own payload is present.
    expect(html).toContain('fx-form-data');
  });

  it('the page templates carry no stray punctuation', () => {
    // A template's source is copied VERBATIM into the output, so a
    // stray character in it - a quote left over from an edit, a comma
    // from a patch - renders as visible text. There is no error: the
    // template engine has no opinion about what a template should
    // contain.
    //
    // This is the check that catches it: the rendered progress line
    // must be exactly the text, with no stray characters around it.
    const rendered = renderForm({
      schema: WIZARD_SCHEMA,
      template: resolvePageTemplateForForm(undefined, true),
      page: 0,
    });

    const line = rendered.html
      .split('\n')
      .find((l) => l.includes('Step'))
      ?.trim();

    expect(line).toBeDefined();
    expect(line).toBe(
      '<p class="fx-page__progress" role="status">Step 1 of 2</p>',
    );

    // And the stray punctuation is gone from the template SOURCE, so
    // it cannot come back through a different render path.
    expect(resolvePageTemplateForForm(undefined, true)).not.toContain('",');
  });

  it('the parsed IR is the source of the field list', () => {
    // A sanity check on the fixture - if the schema stops parsing, the
    // gate above would pass vacuously.
    const { ir } = parseForm(SCHEMA);
    expect(ir.inputs.length).toBeGreaterThan(0);
  });
});
