/**
 * Which library component each model widget type seeds to, and where each of its model keys goes.
 *
 * A key's RULE:
 *   prop        the TSX prop `prop`, through codec `as` (./codecs.ts) — `empty`: the model value the
 *               TSX omits; `omitEmpty`: omit when the codec value is ""
 *   appearance  class / style / dynamicClass / designProperties
 *   visibility  conditionalVisibilitySettings → visible (an expression; attribute conditions are
 *               turned into the expression the compiler makes of them)
 *   editability conditionalEditabilitySettings → editabilityCondition
 *   attributeRef attributeRef.attribute → attribute (other keys → raw.attributeRef.*)
 *   widgets     a widget list → JSX children (`prop: "children"`) or a slot prop (`footer`, `trigger`…)
 *   object      a nested object (a pluggable widget's `object`) with rules of its own; `strict`: an
 *               unknown key makes the widget Unmodelled
 *   objects     a list of `CustomWidgets$WidgetObject`s (a Datagrid's `columns`) — or of `itemType`
 *               (a LayoutGrid's `rows`) → the TSX prop `prop`, an array of objects; each item's keys
 *               through `keys`, its props at `prop.<i>.<key>` (widget lists inside it become JSX
 *               values in the item object). Used for model objects that are NOT widgets: they have
 *               no name, so they can be no one's sidecar entry.
 *   literal     stays in the sidecar
 * Every key without a rule is carried in `raw` (the model value, verbatim) — or, when it is an
 * empty text / validation / template, left in the sidecar, as the hand-built pages do.
 *
 * The component set is the library's (src/components/index.ts); every other type seeds to
 * `Unmodelled`. Prop names and value types are the components' own. The app's own widgets' specs
 * come from src/components/app/specs.ts → APP_SPECS (app content) and win over the engine's for the
 * same widget type. The rule type and the helpers are in ./spec-rules.ts, which APP_SPECS uses too.
 */
import type { JsonValue } from "./ir.ts";
import type { PropertyDefinition } from "../src/components/composites/definition-types.ts";
import { WIDGET_DEFINITIONS } from "../src/components/composites/definitions.ts";
import { APP_SPECS } from "../src/components/app/specs.ts";
import { APP_LAYOUTS } from "../src/layouts/app/layouts.ts";
import { caption, COMMON, INPUT, p, text, widgets, type Rule, type WidgetSpec } from "./spec-rules.ts";

export type { Rule, WidgetSpec } from "./spec-rules.ts";

/**
 * S8's composites — the pluggable widgets the mirror renders for real (src/components/composites/).
 * Their `object` keys come from each widget's own property definitions (definitions.ts, read from
 * its widget XML), by property type — the TSX prop is the key, a text template's without `ct:`:
 *   textTemplate `ct:X` → caption `X`, NOT omitted when empty: an absent prop means the model has
 *                         no key, which the page compiler fills with the XML default (as does
 *                         src/components/composites/adapter.ts), so an empty "" must stay visible
 *   attribute           → the qualified attribute name (codec attrRef)
 *   widgets             → JSX (a slot prop, or a value inside an `objects` item)
 *   object (a list)     → an `objects` rule over the nested definitions
 *   anything else       → the model value verbatim (expressions, enumerations, data sources, actions, …)
 * A model key the definitions do not have (a property of an older widget version) makes the widget
 * Unmodelled — `strict` — so it still round-trips, through the sidecar.
 */
function compositeKeys(defs: readonly PropertyDefinition[]): Record<string, Rule> {
  const out: Record<string, Rule> = {};
  for (const d of defs) {
    if (d.type === "textTemplate") out[`ct:${d.key}`] = caption(d.key);
    else if (d.type === "attribute") out[d.key] = p(d.key, { as: "attrRef" });
    else if (d.type === "widgets") out[d.key] = widgets(d.key);
    else if (d.type === "object") out[d.key] = { t: "objects", prop: d.key, strict: true, keys: { $Type: { t: "literal" }, ...compositeKeys(d.properties ?? []) } };
    else out[d.key] = p(d.key);
  }
  return out;
}

