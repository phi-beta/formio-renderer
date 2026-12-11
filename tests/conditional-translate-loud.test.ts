import { describe, expect, it } from 'vitest';
import { parseForm } from '../src/core/schema/parse.js';
import { translateCustomConditional } from '../src/core/conditional/translate.js';

describe('an expression this renderer does not understand', () => {
  it('is reported, not silently treated as "always visible"', () => {
    // `someFunction(x)` is not in the recognised subset. Silently
    // ignoring it would make the field always visible - which is the
    // bug this work exists to fix.
    const result = translateCustomConditional('someFunction(data.foo)');
    expect(result.translated).toBe(false);
    expect(result.error).toBeTruthy();
  });

  it('rejects an expression that mixes && and || without parentheses', () => {
    const result = translateCustomConditional("data.a === 'x' && data.b === 'y' || data.c === 'z'");
    expect(result.translated).toBe(false);
    expect(result.error).toMatch(/ambiguous/i);
  });

  it('rejects an expression that reaches outside the submitted data', () => {
    // The whole point of translating rather than evaluating is that
    // nothing outside `data` can be consulted.
    const result = translateCustomConditional('window.location.href');
    expect(result.translated).toBe(false);
  });

  it('rejects a call to a method on the data', () => {
    const result = translateCustomConditional("data.foo.toString() === 'x'");
    expect(result.translated).toBe(false);
  });

  it('becomes a parse issue on the field that carries it', () => {
    const schema = {
      display: 'form',
      components: [
        {
          type: 'textfield',
          key: 'someKey',
          label: 'Some field',
          customConditional: 'someFunction(data.other)',
        },
      ],
    };
    const { issues } = parseForm(schema);
    const issue = issues.find((i) => i.code === 'untranslated-custom-conditional');
    expect(issue, 'the untranslated expression should be reported').toBeTruthy();
    expect(issue?.message).toMatch(/always be shown/i);
  });

  it('still renders the field rather than dropping it', () => {
    // The field must not disappear - that would lose data. It is shown,
    // and the problem is reported.
    const schema = {
      display: 'form',
      components: [
        {
          type: 'textfield',
          key: 'someKey',
          label: 'Some field',
          customConditional: 'someFunction(data.other)',
        },
      ],
    };
    const { ir } = parseForm(schema);
    expect(ir.inputs.map((n) => n.key)).toContain('someKey');
  });
});
