import { describe, expect, it } from 'vitest';

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { publishDocument } from '../src/core/publish/publish.js';
import { buildStandaloneDocument } from '../src/core/export/standalone.js';
import { resolvePageTemplateForForm } from '../src/core/template/page-templates.js';
import { NEUTRAL } from '../src/core/theme/templates.js';

/**
 * Read a source file, relative to the PROJECT ROOT.
 *
 * `import.meta.url` is not a file URL under vitest's transform, so the
 * root is resolved from the working directory instead - which is the
 * project root when vitest runs.
 */
function readSource(relative: string): string {
  return readFileSync(resolve(process.cwd(), relative), 'utf8');
}

const STUDIO_CSS = readSource('src/studio/studio.css');
const RENDER_FIELD = readSource('src/core/template/render-field.ts');
const REACT_FIELD = readSource('src/react/Field.tsx');

/**
 * The class names the field renderer emits.
 *
 * These are a PUBLIC API: a consumer themes a form by writing CSS
 * against them. That makes them a contract, and the contract needs a
 * gate - a rename that silently unstyles every form is the failure
 * mode.
 */
const EMITTED_CLASSES = [
  'fx-checkbox',
  'fx-choice',
  'fx-choice-label',
  'fx-error',
  'fx-errors',
  'fx-field',
  'fx-fieldset',
  'fx-help',
  'fx-input',
  'fx-label',
  'fx-required',
  'fx-unsupported',
];

/**
 * Classes whose rule is legitimately CONDITIONAL.
 *
 * A modifier like `fx-field--invalid` only has meaning in one state,
 * so its rule is a compound selector and there is no unconditional
 * rule for it. Requiring one would reject a correct stylesheet.
 */
const MODIFIER_CLASSES = new Set(['fx-field--invalid', 'fx-select', 'fx-textarea']);

/** The rules in a stylesheet, with their selectors. */
function rulesOf(css: string): { selectors: string[]; body: string }[] {
  const rules: { selectors: string[]; body: string }[] = [];
  // Strip comments first - a commented-out rule is not a rule.
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(stripped)) !== null) {
    const selectors = match[1]!
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    rules.push({ selectors, body: match[2]! });
  }
  return rules;
}

/**
 * The custom properties a stylesheet references.
 *
 * This is the defect that made the whole studio unstyled: the
 * `--fx-*` tokens were defined ONLY on `.fx-form`, so every rule in
 * the studio's own chrome that referenced one was invalid and dropped
 * by the browser - silently, with no warning. The studio's inputs had
 * no border, its buttons had no padding, its spacing collapsed.
 */
function customPropertiesUsed(css: string): string[] {
  const found = new Set<string>();
  const re = /var\(\s*(--[a-z0-9-]+)/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(css)) !== null) found.add(match[1]!);
  return [...found].sort();
}

/** The custom properties a stylesheet DEFINES. */
function customPropertiesDefined(css: string): string[] {
  const found = new Set<string>();
  const re = /^\s*(--[a-z0-9-]+)\s*:/gim;
  let match: RegExpExecArray | null;
  while ((match = re.exec(css)) !== null) found.add(match[1]!);
  return [...found].sort();
}

