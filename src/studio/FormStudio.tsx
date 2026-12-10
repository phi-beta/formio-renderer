/**
 * The studio — the authoring interface.
 *
 * The studio is a SEPARATE surface from the renderer. A form rendered for a
 * person filling it in carries no authoring controls; the studio is where
 * those controls live.
 *
 * The separation is deliberate and load-bearing:
 *
 *   - `<FormRenderer>` renders a form. It has no notion of editing.
 *   - `<FormStudio>` manages forms. It renders a preview, but the preview
 *     is a CHILD of the studio's chrome.
 *
 * So the "clean option that displays no governance or management controls"
 * the brief asks for is not a prop on the renderer — it is simply the
 * renderer, used on its own. The studio composes it with its own chrome.
 *
 * The studio's authoring paths are three, all producing the same validated
 * schema: PASTE (a Form.io JSON document), FREEFORM (a structured field
 * list), and GENERATE (a natural-language brief via an LLM).
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useRegistry, type UseRegistryOptions } from './useRegistry.js';
import { useTemplateRegistry } from './useTemplateRegistry.js';
import { FormList } from './FormList.js';
import { SchemaEditor } from './SchemaEditor.js';
import { FreeformEditor } from './FreeformEditor.js';
import { GeneratePanel } from './GeneratePanel.js';
import { TemplatePicker } from './TemplatePicker.js';
import { CataloguePicker } from './CataloguePicker.js';
import { DiscardChangesDialog } from './DiscardChangesDialog.js';
import { IDLE_SAVE_STATE, type SaveState } from './save-state.js';
import { catalogueTemplatesFor } from '../catalogue/catalogue-templates.js';
import { type CatalogueBrand, type ThemeMode } from '../catalogue/index.js';
import { TemplateManager } from './TemplateManager.js';
import { NewTemplateDialog } from './NewTemplateDialog.js';
import { PageTemplateEditor } from './PageTemplateEditor.js';
import { PublishPanel } from './PublishPanel.js';
import { ServiceSettings } from './ServiceSettings.js';
import { isWizardSchema } from '../core/publish/publish.js';
import { PreviewPane } from './PreviewPane.js';
import { PageLayoutPreview } from './PageLayoutPreview.js';
import { StudioGroup } from './StudioGroup.js';
import { resolveFormAppearance } from './appearance.js';
import type { FormDefinition } from '../core/registry/registry.js';
import type { FormStore } from '../core/registry/store.js';
import type { TemplateStore } from '../core/registry/template-store.js';
import { BUILT_IN_TEMPLATES, NEUTRAL } from '../core/theme/templates.js';
import { PAGE_TEMPLATES } from '../core/template/page-templates.js';

/** The authoring path the studio is currently using. */
export type StudioMode = 'paste' | 'freeform' | 'generate';

/**
 * The section of the inspector showing on the right.
 *
 * The right column stacks one section at a time. The sections are
 * grouped by what they are FOR, not by where they used to sit:
 *
 * - `design`   - the theme catalogue and the user's templates. What
 *                it looks like.
 * - `layout`   - the page template and the starting point. How it is
 *                arranged.
 * - `publish`  - where the published document will live.
 * - `service`  - the operator's two tokens.
 * - `templates`- what templates exist and what to do with them.
 */
/**
 * The title the page layout preview shows at the top of the page.
 *
 * It comes from the SCHEMA, the same source the published document
 * reads it from, so the preview's heading matches what will be
 * published.
 */
function pagePreviewTitle(schema: unknown): string {
  if (typeof schema === 'object' && schema !== null) {
    const title = (schema as { title?: unknown }).title;
    if (typeof title === 'string' && title.length > 0) return title;
  }
  return 'Preview';
}

export type InspectorSection = 'design' | 'layout' | 'publish' | 'service' | 'templates';

/** The inspector's sections, in the order they appear in the tab strip. */
export const INSPECTOR_SECTIONS: ReadonlyArray<{ id: InspectorSection; label: string }> = [
  { id: 'design', label: 'Design' },
  { id: 'layout', label: 'Layout' },
  { id: 'publish', label: 'Publish' },
  { id: 'service', label: 'Service' },
  { id: 'templates', label: 'Templates' },
];

