/**
 * The studio barrel.
 *
 * The studio is the authoring surface. It is SEPARATE from the renderer so
 * that a consumer can ship a form without shipping the studio — the studio's
 * dependencies never reach a published form.
 */

export { FormStudio, type FormStudioProps, type StudioMode } from './FormStudio.js';
export { FormList, type FormListProps } from './FormList.js';
export { SchemaEditor, type SchemaEditorProps, IssueRow } from './SchemaEditor.js';
export { FreeformEditor, type FreeformEditorProps } from './FreeformEditor.js';
export { GeneratePanel, type GeneratePanelProps } from './GeneratePanel.js';
export { TemplatePicker, type TemplatePickerProps, TemplateSwatch } from './TemplatePicker.js';
export { TemplateManager, type TemplateManagerProps } from './TemplateManager.js';
export { NewTemplateDialog, type NewTemplateDialogProps } from './NewTemplateDialog.js';
export {
  DiscardChangesDialog,
  type DiscardChangesDialogProps,
} from './DiscardChangesDialog.js';
export { PreviewPane, type PreviewPaneProps } from './PreviewPane.js';
export { StudioGroup, type StudioGroupLevel, type StudioGroupProps } from './StudioGroup.js';
export {
  LastSavedLabel,
  SaveStateView,
  type LastSavedLabelProps,
  type SaveStateViewProps,
} from './SaveStateView.js';
export {
  IDLE_SAVE_STATE,
  formatSavedTime,
  saveAnnouncement,
  type EditorSaveState,
  type SaveState,
} from './save-state.js';
export { useRegistry, type UseRegistryOptions, type UseRegistryValue } from './useRegistry.js';
export {
  useTemplateRegistry,
  type UseTemplateRegistryOptions,
  type UseTemplateRegistryValue,
} from './useTemplateRegistry.js';
export { PageTemplateEditor, type PageTemplateEditorProps } from './PageTemplateEditor.js';
export { CataloguePicker, type CataloguePickerProps } from './CataloguePicker.js';
export { PublishPanel, type PublishPanelProps } from './PublishPanel.js';
export { ServiceSettings, type ServiceSettingsProps } from './ServiceSettings.js';
export { EditorFormHeading, type EditorFormHeadingProps } from './EditorFormHeading.js';
export {
  COMPONENT_TYPE_LABELS,
  componentTypeDescription,
  componentTypeLabel,
  type ComponentTypeLabel,
} from './component-type-labels.js';
