/**
 * React barrel — the rendering half of the library.
 *
 * The React layer is optional. The core (`formio-renderer/core`) has no
 * React dependency, so a server can validate a submission against the same
 * schema without rendering anything.
 */

export { FormRenderer, type FormRendererProps, type FormState } from './FormRenderer.js';
export { useFormState, type UseFormStateOptions } from './useFormState.js';
export { Field, type FieldProps } from './Field.js';
export { Layout, type LayoutProps } from './Layout.js';
