/**
 * Runtime context — the interfaces the mirror components read at render time. S2 publishes them
 * with safe defaults; S4 implements them (src/data/**, src/expr/**) and installs them with the
 * providers below. S2 never imports S4.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * THE CONTRACT (S4 implements these; signatures are exact)
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 *
 *   type UserRole = string;   // the app's own roles (fixtures/data/roles.ts), the planned ones, "Anonymous"
 *
 *   interface WidgetRef {
 *     name: string;       // Studio Pro widget name, e.g. "btnSave"
 *     widgetId: string;   // compiled widget id, "{p|l}.{Module.Document}.{name}", e.g. "p.Shop.Order_Edit.btnSave",
 *                         // "l.Atlas_Core.Atlas_TopBar.menuBar2" (see PageInfo for the scopes)
 *   }
 *
 *   interface ObjectScope {            // what a data container gives its children
 *     object: unknown;                 // opaque handle, owned by the data resolver
 *     entity?: string;                 // e.g. "Shop.Order" (informational)
 *     parent?: ObjectScope | null;     // the enclosing container's scope
 *   }
 *   // In context: ObjectScope = an object is in scope; null = the container has NO object
 *   // (DataView shows its empty message); undefined = no data container at all.
 *
 *   interface Session {
 *     readonly role: UserRole | undefined;          // the role being viewed
 *     isAllowed(widget: WidgetRef): boolean;         // role gate (compiled `_hasSomeRole`); false = absent
 *   }
 *
 *   interface ExpressionEvaluator {
 *     evaluate(request: ExpressionRequest): string | boolean;
 *     evaluateTemplate?(request: TemplateRequest): string;   // optional (below)
 *   }
 *   interface ExpressionRequest {
 *     source: string;                  // Mendix expression source, as the model stores it
 *     kind: "dynamicClass" | "visible" | "editable" | "caption";
 *                                      // dynamicClass, caption → string; visible, editable → boolean
 *     widget: WidgetRef;               // for a caption: the widget whose caption it is
 *     scope: ObjectScope | null | undefined;          // the object `$currentObject` refers to
 *   }
 *   // kind "caption": one `expression` parameter of a caption template (Pages$ClientTemplate-
 *   // Parameter). Return its text exactly as it goes into the caption; return "" for an empty
 *   // value (the client's `+` turns an empty operand into ""). Attribute parameters do NOT come
 *   // here: they go to DataResolver.attribute and use its `displayValue`.
 *   // See src/components/caption.ts for the Caption type and how a template is filled in.
 *
 *   interface TemplateRequest {        // a whole caption template (Pages$ClientTemplate)
 *     template: string;                // the text with {1}, {2}, … (every {n} has a parameter)
 *     parameters: readonly TemplateParameter[];   // src/components/caption.ts's CaptionParameter
 *     fallback?: string;               // t:fallback, when not empty: shown when the caption is unavailable
 *     widget: WidgetRef;
 *     scope: ObjectScope | null | undefined;
 *   }
 *   // evaluateTemplate (optional): the caption text of the whole template, evaluated as the ONE
 *   // string expression the page compiler makes of it (literal pieces `+` each parameter), so a
 *   // parameter that is UNAVAILABLE (read through an empty variable) makes the whole caption ""
 *   // — the client renders no literal piece either. An evaluator that has it gets every
 *   // parameterized caption; one that does not (tests, the literal-only default) gets the
 *   // parameters one by one (kind "caption" / DataResolver.attribute).
 *
 *   interface DataResolver {
 *     object(request: ObjectRequest): ObjectScope | null;          // DataView: null = no object
 *     list(request: ObjectRequest): readonly ObjectScope[];        // ListView on a data source (S8)
 *     attribute(request: AttributeRequest): AttributeState;        // every input widget
 *     canExecute(request: ActionRequest): boolean;                 // ActionButton; false = disabled
 *     setAttribute(request: AttributeRequest, input: AttributeInput): WriteResult;   // M5 P1: an input's edit
 *     execute(request: ActionRequest): void;                       // M5 P1: runs an action (a click)
 *   }
 *   interface ObjectRequest    { dataSource: ModelJson; widget: WidgetRef; scope: ObjectScope | null | undefined;
 *                                property?: string; reference?: boolean; filter?: unknown }
 *   // `property`: the widget property the request is for (a pluggable widget's `datasource` or
 *   // `association` key); absent for a core widget's own data source. `reference`: true when the
 *   // request is NOT a data source but the object(s) an association property points at (a
 *   // Combobox's current value) — a data-source binding for the widget must not answer it.
 *   // `filter`: the client's FilterCondition a Data grid 2 / Gallery filter set on the list (M5 P1),
 *   // applied like the data source's own constraint (src/data/filter.ts).
 *   type AttributeInput = { text: string; validate?: boolean } | { value: unknown };
 *   interface WriteResult { ok: boolean; message?: string }
 *   // setAttribute writes the attribute of the object the request locates (the same object
 *   // `attribute` reads) — `{ text }` as the user typed it, parsed by the attribute's type and the
 *   // request's formattingInfo; `{ value }` typed (a check box's boolean, a radio button's value, a
 *   // pluggable widget's EditableValue.setValue). `attribute` may also be an ASSOCIATION's qualified
 *   // name, valued by an object id, ids or null (a ReferenceValue.setValue). Text that does not parse
 *   // is `{ ok: false, message }` ("Invalid number") and the message becomes the attribute's
 *   // validation feedback (unless `validate: false`: a keystroke); the value is left as it was.
 *   // The write goes to the D6 session's working layer and every widget re-renders from it.
 *   // execute runs the action (`request.action`, the model's action JSON) — save / cancel changes on
 *   // the session, a microflow or nanoflow through the flow registry (src/flows/registry.ts). Whatever
 *   // it cannot run is marked, never silently skipped.
 *   interface AttributeRequest { attribute: string; formattingInfo: FormattingInfo | undefined;
 *                                widget: WidgetRef; scope: ObjectScope | null | undefined; raw: ModelJson | undefined }
 *   // Used by input widgets AND by caption-template attribute parameters. `raw` is the model JSON
 *   // that further locates the attribute — `entityRef` (association steps) and/or `sourceVariable`
 *   // (a page variable instead of the object in scope): an input's whole `raw`; for a caption
 *   // parameter, `{ entityRef?, sourceVariable? }` of that parameter (undefined when neither).
 *   // For a caption parameter the caller uses `displayValue` only: format it as the compiled page
 *   // would — string as is, enumeration by its caption (getCaption), number / date through the
 *   // parameter's formattingInfo (_format) — and return "" for an empty value.
 *   interface ActionRequest    { action: ModelJson | true | undefined; widget: WidgetRef; scope: ObjectScope | null | undefined;
 *                                property?: string }
 *   // `property`: the compiled property the action sits in (`action` on an ActionButton, `onClick`
 *   // on a Container, a pluggable widget's action key) — the compiled action carries the roles
 *   // allowed to run it, per widget AND property.
 *   interface AttributeState {
 *     value?: unknown;                 // the raw value (radio buttons compare it with `universe`)
 *     displayValue: string;            // formatted exactly as the widget would show it
 *     readOnly?: boolean;              // attribute-level read-only (e.g. no write access)
 *     validation?: string;             // a validation message → the widget's invalid state
 *     maxLength?: number;              // the attribute's string length (for maxLengthCode -1)
 *     universe?: ReadonlyArray<{ value: string; caption: string }>;   // enumeration / boolean options
 *     formatPlaceholder?: string;      // DatePicker: the formatter's placeholder, e.g. "mm/dd/yyyy"
 *     unavailable?: boolean;           // the variable the attribute is read from is EMPTY (no object)
 *   }
 *   // `unavailable` is not an empty value: the client cannot even reach the object, so a caption
 *   // template that reads it is unavailable as a whole (a Text renders U+00A0, no literal pieces).
 *   // An empty attribute, or an association step on the way that reaches nothing, is an empty
 *   // VALUE (displayValue ""), and the rest of the template stays.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * DEFAULTS (no provider installed)
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * - Session: role undefined, every widget allowed.
 * - ExpressionEvaluator: literals only — `'text'` (with `''` escapes) for dynamicClass and
 *   caption, `true` / `false` for visible and editable. Anything else THROWS, so an unevaluated
 *   expression can never silently render as "no class", "visible" or an empty caption (S0's
 *   safety property, kept). A plain string caption never reaches the evaluator or the resolver.
 * - DataResolver: `canExecute` → true (an action is executable in the normal state); `object`,
 *   `list`, `attribute`, `setAttribute` and `execute` THROW — there is no honest default for data.
 *   `staticDataResolver()` below builds a small fixed resolver for tests and hand-built pages.
 * - Page: no page name; widget ids are then `p.{name}`. A PageInfo may also name a layout or a
 *   snippet as the document in scope (idPrefix "l", instance): layoutScope / snippetScope.
 *
 * Install with the providers: <SessionContext.Provider>, <ExpressionContext.Provider>,
 * <DataContext.Provider>, <PageContext.Provider>. Components read them through the hooks.
 */