describe('the studio stylesheet', () => {
  it('defines every custom property it uses', () => {
    const defined = new Set(customPropertiesDefined(STUDIO_CSS));
    const missing = customPropertiesUsed(STUDIO_CSS).filter((name) => !defined.has(name));

    expect(
      missing,
      `The studio references custom properties it never defines, so every rule that uses them is invalid and silently dropped: ${missing.join(', ')}`,
    ).toEqual([]);
  });

  it('publishes the form tokens on :root, not only on .fx-form', () => {
    // The authoring chrome and a rendered form use the SAME class
    // names. If the tokens are scoped to .fx-form alone, the chrome
    // resolves to nothing and renders unstyled.
    const rootBlock = STUDIO_CSS.match(/:root\s*\{([\s\S]*?)\n\}/);
    expect(rootBlock, 'The stylesheet must define the tokens on :root').not.toBeNull();

    const rootDefines = new Set(customPropertiesDefined(rootBlock![1]!));
    for (const token of ['--fx-border-strong', '--fx-space-2', '--fx-accent', '--fx-text']) {
      expect(rootDefines.has(token), `${token} must be defined on :root`).toBe(true);
    }
  });

  it('styles the classes the REACT renderer emits', () => {
    // The studio's preview renders through the React renderer, so the
    // studio stylesheet is bound to the REACT renderer's class names -
    // not the template renderer's. The two are different files with
    // different class names, and a stylesheet that covers one does not
    // cover the other.
    const rules = rulesOf(STUDIO_CSS);
    const styled = new Set<string>();
    for (const rule of rules) {
      for (const selector of rule.selectors) {
        for (const match of selector.matchAll(/\.(fx-[a-z0-9_-]+)/g)) {
          styled.add(match[1]!);
        }
      }
    }

    // The class names must come from the RENDERED className, not from
    // every fx- string in the file - the file also contains field KEYS
    // that happen to start with 'fx-', and a key is not a class.
    //
    // A className can be a template literal with a conditional
    // (`fx-field${hasError ? ' fx-field--invalid' : ''}`), so the
    // interpolation has to be stripped before the names are read.
    const classNames = [...REACT_FIELD.matchAll(/className=(?:\{[^}]*?)?['"`]([^'"`]+)['"`]/g)].map(
      (m) => m[1]!,
    );
    const unique = [
      ...new Set(
        classNames
          .flatMap((v) => v.replace(/\$\{[^}]*\}/g, ' ').split(/\s+/))
          .filter((v) => /^fx-[a-z0-9-]+$/.test(v)),
      ),
    ].sort();

    const missing = unique.filter((cls) => !styled.has(cls));
    expect(
      missing,
      `The studio does not style these classes the React renderer emits, so a form shown in the studio preview looks unstyled: ${missing.join(', ')}`,
    ).toEqual([]);
  });
});

describe('the rendered forms', () => {
  const SCHEMA = {
    title: 'Race Registration',
    name: 'raceRegistration',
    path: 'raceregistration',
    type: 'form',
    display: 'form',
    components: [
      { type: 'textfield', key: 'firstName', label: 'First Name', input: true },
      { type: 'email', key: 'emailAddress', label: 'Email', input: true },
    ],
  };

  it('the renderer emits the classes the stylesheets target', () => {
    // The source of truth for the class names is the RENDERER, not the
    // stylesheet - so read it and compare.
    for (const cls of EMITTED_CLASSES) {
      expect(
        RENDER_FIELD.includes(`"${cls}"`) || RENDER_FIELD.includes(` ${cls}`) || RENDER_FIELD.includes(`'${cls}'`),
        `The field renderer no longer emits ${cls}, so the stylesheets and the public theming API are both stale`,
      ).toBe(true);
    }
  });

  it('the published document styles every class it emits', () => {
    const published = publishDocument({ schema: SCHEMA, title: 'Race' });
    const html = published.html;
    const styleBlock = html.match(/<style>([\s\S]*?)<\/style>/);
    expect(styleBlock, 'The published document must carry a stylesheet').not.toBeNull();

    const css = styleBlock![1]!;
    const rules = rulesOf(css);
    const styled = new Set<string>();
    for (const rule of rules) {
      for (const selector of rule.selectors) {
        for (const match of selector.matchAll(/\.(fx-[a-z0-9_-]+)/g)) {
          styled.add(match[1]!);
        }
      }
    }

    const emitted = new Set<string>();
    for (const match of html.matchAll(/class="([^"]*)"/g)) {
      for (const cls of match[1]!.split(/\s+/)) {
        if (cls.startsWith('fx-')) emitted.add(cls);
      }
    }

    const missing = [...emitted].filter((cls) => !styled.has(cls));
    expect(
      missing,
      `The published document emits classes it does not style: ${missing.join(', ')}`,
    ).toEqual([]);
  });

  it('the published document resolves every custom property its stylesheet uses', () => {
    // A rule that references an undefined custom property is not an
    // error - the declaration is simply DROPPED. So a document can
    // carry a full stylesheet and still render unstyled, with nothing
    // saying so.
    //
    // The published document used to have exactly that problem: the
    // stylesheet referenced --fx-border, --fx-surface and the rest,
    // but nothing defined them unless the form had a theme of its own.
    const published = publishDocument({ schema: SCHEMA, title: 'Race' });
    const css = published.html.match(/<style>([\s\S]*?)<\/style>/)![1]!;

    const defined = new Set(customPropertiesDefined(css));
    const missing = customPropertiesUsed(css).filter((name) => !defined.has(name));

    expect(
      missing,
      `The published document uses custom properties it never defines, so those declarations are dropped: ${missing.join(', ')}`,
    ).toEqual([]);
  });

  it('a themed document still lets the theme win over the defaults', () => {
    // The defaults exist so a document with no theme still looks right.
    // They must not override a theme that DOES have one.
    const themed = publishDocument({
      schema: SCHEMA,
      title: 'Race',
      theme: { ...NEUTRAL, background: '#001f3f' },
    });
    const css = themed.html.match(/<style>([\s\S]*?)<\/style>/)![1]!;

    // The theme's value must come LAST, so it wins on equal
    // specificity.
    const occurrences = [...css.matchAll(/--fx-background:\s*([^;]+);/g)].map((m) => m[1]!.trim());
    expect(occurrences.length, 'the theme must be applied after the defaults').toBeGreaterThanOrEqual(2);
    expect(occurrences[occurrences.length - 1]).toBe('#001f3f');
  });

  it('the standalone export styles every class it can emit', () => {
    // The export renders at runtime, so its STATIC html carries no
    // fields - the stylesheet is what has to cover them.
    const html = buildStandaloneDocument({
      schema: SCHEMA,
      title: 'Race',
      runtime: '',
      template: resolvePageTemplateForForm(undefined, false),
    });
    const styleBlock = html.match(/<style>([\s\S]*?)<\/style>/);
    expect(styleBlock, 'The export must carry a stylesheet').not.toBeNull();

    const css = styleBlock![1]!;
    const rules = rulesOf(css);
    const styled = new Set<string>();
    for (const rule of rules) {
      for (const selector of rule.selectors) {
        for (const match of selector.matchAll(/\.(fx-[a-z0-9_-]+)/g)) {
          styled.add(match[1]!);
        }
      }
    }

    const missing = EMITTED_CLASSES.filter((cls) => !styled.has(cls));
    expect(
      missing,
      `The standalone export does not style these classes, so it ships unstyled: ${missing.join(', ')}`,
    ).toEqual([]);
  });

  it('every non-modifier class has a rule that applies unconditionally', () => {
    // A rule that only styles a class in ONE state
    // (`.fx-field--invalid .fx-input`) leaves every VALID field
    // unstyled, and a rename that leaves only the compound rule
    // behind passes a naive "is this class mentioned" check.
    for (const [name, css] of [
      ['the standalone export', buildStandaloneDocument({
        schema: SCHEMA,
        title: 'Race',
        runtime: '',
        template: resolvePageTemplateForForm(undefined, false),
      }).match(/<style>([\s\S]*?)<\/style>/)![1]!],
      ['the published document', publishDocument({ schema: SCHEMA, title: 'Race' }).html.match(/<style>([\s\S]*?)<\/style>/)![1]!],
    ] as const) {
      const unconditional = new Set<string>();
      for (const rule of rulesOf(css)) {
        for (const selector of rule.selectors) {
          // An UNCONDITIONAL rule is a single class with nothing after it.
          const only = selector.match(/^\.([a-z0-9_-]+)$/);
          if (only) unconditional.add(only[1]!);
        }
      }

      const missing = EMITTED_CLASSES.filter(
        (cls) => !MODIFIER_CLASSES.has(cls) && !unconditional.has(cls),
      );
      expect(
        missing,
        `${name} has no UNCONDITIONAL rule for these classes, so they are only styled in some states: ${missing.join(', ')}`,
      ).toEqual([]);
    }
  });
});

describe('the rendered template carries no stray punctuation', () => {
  it('the wizard progress line is clean', () => {
    // A template's SOURCE is copied verbatim into the output, so a
    // stray quote or comma in the source renders as visible text.
    // The engine has no opinion about what a template should contain.
    const source = readSource('src/core/template/page-templates.ts');

    const template = source.match(/source:\s*`([\s\S]*?)`/);
    expect(template, 'WIZARD_PAGE_TEMPLATE must carry a template literal source').not.toBeNull();

    const body = template![1]!;
    // A stray quote or comma OUTSIDE of an HTML attribute is the
    // signature of a botched edit to the source.
    expect(body).not.toMatch(/<\/p>",/);
    expect(body).not.toMatch(/<\/div>",/);
    expect(body).not.toMatch(/<\/span>",/);
  });
});