/** Composite widget id → the library component (src/components/composites/index.ts). */
export const COMPOSITES: Readonly<Record<string, string>> = {
  "com.mendix.widget.web.datagrid.Datagrid": "Datagrid",
  "com.mendix.widget.web.datagridtextfilter.DatagridTextFilter": "DatagridTextFilter",
  "com.mendix.widget.web.datagridnumberfilter.DatagridNumberFilter": "DatagridNumberFilter",
  "com.mendix.widget.web.datagriddatefilter.DatagridDateFilter": "DatagridDateFilter",
  "com.mendix.widget.web.datagriddropdownfilter.DatagridDropdownFilter": "DatagridDropdownFilter",
  "com.mendix.widget.web.gallery.Gallery": "Gallery",
  "com.mendix.widget.web.combobox.Combobox": "Combobox",
  "itvisors.keyboardshortcut.KeyboardShortcut": "KeyboardShortcut",
};

function compositeSpecs(): WidgetSpec[] {
  return Object.entries(COMPOSITES).map(([widgetId, component]) => {
    const def = WIDGET_DEFINITIONS[widgetId];
    if (!def) throw new Error(`no widget definition for ${widgetId}`);
    // The *Label* / *Editability* system properties live outside `object`, as on an input.
    const system: Record<string, Rule> = def.systemProperties.includes("Label") ? { "ct:labelTemplate": caption("label") } : {};
    if (def.systemProperties.includes("Editability")) Object.assign(system, { editable: p("editable"), conditionalEditabilitySettings: { t: "editability" } });
    return {
      $Type: "CustomWidgets$CustomWidget",
      widgetId,
      component,
      keys: { ...COMMON, widgetId: { t: "literal" }, tabIndex: p("tabIndex"), ...system, object: { t: "object", strict: true, keys: compositeKeys(def.properties) } },
    };
  });
}