/** Props for the studio. */
export interface FormStudioProps {
  /** Where forms are persisted. Defaults to an in-memory store. */
  store?: FormStore;
  /**
   * Where templates are persisted.
   *
   * Defaults to an in-memory store. A consumer that wants templates to
   * survive a reload passes the same kind of store it passes for forms.
   */
  templateStore?: TemplateStore;
  /** The registry's name. */
  registryName?: string;
  /**
   * The templates available when the template store holds none.
   *
   * These are SEEDED into the template registry on first load, so the
   * studio's template list and the library's presets are the same list
   * - a person who deletes a built-in has really deleted it.
   */
  templates?: typeof BUILT_IN_TEMPLATES;
  /**
   * The function that turns a natural-language brief into a form draft.
   *
   * The studio does NOT call an LLM itself — the caller owns the model
   * choice, the credentials and the cost. This is a function the studio
   * calls, so a consumer can point it at any model, or at a mock.
   */
  generate?: (brief: string) => Promise<unknown>;
  /** Called when the user submits a form from the preview. */
  onSubmit?: (form: FormDefinition, data: Record<string, unknown>) => void;
  /**
   * Where the SERVICE is reachable.
   *
   * The studio publishes forms but does not serve them - the service
   * does. This is the base URL the service is at, so the publish
   * panel can show the URL a published form will have. When it is
   * not given, the panel shows the path only.
   */
  serviceUrl?: string | undefined;
  /** Extra class on the wrapping element. */
  className?: string;
}

/**
 * The authoring studio.
 *
 * The studio has two panes: a LIST of the forms in the registry, and the
 * EDITING area for the selected form. The editing area has three authoring
 * modes plus a live PREVIEW, so the user sees the form as they author it.
 */