import { createContext, useContext } from "react";
import { PROJECT_ROLES } from "../fixtures/data/roles.ts";
import { MIRROR_SETTINGS } from "./model/mendix-version.ts";

/** Opaque model JSON the mirror carries but does not interpret (a data source, an action, …). */
export type ModelJson = Readonly<Record<string, unknown>>;

/**
 * A project user role name, or "Anonymous" (no signed-in user). The roles are the app's own, read
 * from the model's project security by `npm run generate` into fixtures/data/roles.ts, then the
 * roles a design plans that the app does not have yet (`.claude/mendix-project.json` →
 * `mirror.plannedRoles`, through MIRROR_SETTINGS), then "Anonymous".
 */
export type UserRole = string;

/** `mirror.plannedRoles` that the model does not already have, in the order given. */
export const PLANNED_ROLES: readonly UserRole[] = MIRROR_SETTINGS.plannedRoles.filter(
  (r, i, all) => r !== "Anonymous" && !PROJECT_ROLES.includes(r) && all.indexOf(r) === i,
);

// A model may itself have a user role named Anonymous; it is listed once, last.
export const USER_ROLES: readonly UserRole[] = [...PROJECT_ROLES.filter((r) => r !== "Anonymous"), ...PLANNED_ROLES, "Anonymous"];