export const SPECS: readonly WidgetSpec[] = [
  // The app's own first, so its spec wins for a widget type the engine also knows.
  ...APP_SPECS,
  {
    $Type: "Pages$DivContainer",
    component: "Container",
    keys: { ...COMMON, widgets: widgets("children"), onClickAction: p("onClickAction"), tabIndex: p("tabIndex"), renderMode: p("renderMode"), screenReaderHidden: p("screenReaderHidden") },
  },
  {
    // A layout grid's rows and columns are not widgets (no name), so they are one structured prop
    // of the grid — `rows` — the way a Data grid 2's columns are (see `objects` in the header).
    $Type: "Pages$LayoutGrid",
    component: "LayoutGrid",
    keys: {
      ...COMMON,
      rows: {
        t: "objects",
        prop: "rows",
        strict: true,
        itemType: "Pages$LayoutGridRow",
        keys: {
          $Type: { t: "literal" },
          appearance: { t: "appearance" },
          conditionalVisibilitySettings: { t: "visibility" },
          horizontalAlignment: p("horizontalAlignment"),
          verticalAlignment: p("verticalAlignment"),
          spacingBetweenColumns: p("spacingBetweenColumns"),
          columns: {
            t: "objects",
            prop: "columns",
            strict: true,
            itemType: "Pages$LayoutGridColumn",
            keys: {
              $Type: { t: "literal" },
              appearance: { t: "appearance" },
              conditionalVisibilitySettings: { t: "visibility" },
              widgets: widgets("children"),
              weight: p("weight"),
              tabletWeight: p("tabletWeight"),
              phoneWeight: p("phoneWeight"),
              previewWidth: p("previewWidth"),
              verticalAlignment: p("verticalAlignment"),
            },
          },
        },
      },
      tabIndex: p("tabIndex"),
      width: p("width"),
    },
  },
  {
    $Type: "Pages$DynamicText",
    component: "Text",
    keys: { ...COMMON, "ct:content": caption("children", true), renderMode: p("renderMode") },
  },
  {
    $Type: "Pages$Label",
    component: "Label",
    keys: { ...COMMON, "t:caption": text("children") },
  },
  {
    $Type: "Pages$DataView",
    component: "DataView",
    keys: {
      ...COMMON,
      dataSource: p("dataSource"),
      widgets: widgets("children"),
      footerWidgets: widgets("footer"),
      "t:noEntityMessage": text("noEntityMessage"),
      editability: p("editability"),
      showFooter: p("showFooter"),
      labelWidth: p("labelWidth"),
      readOnlyStyle: p("readOnlyStyle"),
      conditionalEditabilitySettings: { t: "editability" },
    },
  },
  {
    $Type: "Pages$TextBox",
    component: "TextBox",
    keys: {
      ...INPUT,
      "ct:placeholderTemplate": caption("placeholder", true),
      formattingInfo: p("formattingInfo", { as: "formatting" }),
      maxLengthCode: p("maxLengthCode"),
      isPasswordBox: p("isPasswordBox"),
      autocomplete: p("autocomplete"),
      autocompletePurpose: p("autocompletePurpose"),
    },
  },
  {
    $Type: "Pages$TextArea",
    component: "TextArea",
    keys: {
      ...INPUT,
      "ct:placeholderTemplate": caption("placeholder", true),
      "t:counterMessage": text("counterMessage"),
      maxLengthCode: p("maxLengthCode"),
      numberOfLines: p("numberOfLines"),
    },
  },
  {
    $Type: "Pages$CheckBox",
    component: "CheckBox",
    keys: { ...INPUT, labelPosition: p("labelPosition") },
  },
  {
    $Type: "Pages$RadioButtonGroup",
    component: "RadioButtonGroup",
    keys: { ...INPUT, renderHorizontal: p("renderHorizontal") },
  },
  {
    $Type: "Pages$DatePicker",
    component: "DatePicker",
    keys: { ...INPUT, "ct:placeholderTemplate": caption("placeholder", true), formattingInfo: p("formattingInfo", { as: "formatting" }) },
  },
  {
    $Type: "Pages$ActionButton",
    component: "ActionButton",
    keys: {
      ...COMMON,
      "ct:caption": caption("children", true),
      "t:tooltip": text("tooltip"),
      icon: p("icon", { as: "icon" }),
      action: p("action"),
      tabIndex: p("tabIndex"),
      renderType: p("renderType"),
      buttonStyle: p("buttonStyle"),
      ariaRole: p("ariaRole"),
    },
  },
  {
    $Type: "Pages$ListView",
    component: "ListView",
    keys: { ...COMMON, dataSource: p("dataSource"), widgets: widgets("children"), clickAction: p("clickAction"), pageSize: p("pageSize") },
  },
  {
    // src/components/SnippetCall.tsx — the snippet's widgets come from fixtures/snippets/
    // (measured on 11.12.0).
    $Type: "Pages$SnippetCallWidget",
    component: "SnippetCall",
    keys: { ...COMMON, snippetCall: p("snippetCall"), tabIndex: p("tabIndex") },
  },
  {
    // src/components/NavigationList.tsx (measured on 11.12.0).
    $Type: "Pages$NavigationList",
    component: "NavigationList",
    keys: {
      ...COMMON,
      tabIndex: p("tabIndex"),
      items: {
        t: "objects",
        prop: "items",
        strict: true,
        itemType: "Pages$NavigationListItem",
        keys: {
          $Type: { t: "literal" },
          appearance: { t: "appearance" },
          action: p("action"),
          widgets: widgets("children"),
        },
      },
    },
  },
  {
    // src/components/marketplace/HTMLElement.tsx (measured on 11.12.0).
    $Type: "CustomWidgets$CustomWidget",
    widgetId: "com.mendix.widget.web.htmlelement.HTMLElement",
    component: "HTMLElement",
    keys: {
      ...COMMON,
      widgetId: { t: "literal" },
      tabIndex: p("tabIndex"),
      editable: p("editable"),
      object: {
        t: "object",
        strict: true,
        keys: {
          tagName: p("tagName"),
          tagNameCustom: p("tagNameCustom"),
          tagUseRepeat: p("tagUseRepeat"),
          tagContentMode: p("tagContentMode"),
          "ct:tagContentHTML": caption("tagContentHTML"),
          tagContentContainer: widgets("tagContentContainer"),
          tagContentRepeatContainer: widgets("tagContentRepeatContainer"),
          attributes: p("attributes"),
          events: p("events"),
        },
      },
    },
  },
  {
    // src/components/GroupBox.tsx (measured on 11.12.0).
    $Type: "Pages$GroupBox",
    component: "GroupBox",
    keys: {
      ...COMMON,
      "ct:caption": caption("caption"),
      collapsible: p("collapsible"),
      headerMode: p("headerMode"),
      tabIndex: p("tabIndex"),
      widgets: widgets("children"),
    },
  },
  {
    // src/components/FileManager.tsx — over the data view's FileDocument, no attribute (measured on 11.12.0).
    $Type: "Pages$FileManager",
    component: "FileManager",
    keys: {
      ...COMMON,
      "ct:labelTemplate": caption("label"),
      editable: p("editable"),
      maxFileSize: p("maxFileSize"),
      showFileInBrowser: p("showFileInBrowser"),
      type: p("type"),
      tabIndex: p("tabIndex"),
      conditionalEditabilitySettings: { t: "editability" },
    },
  },
  {
    // src/components/StaticImageViewer.tsx — the core static image, not the Image pluggable widget
    // (measured on 11.12.0).
    $Type: "Pages$StaticImageViewer",
    component: "StaticImageViewer",
    keys: {
      ...COMMON,
      image: p("image"),
      "ct:alternativeText": caption("alternativeText", true),
      width: p("width"),
      widthUnit: p("widthUnit"),
      height: p("height"),
      heightUnit: p("heightUnit"),
      responsive: p("responsive"),
      tabIndex: p("tabIndex"),
    },
  },
  {
    $Type: "Pages$TabContainer",
    component: "TabContainer",
    keys: { ...COMMON, tabPages: widgets("children") },
  },
  {
    $Type: "Pages$TabPage",
    component: "TabPage",
    keys: {
      $Type: { t: "literal" },
      name: p("name"),
      "t:caption": text("caption", false),
      // Studio Pro stores ct:badge AFTER widgets (a port read it back that way, measured on 11.12.2, 2026-10-15).
      widgets: widgets("children"),
      "ct:badge": caption("badge", true),
      conditionalVisibilitySettings: { t: "visibility" },
    },
  },
  {
    $Type: "CustomWidgets$CustomWidget",
    widgetId: "com.mendix.widget.web.image.Image",
    component: "Image",
    keys: {
      ...COMMON,
      widgetId: { t: "literal" },
      tabIndex: p("tabIndex"),
      object: {
        t: "object",
        strict: true,
        keys: {
          datasource: p("datasource"),
          imageObject: p("imageObject"),
          imageIcon: p("imageIcon", { as: "icon" }),
          "ct:imageUrl": caption("imageUrl"),
          isBackgroundImage: p("isBackgroundImage"),
          children: widgets("children"),
          onClickType: p("onClickType"),
          onClick: p("onClick"),
          "ct:alternativeText": caption("alternativeText"),
          widthUnit: p("widthUnit"),
          width: p("width"),
          heightUnit: p("heightUnit"),
          height: p("height"),
          minHeightUnit: p("minHeightUnit"),
          minHeight: p("minHeight"),
          maxHeightUnit: p("maxHeightUnit"),
          maxHeight: p("maxHeight"),
          iconSize: p("iconSize"),
          displayAs: p("displayAs"),
          responsive: p("responsive"),
        },
      },
    },
  },
  {
    $Type: "CustomWidgets$CustomWidget",
    widgetId: "com.mendix.widget.web.tooltip.Tooltip",
    component: "Tooltip",
    keys: {
      ...COMMON,
      widgetId: { t: "literal" },
      tabIndex: p("tabIndex"),
      object: {
        t: "object",
        strict: true,
        keys: {
          trigger: widgets("trigger"),
          renderMethod: p("renderMethod"),
          htmlMessage: widgets("htmlMessage"),
          "ct:textMessage": caption("textMessage"),
          tooltipPosition: p("tooltipPosition"),
          arrowPosition: p("arrowPosition"),
          openOn: p("openOn"),
        },
      },
    },
  },
  {
    $Type: "CustomWidgets$CustomWidget",
    widgetId: "com.mendix.widget.custom.badge.Badge",
    component: "Badge",
    keys: {
      ...COMMON,
      widgetId: { t: "literal" },
      tabIndex: p("tabIndex"),
      object: { t: "object", strict: true, keys: { type: p("type"), "ct:value": caption("value"), onClick: p("onClick") } },
    },
  },
  {
    // Seen on a login page only. It renders a bare <div> around its content and sets attributes on whatever
    // `targetSelector` matches inside it — on that page, the button ToggleShowPassword injects.
    $Type: "CustomWidgets$CustomWidget",
    widgetId: "com.mendix.widget.web.accessibilityhelper.AccessibilityHelper",
    component: "AccessibilityHelper",
    keys: {
      ...COMMON,
      widgetId: { t: "literal" },
      tabIndex: p("tabIndex"),
      editable: p("editable"),
      object: {
        t: "object",
        strict: true,
        keys: { targetSelector: p("targetSelector"), content: widgets("children"), attributesList: p("attributesList") },
      },
    },
  },
  {
    // Seen on a login page only. It renders NOTHING where it sits: it appends the eye button to the parent
    // of every password input in the document (see the component).
    $Type: "CustomWidgets$CustomWidget",
    widgetId: "incentro.toggleshowpassword.ToggleShowPassword",
    component: "ToggleShowPassword",
    keys: {
      ...COMMON,
      widgetId: { t: "literal" },
      tabIndex: p("tabIndex"),
      editable: p("editable"),
      object: { t: "object", strict: true, keys: { eyeOpen: p("eyeOpen"), eyeClosed: p("eyeClosed") } },
    },
  },
  {
    $Type: "CustomWidgets$CustomWidget",
    widgetId: "com.mendix.widget.custom.progressbar.ProgressBar",
    component: "ProgressBar",
    keys: {
      ...COMMON,
      widgetId: { t: "literal" },
      tabIndex: p("tabIndex"),
      editable: p("editable"),
      conditionalEditabilitySettings: { t: "editability" },
      object: {
        t: "object",
        strict: true,
        keys: {
          type: p("type"),
          staticCurrentValue: p("staticCurrentValue"),
          staticMinValue: p("staticMinValue"),
          staticMaxValue: p("staticMaxValue"),
          expressionCurrentValue: p("expressionCurrentValue"),
          expressionMinValue: p("expressionMinValue"),
          expressionMaxValue: p("expressionMaxValue"),
          dynamicCurrentValue: p("dynamicCurrentValue", { as: "attrRef" }),
          dynamicMinValue: p("dynamicMinValue", { as: "attrRef" }),
          dynamicMaxValue: p("dynamicMaxValue", { as: "attrRef" }),
          showLabel: p("showLabel"),
          labelType: p("labelType"),
          "ct:labelText": caption("labelText"),
          customLabel: widgets("customLabel"),
          onClick: p("onClick"),
        },
      },
    },
  },
  {
    $Type: "CustomWidgets$CustomWidget",
    widgetId: "com.mendix.widget.web.fileuploader.FileUploader",
    component: "FileUploader",
    keys: {
      ...COMMON,
      widgetId: { t: "literal" },
      tabIndex: p("tabIndex"),
      editable: p("editable"),
      conditionalEditabilitySettings: { t: "editability" },
      object: {
        t: "object",
        strict: true,
        keys: {
          uploadMode: p("uploadMode"),
          associatedFiles: p("associatedFiles"),
          readOnlyMode: p("readOnlyMode"),
          createFileAction: p("createFileAction"),
          allowedFileFormats: p("allowedFileFormats"),
          maxFilesPerUpload: p("maxFilesPerUpload"),
          maxFileSize: p("maxFileSize"),
          objectCreationTimeout: p("objectCreationTimeout"),
          "ct:dropzoneIdleMessage": caption("dropzoneIdleMessage"),
          "ct:dropzoneAcceptedMessage": caption("dropzoneAcceptedMessage"),
          "ct:dropzoneRejectedMessage": caption("dropzoneRejectedMessage"),
          "ct:uploadInProgressMessage": caption("uploadInProgressMessage"),
          // the next three captions, onUploadFailureFile and the custom buttons: a newer FileUploader
          // version (measured on 11.12.0). A rule for a key the model's version lacks is never used.
          "ct:uploadQueuedMessage": caption("uploadQueuedMessage"),
          "ct:uploadSuccessMessage": caption("uploadSuccessMessage"),
          "ct:uploadFailureGenericMessage": caption("uploadFailureGenericMessage"),
          "ct:uploadFailureInvalidFileFormatMessage": caption("uploadFailureInvalidFileFormatMessage"),
          "ct:uploadFailureFileIsTooBigMessage": caption("uploadFailureFileIsTooBigMessage"),
          "ct:uploadFailureTooManyFilesMessage": caption("uploadFailureTooManyFilesMessage"),
          "ct:uploadLimitReachedMessage": caption("uploadLimitReachedMessage"),
          "ct:unavailableCreateActionMessage": caption("unavailableCreateActionMessage"),
          "ct:downloadButtonTextMessage": caption("downloadButtonTextMessage"),
          "ct:removeButtonTextMessage": caption("removeButtonTextMessage"),
          "ct:retryButtonTextMessage": caption("retryButtonTextMessage"),
          "ct:removeSuccessMessage": caption("removeSuccessMessage"),
          "ct:removeErrorMessage": caption("removeErrorMessage"),
          onUploadFailureFile: p("onUploadFailureFile"),
          enableCustomButtons: p("enableCustomButtons"),
          customButtons: p("customButtons"),
        },
      },
    },
  },
  ...compositeSpecs(),
];

