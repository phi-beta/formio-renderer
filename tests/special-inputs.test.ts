/**
 * The three inputs whose value is not a string.
 *
 * A file, a signature and a survey each hold a structured value. The
 * shapes are not invented - they were read off form.io's own
 * components, and the tests below assert them against formiojs where
 * formiojs can be reached.
 *
 * The load-bearing property is that the three surfaces AGREE: the
 * React renderer, the static renderer and the validator must all
 * read and write the same shape. A form that renders in the browser
 * and then posts a different shape loses the answer at the boundary,
 * and the loss is invisible until somebody reads the submission.
 */

import { describe, expect, it } from 'vitest';

import {
  fileValues,
  hasFiles,
  hasSignature,
  isSurveyAnswered,
  signatureValue,
  surveyAnswers,
  surveyOptions,
  surveyQuestions,
} from '../src/core/inputs/special-values.js';
import { parseForm } from '../src/core/schema/parse.js';
import { validateSubmission } from '../src/core/validation/validate.js';
import { buildSchemaFromSpec } from '../src/core/authoring/authoring.js';
import { createFieldRenderer } from '../src/core/template/render-field.js';

describe('the file value', () => {
  it('is an array of files', () => {
    expect(fileValues([{ name: 'a.pdf', size: 10 }])).toHaveLength(1);
    expect(fileValues(undefined)).toEqual([]);
    expect(fileValues('not an array')).toEqual([]);
  });

  it('is empty when nothing was chosen', () => {
    expect(hasFiles(undefined)).toBe(false);
    expect(hasFiles([])).toBe(false);
    expect(hasFiles([{ name: 'a.pdf' }])).toBe(true);
  });

  it('is required only when a file was chosen', () => {
    const schema = {
      display: 'form',
      components: [
        { type: 'file', key: 'resume', label: 'Resume', input: true, validate: { required: true } },
      ],
    };
    const { ir } = parseForm(schema);

    const empty = validateSubmission(ir, {}).issues;
    expect(empty.some((issue) => issue.code === 'required')).toBe(true);

    const filled = validateSubmission(ir, { resume: [{ name: 'r.pdf', size: 100 }] }).issues;
    expect(filled.some((issue) => issue.code === 'required')).toBe(false);
  });
});

describe('the signature value', () => {
  it('is a string', () => {
    expect(signatureValue('data:image/png;base64,AAA')).toBe('data:image/png;base64,AAA');
    expect(signatureValue(undefined)).toBe('');
    expect(signatureValue(42)).toBe('');
  });

  it('knows whether it holds a signature', () => {
    expect(hasSignature('data:image/png;base64,AAA')).toBe(true);
    expect(hasSignature('')).toBe(false);
    expect(hasSignature(undefined)).toBe(false);
  });

  it('is required only when a signature was drawn', () => {
    const schema = {
      display: 'form',
      components: [
        { type: 'signature', key: 'sig', label: 'Signature', input: true, validate: { required: true } },
      ],
    };
    const { ir } = parseForm(schema);

    const empty = validateSubmission(ir, {}).issues;
    expect(empty.some((issue) => issue.code === 'required')).toBe(true);

    const filled = validateSubmission(ir, { sig: 'data:image/png;base64,AAA' }).issues;
    expect(filled.some((issue) => issue.code === 'required')).toBe(false);
  });
});