/** One widget instance, as the compiled page names it. */
export interface WidgetRef {
  /** Studio Pro widget name, e.g. "btnSave". */
  name: string;
  /** Compiled widget id, `{p|l}.{Module.Document}.{name}[.{instance}]` (PageInfo) — `p.{name}` when no page is in context. */
  widgetId: string;
}

/** What a data container (DataView, ListView item) gives its children. */
export interface ObjectScope {
  /** Opaque object handle, owned by the data resolver. */
  object: unknown;
  /** Entity, e.g. "Shop.Order" — informational. */
  entity?: string;
  /** The enclosing container's scope. */
  parent?: ObjectScope | null;
}

// ----------------------------------------------------------------------------------- page

/**
 * The compiled id prefix of a widget: "p" for a page's widgets, "l" for a layout's. A snippet's
 * widgets take the prefix of the document the snippet is placed in (`p.` on a page, `l.` in a layout).
 */
export type IdPrefix = "p" | "l";

/**
 * The document whose widgets are in scope — the page, or a layout / snippet placed around or in
 * it — as the compiler names its widget ids (verified in deployment/web/pages/*.js and layouts/*.js):
 *   page                      p.{Module.Page}.{name}          p.Shop.Order_Overview.cntPage
 *   layout                    l.{Module.Layout}.{name}        l.Atlas_Core.Atlas_TopBar.menuBar2
 *   snippet in a layout       l.{Module.Snippet}.{name}       l.Admin.Snip_MyAccount.dataView1
 *   snippet on a page         p.{Module.Snippet}.{name}       p.WorkflowCommons.Snip_UserTask_DueDate_Warning.container1
 *   … placed again (2nd+)     ….{name}.{N}                    p.WorkflowCommons.Snip_Account_InactiveIndicator.actionButton2.792
 * `{ qualifiedName }` alone is a page (prefix "p", no instance) — the shape every existing caller uses.
 * Build with pageScope / layoutScope / snippetScope below.
 */
export interface PageInfo {
  /** Qualified name of the document in scope, e.g. "Shop.Order_Edit". Empty when unknown. */
  qualifiedName: string;
  /** The id prefix. Default "p". */
  idPrefix?: IdPrefix;
  /** A repeated snippet placement's compiled suffix (the build's `.N`, a compiler counter). Default none. */
  instance?: string;
  /**
   * True for the widgets of a snippet (snippetScope). A full-width layout grid there is drawn
   * without the outer `container-fluid` wrapper a page's top-level grid gets, as the Mendix
   * client does (src/layouts/LayoutGrid.tsx; measured on 11.12.2).
   */
  snippet?: boolean;
}

