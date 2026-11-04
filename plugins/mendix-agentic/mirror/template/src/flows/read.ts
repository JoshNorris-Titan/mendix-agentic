/**
 * THE FLOW READER (M5 plan P4 step 1) — `deployment/model/model.mdp` → an intermediate
 * representation of a microflow, nanoflow or rule that P4's codegen (step 2) reads instead of the
 * raw BSON. Read-only, Node only.
 *
 * WHAT YOU GET. `readFlow(doc)` returns a `FlowIR`: the signature (`parameters`, `returnType`,
 * `allowedRoles`), every variable the body introduces (`variables`), the body as a NESTED graph
 * (`body.nodes` with `body.start`, a loop's nodes in its own `body`), one FLAT edge list
 * (`edges` — sequence flows never cross a loop boundary, measured 0/6,948), and `unsupported`:
 * one named entry per thing this reader did not model. Nothing is ever dropped silently — an
 * action type with no case becomes `{ type: "unsupported", modelType }` and an entry in
 * `unsupported`, so `readFlow` is TOTAL over all 866 flow documents and never throws on one.
 *
 * EXPRESSIONS ARE PARSED, NOT STRINGS (`FlowExpression`): `source` verbatim, `tree` the faithful
 * parse (`src/expr/parse.ts`) and `compiled` the tree `src/expr/evaluate.ts` runs
 * (`src/expr/lower.ts`). A string that does not parse carries `error` instead — again named, never
 * dropped. XPath constraints are parsed the same way with `src/data/xpath.ts` (`XPathConstraint`).
 *
 * WHAT IS MODELLED. Every action type the 55-flow closure uses (19 of them) plus the cheap rest:
 * 23 of the 37 action types in the app, covering 4,449 of the 4,492 activities. What falls to
 * `unsupported` is workflow operations, REST, XML import/export and the counter meter — 43
 * activities, none in the closure, each named by its model `$Type`.
 *
 * TEXTS. `model.mdp` carries no text for a `Texts$Text` (see `src/model/mdp.ts`); pass
 * `readTexts(cfg)` as `options.texts` — `readFlowsFor(cfg)` does — and a `TextTemplate` gets its
 * `text`. Without it a template still carries its `textId` and its parameter expressions.
 */
import { parseExpression } from "../expr/parse.ts";
import { lower } from "../expr/lower.ts";
import type { ExprNode, SourceNode } from "../expr/ast.ts";
import { parseXPath, type XPathNode } from "../data/xpath.ts";
import { idOf, guidOf, readMdp, readTexts, type Bson, type Mdp, type MdpDoc } from "../model/mdp.ts";
import type { MirrorConfig } from "../config.ts";

// ---------------------------------------------------------------------------------------- types

export const MICROFLOW = "Microflows$Microflow";
export const NANOFLOW = "Microflows$Nanoflow";
export const RULE = "Microflows$Rule";

/** The three document types this reader reads. */
export const FLOW_TYPES: readonly string[] = [MICROFLOW, NANOFLOW, RULE];

export type FlowDocumentKind = "microflow" | "nanoflow" | "rule";

/** A model type string (`"[Shop.Order]"`, `"Boolean"`, `"#Shop.ENUM_OrderStatus"`, `"Void"`), parsed. */
export interface FlowType {
  /** The model's string, verbatim. */
  raw: string;
  kind: "void" | "primitive" | "object" | "enumeration" | "unknown";
  /** `[X]` in the model: a list of `X`. */
  isList: boolean;
  /** kind "object": the entity's qualified name. */
  entity?: string;
  /** kind "enumeration": the enumeration's qualified name. */
  enumeration?: string;
  /** kind "primitive": `String` / `Boolean` / `Integer` / `Long` / `Decimal` / `DateTime` / `Binary`. */
  primitive?: string;
}

/** A model expression string, parsed (see the header). */
export interface FlowExpression {
  /** The model's string, verbatim (whitespace and newlines included). */
  source: string;
  /** The faithful parse of `source`, or absent when it did not parse. */
  tree?: SourceNode;
  /** `source` lowered to the tree `evaluateTree` runs, or absent when it did not parse. */
  compiled?: ExprNode;
  /** Why it did not parse. Never set together with `tree`. */
  error?: string;
}

/** An XPath constraint of a database retrieve, parsed with `src/data/xpath.ts`. */
export interface XPathConstraint {
  /** The model's string, verbatim. */
  source: string;
  /** The parsed constraint, or absent when `src/data/xpath.ts` refused it. */
  tree?: XPathNode;
  /** Why it was refused. Never set together with `tree`. */
  error?: string;
}

/** One parameter of a flow. */
export interface FlowParam {
  name: string;
  type: FlowType;
  required: boolean;
  /** The model's default value, parsed (only 3 of 972 parameters in the app have one). */
  defaultValue?: FlowExpression;
  /** The `MicroflowParameter` node's id. */
  nodeId: string;
}

/** A name the flow body binds: a parameter, an activity's result, or a loop's iterator. */
export interface FlowVariable {
  name: string;
  from: "parameter" | "activity" | "loop-iterator";
  /** The type when the model states one; absent when it does not (e.g. a list-operation result). */
  type?: FlowType;
  /** The node that binds it. */
  nodeId: string;
}