/** The spec for a model widget, or undefined (→ Unmodelled). */
export function specFor(widget: Readonly<Record<string, unknown>>): WidgetSpec | undefined {
  return SPECS.find((s) => s.$Type === widget.$Type && (s.widgetId === undefined || s.widgetId === widget.widgetId));
}

/** The spec for a component name. */
export function specForComponent(component: string): WidgetSpec | undefined {
  return SPECS.find((s) => s.component === component);
}

/**
 * Layouts the library reproduces: layout → component, its placeholder props, and whether it takes
 * the page title. Atlas Core's three content layouts (src/layouts/AtlasLayouts.tsx, from
 * deployment/web/layouts/Atlas_Core.*.js, measured on 11.12.0) and its two popup layouts (Atlas
 * Core stays installed in every app), plus the app's own, from src/layouts/app/layouts.ts (app
 * content; an app entry of the same name wins).
 */
export const LAYOUTS: Readonly<Record<string, { component: string; slots: readonly string[]; title: boolean }>> = {
  "Atlas_Core.Atlas_TopBar": { component: "AtlasTopBarLayout", slots: ["Main"], title: false },
  "Atlas_Core.Atlas_Default": { component: "AtlasDefaultLayout", slots: ["Main"], title: false },
  "Atlas_Core.Atlas_SideBar": { component: "AtlasSideBarLayout", slots: ["Main", "Topbar"], title: false },
  "Atlas_Core.PopupLayout": { component: "PopupLayout", slots: ["Main"], title: true },
  "Atlas_Core.PopupLayout_noheader": { component: "PopupLayoutNoHeader", slots: ["Main"], title: true },
  ...APP_LAYOUTS,
};

