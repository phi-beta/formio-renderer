/**
 * What each form.io component type is CALLED to a person.
 *
 * THE KEYS STAY THE KEYS.
 *
 * These are form.io's own component types. They are the right
 * identifiers - a form authored here has to be a form form.io can
 * open, and that means the schema carries `textfield`, not "Text
 * field". So nothing here changes a type's VALUE.
 *
 * Only the label changes. `textfield` is the right identifier and the
 * wrong thing to show a person picking a field type: "textfield",
 * "selectboxes" and "phoneNumber" are machine names, and a person
 * reading a dropdown of them has to guess.
 *
 * So a label is a presentation concern, and it lives here rather than
 * in the dropdown - so the dropdown, the field list and anything else
 * that shows a type all say the same thing.
 *
 * The descriptions are the other half. A person picking "survey" has
 * no idea what it does; "radio buttons" says what it is, but
 * "Renders a set of radio buttons; the value is one of the options"
 * says what it will do on the form.
 */

/** A label and a one-line description for a component type. */
export interface ComponentTypeLabel {
  /** The name to show a person. */
  readonly label: string;
  /** One line on what the field will do on the form. */
  readonly description: string;
}

/**
 * The label and description for each offered component type.
 *
 * The keys are form.io's own component types, unchanged.
 */
export const COMPONENT_TYPE_LABELS: Readonly<Record<string, ComponentTypeLabel>> = {
  textfield: {
    label: 'Text field',
    description: 'A single line of text the person types.',
  },
  textarea: {
    label: 'Long text',
    description: 'A multi-line box for a longer answer.',
  },
  email: {
    label: 'Email address',
    description: 'A single line that must hold an email address.',
  },
  password: {
    label: 'Password',
    description: 'A single line that is hidden as it is typed.',
  },
  url: {
    label: 'Website address',
    description: 'A single line that must hold a web address.',
  },
  phoneNumber: {
    label: 'Phone number',
    description: 'A single line for a telephone number.',
  },
  number: {
    label: 'Number',
    description: 'A single line that must hold a number.',
  },
  currency: {
    label: 'Amount',
    description: 'A single line for an amount of money, with a currency prefix.',
  },
  checkbox: {
    label: 'Checkbox',
    description: 'A single tick box: on or off.',
  },
  radio: {
    label: 'Radio buttons',
    description: 'Several choices, one of which is picked, shown all at once.',
  },
  selectboxes: {
    label: 'Checkboxes',
    description: 'Several choices, any number of which may be picked.',
  },
  select: {
    label: 'Dropdown',
    description: 'Several choices, one of which is picked, from a list that opens.',
  },
  datetime: {
    label: 'Date and time',
    description: 'A date, with a time of day.',
  },
  day: {
    label: 'Date',
    description: 'A date, without a time of day.',
  },
  time: {
    label: 'Time',
    description: 'A time of day, without a date.',
  },
  file: {
    label: 'File upload',
    description: 'Lets the person attach a file.',
  },
  signature: {
    label: 'Signature',
    description: 'Lets the person sign, with a mouse or a finger.',
  },
  survey: {
    label: 'Survey',
    description: 'A set of questions the person answers, scored as a whole.',
  },
  hidden: {
    label: 'Hidden',
    description: 'Carries a value the person never sees.',
  },
};

/**
 * A label for a component type.
 *
 * A type with no entry in the table falls back to the type itself, so
 * an unexpected type is still named rather than shown as blank.
 */
export function componentTypeLabel(type: string): string {
  return COMPONENT_TYPE_LABELS[type]?.label ?? type;
}

/**
 * A one-line description for a component type.
 *
 * An unknown type has no description to give, so this returns
 * undefined rather than inventing one.
 */
export function componentTypeDescription(type: string): string | undefined {
  return COMPONENT_TYPE_LABELS[type]?.description;
}