/** A `{Parameter, Argument}` mapping of a microflow / nanoflow / rule / java(script) action call. */
export interface ParamMapping {
  /** The qualified parameter (`Shop.SUB_Order_Validate.Order`). */
  parameter: string;
  /** Its last segment (`Order`) — the key `flows.call` takes (D7). */
  name: string;
  /** The argument expression; absent when the model carries none (every JavaScript action call). */
  argument?: FlowExpression;
}

/** A text template: the message of ShowMessage / LogMessage / validation feedback. */
export interface TextTemplate {
  /** The template, `{1}`-indexed by `parameters` — present only when `options.texts` was given. */
  text?: string;
  /** The `Texts$Text` id as a GUID, the key into `readTexts` (`src/model/mdp.ts`). */
  textId?: string;
  parameters: readonly FlowExpression[];
}

export interface Sorting {
  /** The model's path, e.g. `Shop.OrderLine_Order/Shop.Order.createdDate`. */
  path: string;
  /** Its last segment — the attribute's qualified name. */
  attribute: string;
  order: "Ascending" | "Descending" | string;
}

export type RetrieveRange = { kind: "constant"; singleObject: boolean } | { kind: "custom"; limit?: FlowExpression; offset?: FlowExpression };

export type RetrieveSource =
  | { from: "database"; entity: string; type: FlowType; xpath?: XPathConstraint; range: RetrieveRange; sortings: readonly Sorting[] }
  | { from: "association"; association: string; startVariable: string; type: FlowType };

export type ListOperation =
  | { op: "sort"; list: string; sortings: readonly Sorting[] }
  /** Filter / Find by an attribute or association compared with `expression`. */
  | { op: "filter" | "find"; list: string; attribute?: string; association?: string; expression?: FlowExpression }
  /** Filter / Find by an expression over `$currentObject`. */
  | { op: "filterByExpression" | "findByExpression"; list: string; expression?: FlowExpression }
  | { op: "contains" | "subtract"; list: string; other: string }
  | { op: "head"; list: string }
  | { op: "unsupported"; modelType: string; list?: string };

export type SplitCondition = { kind: "expression"; expression?: FlowExpression } | { kind: "rule"; rule: string; parameters: readonly ParamMapping[] };

export type LoopSource = { kind: "list"; list: string; iterator: string } | { kind: "while"; condition?: FlowExpression } | { kind: "unsupported"; modelType: string };

/** One member written by a create / change object activity. */
export interface ChangeItem {
  /** The qualified attribute (`Shop.Order.Status`), when the item writes one. */
  attribute?: string;
  /** The qualified association, when the item writes one. */
  association?: string;
  operation: "Set" | "Add" | "Remove" | string;
  value?: FlowExpression;
}

export type CommitMode = "No" | "Yes" | "YesWithoutEvents" | string;

/** What an activity does. `type: "unsupported"` is the named gap; it is never absent. */
export type FlowAction =
  | { type: "retrieve"; source: RetrieveSource; resultVariable: string; errorHandling: string }
  | { type: "createObject"; entity: string; resultVariable: string; commit: CommitMode; refreshInClient: boolean; items: readonly ChangeItem[]; errorHandling: string }
  | { type: "changeObject"; variable: string; commit: CommitMode; refreshInClient: boolean; items: readonly ChangeItem[]; errorHandling: string }
  | { type: "createVariable"; variable: string; valueType: FlowType; initialValue?: FlowExpression; errorHandling: string }
  | { type: "changeVariable"; variable: string; value?: FlowExpression; errorHandling: string }
  | { type: "createList"; entity: string; variable: string; errorHandling: string }
  | { type: "changeList"; variable: string; operation: "Add" | "Remove" | "Set" | "Clear" | string; value?: FlowExpression; errorHandling: string }
  | { type: "listOperation"; operation: ListOperation; resultVariable: string; errorHandling: string }
  | {
      type: "aggregate";
      list: string;
      function: "Sum" | "Count" | "Average" | "Minimum" | "Maximum" | "Reduce" | string;
      attribute?: string;
      useExpression: boolean;
      expression?: FlowExpression;
      reduceInitialValue?: FlowExpression;
      resultVariable: string;
      resultType: FlowType;
      errorHandling: string;
    }
  | { type: "commit"; variable: string; withEvents: boolean; refreshInClient: boolean; errorHandling: string }
  | { type: "delete"; variable: string; refreshInClient: boolean; errorHandling: string }
  | { type: "microflowCall" | "nanoflowCall"; flow: string; parameters: readonly ParamMapping[]; resultVariable: string; errorHandling: string }
  | { type: "javaActionCall" | "javaScriptActionCall"; action: string; parameters: readonly ParamMapping[]; resultVariable: string; errorHandling: string }
  | { type: "showMessage"; messageType: "Information" | "Warning" | "Error" | string; blocking: boolean; template: TextTemplate; errorHandling: string }
  | { type: "logMessage"; level: string; node?: FlowExpression; includeStackTrace: boolean; template: TextTemplate; errorHandling: string }
  | { type: "validationFeedback"; variable: string; attribute?: string; association?: string; template: TextTemplate; errorHandling: string }
  | { type: "showPage"; page: string; location: "Content" | "ModalPopup" | string; parameters: readonly ParamMapping[]; pagesToClose?: string; errorHandling: string }
  | { type: "closePage"; pagesToClose?: string; errorHandling: string }
  | { type: "showHomePage"; errorHandling: string }
  | { type: "downloadFile"; variable: string; showInBrowser: boolean; errorHandling: string }
  | { type: "cast"; variable: string; errorHandling: string }
  | { type: "unsupported"; modelType: string; reason: string; resultVariable?: string; errorHandling: string };

