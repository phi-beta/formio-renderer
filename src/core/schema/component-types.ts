/**
 * Form.io component type vocabulary.
 *
 * Form.io's component taxonomy is organised in five categories (Basic, Advanced,
 * Layout, Data, Premium). This module enumerates the types we can RENDER, and
 * separately the types we can VALIDATE, because those two sets differ:
 *
 *   - Layout components (panel, columns, fieldset, table, tabs, well, content,
 *     htmlelement) carry no data; they shape the tree.
 *   - Input components carry a `key` and produce a submission value.
 *   - Action components (button) never produce a value; they trigger behaviour.
 *
 * A type that is renderable but not validatable (e.g. `htmlelement`) is legal.
 * A type that is validatable but not renderable is a hard error — we would
 * accept a value we cannot display.
 */

/** Layout (non-input) component types. These shape the tree, hold no data. */
export const LAYOUT_COMPONENT_TYPES = [
  'panel',
  'columns',
  'fieldset',
  'table',
  'tabs',
  'well',
  'content',
  'htmlelement',
  'container',
] as const;

/** Action component types. They trigger behaviour, never hold data. */
export const ACTION_COMPONENT_TYPES = ['button'] as const;

/**
 * Input component types we can render.
 *
 * `custom` is deliberately EXCLUDED. A custom component's schema is a
 * formio.js plugin; rendering it requires the plugin's own implementation,
 * which we cannot synthesise. Supporting it would mean a false promise that
 * the field renders correctly.
 */
export const INPUT_COMPONENT_TYPES = [
  'textfield',
  'textarea',
  'number',
  'password',
  'email',
  'url',
  'phoneNumber',
  'checkbox',
  'radio',
  'selectboxes',
  'select',
  'datetime',
  'day',
  'time',
  'currency',
  'survey',
  'hidden',
  'signature',
  'file',
] as const;

/**
 * Component types that NEST their children's values.
 *
 * A `nesteddata` component holds an object in the submission, and its
 * children live inside it:
 *
 *   { "type": "nesteddata", "key": "address",
 *     "components": [ { "type": "textfield", "key": "city" } ] }
 *
 * produces `{ address: { city: ... } }`.
 *
 * This is formiojs's `NestedDataComponent`
 * (`formiojs/src/components/_classes/nesteddata/`). Its children are
 * addressed as `address[city]`, which lodash resolves to the nested
 * object - the evidence is formiojs's own unit test, which asserts
 * `input[name="data[firstName]"]`.
 */
export const NESTING_COMPONENT_TYPES = ['nesteddata'] as const;

/** Every component type this renderer recognises. */
export const SUPPORTED_COMPONENT_TYPES = [
  ...LAYOUT_COMPONENT_TYPES,
  ...ACTION_COMPONENT_TYPES,
  ...INPUT_COMPONENT_TYPES,
  ...NESTING_COMPONENT_TYPES,
] as const;

export type LayoutComponentType = (typeof LAYOUT_COMPONENT_TYPES)[number];
export type ActionComponentType = (typeof ACTION_COMPONENT_TYPES)[number];
export type InputComponentType = (typeof INPUT_COMPONENT_TYPES)[number];
export type NestingComponentType = (typeof NESTING_COMPONENT_TYPES)[number];
export type SupportedComponentType = (typeof SUPPORTED_COMPONENT_TYPES)[number];

/**
 * Component types that accept child components.
 *
 * This drives the recursive walk. A component NOT in this list is a leaf:
 * its `components` array, if present in the source JSON, is not traversed.
 */
export const CONTAINER_COMPONENT_TYPES = [
  'panel',
  'columns',
  'fieldset',
  'table',
  'tabs',
  'well',
  'container',
  ...NESTING_COMPONENT_TYPES,
] as const;

export type ContainerComponentType = (typeof CONTAINER_COMPONENT_TYPES)[number];

/** True when the type accepts child components. */
export function isContainerType(type: string): type is ContainerComponentType {
  return (CONTAINER_COMPONENT_TYPES as readonly string[]).includes(type);
}

/** True when the type holds no data (layout wrapper). */
export function isLayoutType(type: string): type is LayoutComponentType {
  return (LAYOUT_COMPONENT_TYPES as readonly string[]).includes(type);
}

/**
 * True when the type NESTS its children's values.
 *
 * A nesting component holds no value of its own - it contributes a
 * container object to the submission and its children live inside it.
 */
export function isNestingType(type: string): type is NestingComponentType {
  return (NESTING_COMPONENT_TYPES as readonly string[]).includes(type);
}

/** True when the type is an action (button). */
export function isActionType(type: string): type is ActionComponentType {
  return (ACTION_COMPONENT_TYPES as readonly string[]).includes(type);
}

/**
 * True when the type produces a submission value.
 *
 * Note `hidden` IS an input — it writes a value into the submission but is
 * not visible to the user. `container` is NOT an input; it is a layout
 * wrapper whose children write at the top level of the submission.
 */
export function isInputType(type: string): type is InputComponentType {
  return (INPUT_COMPONENT_TYPES as readonly string[]).includes(type);
}

/** True when the type is one we know how to render at all. */
export function isSupportedType(type: string): type is SupportedComponentType {
  return (SUPPORTED_COMPONENT_TYPES as readonly string[]).includes(type);
}

/**
 * Input types whose value is a boolean.
 *
 * Drives the "required" semantics: a required checkbox must be CHECKED, not
 * merely present, so validation differs from the other types.
 */
export const BOOLEAN_INPUT_TYPES = ['checkbox'] as const;

export function isBooleanInputType(type: string): boolean {
  return (BOOLEAN_INPUT_TYPES as readonly string[]).includes(type);
}

/**
 * Input types that can hold several values at once.
 *
 * These produce an array in the submission even with a single selection.
 */
export const MULTI_VALUE_INPUT_TYPES = ['selectboxes'] as const;

export function isMultiValueInputType(type: string): boolean {
  return (MULTI_VALUE_INPUT_TYPES as readonly string[]).includes(type);
}