export const PageContext = createContext<PageInfo>({ qualifiedName: "" });

export function usePage(): PageInfo {
  return useContext(PageContext);
}

/** The compiled widget id for `name` in the document `page` — the value of `data-button-id`, `$widgetId`, … */
export function widgetIdFor(page: PageInfo, name: string): string {
  if (!page.qualifiedName) return `p.${name}`;
  const id = `${page.idPrefix ?? "p"}.${page.qualifiedName}.${name}`;
  return page.instance ? `${id}.${page.instance}` : id;
}

/** The scope of a page's own widgets: `p.{page}.{name}`. */
export function pageScope(qualifiedName: string): PageInfo {
  return { qualifiedName };
}

/** The scope of a layout's own widgets: `l.{layout}.{name}`. */
export function layoutScope(qualifiedName: string): PageInfo {
  return { qualifiedName, idPrefix: "l" };
}

/** The scope of a snippet's widgets placed in `host` (a page or layout scope): the host's prefix, the snippet's name. */
export function snippetScope(host: PageInfo, snippet: string, instance?: string): PageInfo {
  return { qualifiedName: snippet, idPrefix: host.idPrefix ?? "p", ...(instance ? { instance } : {}), snippet: true };
}

// -------------------------------------------------------------------------------- session

export interface Session {
  /** The role being viewed; undefined = none chosen. */
  readonly role: UserRole | undefined;
  /** Role gate for one widget (S4: the compiled `_hasSomeRole` wrapper). False = the widget is absent. */
  isAllowed(widget: WidgetRef): boolean;
}

export const defaultSession: Session = {
  role: undefined,
  isAllowed: () => true,
};

export const SessionContext = createContext<Session>(defaultSession);

export function useSession(): Session {
  return useContext(SessionContext);
}

// ------------------------------------------------------------------ expression evaluator

export type ExpressionKind = "dynamicClass" | "visible" | "editable" | "caption";

export interface ExpressionRequest {
  /** The Mendix expression source, exactly as the model stores it. */
  source: string;
  /** dynamicClass and caption must evaluate to a string; visible and editable to a boolean. */
  kind: ExpressionKind;
  widget: WidgetRef;
  /** The object `$currentObject` refers to (see ObjectScope for null / undefined). */
  scope: ObjectScope | null | undefined;
}

/** One caption-template parameter: an attribute (with its locating JSON) or an expression. */
export type TemplateParameter =
  | { attribute: string; formattingInfo?: FormattingInfo; entityRef?: ModelJson; sourceVariable?: ModelJson }
  | { expression: string; formattingInfo?: FormattingInfo };

/** A whole caption template to evaluate as one expression (see the header). */
export interface TemplateRequest {
  /** The template text with `{1}`, `{2}`, … — every `{n}` has a parameter (the caller checks). */
  template: string;
  parameters: readonly TemplateParameter[];
  /** `t:fallback` when not empty: the text shown instead of an UNAVAILABLE caption (src/components/caption.ts → FALLBACK). */
  fallback?: string;
  widget: WidgetRef;
  scope: ObjectScope | null | undefined;
}

export interface ExpressionEvaluator {
  evaluate(request: ExpressionRequest): string | boolean;
  /**
   * Optional: the text of a whole caption template, evaluated as the ONE string expression the
   * compiler makes of it — "" when it is unavailable (a parameter reads an empty variable).
   */
  evaluateTemplate?(request: TemplateRequest): string;
}

const LITERAL_STRING = /^'((?:[^']|'')*)'$/;

/** The default evaluator: `'text'` (with `''` escapes), `true`, `false`. Throws on anything else. */
export const literalOnlyEvaluator: ExpressionEvaluator = {
  evaluate({ source, kind, widget }) {
    const src = source.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, "");
    if (kind === "dynamicClass" || kind === "caption") {
      const m = LITERAL_STRING.exec(src);
      if (m) return (m[1] ?? "").replace(/''/g, "'");
    } else {
      if (src === "true") return true;
      if (src === "false") return false;
    }
    throw new Error(
      `${kind} of widget "${widget.name}" is an expression (${source}); no expression evaluator is installed. ` +
        `Wrap the tree in <ExpressionContext.Provider>.`,
    );
  },
};