/** A node of the flow graph. Ids are the model's own `$ID`, base64. */
export type FlowNode =
  | { id: string; kind: "start" }
  | { id: string; kind: "end"; returnValue?: FlowExpression }
  | { id: string; kind: "continue" | "break" | "error" | "merge" | "annotation" }
  | { id: string; kind: "activity"; caption: string; disabled: boolean; action: FlowAction }
  | { id: string; kind: "split"; caption: string; errorHandling: string; condition: SplitCondition }
  | { id: string; kind: "inheritanceSplit"; caption: string; variable: string }
  | { id: string; kind: "loop"; errorHandling: string; source: LoopSource; body: FlowBody }
  | { id: string; kind: "unsupported"; modelType: string; reason: string };

/** A sequence-flow case. Measured: no edge in the app carries more than one. */
export type CaseValue = { kind: "none" } | { kind: "value"; value: string; label: string } | { kind: "inheritance"; entity: string; label: string };

/** A sequence flow. `from` / `to` are node ids; both are always in the SAME body (measured). */
export interface FlowEdge {
  id: string;
  from: string;
  to: string;
  /** Empty for an unconditional flow; one entry out of a split. */
  cases: readonly CaseValue[];
  isErrorHandler: boolean;
}

/** One level of the graph: the flow itself, or one loop's body. */
export interface FlowBody {
  /** The entry node: the `StartEvent` at the top level, the body's only node with no incoming edge in a loop. */
  start?: string;
  nodes: readonly FlowNode[];
}

/** Something this reader did not model, named. `readFlow` never drops anything silently. */
export interface Unsupported {
  /** The model `$Type` that has no case here. */
  modelType: string;
  /** Where it was found (`activity`, `node`, `list operation`, `loop source`, `expression`, `xpath`). */
  where: string;
  reason: string;
  nodeId?: string;
}

/** A microflow, nanoflow or rule as P4's codegen reads it. */
export interface FlowIR {
  /** The qualified name, e.g. `Shop.DS_Orders_Open`. */
  name: string;
  /** The module (`Shop`). */
  module: string;
  /** The name inside the module (`DS_ProjectsManaged`). */
  shortName: string;
  kind: FlowDocumentKind;
  returnType: FlowType;
  parameters: readonly FlowParam[];
  /** `ModelerAllowedUserRoles` — who may call it from the client (microflows only). */
  allowedRoles: readonly string[];
  applyEntityAccess: boolean;
  /** Parameters, activity results and loop iterators, in document order. */
  variables: readonly FlowVariable[];
  body: FlowBody;
  /** Every sequence flow of the document, flat (they never cross a loop boundary). */
  edges: readonly FlowEdge[];
  /** Every node at every level, by id. */
  nodesById: ReadonlyMap<string, FlowNode>;
  /** Empty when the whole flow is modelled. */
  unsupported: readonly Unsupported[];
}

export interface ReadFlowOptions {
  /** `readTexts(cfg)` (`src/model/mdp.ts`) — resolves each `TextTemplate.text`. */
  texts?: ReadonlyMap<string, string>;
}

// ------------------------------------------------------------------------------------- plumbing

type Rec = Record<string, Bson>;

const EMPTY: Rec = Object.freeze({});
/** A plain BSON object (an element), as opposed to a binary, an array or a scalar. */
const isElement = (v: unknown): boolean => !!v && typeof v === "object" && !Array.isArray(v) && !("$binary" in (v as object));
/** An element's fields, or an empty one — so a missing sub-element reads as absent, never throws. */
const rec = (v: Bson | undefined): Rec => (isElement(v) ? (v as Rec) : EMPTY);
const str = (v: Bson | undefined): string => (typeof v === "string" ? v : "");
const bool = (v: Bson | undefined): boolean => v === true;
const list = (v: Bson | undefined): Rec[] => (Array.isArray(v) ? v.filter(isElement).map((x) => x as Rec) : []);
const typeOf = (v: Rec): string => str(v.$Type);
const nodeId = (v: Rec): string => idOf(v.$ID) ?? "";

const PRIMITIVES = new Set(["String", "Boolean", "Integer", "Long", "Decimal", "Float", "DateTime", "Binary", "HashString", "AutoNumber"]);

/** Parses a model type string (see `FlowType`). */
export function parseFlowType(raw: string): FlowType {
  const trimmed = raw.trim();
  if (trimmed === "" || trimmed === "Void") return { raw, kind: "void", isList: false };
  const isList = trimmed.startsWith("[") && trimmed.endsWith("]");
  const base = isList ? trimmed.slice(1, -1) : trimmed;
  if (base.startsWith("#")) return { raw, kind: "enumeration", isList, enumeration: base.slice(1) };
  if (PRIMITIVES.has(base)) return { raw, kind: "primitive", isList, primitive: base };
  if (/^[A-Za-z_][A-Za-z0-9_]*\.[A-Za-z_][A-Za-z0-9_]*$/.test(base)) return { raw, kind: "object", isList, entity: base };
  return { raw, kind: "unknown", isList };
}