/** Where each component is imported from, relative to src/. */
export function moduleOf(component: string): "components" | "layouts" | "data" {
  if (component === "MirrorRuntime") return "data";
  if (component === "LayoutGrid") return "layouts"; // src/layouts/LayoutGrid.tsx — the layouts' grid, now also seeded onto pages
  if (Object.values(LAYOUTS).some((l) => l.component === component)) return "layouts";
  return "components";
}

/**
 * A model object that is a widget (and so gets its own element and sidecar entry): a `$Type`, a
 * `name`, and an `appearance` — or a tab page. A page parameter has a name but no appearance.
 */
export function isWidget(v: unknown): v is Record<string, JsonValue> {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const o = v as Record<string, unknown>;
  return typeof o.$Type === "string" && typeof o.name === "string" && (o.appearance !== undefined || o.$Type === "Pages$TabPage");
}

/** Values a hand-built page leaves out when they are empty (an empty text, validation or template). */
export function isEmptyDefault(v: unknown): boolean {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const o = v as Record<string, unknown>;
  const emptyText = (t: unknown) =>
    typeof t === "object" && t !== null && (t as Record<string, unknown>).$Type === "Texts$Text" && Array.isArray((t as Record<string, unknown>).translations) && ((t as Record<string, unknown>).translations as unknown[]).length === 0;
  if (o.$Type === "Texts$Text") return emptyText(o);
  if (o.$Type === "Pages$WidgetValidation") return emptyText(o["t:message"]) && (o.expression === undefined || o.expression === "");
  if (o.$Type === "Pages$ClientTemplate") return emptyText(o["t:template"]) && emptyText(o["t:fallback"]) && Array.isArray(o.parameters) && o.parameters.length === 0;
  return false;
}