export const ExpressionContext = createContext<ExpressionEvaluator>(literalOnlyEvaluator);

export function useExpressionEvaluator(): ExpressionEvaluator {
  return useContext(ExpressionContext);
}

/** Evaluates a boolean-kind expression and insists on a boolean. */
export function evaluateBoolean(
  evaluator: ExpressionEvaluator,
  request: Omit<ExpressionRequest, "kind"> & { kind: "visible" | "editable" },
): boolean {
  const v = evaluator.evaluate(request);
  if (typeof v !== "boolean") {
    throw new Error(`${request.kind} of widget "${request.widget.name}" evaluated to ${JSON.stringify(v)}, not a boolean`);
  }
  return v;
}

/** Evaluates a string-kind expression and insists on a string. */
export function evaluateString(
  evaluator: ExpressionEvaluator,
  request: Omit<ExpressionRequest, "kind"> & { kind: "dynamicClass" | "caption" },
): string {
  const v = evaluator.evaluate(request);
  if (typeof v !== "string") {
    throw new Error(`${request.kind} of widget "${request.widget.name}" evaluated to ${JSON.stringify(v)}, not a string`);
  }
  return v;
}

// ---------------------------------------------------------------------------- data resolver

/** Studio Pro *Formatting* (Pages$FormattingInfo), as the model stores it. */
export interface FormattingInfo {
  decimalPrecision?: number;
  groupDigits?: boolean;
  enumFormat?: "Text" | "Image";
  dateFormat?: "Date" | "Time" | "DateTime" | "Custom";
  customDateFormat?: string;
}

export interface AttributeState {
  /** The raw value (radio buttons compare `String(value)` with `universe[].value`). */
  value?: unknown;
  /** Formatted exactly as the widget would show it. */
  displayValue: string;
  /** Attribute-level read-only (e.g. no write access). Editability is combined with it. */
  readOnly?: boolean;
  /** A validation message: the widget renders its invalid state. */
  validation?: string;
  /** The attribute's string length, used when the widget's maxLengthCode is -1. */
  maxLength?: number;
  /** Enumeration / boolean options, in order. */
  universe?: ReadonlyArray<{ value: string; caption: string }>;
  /** DatePicker: the formatter's own placeholder (Mendix lower-cases the pattern, e.g. "mm/dd/yyyy"). */
  formatPlaceholder?: string;
  /**
   * True when the variable the attribute is read from is EMPTY (e.g. `$currentObject` in a data view
   * with no object): the client cannot reach the object, so a caption template reading it is
   * unavailable as a whole. Not set for an empty value (the object is there; the attribute, or an
   * association step on the way, is empty) — that is `displayValue: ""`.
   */
  unavailable?: boolean;
}

export interface ObjectRequest {
  /** The model's `dataSource` JSON. */
  dataSource: ModelJson;
  widget: WidgetRef;
  scope: ObjectScope | null | undefined;
  /** The widget property the request is for (a pluggable widget's `datasource` / `association` key). Absent: the widget's own data source. */
  property?: string;
  /**
   * True when this is not a data source but the object(s) an association property points at (a
   * Combobox's current value): a data-source binding for the widget does not answer it.
   */
  reference?: boolean;
  /** A list's filter: the client's FilterCondition, set by a Data grid 2 / Gallery filter widget (see the header). */
  filter?: unknown;
}

/**
 * What an input writes: the text as typed (parsed by the resolver), or a typed value. `validate`
 * false (a keystroke, not yet the end of editing): text that does not parse is not written and gets
 * no validation message.
 */
export type AttributeInput = { readonly text: string; readonly validate?: boolean } | { readonly value: unknown };

/** The outcome of a write: `ok: false` with the validation message when the text does not parse. */
export interface WriteResult {
  ok: boolean;
  message?: string;
}

export interface AttributeRequest {
  /** The model's `attributeRef.attribute`, e.g. "Shop.Customer.CompanyName". */
  attribute: string;
  formattingInfo: FormattingInfo | undefined;
  widget: WidgetRef;
  scope: ObjectScope | null | undefined;
  /** The widget's `raw` (e.g. `attributeRef.entityRef` association steps live there). */
  raw: ModelJson | undefined;
}