/** Parses a model expression string; `undefined` for a blank one. */
export function parseFlowExpression(source: string | undefined): FlowExpression | undefined {
  if (source === undefined || source.trim() === "") return undefined;
  try {
    const tree = parseExpression(source);
    return { source, tree, compiled: lower(tree) };
  } catch (err) {
    return { source, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Parses an XPath constraint; `undefined` for a blank one. */
export function parseXPathConstraint(source: string | undefined): XPathConstraint | undefined {
  if (source === undefined || source.trim() === "") return undefined;
  try {
    return { source, tree: parseXPath(source) };
  } catch (err) {
    return { source, error: err instanceof Error ? err.message : String(err) };
  }
}

const lastSegment = (qualified: string): string => qualified.slice(qualified.lastIndexOf(".") + 1);

function sortings(v: Bson | undefined): Sorting[] {
  return list(rec(v).Sortings).map((s) => {
    const path = str(s.AttributePath);
    return { path, attribute: path.slice(path.lastIndexOf("/") + 1), order: str(s.SortOrder) };
  });
}

function mappings(raw: Bson | undefined): ParamMapping[] {
  return list(raw).map((m) => {
    const parameter = str(m.Parameter);
    // A java / javascript action wraps its argument in a *ParameterValue element; a microflow,
    // nanoflow and rule call put the expression straight on `Argument`.
    const valueExpression = str(rec(m.Value).ValueExpression);
    const argument = parseFlowExpression(str(m.Argument) || valueExpression);
    return { parameter, name: lastSegment(parameter), ...(argument ? { argument } : {}) };
  });
}

function template(raw: Bson | undefined, texts: ReadonlyMap<string, string> | undefined): TextTemplate {
  const holder = rec(raw);
  const parameters = list(holder.Parameters)
    .map((p) => parseFlowExpression(str(p.Expression)))
    .filter((e): e is FlowExpression => e !== undefined);
  // `Text` is a `Texts$Text` element (ShowMessage, validation feedback) or a plain string (a
  // StringTemplate, e.g. a log message). model.mdp carries no text inside the element.
  const text = holder.Text;
  if (typeof text === "string") return { text, parameters };
  const id = idOf(rec(text).$ID);
  const textId = id ? guidOf(id) : undefined;
  const resolved = textId ? texts?.get(textId) : undefined;
  return { ...(resolved !== undefined ? { text: resolved } : {}), ...(textId ? { textId } : {}), parameters };
}

function changeItems(raw: Bson | undefined): ChangeItem[] {
  return list(raw).map((i) => {
    const attribute = str(i.Attribute);
    const association = str(i.Association);
    const value = parseFlowExpression(str(i.Value));
    return {
      ...(attribute ? { attribute } : {}),
      ...(association ? { association } : {}),
      operation: str(i.Type),
      ...(value ? { value } : {}),
    };
  });
}

function retrieveSource(raw: Bson | undefined, note: (u: Omit<Unsupported, "where">) => void): RetrieveSource {
  const s = rec(raw);
  const t = typeOf(s);
  if (t === "Microflows$AssociationRetrieveSource") {
    return { from: "association", association: str(s.AssociationId), startVariable: str(s.StartVariableName), type: parseFlowType(str(s.Type)) };
  }
  if (t !== "Microflows$DatabaseRetrieveSource") note({ modelType: t || "(none)", reason: "retrieve source read as a database retrieve" });
  const rangeRaw = rec(s.Range);
  const range: RetrieveRange =
    typeOf(rangeRaw) === "Microflows$CustomRange"
      ? (() => {
          const limit = parseFlowExpression(str(rangeRaw.LimitExpression));
          const offset = parseFlowExpression(str(rangeRaw.OffsetExpression));
          return { kind: "custom" as const, ...(limit ? { limit } : {}), ...(offset ? { offset } : {}) };
        })()
      : { kind: "constant", singleObject: bool(rangeRaw.SingleObject) };
  const xpath = parseXPathConstraint(str(s.XpathConstraint));
  return { from: "database", entity: str(s.Entity), type: parseFlowType(str(s.Type)), ...(xpath ? { xpath } : {}), range, sortings: sortings(s.NewSortings) };
}

function listOperation(raw: Bson | undefined, note: (u: Omit<Unsupported, "where">) => void): ListOperation {
  const o = rec(raw);
  const t = typeOf(o);
  const listName = str(o.ListName);
  const expression = parseFlowExpression(str(o.Expression));
  const attribute = str(o.Attribute);
  const association = str(o.Association);
  switch (t) {
    case "Microflows$Sort":
      return { op: "sort", list: listName, sortings: sortings(o.Sortings) };
    case "Microflows$Filter":
    case "Microflows$Find":
      return {
        op: t === "Microflows$Filter" ? "filter" : "find",
        list: listName,
        ...(attribute ? { attribute } : {}),
        ...(association ? { association } : {}),
        ...(expression ? { expression } : {}),
      };
    case "Microflows$FilterByExpression":
    case "Microflows$FindByExpression":
      return { op: t === "Microflows$FilterByExpression" ? "filterByExpression" : "findByExpression", list: listName, ...(expression ? { expression } : {}) };
    case "Microflows$Contains":
    case "Microflows$Subtract":
      return { op: t === "Microflows$Contains" ? "contains" : "subtract", list: listName, other: str(o.SecondListOrObjectName) };
    case "Microflows$Head":
      return { op: "head", list: listName };
    default:
      note({ modelType: t || "(none)", reason: "list operation not modelled" });
      return { op: "unsupported", modelType: t, ...(listName ? { list: listName } : {}) };
  }
}

/** The ONE place an action `$Type` becomes an IR action. Unknown types return `unsupported`. */
function readAction(raw: Rec, texts: ReadonlyMap<string, string> | undefined, note: (u: Omit<Unsupported, "where">) => void): FlowAction {
  const t = typeOf(raw);
  const errorHandling = str(raw.ErrorHandlingType);
  switch (t) {
    case "Microflows$RetrieveAction":
      return { type: "retrieve", source: retrieveSource(raw.RetrieveSource, note), resultVariable: str(raw.ResultVariableName), errorHandling };
    case "Microflows$CreateChangeAction":
      return {
        type: "createObject",
        entity: str(raw.Entity),
        resultVariable: str(raw.VariableName),
        commit: str(raw.Commit),
        refreshInClient: bool(raw.RefreshInClient),
        items: changeItems(raw.Items),
        errorHandling,
      };
    case "Microflows$ChangeAction":
      return {
        type: "changeObject",
        variable: str(raw.ChangeVariableName),
        commit: str(raw.Commit),
        refreshInClient: bool(raw.RefreshInClient),
        items: changeItems(raw.Items),
        errorHandling,
      };
    case "Microflows$CreateVariableAction": {
      const initialValue = parseFlowExpression(str(raw.InitialValue));
      return { type: "createVariable", variable: str(raw.VariableName), valueType: parseFlowType(str(raw.Type)), ...(initialValue ? { initialValue } : {}), errorHandling };
    }
    case "Microflows$ChangeVariableAction": {
      const value = parseFlowExpression(str(raw.Value));
      return { type: "changeVariable", variable: str(raw.ChangeVariableName), ...(value ? { value } : {}), errorHandling };
    }
    case "Microflows$CreateListAction":
      return { type: "createList", entity: str(raw.Entity), variable: str(raw.VariableName), errorHandling };
    case "Microflows$ChangeListAction": {
      const value = parseFlowExpression(str(raw.Value));
      return { type: "changeList", variable: str(raw.ChangeVariableName), operation: str(raw.Type), ...(value ? { value } : {}), errorHandling };
    }
    case "Microflows$ListOperationsAction":
      return { type: "listOperation", operation: listOperation(raw.NewOperation, note), resultVariable: str(raw.ResultVariableName), errorHandling };
    case "Microflows$AggregateAction": {
      const attribute = str(raw.Attribute);
      const expression = parseFlowExpression(str(raw.Expression));
      const reduceInitialValue = parseFlowExpression(str(raw.ReduceInitialValueExpression));
      return {
        type: "aggregate",
        list: str(raw.AggregateVariableName),
        function: str(raw.AggregateFunction),
        ...(attribute ? { attribute } : {}),
        useExpression: bool(raw.UseExpression),
        ...(expression ? { expression } : {}),
        ...(reduceInitialValue ? { reduceInitialValue } : {}),
        resultVariable: str(raw.VariableName),
        resultType: parseFlowType(str(raw.Type)),
        errorHandling,
      };
    }
    case "Microflows$CommitAction":
      return { type: "commit", variable: str(raw.CommitVariableName), withEvents: bool(raw.WithEvents), refreshInClient: bool(raw.RefreshInClient), errorHandling };
    case "Microflows$DeleteAction":
      return { type: "delete", variable: str(raw.DeleteVariableName), refreshInClient: bool(raw.RefreshInClient), errorHandling };
    case "Microflows$MicroflowCallAction": {
      const call = rec(raw.MicroflowCall);
      return { type: "microflowCall", flow: str(call.Microflow), parameters: mappings(call.ParameterMappings), resultVariable: str(raw.ResultVariableName), errorHandling };
    }
    case "Microflows$NanoflowCallAction": {
      const call = rec(raw.NanoflowCall);
      return { type: "nanoflowCall", flow: str(call.Nanoflow), parameters: mappings(call.ParameterMappings), resultVariable: str(raw.OutputVariableName), errorHandling };
    }
    case "Microflows$JavaActionCallAction":
      return { type: "javaActionCall", action: str(raw.JavaAction), parameters: mappings(raw.ParameterMappings), resultVariable: str(raw.ResultVariableName), errorHandling };
    case "Microflows$JavaScriptActionCallAction":
      return { type: "javaScriptActionCall", action: str(raw.JavaScriptAction), parameters: mappings(raw.ParameterMappings), resultVariable: str(raw.OutputVariableName), errorHandling };
    case "Microflows$ShowMessageAction":
      return { type: "showMessage", messageType: str(raw.Type), blocking: bool(raw.Blocking), template: template(raw.Template, texts), errorHandling };
    case "Microflows$LogMessageAction": {
      const node = parseFlowExpression(str(raw.Node));
      return { type: "logMessage", level: str(raw.Level), ...(node ? { node } : {}), includeStackTrace: bool(raw.IncludeLatestStackTrace), template: template(raw.MessageTemplate, texts), errorHandling };
    }
    case "Microflows$ValidationFeedbackAction": {
      const attribute = str(raw.Attribute);
      const association = str(raw.Association);
      return {
        type: "validationFeedback",
        variable: str(raw.ValidationVariableName),
        ...(attribute ? { attribute } : {}),
        ...(association ? { association } : {}),
        template: template(raw.FeedbackTemplate, texts),
        errorHandling,
      };
    }
    case "Microflows$ShowFormAction": {
      const settings = rec(raw.FormSettings);
      const pagesToClose = str(raw.NumberOfPagesToClose);
      return {
        type: "showPage",
        page: str(settings.Form),
        location: str(settings.Location),
        parameters: mappings(settings.ParameterMappings),
        ...(pagesToClose ? { pagesToClose } : {}),
        errorHandling,
      };
    }
    case "Microflows$CloseFormAction": {
      const pagesToClose = str(raw.NumberOfPagesToClose);
      return { type: "closePage", ...(pagesToClose ? { pagesToClose } : {}), errorHandling };
    }
    case "Microflows$ShowHomePageAction":
      return { type: "showHomePage", errorHandling };
    case "Microflows$DownloadFileAction":
      return { type: "downloadFile", variable: str(raw.FileDocumentVariableName), showInBrowser: bool(raw.ShowFileInBrowser), errorHandling };
    case "Microflows$CastAction":
      return { type: "cast", variable: str(raw.VariableName), errorHandling };
    default: {
      const reason = `action type ${t || "(none)"} is not modelled by src/flows/read.ts`;
      note({ modelType: t || "(none)", reason });
      const resultVariable = str(raw.ResultVariableName) || str(raw.OutputVariableName) || str(raw.VariableName);
      return { type: "unsupported", modelType: t, reason, ...(resultVariable ? { resultVariable } : {}), errorHandling };
    }
  }
}

/** The name an action binds, and the type the model states for it (undefined when it states none). */
function binds(action: FlowAction): { name: string; type?: FlowType } | undefined {
  switch (action.type) {
    case "retrieve":
      return action.resultVariable ? { name: action.resultVariable, type: action.source.type } : undefined;
    case "createObject":
      return action.resultVariable ? { name: action.resultVariable, type: parseFlowType(action.entity) } : undefined;
    case "createList":
      return action.variable ? { name: action.variable, type: parseFlowType(`[${action.entity}]`) } : undefined;
    case "createVariable":
      return action.variable ? { name: action.variable, type: action.valueType } : undefined;
    case "aggregate":
      return action.resultVariable ? { name: action.resultVariable, type: action.resultType } : undefined;
    case "listOperation":
      return action.resultVariable ? { name: action.resultVariable } : undefined;
    case "microflowCall":
    case "nanoflowCall":
    case "javaActionCall":
    case "javaScriptActionCall":
    case "unsupported":
      return action.resultVariable ? { name: action.resultVariable } : undefined;
    case "cast":
      return action.variable ? { name: action.variable } : undefined;
    default:
      return undefined;
  }
}

function caseValues(raw: Bson | undefined): CaseValue[] {
  return list(raw).map((c) => {
    const t = typeOf(c);
    const label = str(c.StringRepresentation);
    if (t === "Microflows$EnumerationCase") return { kind: "value", value: str(c.Value), label };
    if (t === "Microflows$InheritanceCase") return { kind: "inheritance", entity: str(c.Value), label };
    return { kind: "none" };
  });
}

// ------------------------------------------------------------------------------------ the reader

/**
 * Reads one flow document. TOTAL: never throws on a flow in `model.mdp`; anything it does not
 * model becomes an `unsupported` node or action AND an entry in `FlowIR.unsupported`.
 */
export function readFlow(doc: MdpDoc, options: ReadFlowOptions = {}): FlowIR {
  const name = str(doc.QualifiedName);
  const dot = name.indexOf(".");
  const kind: FlowDocumentKind = doc.$Type === NANOFLOW ? "nanoflow" : doc.$Type === RULE ? "rule" : "microflow";
  const unsupported: Unsupported[] = [];
  const parameters: FlowParam[] = [];
  const variables: FlowVariable[] = [];
  const nodesById = new Map<string, FlowNode>();

  const readBody = (coll: Bson | undefined): FlowBody => {
    const nodes: FlowNode[] = [];
    let start: string | undefined;
    for (const o of list(rec(coll).Objects)) {
      const id = nodeId(o);
      const t = typeOf(o);
      const note = (u: Omit<Unsupported, "where">, where: string) => unsupported.push({ ...u, where, nodeId: id });
      let node: FlowNode;
      switch (t) {
        case "Microflows$MicroflowParameter": {
          const defaultValue = parseFlowExpression(str(o.DefaultValue));
          const type = parseFlowType(str(o.Type));
          parameters.push({ name: str(o.Name), type, required: bool(o.IsRequired), ...(defaultValue ? { defaultValue } : {}), nodeId: id });
          variables.push({ name: str(o.Name), from: "parameter", type, nodeId: id });
          continue; // a parameter is not a graph node
        }
        case "Microflows$StartEvent":
          node = { id, kind: "start" };
          start = id;
          break;
        case "Microflows$EndEvent": {
          const returnValue = parseFlowExpression(str(o.ReturnValue));
          node = { id, kind: "end", ...(returnValue ? { returnValue } : {}) };
          break;
        }
        case "Microflows$ContinueEvent":
          node = { id, kind: "continue" };
          break;
        case "Microflows$BreakEvent":
          node = { id, kind: "break" };
          break;
        case "Microflows$ErrorEvent":
          node = { id, kind: "error" };
          break;
        case "Microflows$ExclusiveMerge":
          node = { id, kind: "merge" };
          break;
        case "Microflows$Annotation":
          node = { id, kind: "annotation" };
          break;
        case "Microflows$ActionActivity": {
          const action = readAction(rec(o.Action), options.texts, (u) => note(u, "activity"));
          const bound = binds(action);
          if (bound) variables.push({ name: bound.name, from: "activity", ...(bound.type ? { type: bound.type } : {}), nodeId: id });
          node = { id, kind: "activity", caption: str(o.Caption), disabled: bool(o.Disabled), action };
          break;
        }
        case "Microflows$ExclusiveSplit": {
          const c = rec(o.SplitCondition);
          const ct = typeOf(c);
          let condition: SplitCondition;
          if (ct === "Microflows$RuleSplitCondition") {
            const call = rec(c.RuleCall);
            condition = { kind: "rule", rule: str(call.Microflow), parameters: mappings(call.ParameterMappings) };
          } else {
            if (ct !== "Microflows$ExpressionSplitCondition") note({ modelType: ct || "(none)", reason: "split condition read as an expression" }, "split condition");
            const expression = parseFlowExpression(str(c.Expression));
            condition = { kind: "expression", ...(expression ? { expression } : {}) };
          }
          node = { id, kind: "split", caption: str(o.Caption), errorHandling: str(o.ErrorHandlingType), condition };
          break;
        }
        case "Microflows$InheritanceSplit":
          node = { id, kind: "inheritanceSplit", caption: str(o.Caption), variable: str(o.SplitVariableName) };
          break;
        case "Microflows$LoopedActivity": {
          const src = rec(o.LoopSource);
          const st = typeOf(src);
          let source: LoopSource;
          if (st === "Microflows$IterableList") {
            source = { kind: "list", list: str(src.ListVariableName), iterator: str(src.VariableName) };
            if (str(src.VariableName)) variables.push({ name: str(src.VariableName), from: "loop-iterator", nodeId: id });
          } else if (st === "Microflows$WhileLoopCondition") {
            const condition = parseFlowExpression(str(src.WhileExpression));
            source = { kind: "while", ...(condition ? { condition } : {}) };
          } else {
            note({ modelType: st || "(none)", reason: "loop source not modelled" }, "loop source");
            source = { kind: "unsupported", modelType: st };
          }
          node = { id, kind: "loop", errorHandling: str(o.ErrorHandlingType), source, body: readBody(o.ObjectCollection) };
          break;
        }
        default: {
          const reason = `node type ${t || "(none)"} is not modelled by src/flows/read.ts`;
          note({ modelType: t || "(none)", reason }, "node");
          node = { id, kind: "unsupported", modelType: t, reason };
        }
      }
      nodes.push(node);
      nodesById.set(id, node);
    }
    return { ...(start !== undefined ? { start } : {}), nodes };
  };

  const body = readBody(doc.ObjectCollection);

  const edges: FlowEdge[] = list(doc.SequenceFlows).map((f) => ({
    id: nodeId(f),
    from: idOf(f.OriginPointer) ?? "",
    to: idOf(f.DestinationPointer) ?? "",
    cases: caseValues(f.CaseValues),
    isErrorHandler: bool(f.IsErrorHandler),
  }));

  // A loop body has no StartEvent: its entry is the node nothing inside the body points at.
  const fillLoopStarts = (b: FlowBody): void => {
    for (const n of b.nodes) {
      if (n.kind !== "loop") continue;
      const inner = n.body;
      if (inner.start === undefined) {
        const own = new Set(inner.nodes.map((x) => x.id));
        const entries = inner.nodes.filter((x) => x.kind !== "annotation" && !edges.some((e) => e.to === x.id && own.has(e.from)));
        if (entries.length === 1) inner.start = entries[0]!.id;
        else if (entries.length > 1) unsupported.push({ modelType: "Microflows$LoopedActivity", where: "loop body", reason: `${entries.length} entry nodes, so the body's start is ambiguous`, nodeId: n.id });
      }
      fillLoopStarts(inner);
    }
  };
  fillLoopStarts(body);

  return {
    name,
    module: dot < 0 ? "" : name.slice(0, dot),
    shortName: dot < 0 ? name : name.slice(dot + 1),
    kind,
    returnType: parseFlowType(str(doc.ReturnType)),
    parameters,
    allowedRoles: Array.isArray(doc.ModelerAllowedUserRoles) ? doc.ModelerAllowedUserRoles.filter((r): r is string => typeof r === "string") : [],
    applyEntityAccess: bool(doc.ApplyEntityAccess),
    variables,
    body,
    edges,
    nodesById,
    unsupported,
  };
}

/** True for a `model.mdp` document this reader reads. */
export function isFlowDocument(doc: MdpDoc): boolean {
  return FLOW_TYPES.includes(doc.$Type);
}

/** Every microflow, nanoflow and rule in a `model.mdp`, in file order. */
export function flowDocuments(mdp: Mdp): MdpDoc[] {
  return mdp.documents.filter(isFlowDocument);
}

/** Reads one flow by qualified name. Throws only when `model.mdp` has no such flow. */
export function readFlowNamed(mdp: Mdp, qualifiedName: string, options: ReadFlowOptions = {}): FlowIR {
  const doc = flowDocuments(mdp).find((d) => d.QualifiedName === qualifiedName);
  if (!doc) throw new Error(`model.mdp has no microflow, nanoflow or rule named ${qualifiedName}`);
  return readFlow(doc, options);
}

/** Every flow in a `model.mdp`, read. */
export function readFlows(mdp: Mdp, options: ReadFlowOptions = {}): FlowIR[] {
  return flowDocuments(mdp).map((d) => readFlow(d, options));
}

/** The checkout's flows, with texts resolved (the convenience entry point). */
export function readFlowsFor(cfg: MirrorConfig): FlowIR[] {
  return readFlows(readMdp(cfg), { texts: readTexts(cfg) });
}

/**
 * The transitive flow closure of some starting documents (M5 plan, Appendix C): every string in
 * them that IS the qualified name of a flow, closed over those flows in turn. `seeds` are whole
 * model documents — the mirrored pages' `fixtures/model/*.json`, or flows themselves.
 */
export function flowClosure(mdp: Mdp, seeds: readonly unknown[]): string[] {
  const byName = new Map<string, MdpDoc>();
  for (const d of flowDocuments(mdp)) if (typeof d.QualifiedName === "string") byName.set(d.QualifiedName, d);
  const found = new Set<string>();
  const queue: unknown[] = [...seeds];
  const scan = (v: unknown): void => {
    if (typeof v === "string") {
      if (byName.has(v) && !found.has(v)) {
        found.add(v);
        queue.push(byName.get(v)!);
      }
    } else if (Array.isArray(v)) v.forEach(scan);
    else if (v && typeof v === "object") Object.values(v).forEach(scan);
  };
  while (queue.length) scan(queue.shift());
  return [...found].sort();
}

// -------------------------------------------------------------------------------------- walking

/** A node of a flow at any level. */
export function nodeById(flow: FlowIR, id: string): FlowNode | undefined {
  return flow.nodesById.get(id);
}

/** The sequence flows leaving a node, in document order. */
export function edgesFrom(flow: FlowIR, id: string): FlowEdge[] {
  return flow.edges.filter((e) => e.from === id);
}

/** The sequence flows entering a node, in document order. */
export function edgesTo(flow: FlowIR, id: string): FlowEdge[] {
  return flow.edges.filter((e) => e.to === id);
}

/** Every node of a flow, loops' bodies included, outermost first. */
export function allNodes(flow: FlowIR): FlowNode[] {
  const out: FlowNode[] = [];
  const walk = (b: FlowBody): void => {
    for (const n of b.nodes) {
      out.push(n);
      if (n.kind === "loop") walk(n.body);
    }
  };
  walk(flow.body);
  return out;
}

/** Every activity's action, loops included. */
export function allActions(flow: FlowIR): FlowAction[] {
  return allNodes(flow).flatMap((n) => (n.kind === "activity" ? [n.action] : []));
}

/** Every expression in a flow (activities, splits, loops, end events, parameter defaults). */
export function allExpressions(flow: FlowIR): FlowExpression[] {
  const out: FlowExpression[] = [];
  const add = (e: FlowExpression | undefined) => {
    if (e) out.push(e);
  };
  for (const p of flow.parameters) add(p.defaultValue);
  for (const n of allNodes(flow)) {
    if (n.kind === "end") add(n.returnValue);
    if (n.kind === "split" && n.condition.kind === "expression") add(n.condition.expression);
    if (n.kind === "split" && n.condition.kind === "rule") for (const m of n.condition.parameters) add(m.argument);
    if (n.kind === "loop" && n.source.kind === "while") add(n.source.condition);
    if (n.kind !== "activity") continue;
    const a = n.action;
    switch (a.type) {
      case "createObject":
      case "changeObject":
        for (const i of a.items) add(i.value);
        break;
      case "createVariable":
        add(a.initialValue);
        break;
      case "changeVariable":
      case "changeList":
        add(a.value);
        break;
      case "aggregate":
        add(a.expression);
        add(a.reduceInitialValue);
        break;
      case "listOperation":
        if ("expression" in a.operation) add(a.operation.expression);
        break;
      case "retrieve":
        if (a.source.from === "database" && a.source.range.kind === "custom") {
          add(a.source.range.limit);
          add(a.source.range.offset);
        }
        break;
      case "microflowCall":
      case "nanoflowCall":
      case "javaActionCall":
      case "javaScriptActionCall":
      case "showPage":
        for (const m of a.parameters) add(m.argument);
        break;
      case "showMessage":
        for (const e of a.template.parameters) add(e);
        break;
      case "logMessage":
        add(a.node);
        for (const e of a.template.parameters) add(e);
        break;
      case "validationFeedback":
        for (const e of a.template.parameters) add(e);
        break;
      default:
        break;
    }
  }
  return out;
}

/** Every XPath constraint in a flow's database retrieves. */
export function allXPathConstraints(flow: FlowIR): XPathConstraint[] {
  return allActions(flow).flatMap((a) => (a.type === "retrieve" && a.source.from === "database" && a.source.xpath ? [a.source.xpath] : []));
}

/** Every flow this flow calls (microflow, nanoflow and rule calls). */
export function calledFlows(flow: FlowIR): string[] {
  const out = new Set<string>();
  for (const n of allNodes(flow)) {
    if (n.kind === "split" && n.condition.kind === "rule" && n.condition.rule) out.add(n.condition.rule);
    if (n.kind === "activity" && (n.action.type === "microflowCall" || n.action.type === "nanoflowCall") && n.action.flow) out.add(n.action.flow);
  }
  return [...out];
}