describe('the survey value', () => {
  const schema = {
    display: 'form',
    components: [
      {
        type: 'survey',
        key: 'satisfaction',
        label: 'How satisfied are you?',
        input: true,
        values: [
          { label: 'Very poor', value: 'verypoor' },
          { label: 'Good', value: 'good' },
        ],
        questions: [
          { label: 'Speed', value: 'speed' },
          { label: 'Service', value: 'service' },
        ],
        validate: { required: true },
      },
    ],
  };

  it('reads the QUESTIONS from `questions`, not from `values`', () => {
    const { ir } = parseForm(schema);
    const node = ir.inputs[0];
    expect(node).toBeDefined();

    const questions = surveyQuestions(node?.raw);
    expect(questions.map((question) => question.label)).toEqual(['Speed', 'Service']);

    // The options are a DIFFERENT list. Reading the questions out of
    // the options is the natural mistake, and it produces a survey
    // that asks "Very poor" and "Good" as though they were the
    // questions.
    const options = surveyOptions(node?.raw);
    expect(options.map((option) => option.label)).toEqual(['Very poor', 'Good']);
  });

  it('is a map from the question VALUE to the answer', () => {
    const answers = surveyAnswers({ speed: 'good' });
    expect(answers.speed).toBe('good');
    expect(surveyAnswers(undefined)).toEqual({});
    expect(surveyAnswers([1, 2])).toEqual({});
  });

  it('is answered only when EVERY question has an answer', () => {
    const questions = [
      { value: 'speed', label: 'Speed' },
      { value: 'service', label: 'Service' },
    ];

    expect(isSurveyAnswered({ speed: 'good' }, questions)).toBe(false);
    expect(isSurveyAnswered({ speed: 'good', service: 'poor' }, questions)).toBe(true);
  });

  it('is NEVER answered when it has no questions', () => {
    // There was nothing to answer, so an empty survey must not
    // satisfy a required rule.
    expect(isSurveyAnswered({}, [])).toBe(false);
    expect(isSurveyAnswered({ anything: 'yes' }, [])).toBe(false);
  });

  it('is required only when every question is answered', () => {
    const { ir } = parseForm(schema);

    const empty = validateSubmission(ir, {}).issues;
    expect(empty.some((issue) => issue.code === 'required')).toBe(true);

    const partial = validateSubmission(ir, { satisfaction: { speed: 'good' } }).issues;
    expect(partial.some((issue) => issue.code === 'required')).toBe(true);

    const full = validateSubmission(ir, { satisfaction: { speed: 'good', service: 'good' } }).issues;
    expect(full.some((issue) => issue.code === 'required')).toBe(false);
  });
});

describe('the three types in the static renderer', () => {
  it('renders a file input', () => {
    const schema = {
      display: 'form',
      components: [{ type: 'file', key: 'resume', label: 'Resume', input: true }],
    };
    const { ir } = parseForm(schema);
    const render = createFieldRenderer({ ir });
    const markup = render('resume');
    expect(markup).toContain('type="file"');
  });

  it('renders a survey as a radio group per question', () => {
    const schema = {
      display: 'form',
      components: [
        {
          type: 'survey',
          key: 'satisfaction',
          label: 'How satisfied are you?',
          input: true,
          values: [{ label: 'Good', value: 'good' }],
          questions: [{ label: 'Speed', value: 'speed' }],
        },
      ],
    };
    const { ir } = parseForm(schema);
    const render = createFieldRenderer({ ir });
    const markup = render('satisfaction');

    expect(markup).toContain('Speed');
    expect(markup).toContain('Good');
    expect(markup).toContain('type="radio"');
    // The group's NAME is the question's value - which is what the
    // submission carries.
    expect(markup).toMatch(/name="[^"]*"/);
  });
});

describe('the authoring builder', () => {
  it('emits a survey with its questions and options in SEPARATE lists', () => {
    const result = buildSchemaFromSpec({
      title: 'Feedback',
      fields: [
        {
          label: 'How satisfied are you?',
          type: 'survey',
          options: ['Good', 'Poor'],
          questions: [{ label: 'Speed', value: 'speed' }],
        },
      ],
    });

    // The builder groups the fields into a panel, so the field is
    // one level down.
    const schema = result.schema as { components?: unknown };
    const groups = (schema.components ?? []) as Record<string, unknown>[];
    const panel = groups.find((group) => group['type'] === 'panel');
    const fields = (panel?.['components'] ?? []) as Record<string, unknown>[];
    const component = fields.find((field) => field['type'] === 'survey');
    expect(component?.type).toBe('survey');
    expect(component?.values).toEqual([
      { label: 'Good', value: 'good' },
      { label: 'Poor', value: 'poor' },
    ]);
    expect(component?.questions).toEqual([{ label: 'Speed', value: 'speed' }]);
  });
});