export function FormStudio({
  store,
  templateStore,
  registryName = 'Forms',
  templates = BUILT_IN_TEMPLATES,
  generate,
  onSubmit,
  serviceUrl,
  className,
}: FormStudioProps): ReactNode {
  const registryOptions = useMemo<UseRegistryOptions>(
    () => (store ? { store, name: registryName } : { name: registryName }),
    [store, registryName],
  );
  const registry = useRegistry(registryOptions);

  /*
   * The TEMPLATE registry is a separate registry with its own store.
   *
   * The templates the studio offers are the ones the template registry
   * holds - so a template a person adds in the manager is immediately
   * pickable for a form, and a template they delete disappears from the
   * picker. The `templates` prop seeds the registry on first load; it
   * does not override it after that.
   */
  const templateRegistry = useTemplateRegistry({
    ...(templateStore ? { store: templateStore } : {}),
    name: 'Templates',
  });
  const [creatingTemplate, setCreatingTemplate] = useState(false);

  /*
   * The catalogue brand and mode.
   *
   * The picker shows one brand's themes in one mode. The new-template
   * dialog's bases come from the SAME brand and mode, so the bases
   * offered are the themes the person is looking at.
   */
  const [catalogueBrand, setCatalogueBrand] = useState<CatalogueBrand>('nq');
  const [catalogueMode, setCatalogueMode] = useState<ThemeMode>('light');

  const [selectedId, setSelectedId] = useState<string | undefined>(undefined);
  const [mode, setMode] = useState<StudioMode>('paste');
  const [dirty, setDirty] = useState(false);
  /*
  THE INSPECTOR'S ACTIVE SECTION.

  The right column was six groups in one stream - 104 controls over
  3,717 px - and a person had to scroll through all of it to reach
  any one part.

  Now it is one group at a time, chosen from a tab strip. The column's
  height becomes the height of the TALLEST single group rather than
  the sum of all of them.
*/
const [inspectorSection, setInspectorSection] = useState<InspectorSection>('design');

  /*
   * The save state.
   *
   * THE DEFECT THIS FIXES: saving had no outcome. The dirty banner
   * vanished and nothing else happened - no confirmation, no
   * announcement, no change to the button. The only evidence that a
   * save worked was that the unsaved warning disappeared, which is
   * exactly what a FAILED save produced too.
   *
   * The studio owns the write, so the studio owns the outcome. The
   * editors render it next to their Save button.
   */
  const [saveState, setSaveState] = useState<SaveState>(IDLE_SAVE_STATE);

  /*
   * The discard guard.
   *
   * THE DEFECT THIS FIXES: switching to another form, or switching
   * authoring method, unmounted the editor and threw away whatever was
   * in it — silently. The dirty flag existed and worked; it was simply
   * never consulted. `onSelect` called `setDirty(false)` before
   * anything asked the person, and `<SchemaEditor key={selected?.id}>`
   * remounts the editor, discarding its local state.
   *
   * WHY A PENDING ACTION RATHER THAN A CHECK AT EACH CALL SITE
   *
   * The action that would discard the work is known at the moment the
   * person asks for it, but the ANSWER arrives later, from a dialog. So
   * the action is parked here and replayed on "Discard changes". That
   * means the guard covers every path out of the editor by
   * construction — a new call site cannot forget to consult it — rather
   * than by remembering to check at each of the places that would
   * unmount the editor.
   */
  const pendingActionRef = useRef<(() => void) | null>(null);
  const [discardPrompt, setDiscardPrompt] = useState(false);

  /**
   * Run an action that would discard unsaved work — or ask first.
   */
  const confirmDiscard = useCallback(
    (action: () => void) => {
      if (!dirty) {
        action();
        return;
      }
      pendingActionRef.current = action;
      setDiscardPrompt(true);
    },
    [dirty],
  );

  const resolveDiscard = useCallback((discard: boolean) => {
    const action = pendingActionRef.current;
    pendingActionRef.current = null;
    setDiscardPrompt(false);
    if (discard && action) action();
  }, []);
  // The two tokens, kept for the session only.
  //
  // A token in local storage is a token in a file anybody can read,
  // and the service's token in particular is a secret that guards
  // your submissions. So these live in memory and go when the tab
  // closes.
  const [serviceToken, setServiceToken] = useState('');
  const [formToken, setFormToken] = useState('');

  /**
   * The templates the pickers and the preview use.
   *
   * The registry's templates, once it has loaded. Before it loads, the
   * built-ins are shown so the studio is never empty for a frame.
   */
  const availableTemplates = useMemo(
    () =>
      templateRegistry.templates.length > 0
        ? templateRegistry.formTemplates
        : templates,
    [templateRegistry.formTemplates, templateRegistry.templates.length, templates],
  );

  /*
   * The bases the new-template dialog offers.
   *
   * The user's own templates, plus the catalogue's themes for the
   * brand and mode the picker is on. A catalogue theme carries its own
   * id as the theme it overrides, so a template made from one FOLLOWS
   * that theme's colours rather than freezing a copy of them.
   */
  const templateBases = useMemo(
    () => [
      ...availableTemplates.map((template) => ({
        id: template.id,
        name: template.name,
        tokens: template.tokens,
        options: template.options,
      })),
      ...catalogueTemplatesFor(catalogueBrand, catalogueMode, NEUTRAL).map((template) => ({
        id: template.id,
        name: template.name,
        tokens: template.tokens,
        options: template.options,
        overridesCatalogueTheme: template.id,
      })),
    ],
    [availableTemplates, catalogueBrand, catalogueMode],
  );

  const selected = useMemo(
    () => registry.forms.find((form) => form.id === selectedId),
    [registry.forms, selectedId],
  );

  /*
   * THE APPEARANCE.
   *
   * The form's theme and the form's template are two fields, and
   * they are resolved TOGETHER - once, here - so that every surface
   * shows the same form. The live preview, the page preview, the
   * publish panel and the command line all read this one value.
   *
   * Before this, the theme picker and the template picker both wrote
   * `templateId`, so whichever was clicked last silently replaced the
   * other, and the publish panel looked the template up in the USER's
   * list only - which meant a catalogue theme produced an unthemed
   * published document.
   */
  const appearance = useMemo(
    () =>
      selected
        ? resolveFormAppearance(selected, availableTemplates)
        : { themeId: undefined, template: undefined, followsCatalogueTheme: false },
    [selected, availableTemplates],
  );

  /*
   * WHETHER THE PERSON IS STARTING A NEW FORM.
   *
   * The studio opens on the first form in the registry, which is right
   * for arriving at the studio - but it made the editor's EMPTY state
   * unreachable, and the empty state is the one the paste path creates
   * a form from. So "no form selected" had two meanings - "the studio
   * has not loaded yet" and "the person asked for a new form" - and
   * only the first was reachable.
   *
   * This flag separates them. The auto-select below runs until the
   * person asks for a new form; after that, the empty state stays
   * empty until they pick a form from the list.
   */
  const [startingNew, setStartingNew] = useState(false);

  // Select the first form when the registry loads, so the studio never
  // opens on an empty pane with a populated list beside it.
  //
  // The `startingNew` guard is what keeps the NEW-FORM state stable:
  // without it, the effect would immediately select the first form
  // again and the person could never reach the empty editor.
  useEffect(() => {
    if (!selectedId && !startingNew && registry.forms.length > 0) {
      setSelectedId(registry.forms[0]!.id);
    }
  }, [registry.forms, selectedId, startingNew]);

  /*
   * The save.
   *
   * The outcome is the point of this function. A save that lands says
   * so, visibly and in the live region; a save that FAILS says that
   * too, with the reason. The old behaviour - the dirty banner simply
   * disappearing - could not tell the two apart.
   *
   * The `saved` confirmation is BRIEF and the timestamp PERSISTS: the
   * question "did that work?" is asked right after the click, and the
   * question "is this the version I want?" is asked later. The brief
   * confirmation answers the first; the timestamp answers the second.
   *
   * The timestamp comes from the form's own `updatedAt`, which the
   * registry stamps on every write. So it is the persisted time, not
   * the time the browser happened to click.
   */
  const handleSave = useCallback(
    async (name: string, schema: unknown, description: string, templateId: string) => {
      setSaveState({ status: 'saving' });
      try {
        if (selected) {
          await registry.update(selected.id, { name, schema, description, templateId });
        } else {
          const created = await registry.create({ name, schema, description, templateId });
          setSelectedId(created.id);
        }
        setDirty(false);
        setSaveState({ status: 'saved', at: new Date().toISOString() });
      } catch (cause) {
        /*
         * A FAILED save leaves the work UNSAVED.
         *
         * The editor calls `onDirty(false)` the moment it hands the
         * schema over, because from the editor's point of view the
         * work is no longer in the textarea - it is in the studio's
         * hands. If the write then fails, the work exists nowhere:
         * the editor has released it and the store never took it.
         *
         * So the dirty flag is restored here. A person whose save
         * failed must still see "Unsaved changes", or they will
         * believe their work is safe when it is not.
         */
        setDirty(true);
        setSaveState({
          status: 'error',
          message: cause instanceof Error ? cause.message : String(cause),
        });
      }
    },
    [registry, selected],
  );

  /*
   * The save state, as the editors see it.
   *
   * One object rather than three props, because the three travel
   * together and a prop list that must be kept in step is a prop list
   * that will get out of step.
   *
   * The `lastSavedAt` is the SELECTED FORM's own `updatedAt` - the
   * time the registry stamped on the last write. It is persisted
   * data, not studio-local state, so it survives a reload and it
   * cannot claim a save that never happened.
   */
  const editorSaveState = useMemo(
    () => ({
      state: saveState,
      dirty,
      ...(selected?.updatedAt ? { lastSavedAt: selected.updatedAt } : {}),
    }),
    [saveState, dirty, selected?.updatedAt],
  );

  const handleDelete = useCallback(
    async (id: string) => {
      await registry.remove(id);
      if (selectedId === id) setSelectedId(undefined);
      // Deleting the form that was open leaves the studio with
      // nothing selected - which is the NEW-FORM state, not a blank
      // pane, so the flag goes with it.
      if (selectedId === id) setStartingNew(false);
    },
    [registry, selectedId],
  );

  return (
    <div className={`fx-studio${className ? ` ${className}` : ''}`}>
      {/*
        THE SKIP LINKS.

        The tab order used to be: four form names, four delete
        buttons, three tabs, and then - at stop seventeen - the right
        column. The preview, the publish panel and the template
        manager were all past the first dozen stops, so a person
        working from the keyboard could not reach them without
        tabbing through the whole form list every time.

        Two links fix that, and they are the first thing in the tab
        order: one to the editor, one to the preview. A skip link is
        visible only when it is focused, so it costs a sighted person
        nothing and gives a keyboard user a way past the list.
      */}
      <nav className="fx-skip-links" aria-label="Skip to">
        <a className="fx-skip-link" href="#fx-studio-editor">
          Skip to the editor
        </a>
        <a className="fx-skip-link" href="#fx-studio-preview">
          Skip to the preview
        </a>
      </nav>
      <header className="fx-studio__header">
        {/*
          THE STUDIO'S TITLE IS THE FORM'S NAME, WHEN THERE IS ONE.

          It used to always be "Form studio", and the form being edited
          had its name as an h2 at the very BOTTOM of the right column
          - 5,600 px down, under 3,190 px of theme catalogue. A
          screen-reader person navigating by heading reached the
          studio's chrome long before they reached the form they were
          editing, and a person who could see the page had no idea
          which form they were in until they scrolled to the bottom.

          So the h1 is the form's name when a form is selected, and
          the app's name becomes the subtitle. The document outline
          then starts with the thing the document is about.
        */}
        <h1 className="fx-studio__title">
          {startingNew ? 'New form' : selected ? selected.name : 'Form studio'}
        </h1>
        <p className="fx-studio__subtitle">
          {startingNew
            ? `New form \u00b7 paste a Form.io schema and save it.`
            : registry.forms.length === 0
              ? 'No forms yet. Author one with the panel on the right.'
              : selected
                ? `Form studio \u00b7 ${registry.forms.length} form${registry.forms.length === 1 ? '' : 's'} in ${registry.registry.name}.`
                : `${registry.forms.length} form${registry.forms.length === 1 ? '' : 's'} in ${registry.registry.name}.`}
        </p>
        {registry.error ? (
          <p className="fx-studio__error" role="alert">
            {registry.error}
          </p>
        ) : null}
      </header>

      <div className="fx-studio__body">
        {/*
          A `<nav>` rather than an `<aside>`: this list switches the MAIN
          panel's content, so it is a navigation landmark, not complementary
          content. `<aside>` would be a `complementary` region, which
          mis-describes what it does.
        */}
        <nav className="fx-studio__sidebar" aria-label="Forms">
          <FormList
            forms={registry.forms}
            selectedId={selectedId}
            onSelect={(id) => {
              /*
               * Selecting a different form unmounts the editor, so the
               * guard asks first when there is unsaved work.
               */
              confirmDiscard(() => {
                setSelectedId(id);
                setDirty(false);
                // Picking a form ends the "starting a new form" state.
                setStartingNew(false);
              });
            }}
            onDelete={handleDelete}
            onCreate={() => {
              /*
               * STARTING A NEW FORM.
               *
               * This unmounts the editor, so the guard asks first when
               * there is unsaved work - the same rule as selecting a
               * different form, because it is the same consequence.
               *
               * The editor's empty state is where the new form is
               * actually authored: the paste path validates the
               * schema and saves it as a NEW form, because there is
               * no selected form to update.
               */
              confirmDiscard(() => {
                setSelectedId(undefined);
                setDirty(false);
                setStartingNew(true);
              });
            }}
          />
        </nav>

        <main className="fx-studio__main" id="fx-studio-editor">
          {/*
            THE TWO EDITORS, AND THE GENERATOR, ARE NOT PEERS.

            "Paste JSON" and "Freeform" are two editors for the SAME
            form - a person can move between them and work on the
            same thing. "Generate with AI" is not an editor at all: it
            is a way to START a form, and what it produces is then
            edited in one of the other two.

            They used to sit in one strip of three tabs, which said
            they were three ways to do one thing. The generator is now
            set apart from the two editors, and labelled as the
            starting point it is.

            The generator stays a tab - it swaps the panel, like the
            other two - but it sits to the RIGHT of a separator, so the
            strip reads "two editors | a way to start".
          */}

          <div className="fx-studio__work">
              {/*
                THE PREVIEW IS THE FOCAL POINT, AND IT IS IN THE CENTRE.

                The live preview is the answer to "what am I making", and
                the studio used to put it last in the right column - so
                seeing the effect of an edit meant scrolling past 3,000
                px of settings, and then the preview sat alone in a
                column of its own.

                Now it is ABOVE the editor, and it is the widest thing
                on the page. It used to be a side-by-side split - 616 px
                of editor beside a 288 px preview - which made the
                preview the smaller of the two, and the Layout panel's
                secondary page preview (346 px) WIDER than the primary
                one. The hierarchy was inverted on screen.

                The preview is no longer collapsible: a focal point that
                can be hidden is not one.
              */}
              <section
                className="fx-studio__preview"
                id="fx-studio-preview"
                aria-label={inspectorSection === 'layout' ? 'Page layout' : 'Live preview'}
                /*
                  The page-layout preview is taller than this slot, so
                  this box scrolls. A scrollable region must be
                  reachable by KEYBOARD, so it carries a tabindex -
                  otherwise a keyboard user cannot scroll it and the
                  a11y scan flags `scrollable-region-focusable`.
                */
                tabIndex={0}
              >
                {selected ? (
                  <>
                    {/*
                      ON THE LAYOUT TAB, THE PAGE LAYOUT IS THE PREVIEW.

                      The live preview answers "what am I making"; the
                      page-layout preview answers "what will the PAGE
                      around it look like". They are different
                      surfaces, and the Layout tab is about the second
                      one.

                      Showing both at once put the page preview in a
                      42vh row it could not fit in, so it overflowed the
                      row and the editor's panel - the next grid row -
                      painted straight over it. The preview's heading
                      sat at y = 683, the editor's JSON textarea
                      occupied the same place, and 309 px of the preview
                      were unreachable. The author saw the live form
                      and the editor, and no page preview at all.

                      On this tab the page-layout preview takes the
                      preview slot INSTEAD of the live one: it is the
                      thing being judged, it gets the full focal area,
                      and nothing can overlap it.
                    */}
                    {inspectorSection === 'layout' ? (
                      <div className="fx-studio__page-preview">
                        <h2 className="fx-studio__page-preview-title">Page layout</h2>
                        <PageLayoutPreview
                          schema={selected.schema}
                          pageTemplate={selected.pageTemplate}
                          theme={appearance.template?.tokens}
                          title={pagePreviewTitle(selected.schema)}
                          isWizard={isWizardSchema(selected.schema)}
                        />
                      </div>
                    ) : (
                      <PreviewPane
                        form={selected}
                        templates={availableTemplates}
                        {...(onSubmit ? { onSubmit: (data: Record<string, unknown>) => onSubmit(selected, data) } : {})}
                      />
                    )}
                  </>
                ) : (
                  <p className="fx-studio__empty">Save a form to see its preview.</p>
                )}
              </section>

            <div
              role="tabpanel"
              id={`fx-panel-${mode}`}
              aria-labelledby={`fx-tab-${mode}`}
              className="fx-studio__panel"
            >
              <div className="fx-studio__panel-head">
              {/*
                THE MODE SWITCHER LIVES HERE NOW.

                It used to be a full-width band above the centre
                column - a permanent row occupying the top of the
                focal area to choose between three ways of doing one
                thing, in a column whose preview half was 288 px.

                It is now the editor's own header, because it CHOOSES
                THE EDITOR. It sits directly above the editor it
                selects, so the relationship is spatial rather than
                something the eye has to work out across the column.
              */}
            <div className="fx-studio__modes">
              <div className="fx-studio__tabs" role="tablist" aria-label="Authoring method">
                {(['paste', 'freeform'] as const).map((value) => (
                  <button
                    key={value}
                    type="button"
                    role="tab"
                    id={`fx-tab-${value}`}
                    aria-selected={mode === value}
                    aria-controls={`fx-panel-${value}`}
                    className={`fx-tab-button${mode === value ? ' fx-tab-button--active' : ''}`}
                    onClick={() => {
                      /*
                       * Switching authoring method unmounts the current
                       * editor, so the guard asks first when there is
                       * unsaved work.
                       *
                       * This is the most likely accidental action in the
                       * studio — a person clicks "Freeform" to see the
                       * structured view of what they just pasted, and the
                       * paste is gone.
                       */
                      confirmDiscard(() => setMode(value));
                    }}
                  >
                    {value === 'paste' ? 'Paste JSON' : 'Freeform'}
                  </button>
                ))}
              </div>

              <span className="fx-studio__modes-separator" aria-hidden="true" />

              <div className="fx-studio__tabs" role="tablist" aria-label="Start from a description">
                <button
                  type="button"
                  role="tab"
                  id="fx-tab-generate"
                  aria-selected={mode === 'generate'}
                  aria-controls="fx-panel-generate"
                  className={`fx-tab-button fx-tab-button--generator${mode === 'generate' ? ' fx-tab-button--active' : ''}`}
                  onClick={() => {
                    confirmDiscard(() => setMode('generate'));
                  }}
                >
                  Generate with AI
                </button>
              </div>
            </div>
              </div>
              {mode === 'paste' ? (
                <SchemaEditor
                  key={selected?.id ?? 'new'}
                  form={selected}
                  onSave={handleSave}
                  onDirty={setDirty}
                  templates={availableTemplates}
                  saveState={editorSaveState}
                />
              ) : null}

              {mode === 'freeform' ? (
                <FreeformEditor
                  key={selected?.id ?? 'new'}
                  form={selected}
                  onSave={handleSave}
                  onDirty={setDirty}
                  templates={availableTemplates}
                  saveState={editorSaveState}
                />
              ) : null}

              {mode === 'generate' ? (
                <GeneratePanel
                  key={selected?.id ?? 'new'}
                  form={selected}
                  {...(generate ? { generate } : {})}
                  onSave={handleSave}
                  onDirty={setDirty}
                  templates={availableTemplates}
                  saveState={editorSaveState}
                />
              ) : null}
            </div>
          </div>
        </main>

        {/*
          The aside is a SIBLING of <main>, not a child of it.

          The layout is a three-column grid: list, editor, presentation.
          When the aside sits inside <main> it becomes the second grid
          item, so it renders in the MIDDLE column underneath the
          editor - the presentation panel lands under the form it
          presents, and the third column stays empty.

          The DOM structure and the grid have to agree, and the grid is
          the one that was designed for the layout.
        */}
        {/*
          THE RIGHT COLUMN.

          It used to be five unrelated things stacked under one
          heading - "Presentation" - which named one of the five
          rather than the group. And the thing that shows you what
          you are making was LAST, so you scrolled past 3,190 px of
          theme catalogue to see it.

          It is now three named groups plus the preview at the top,
          and the outline describes the column's actual shape:
          Preview, Theme, Layout, Publish, Templates.

          The preview is FIRST because it is the answer to "what am I
          making". The catalogue is second because it is where most
          themes live. Everything else follows.

          The heading levels are h2 for the column's groups and h3 for
          the things inside them, which is what makes "Publish" a PEER
          of "Page template" rather than a child of it. It used to be
          an h4 under the page template, so the outline claimed
          publishing was a sub-topic of the page template.
        */}
        <aside className="fx-studio__aside" aria-label="Form presentation">
              {/*
            THE INSPECTOR.

            Six groups used to be stacked in this column - 104 controls
            over 3,717 px - and reaching any one of them meant
            scrolling through all the others.

            Now it is ONE section at a time, chosen from a tab strip.
            The column's height is the height of the tallest single
            section rather than the sum of all of them, and the tab
            strip says what is in the column without scrolling it.

            This is the same tablist/tabpanel idiom Phase 5 used for
            the two authoring modes, so the studio has ONE way of
            saying "choose one of several, show one".
          */}
          <div className="fx-studio__inspector-tabs" role="tablist" aria-label="Form settings">
            {INSPECTOR_SECTIONS.map((section) => (
              <button
                key={section.id}
                type="button"
                role="tab"
                id={`fx-inspector-tab-${section.id}`}
                aria-selected={inspectorSection === section.id}
                aria-controls={`fx-inspector-panel-${section.id}`}
                tabIndex={inspectorSection === section.id ? 0 : -1}
                className={`fx-tab-button${inspectorSection === section.id ? ' fx-tab-button--active' : ''}`}
                onClick={() => setInspectorSection(section.id)}
                onKeyDown={(event) => {
                  /*
                    The arrow keys move between the tabs, the way a
                    tablist is expected to behave - so the strip is
                    reachable and operable without a mouse.
                  */
                  const index = INSPECTOR_SECTIONS.findIndex((s) => s.id === inspectorSection);
                  let next = index;
                  if (event.key === 'ArrowRight') next = (index + 1) % INSPECTOR_SECTIONS.length;
                  else if (event.key === 'ArrowLeft') next = (index - 1 + INSPECTOR_SECTIONS.length) % INSPECTOR_SECTIONS.length;
                  else if (event.key === 'Home') next = 0;
                  else if (event.key === 'End') next = INSPECTOR_SECTIONS.length - 1;
                  else return;
                  event.preventDefault();
                  const target = INSPECTOR_SECTIONS[next];
                  if (target) setInspectorSection(target.id);
                }}
              >
                {section.label}
              </button>
            ))}
          </div>

          {INSPECTOR_SECTIONS.map((section) => (
            <div
              key={section.id}
              role="tabpanel"
              id={`fx-inspector-panel-${section.id}`}
              aria-labelledby={`fx-inspector-tab-${section.id}`}
              className="fx-studio__inspector-panel"
              hidden={inspectorSection !== section.id}
            >
              {section.id === 'design' ? (
                selected ? (
                  <>
                    {/*
                      THE THEME.

                      The catalogue comes first within this section
                      because it is where most themes live - 51 themes
                      in two brands, three modes each. The picker below
                      is for templates the USER has made, which are a
                      different kind of thing: a catalogue theme is a
                      brand's colour scheme, a user template is a
                      starting point they have adjusted.

                      Phase 4 gives the catalogue a search box and
                      collapses the families; that is why the
                      catalogue is its own group rather than sharing
                      one with the picker.
                    */}
                    <StudioGroup title="Theme" level={3}>
                      <CataloguePicker
                        form={selected}
                        brand={catalogueBrand}
                        onBrandChange={setCatalogueBrand}
                        mode={catalogueMode}
                        onModeChange={setCatalogueMode}
                        onChange={(themeId) => {
                          void registry.update(selected.id, { themeId });
                        }}
                      />

                      <TemplatePicker
                        form={selected}
                        templates={availableTemplates}
                        onChange={(templateId) => {
                          void registry.update(selected.id, { templateId });
                        }}
                      />
                    </StudioGroup>
                  </>
                ) : (
                  <p className="fx-studio__empty">Save a form to choose a theme.</p>
                )
              ) : null}

              {section.id === 'layout' ? (
                selected ? (
                  <>
                    {/*
                      THE LAYOUT.

                      The page template is a DIFFERENT thing from the
                      visual template: it lays out the page around the
                      form rather than choosing the design tokens. It
                      lives in the studio's aside because it is
                      authoring chrome - a published form carries
                      neither.
                    */}
                    <StudioGroup title="Layout" level={3}>
                      <PageTemplateEditor
                        form={selected}
                        onChange={(pageTemplate) => {
                          void registry.update(selected.id, { pageTemplate });
                        }}
                      />
                    </StudioGroup>
                  </>
                ) : (
                  <p className="fx-studio__empty">Save a form to choose a layout.</p>
                )
              ) : null}

              {section.id === 'publish' ? (
                selected ? (
                  <>
                    {/*
                      PUBLISHING. A published form is a static
                      document, and this panel says where it will live.
                      The document is produced by the same
                      `publishDocument` the command line uses, so the
                      two are the same bytes.
                    */}
                    <StudioGroup title="Publish" level={3}>
                      <PublishPanel
                        form={selected}
                        template={appearance.template}
                        pageTemplates={PAGE_TEMPLATES}
                        pageTemplateId={selected.pageTemplate}
                        onPageTemplateChange={(pageTemplate) => {
                          void registry.update(selected.id, { pageTemplate });
                        }}
                        baseUrl={serviceUrl}
                        serviceToken={serviceToken}
                        formToken={formToken}
                      />
                    </StudioGroup>
                  </>
                ) : (
                  <p className="fx-studio__empty">Save a form to publish it.</p>
                )
              ) : null}

              {section.id === 'service' ? (
                <>
                  {/*
                    THE SERVICE SETTINGS.

                    The two tokens are the operator's, not the form's,
                    so they live in their own section rather than
                    inside the publish panel - where a person
                    authoring a form would have had to read three
                    paragraphs about publishing to find them, and
                    where they had no reason to be.

                    They are on their own TAB because they are the one
                    thing a person uses least: most forms are open, and
                    most services are local with no token. Someone who
                    needs it knows to look for it; someone who does not
                    is not interrupted.
                  */}
                  <StudioGroup title="Service" level={3}>
                    <ServiceSettings
                      serviceToken={serviceToken}
                      formToken={formToken}
                      onServiceTokenChange={setServiceToken}
                      onFormTokenChange={setFormToken}
                    />
                  </StudioGroup>
                </>
              ) : null}

              {section.id === 'templates' ? (
                <>
                  {/*
                    THE TEMPLATE MANAGER.

                    The picker answers "which template does this form
                    use?". The manager answers "what templates exist,
                    and what can I do to them?". They are different
                    questions, so they get different controls - and
                    the manager is shown even when no form is
                    selected, because managing templates does not
                    require a form.
                  */}
                  <StudioGroup title="Templates" level={3}>
                    <TemplateManager
                      templates={templateRegistry.templates}
                      onRename={(id, name) => {
                        void templateRegistry.update(id, { name });
                      }}
                      onDuplicate={(id) => {
                        void templateRegistry.duplicate(id);
                      }}
                      onDelete={(id) => {
                        void templateRegistry.remove(id);
                      }}
                      onCreate={() => setCreatingTemplate(true)}
                    />
                  </StudioGroup>
                </>
              ) : null}
            </div>
          ))}
        </aside>
      </div>

      {/*
        THE UNSAVED-CHANGES BANNER IS NOT HERE.

        It used to be, and that was the defect: the banner was a
        SIBLING of the studio's grid, so it landed below the entire
        page - at y = 6,266 on a 6,274 px page, while the Save button
        it describes was at y = 651. A person who edited a field and
        looked for the warning found it 5,615 px below the thing it
        was about.

        It is now rendered by each editor, directly above that
        editor's Save button, by `SaveStateView`.
      */}

      {/*
        The discard guard's dialog.

        It sits with the other modal rather than inside the grid, so it
        is not laid out by the grid's columns and is not affected by
        how tall the studio's content happens to be.
      */}
      {discardPrompt ? (
        <DiscardChangesDialog
          formName={selected?.name}
          onDiscard={() => resolveDiscard(true)}
          onKeep={() => resolveDiscard(false)}
        />
      ) : null}

      {creatingTemplate ? (
        <NewTemplateDialog
          bases={templateBases}
          onCancel={() => setCreatingTemplate(false)}
          onCreate={(input) => {
            void templateRegistry.create({
              name: input.name,
              tokens: input.tokens,
              options: input.options,
              description: input.description,
              ...(input.overridesCatalogueTheme
                ? { overridesCatalogueTheme: input.overridesCatalogueTheme }
                : {}),
            });
            setCreatingTemplate(false);
          }}
        />
      ) : null}
    </div>
  );
}