export interface ActionRequest {
  /** The model's `action` JSON (`true` when only its presence is known). */
  action: ModelJson | true | undefined;
  widget: WidgetRef;
  scope: ObjectScope | null | undefined;
  /** The compiled property holding the action: `action` (ActionButton), `onClick` (Container, Badge), a pluggable widget's key. */
  property?: string;
}

export interface DataResolver {
  /** A DataView's object. `null` = no object (the DataView shows its empty message). */
  object(request: ObjectRequest): ObjectScope | null;
  /** A ListView's items on a data source. */
  list(request: ObjectRequest): readonly ObjectScope[];
  /** One attribute of the object in scope, as an input widget shows it. */
  attribute(request: AttributeRequest): AttributeState;
  /** Whether an action can execute. False renders the button disabled. */
  canExecute(request: ActionRequest): boolean;
  /** Writes the attribute (or association) the request locates (see the header). */
  setAttribute(request: AttributeRequest, input: AttributeInput): WriteResult;
  /** Runs an action (see the header). */
  execute(request: ActionRequest): void;
}

function noResolver(what: string, widget: WidgetRef): never {
  throw new Error(
    `${what} of widget "${widget.name}" needs data; no data resolver is installed. Wrap the tree in <DataContext.Provider>.`,
  );
}

export const defaultDataResolver: DataResolver = {
  object: ({ widget }) => noResolver("the data source", widget),
  list: ({ widget }) => noResolver("the data source", widget),
  attribute: ({ attribute, widget }) => noResolver(`attribute ${attribute}`, widget),
  canExecute: () => true,
  setAttribute: ({ attribute, widget }) => noResolver(`writing attribute ${attribute}`, widget),
  execute: ({ widget }) => noResolver("the action", widget),
};

export const DataContext = createContext<DataResolver>(defaultDataResolver);

export function useDataResolver(): DataResolver {
  return useContext(DataContext);
}

/** The object in scope: ObjectScope, null (container has no object) or undefined (no container). */
export const ObjectContext = createContext<ObjectScope | null | undefined>(undefined);

export function useObjectScope(): ObjectScope | null | undefined {
  return useContext(ObjectContext);
}

export interface StaticDataSpec {
  /** Attribute states keyed by attribute name (`attributeRef.attribute`), or computed per request. */
  attributes?: Readonly<Record<string, AttributeState | ((request: AttributeRequest) => AttributeState)>>;
  /** A DataView's object. Default: an empty object is available. */
  object?: (request: ObjectRequest) => ObjectScope | null;
  /** A ListView's items. Default: none. */
  list?: (request: ObjectRequest) => readonly ObjectScope[];
  /** Default: true. */
  canExecute?: boolean | ((request: ActionRequest) => boolean);
  /** Default: the write is accepted and changes nothing (the data is fixed). */
  setAttribute?: (request: AttributeRequest, input: AttributeInput) => WriteResult;
  /** Default: nothing runs. */
  execute?: (request: ActionRequest) => void;
}

/**
 * A fixed resolver for tests and hand-built pages. An attribute that is not in `attributes`
 * throws (never renders silently as empty). Its data never changes: a write is accepted and
 * dropped, an action does nothing, unless the spec says otherwise.
 */
export function staticDataResolver(spec: StaticDataSpec = {}): DataResolver {
  return {
    object: (req) => (spec.object ? spec.object(req) : { object: {}, parent: req.scope }),
    list: (req) => (spec.list ? spec.list(req) : []),
    attribute(req) {
      const entry = spec.attributes?.[req.attribute];
      if (entry === undefined) {
        throw new Error(`staticDataResolver: no state for attribute ${req.attribute} (widget "${req.widget.name}")`);
      }
      return typeof entry === "function" ? entry(req) : entry;
    },
    canExecute: (req) =>
      spec.canExecute === undefined ? true : typeof spec.canExecute === "function" ? spec.canExecute(req) : spec.canExecute,
    setAttribute: (req, input) => (spec.setAttribute ? spec.setAttribute(req, input) : { ok: true }),
    execute: (req) => spec.execute?.(req),
  };
}
