/**
 * The mirror's implementations of src/context.ts's interfaces — `Session`, `ExpressionEvaluator`,
 * `DataResolver` — over the sample data (./store.ts), the expression engine (src/expr/**), the role
 * gates (./gates.ts) and the unresolved-marker registry (./unresolved.ts). `createRuntime()` builds
 * all three for one page and one role; <MirrorRuntime> (./MirrorRuntime.tsx) installs them.
 *
 * VARIABLES an expression can read, in the order they are tried:
 *   $currentObject  the object in scope (the nearest data container). Scope `null` (a data view with
 *                   no object) → empty, so the property is unavailable, as in the client; no data
 *                   container at all → the PAGE's context, i.e. its parameter, which the client
 *                   gives a widget placed directly on the page (a pluggable widget with
 *                   `source: "context"` records no source variable for it). With several
 *                   parameters the entity the association path starts from picks one, and an
 *                   ambiguous or unbound one is unresolved.
 *   $<widget>       the object of the enclosing data container with that name (`$dvOrder`)
 *   $<parameter>    a page parameter (`$OrderSearch`), bound in the dataset's `pages` entry
 *   $currentUser    the current user's account
 * Anything else is unresolved.
 *
 * CAPTION TEMPLATES (ExpressionEvaluator.evaluateTemplate): the whole template as the compiler's one
 * `+` expression (src/expr/template.ts) — unavailable as a whole when a parameter reads an empty
 * variable, as in the client.
 *
 * ACTIONS (DataResolver.canExecute): the client's rule over the compiled action's `allowedRoles`
 * (fixtures/data/gates.json → `actions`, src/data/gates.ts → actionExecutable) for the viewing role.
 *
 * THE DATA (M5 P1): a runtime reads ONE version of a world's D6 session (./world.ts,
 * ./object-session.ts) — the working view for everything in memory, the committed view for
 * database-style reads through ./read-policy.ts. <MirrorRuntime> builds a new runtime for every
 * version, so a runtime never changes under a render; writes (setAttribute, execute) go to the live
 * session and make the next version.
 *
 * DATA SOURCES (DataResolver.object / list), in order:
 *   - Pages$MicroflowSource / Pages$NanoflowSource → `flows.call(flow, args, ctx)` (src/flows/registry.ts,
 *     M5 plan D7): a hand-written override, a generated flow, else the SAMPLE BINDING adapted into a flow
 *     (src/flows/adapter.ts: the `bindings` option by widget id or name, the widget's document entry in the
 *     dataset — `pages` / `documents`, by widget name — or `microflows[<flow>]`), else a stub → unresolved:
 *     a data view shows no object, a list is empty, and the marker names the flow;
 *   - any other source may be pinned by the same widget binding (tests; `<widget>#<property>` pins one
 *     property; a plain `<widget>` key never answers an association property's value — `reference`);
 *   - Pages$DataViewSource — the page parameter / widget / object in scope, through its association steps;
 *   - Pages$AssociationSource — association steps from the object in scope;
 *   - Pages$DatabaseSource, CustomWidgets$CustomWidgetXPathSource (lists) — a DATABASE-STYLE read
 *     (./read-policy.ts → databaseRetrieve): every object of the entity, filtered by the XPath
 *     constraint (./xpath.ts) and a list widget's filter (./filter.ts), sorted by the sort bar (a sort
 *     attribute may sit at the end of an association path — its `attributeRef.entityRef` steps);
 *   - anything else (listen-to-widget without a binding) → unresolved.
 *   A list widget's filter (ObjectRequest.filter) applies to every list; on a database source it is
 *   part of the query. A filter on a column that shows a linked item's value reads that item
 *   (./attribute-ids.ts → attributePathOf).
 *
 * ROLE GATES: APP_GATES (./gates.ts) — the compiled table with any proposed access added.
 *
 * WRITES (M5 P1):
 *   setAttribute  the attribute (or association) of the object the request locates — parsed from text
 *                 by the attribute's type and formatting (a number, a date by its pattern), else written
 *                 typed — into the session's working layer. Text that does not parse becomes the
 *                 attribute's validation message ("Invalid number"), and the value stays.
 *   execute       Save changes → commit every uncommitted change; Cancel changes → roll every one back
 *                 (the client limits both to the page's objects — the mirror shows one page); Delete →
 *                 delete the object in scope; Close page / Show page / Create object → recorded client
 *                 effects (src/flows/effects.ts), a Show page carrying its mapped parameters, or the
 *                 object in scope when it maps none (pageArguments); a marker too where nothing
 *                 navigates (./navigation.ts); a microflow / nanoflow → flows.call with its mapped arguments (and, for a flow that
 *                 declares its signature, the unmapped ones from the nearest object in scope). A stub,
 *                 a failure or an action type the mirror does not run is an unresolved marker.
 */
import Big from "big.js";
import {
  USER_ROLES,
  type ActionRequest,
  type AttributeInput,
  type AttributeRequest,
  type AttributeState,
  type DataResolver,
  type ExpressionEvaluator,
  type ExpressionRequest,
  type FormattingInfo,
  type ModelJson,
  type ObjectRequest,
  type ObjectScope,
  type Session,
  type TemplateParameter,
  type TemplateRequest,
  type UserRole,
  type WidgetRef,
  type WriteResult,
} from "../context.ts";
import { systemText } from "../components/systemTexts.ts";
import type { ExprNode } from "../expr/ast.ts";
import { evaluateOutcome, evaluateTree, EmptyVariableError, UnresolvedError, type EvalHost, type Outcome, type Value } from "../expr/evaluate.ts";
import {
  dateConfigFromFormatting,
  dateFormatPlaceholder,
  dateTimePattern,
  EN_US,
  formatDate,
  formatNumber,
  parseDateText,
  parseNumberText,
  UnsupportedFormatError,
  type LocaleConfig,
} from "../expr/format.ts";
import { compileExpression } from "../expr/lower.ts";
import { ExpressionSyntaxError } from "../expr/parse.ts";
import { attributeParameterTree, templatePieces, type RawTemplateParameter } from "../expr/template.ts";
import { bindingTier, boundObjects, callSiteBinding, chosenBinding, scopeObjectId, type BindingLookup } from "../flows/adapter.ts";
import { flowArgs, type ArgsHost } from "../flows/args.ts";
import { createFlows, FlowStubError, type CallSite, type FlowContext, type FlowKind, type FlowResult, type Flows, type FlowsOptions } from "../flows/registry.ts";
import { attributeNameOf, attributePathOf } from "./attribute-ids.ts";
import { CASE_PARAM, pageCases } from "./cases.ts";
import { bindingFor, SAMPLE_DATA, type Binding, type Dataset } from "./dataset.ts";
import { constantValue } from "./constants.ts";
import { appDomain, type AttributeInfo } from "./domain.ts";
import { targetFor } from "./home.ts";
import { currentNavigator } from "./navigation.ts";
import { signOut } from "./signin.ts";
import { ENUMERATION_SOURCES, ENUMERATIONS } from "./enumerations.ts";
import { filterPredicate, FilterUnsupportedError, type ObjectPredicate } from "./filter.ts";
import { actionExecutable, actionFor, APP_GATES, gateFor, GUEST_ROLE, roleAllowed, type GateTable } from "./gates.ts";
import { databaseRetrieve } from "./read-policy.ts";
import type { MemberValue } from "./object-session.ts";
import { isMirrorObject, parseDate, type MirrorObject, type ObjectView } from "./store.ts";
import { MIRROR_SETTINGS } from "../model/mendix-version.ts";
import { UNRESOLVED_CLASS, UNRESOLVED_TEXT, UnresolvedRegistry, type UnresolvedKind } from "./unresolved.ts";
import { createWorld, storeFor, type MirrorWorld } from "./world.ts";
import { matchesXPath, parseXPath, XPathUnsupportedError } from "./xpath.ts";

export { storeFor };

/**
 * The role when nothing names one (src/data/session.ts: after the page's and the dataset's
 * `defaultRole`): the project's `mirror.defaultRole` (.claude/mendix-project.json, through
 * MIRROR_SETTINGS), else the first role the model lists that is not Anonymous, else Anonymous
 * (an app with no roles yet, before the first generate).
 */
export const DEFAULT_ROLE: UserRole = MIRROR_SETTINGS.defaultRole ?? USER_ROLES.find((r) => r !== GUEST_ROLE) ?? GUEST_ROLE;

/** An ObjectScope the mirror created: it remembers which data container made it. */
export interface MirrorScope extends ObjectScope {
  object: MirrorObject | undefined;
  /** The data container's widget name (so `$<widget>` finds it). */
  widget?: string;
}

export interface RuntimeOptions {
  /** Qualified page name, e.g. "Shop.Customer_NewEdit". */
  page: string;
  role: UserRole;
  /**
   * The dataset `$id` of the account `$currentUser` is — set when a SIGN-IN decided the role
   * (src/data/session.ts → `RoleChoice.account`). Default: `dataset.users[role]`, the one account
   * the dataset names per role, which is what every shot and every role-pinned test gets.
   */
  user?: string;
  /** Default: fixtures/data/sample.json. */
  dataset?: Dataset;
  /**
   * The page case (src/data/cases.ts) — picks each `byCase` binding. Undefined = the default case.
   * A case the page's dataset entry does not declare falls back to the default and is marked.
   */
  case?: string;
  /** Page parameter overrides (name → binding). */
  parameters?: Readonly<Record<string, Binding>>;
  /** Data-source binding overrides (widget id or name, or `<widget>#<property>` → binding; see dataSourceBinding). */
  bindings?: Readonly<Record<string, Binding>>;
  /** Default: the dataset's `now`. */
  now?: Date;
  /** Default: APP_GATES — fixtures/data/gates.json with fixtures/data/gates.proposed.json's additions. */
  gates?: GateTable;
  /** Default: a new registry. */
  registry?: UnresolvedRegistry;
  /** Constant overrides; default: deployment/model/metadata.json → Constants[].DefaultValue. */
  constants?: Readonly<Record<string, string>>;
  locale?: LocaleConfig;
  /** The world whose session the runtime reads and writes (./world.ts). Default: a fresh world over the dataset. */
  world?: MirrorWorld;
  /** The flow tables (src/flows/registry.ts): overrides and generated flows. Default: the world's (./world.ts). */
  flows?: Pick<FlowsOptions, "overrides" | "generated">;
  /** The session version the caller renders (<MirrorRuntime>: useSyncExternalStore's); default: the world's current one. */
  version?: number;
}

export interface MirrorRuntimeParts {
  session: Session;
  evaluator: ExpressionEvaluator;
  resolver: DataResolver;
  registry: UnresolvedRegistry;
  /** The session's WORKING view at this runtime's version — the read API (`require`, `value`, `follow`, …). */
  store: ObjectView;
  /** The world the runtime reads and writes. */
  world: MirrorWorld;
  /** The flow registry the runtime calls through (D7). */
  flows: Flows;
  /** The session version this runtime reads. */
  version: number;
  /** The current user's account. */
  user: MirrorObject | undefined;
  now: Date;
  /** The evaluation host for a scope — to evaluate a compiled tree directly (src/expr/evaluate.ts). */
  hostFor(scope: ObjectScope | null | undefined): EvalHost;
}

/** Compiled expressions, by source — pure, so shared by every runtime (a runtime is rebuilt per version). */
const COMPILED = new Map<string, ExprNode | ExpressionSyntaxError>();

function compile(source: string): ExprNode | ExpressionSyntaxError {
  let c = COMPILED.get(source);
  if (!c) {
    try {
      c = compileExpression(source);
    } catch (e) {
      if (!(e instanceof ExpressionSyntaxError)) throw e;
      c = e;
    }
    COMPILED.set(source, c);
  }
  return c;
}

/** The roles, as a type guard. */
export function isUserRole(v: unknown): v is UserRole {
  return typeof v === "string" && (USER_ROLES as readonly string[]).includes(v);
}

/**
 * The display text of an attribute value.
 *
 * WITH `formatting` (a core input's or a caption parameter's Pages$FormattingInfo — the compiled
 * page passes it as the attribute's `formatting` / `_format` config): a Decimal with its decimal
 * precision (the model's default, 2), grouping as set, a date by its date format.
 *
 * WITHOUT (`undefined`: a pluggable widget's attribute — no compiled ListAttributeProperty carries
 * a `formatting`, and AttributeMetaDataProperty then uses `config.formatting ?? {}`): the client's
 * DEFAULT formatter for the type, `createFormatterByType(type, …, {})` (install mendix/zCFmxUcY.js):
 *   Decimal, Integer, Long  DefaultNumberFormatter({ groupDigits: false }) — NO fixed precision:
 *                           520 → "520", 7.5 → "7.5"
 *   DateTime                DefaultDateTimeFormatter({ type: "date" }) — the locale's date pattern
 *   Enumeration             DefaultEnumFormatter — the value's caption
 *   AutoNumber, Boolean,    formatValue(value, type) — String(value); a Boolean's system text
 *   String, …
 */
export function formatAttribute(info: AttributeInfo, value: Value, formatting: FormattingInfo | undefined, locale: LocaleConfig = EN_US): string {
  if (value === undefined) return "";
  switch (info.kind) {
    case "Enumeration": {
      const values = ENUMERATIONS[info.enumeration ?? ""];
      if (!values) throw new UnresolvedError(`enumeration ${info.enumeration} is not in ${ENUMERATION_SOURCES}`);
      return values.find((v) => v.value === value)?.caption ?? String(value);
    }
    case "Decimal":
      if (formatting === undefined) return formatNumber(value as Big, false, undefined, locale);
      return formatNumber(value as Big, formatting.groupDigits, formatting.decimalPrecision ?? 2, locale);
    case "AutoNumber":
      if (formatting === undefined) return String(value);
      return formatNumber(value as Big, formatting.groupDigits, undefined, locale);
    case "Integer":
    case "Long":
      return formatNumber(value as Big, formatting?.groupDigits, undefined, locale);
    case "DateTime":
      return formatDate(value as Date, dateConfigFromFormatting(formatting), locale);
    case "Boolean":
      return systemText(`mxui.common.${String(value)}`);
    default:
      return String(value);
  }
}

/** Builds the session, evaluator and resolver for one page and role, over the world's current version. */
export function createRuntime(options: RuntimeOptions): MirrorRuntimeParts {
  const dataset = options.dataset ?? SAMPLE_DATA;
  const domain = appDomain();
  const world = options.world ?? createWorld(dataset);
  if (world.dataset !== dataset) throw new Error("createRuntime: the world holds another dataset than the runtime's");
  const objects = world.objects;
  /** This version's working view: every in-memory read. */
  const store = objects.working();
  const registry = options.registry ?? new UnresolvedRegistry();
  const gates = options.gates ?? APP_GATES;
  const locale = options.locale ?? EN_US;
  const role = options.role;
  const now = options.now ?? parseDate(dataset.now);
  const pageData = dataset.pages[options.page] ?? {};
  const knownCases = pageCases(pageData);
  let pageCase = options.case;
  if (pageCase !== undefined && !knownCases.includes(pageCase)) {
    registry.record({
      widgetId: `page ${options.page}`,
      widget: "(case)",
      kind: "dataSource",
      reason: `?${CASE_PARAM}=${pageCase} is not a case of ${options.page} (${knownCases.length ? `its cases: ${knownCases.join(", ")}` : "it has none"}); showing the default case`,
      status: "unresolved",
    });
    pageCase = undefined;
  }

  /**
   * The sample bindings — one lookup for the flow registry's binding tier and for a widget binding
   * that pins any other data source (src/flows/adapter.ts → callSiteBinding: the `bindings` option,
   * the widget's document entry, `microflows[<flow>]`).
   */
  const lookup: BindingLookup = {
    dataset,
    page: options.page,
    role,
    ...(options.bindings ? { overrides: options.bindings } : {}),
    ...(pageCase !== undefined ? { case: pageCase } : {}),
  };
  const flows = createFlows({ ...(options.flows ?? world.flows), pins: bindingTier(lookup, "pinned"), bindings: bindingTier(lookup, "dataset"), onCall: world.recordFlowCall });
  // Who `$currentUser` is: the signed-in account when one decided the role, else the dataset's one
  // account for it. Signing in as a SECOND account of the same role therefore shows that account's data
  // rather than the dataset's nominated one, which is the whole reason the logins exist.
  const userId = options.user ?? dataset.users[role];
  const user = userId ? store.get(userId) : undefined;
  if (userId && !user) {
    throw new Error(
      options.user ? `the signed-in account ${userId} is not in the sample objects` : `dataset: the ${role} user ${userId} is not in the sample objects`,
    );
  }

  const mark = (widget: WidgetRef, kind: UnresolvedKind, reason: string, source?: string, status: "unresolved" | "error" = "unresolved") =>
    registry.record({ widgetId: widget.widgetId, widget: widget.name, kind, reason, status, ...(source !== undefined ? { source } : {}) });

  /** Resolves a binding (already role-resolved) to objects of this version. */
  const bound = (b: string | null | readonly string[], what: string): MirrorObject[] => boundObjects(b, store, user, what, role);

  const pageParameter = (name: string): { found: boolean; object?: MirrorObject } => {
    const b = bindingFor(pick(options.parameters, pageData.parameters, name), role, undefined, pageCase);
    if (b === undefined) return { found: false };
    const objs = bound(b, `page parameter ${name}`);
    return { found: true, ...(objs[0] ? { object: objs[0] } : {}) };
  };

  /** The page's parameters, whether the dataset binds them or a caller overrides them. */
  const pageParameterNames = (): string[] => [...new Set([...Object.keys(pageData.parameters ?? {}), ...Object.keys(options.parameters ?? {})])];

  /**
   * The PAGE's own context object — what `$currentObject` means for a widget that is not inside any
   * data container. A page parameter is a context in the client: a widget placed directly on the
   * page reads it without a data view (a `Shop.Order_Overview` whose date-filter Comboboxes sit on
   * the page itself, `source:
   * "context"`, whose association steps start on the page parameter's entity). A pluggable widget
   * records no source variable for it — the context is implicit — so the entity the path starts
   * from is what names the parameter when the page has several.
   */
  const pageContext = (entity: string | undefined): { object?: MirrorObject; reason?: string } => {
    const named = pageParameterNames().map((name) => ({ name, object: pageParameter(name).object })).filter((p) => p.object !== undefined);
    const candidates = entity === undefined ? named : named.filter((p) => domain.isA(p.object!.$entity, entity));
    if (candidates.length === 1) return { object: candidates[0]!.object! };
    const of = entity === undefined ? "" : ` of ${entity}`;
    if (candidates.length === 0) {
      return { reason: named.length ? `no page parameter${of} is bound (the page binds ${named.map((p) => p.name).join(", ")})` : "the page has no bound parameter" };
    }
    return { reason: `which of the page's parameters${of} is meant is ambiguous (${candidates.map((p) => p.name).join(", ")})` };
  };

  /**
   * The entity an association path starts from, so `pageContext` can tell two page parameters
   * apart. A step is followed in either direction (./store.ts → follow), so the destination decides
   * which end is the start.
   */
  const pathStartEntity = (entityRef: unknown): string | undefined => {
    const step = ((entityRef as { steps?: Array<{ association: string; destinationEntity?: string }> } | null | undefined)?.steps ?? [])[0];
    if (!step) return undefined;
    const a = domain.association(step.association);
    if (!a) return undefined;
    if (step.destinationEntity && !domain.isA(step.destinationEntity, a.to) && domain.isA(step.destinationEntity, a.from)) return a.to;
    return a.from;
  };

  const objectOf = (scope: ObjectScope): MirrorObject | undefined => {
    const o = scope.object;
    if (o === undefined || o === null) return undefined;
    if (isMirrorObject(o)) return o;
    if (typeof o === "string") return store.require(o, "a list item");
    throw new UnresolvedError(`the object in scope is not sample data (${JSON.stringify(o).slice(0, 80)}); give ListView items as sample objects or ids`);
  };

  const variable = (name: string, scope: ObjectScope | null | undefined, pathStart?: string): Value => {
    if (name === "currentObject") {
      // No data container at all: the page parameter IS the context, as it is in the client.
      if (scope === undefined) {
        const ctx = pageContext(pathStart);
        if (ctx.object) return ctx.object;
        throw new UnresolvedError(`$currentObject, and the widget is not inside a data container, so the page's parameter is the context — but ${ctx.reason}`);
      }
      if (scope === null) return undefined;
      return objectOf(scope);
    }
    for (let s: ObjectScope | null | undefined = scope; s; s = s.parent) {
      if ((s as MirrorScope).widget === name) return objectOf(s);
    }
    const p = pageParameter(name);
    if (p.found) return p.object;
    if (name === "currentUser") return user;
    throw new UnresolvedError(`unknown variable $${name} (not a page parameter, an enclosing data container or $currentObject)`);
  };

  const host = (scope: ObjectScope | null | undefined): EvalHost => ({
    variable: (name) => variable(name, scope),
    attribute: (obj, name) => {
      if (!isMirrorObject(obj)) throw new UnresolvedError(`cannot read ${name} from a non-object`);
      // A one-step path to an ASSOCIATION (`$currentObject/Shop.Order_Customer`, compiled as
      // `path: "Shop.Order_Customer"`) reads the reference itself: the object it points at, or
      // the list of a reference set — what the client compares with `empty`. Added by S8 for
      // Combobox editability expressions such as `$currentObject/Shop.Order_Customer != empty`.
      if (name.includes(".") && domain.association(name)) {
        const r = store.follow(obj, name);
        return r.isList ? r.objects : r.objects[0];
      }
      return store.value(obj, name);
    },
    follow: (obj, association) => {
      if (!isMirrorObject(obj)) throw new UnresolvedError(`cannot follow ${association} from a non-object`);
      return store.follow(obj, association);
    },
    isA: (obj, entity) => isMirrorObject(obj) && domain.isA(obj.$entity, entity),
    currentUser: () => user,
    constant: (name) => constantValue(name, options.constants),
    hasSomeRole: (roles) => roles.includes(role),
    enumerationCaption: (enumeration, value) => {
      const values = ENUMERATIONS[enumeration];
      if (!values) throw new UnresolvedError(`enumeration ${enumeration} is not in ${ENUMERATION_SOURCES}`);
      return values.find((v) => v.value === value)?.caption ?? value;
    },
    // `getCaption(x)` with one argument (src/expr/evaluate.ts). A compiled path alternates
    // association and destination entity and may end at an attribute, so the last entity in the
    // path — or the variable's own object when there are no steps — says which entity the attribute
    // belongs to. No object needs to be reached: the enumeration is the domain model's, not a value.
    enumerationOfPath: (name, path) => {
      const steps = path.split("/");
      if (steps.length % 2 === 0) return undefined; // ends at an association, not an attribute
      const attribute = steps[steps.length - 1]!;
      let entity: string | undefined;
      if (steps.length >= 3) entity = steps[steps.length - 2];
      else {
        const start = variable(name, scope);
        entity = isMirrorObject(start) ? start.$entity : undefined;
      }
      return entity ? domain.attribute(entity, attribute)?.enumeration : undefined;
    },
    isNew: (obj) => isMirrorObject(obj) && obj.$new === true,
    systemText,
    now: () => now,
    locale,
  });

  // ------------------------------------------------------------------------------ session
  const session: Session = {
    role,
    isAllowed: (widget) => roleAllowed(gateFor(gates, widget.widgetId), role),
  };

  // ---------------------------------------------------------------------------- evaluator
  const evaluator: ExpressionEvaluator = {
    evaluate(req: ExpressionRequest): string | boolean {
      const tree = compile(req.source);
      const outcome: Outcome = tree instanceof ExpressionSyntaxError ? { status: "unresolved", reason: tree.message } : evaluateOutcome(tree, host(req.scope));
      const failed = outcome.status === "unresolved" || outcome.status === "error";
      if (failed) mark(req.widget, req.kind, outcome.reason, req.source, outcome.status);
      switch (req.kind) {
        case "dynamicClass":
          if (failed) return UNRESOLVED_CLASS;
          if (outcome.status === "unavailable") return "";
          if (outcome.value === undefined) return "";
          if (typeof outcome.value !== "string") {
            mark(req.widget, req.kind, `evaluated to ${String(outcome.value)}, not a string`, req.source, "error");
            return UNRESOLVED_CLASS;
          }
          return outcome.value;
        case "caption":
          if (failed) return UNRESOLVED_TEXT;
          if (outcome.status === "unavailable" || outcome.value === undefined) return "";
          return typeof outcome.value === "string" ? outcome.value : String(outcome.value);
        case "visible":
          if (failed) return true;
          return outcome.status === "available" && Boolean(outcome.value);
        case "editable":
          if (failed) return true;
          return outcome.status === "available" && Boolean(outcome.value);
      }
    },

    /**
     * A caption template as the compiler flattens it (src/expr/template.ts): the literal pieces and
     * the parameters joined with `+` into ONE expression, evaluated once. Unavailable (a parameter
     * reads an empty variable) → "" as a whole, as in the client — or the fallback text, when the
     * caption has one (the client's `_catchEmptyVar`; src/components/caption.ts says why only an
     * unavailable caption shows it). When the mirror cannot evaluate
     * it — a part it cannot build or resolve, or an evaluation error the client would hit too — the
     * failure is marked and the caption is shown piece by piece, the marker text in place of each
     * failing part (the literal pieces kept, so a person can see where it failed).
     */
    evaluateTemplate(req: TemplateRequest): string {
      const h = host(req.scope);
      // Each piece: its tree (or why it has none), and what a marker for it names.
      const parts = templatePieces(req.template).map((piece): TemplatePart => {
        if (typeof piece === "string") return { tree: { type: "literal", value: piece }, kind: "caption", source: req.template };
        const p = req.parameters[piece - 1];
        if (!p) throw new Error(`caption of widget "${req.widget.name}": template "${req.template}" uses {${piece}} but has ${req.parameters.length} parameter(s)`);
        if ("expression" in p) {
          const c = compile(p.expression);
          return c instanceof ExpressionSyntaxError ? { failure: c.message, kind: "caption", source: p.expression } : { tree: c, kind: "caption", source: p.expression };
        }
        if (!domain.attributeByQualifiedName(p.attribute)) return { failure: `attribute ${p.attribute} is not in the domain model`, kind: "attribute", source: p.attribute };
        try {
          return { tree: attributeParameterTree(rawTemplateParameter(p), domain), kind: "attribute", source: p.attribute };
        } catch (e) {
          return { failure: e instanceof Error ? e.message : String(e), kind: "attribute", source: p.attribute };
        }
      });
      // The whole template, once — the compiler's `((p1 + p2) + p3) …`.
      const trees = parts.flatMap((x) => (x.tree ? [x.tree] : []));
      let whole: Outcome | undefined;
      if (trees.length === parts.length) {
        whole = evaluateOutcome(trees.length ? joinWithPlus(trees) : { type: "literal", value: "" }, h);
        if (whole.status === "available") return captionText(whole.value);
        if (whole.status === "unavailable") return req.fallback ?? "";
      }
      // It failed: mark each failing part with its own reason, and show the caption piece by piece.
      let marked = false;
      const shown = parts.map((x) => {
        const o: Outcome = x.tree ? evaluateOutcome(x.tree, h) : { status: "unresolved", reason: x.failure ?? "" };
        if (o.status === "available") return captionText(o.value);
        if (o.status === "unavailable") return "";
        mark(req.widget, x.kind, o.reason, x.source, o.status);
        marked = true;
        return UNRESOLVED_TEXT;
      });
      if (marked) return shown.join("");
      // Every part evaluates on its own and only joining them fails (e.g. `+` of two empty values,
      // which the client rejects too): the whole caption is the marker.
      const reason = whole && (whole.status === "unresolved" || whole.status === "error") ? whole : { status: "error" as const, reason: "the template did not evaluate" };
      mark(req.widget, "caption", reason.reason, req.template, reason.status);
      return UNRESOLVED_TEXT;
    },
  };

  // ----------------------------------------------------------------------------- resolver
  const scopeOf = (object: MirrorObject | undefined, req: ObjectRequest): MirrorScope => ({
    object,
    ...(object ? { entity: object.$entity } : {}),
    parent: req.scope,
    widget: req.widget.name,
  });

  /** Association steps from `start`, read through `view` (this version's working view unless a database read says otherwise). */
  const followSteps = (start: MirrorObject | undefined, entityRef: unknown, view: ObjectView = store): MirrorObject[] => {
    if (!start) return [];
    const steps = ((entityRef as { steps?: Array<{ association: string; destinationEntity: string }> } | null | undefined)?.steps) ?? [];
    let objs = [start];
    for (const s of steps) objs = objs.flatMap((o) => view.follow(o, s.association).objects.filter((x) => domain.isA(x.$entity, s.destinationEntity)));
    return objs;
  };

  /**
   * The flow a data source or a client action names, and the JSON holding its parameter mappings: a
   * microflow's `microflowSettings`; a nanoflow's `nanoflow` and `parameterMappings` sit on the
   * Pages$NanoflowSource / Pages$CallNanoflowClientAction itself.
   */
  const flowOf = (json: ModelJson): { name: string; kind: FlowKind; settings: ModelJson } | undefined => {
    const ms = json.microflowSettings as ModelJson | undefined;
    if (ms && typeof ms.microflow === "string") return { name: ms.microflow, kind: "microflow", settings: ms };
    if (typeof json.nanoflow === "string") return { name: json.nanoflow, kind: "nanoflow", settings: json };
    return undefined;
  };

  /** What a running flow is given (D7): the live session, the user, the clock, the role, recorded client effects. */
  const contextFor = (callSite: CallSite): FlowContext => ({
    session: objects,
    user,
    now,
    role,
    ...(pageCase !== undefined ? { case: pageCase } : {}),
    effects: world.effectsFor(callSite.widget.name),
    callSite,
    flows,
    // What a generated flow did NOT do is a marker at the call site, never silent (P4 step 5).
    report: (reason) => mark(callSite.widget, "action", reason, callSite.property),
    databaseReadPolicy: world.databaseReadPolicy,
  });

  const argsHost: ArgsHost = {
    variable: (v, scope) => {
      const pv = v as { pageParameter?: string; widget?: string };
      if (pv.pageParameter) return variable(pv.pageParameter, scope);
      if (pv.widget) return variable(pv.widget, scope);
      throw new UnresolvedError(`a parameter mapped to ${JSON.stringify(v).slice(0, 120)} (the mirror maps page parameters and data containers)`);
    },
    expression: (source, scope) => {
      const tree = compile(source);
      if (tree instanceof ExpressionSyntaxError) throw new UnresolvedError(tree.message);
      return evaluateTree(tree, host(scope));
    },
    nearest: (entity, scope) => {
      for (let s: ObjectScope | null | undefined = scope; s; s = s.parent) {
        const o = objectOf(s);
        if (o && domain.isA(o.$entity, entity)) return o;
      }
      for (const name of new Set([...Object.keys(pageData.parameters ?? {}), ...Object.keys(options.parameters ?? {})])) {
        const p = pageParameter(name).object;
        if (p && domain.isA(p.$entity, entity)) return p;
      }
      return undefined;
    },
  };

  /**
   * The objects a Show page action hands its page, by page-parameter name.
   *
   * EXPLICIT: each Pages$PageParameterMapping is valued like a flow argument (../flows/args.ts) in the
   * button's scope — its `variable` (a page parameter or data container; seen on 11.12.2), or its
   * `argument` expression (`$currentObject`, `$currentObject/Shop.OrderLine_Order`). A value that
   * is not an object is passed as null.
   * IMPLICIT (no mappings): the client hands the object in scope (a list row, a data view's object) to
   * the page's parameter of that entity, keyed by the entity's short name (the parameter's usual
   * name) and its qualified name, as the target page may declare either. The key is a guess at the
   * parameter's name; explicit mappings always win over it.
   */
  const pageArguments = (mappings: unknown[] | undefined, scope: ObjectScope | null | undefined): Record<string, MirrorObject | null> | undefined => {
    const list = (mappings ?? []) as Array<{ parameter?: string; variable?: { pageParameter?: string; widget?: string } | null; argument?: string; expression?: string }>;
    if (list.length > 0) {
      const settings = {
        parameterMappings: list.map((m) => ({
          parameter: m.parameter,
          // An empty PageVariable (neither a parameter nor a widget) beside an `argument` is no variable.
          ...(m.variable && (m.variable.pageParameter || m.variable.widget) ? { variable: m.variable } : {}),
          expression: m.expression ?? m.argument,
        })),
      };
      const out: Record<string, MirrorObject | null> = {};
      for (const [k, v] of Object.entries(flowArgs(settings, undefined, scope, argsHost))) out[k] = isMirrorObject(v) ? v : null;
      return out;
    }
    const inScope = scope ? objectOf(scope) : undefined;
    if (!inScope) return undefined;
    return { [inScope.$entity.slice(inScope.$entity.lastIndexOf(".") + 1)]: inScope, [inScope.$entity]: inScope };
  };

  /**
   * Calls a flow at a call site. Its arguments are built only for a flow that reads them — a
   * sample binding is the flow's fixed result and a stub runs nothing, so neither evaluates a
   * mapping (which could otherwise mark a data source the binding answers).
   */
  const callFlow = (flow: { name: string; kind: FlowKind; settings: ModelJson }, callSite: CallSite): FlowResult => {
    const { flow: resolved, source } = flows.resolve(flow.name, callSite);
    const args = resolved && source !== "binding" ? flowArgs(flow.settings, resolved.parameters, callSite.scope, argsHost) : {};
    return flows.call(flow.name, args, contextFor(callSite));
  };

  /**
   * A data-source flow's result as objects, each re-read at the session's CURRENT version — the
   * flow's own writes (and a later action's) happen after the handle it returned was taken, and a
   * frozen snapshot would show the values as they were before them (./world.ts → runDataSource).
   */
  const fresh = (o: MirrorObject): MirrorObject => objects.working().get(o.$id) ?? o;
  const resultObjects = (result: FlowResult, flow: string): MirrorObject[] => {
    if (result === undefined || result === null) return [];
    if (isMirrorObject(result)) return [fresh(result)];
    if (Array.isArray(result) && result.every(isMirrorObject)) return result.map(fresh);
    throw new UnresolvedError(`${flow} returned ${typeof result === "object" ? "a non-object value" : JSON.stringify(result)}, not an object or a list of objects`);
  };

  /** A sort bar's items → keys (a sort attribute may sit at the end of an association path). */
  const sortKeys = (ds: ModelJson) => {
    const items = ((ds.sortBar as { sortItems?: Array<{ attributeRef?: { attribute: string; entityRef?: unknown }; sortDirection?: string }> } | undefined)?.sortItems) ?? [];
    return items.map((s) => {
      const attribute = s.attributeRef?.attribute ?? "";
      const found = domain.attributeByQualifiedName(attribute);
      if (!found) throw new UnresolvedError(`sort attribute ${attribute || "(none)"} is not in the domain model`);
      return { name: found.info.name, entityRef: s.attributeRef?.entityRef, desc: s.sortDirection === "Descending" };
    });
  };

  /**
   * Sorts by the keys, reading through `view`. A sort attribute at the end of an association path
   * (`attributeRef.entityRef` steps, e.g. OrderLine → Order → Customer → Name) is read from the object the
   * path reaches; a path that reaches nothing sorts as an empty value (first when ascending — the
   * mirror's order for empties, see compareValues).
   */
  const sortBy = (list: readonly MirrorObject[], keys: ReturnType<typeof sortKeys>, view: ObjectView): MirrorObject[] => {
    const sortValue = (o: MirrorObject, k: (typeof keys)[number]): Value => {
      const target = followSteps(o, k.entityRef, view)[0];
      return target ? view.value(target, k.name) : undefined;
    };
    return [...list].sort((a, b) => {
      for (const k of keys) {
        const c = compareValues(sortValue(a, k), sortValue(b, k));
        if (c !== 0) return k.desc ? -c : c;
      }
      return 0;
    });
  };

  const sourceObjects = (req: ObjectRequest, wantList: boolean): MirrorObject[] => {
    const ds = req.dataSource as ModelJson & { $Type?: string };
    const type = ds.$Type ?? "";
    // A list widget's filter (M5 P1, ./filter.ts): part of a database query; applied to any other list afterwards.
    // A column over a linked item's value is read from the item its association steps reach.
    const filter: ObjectPredicate | undefined = filterPredicate(req.filter, attributeNameOf, (o, view, id) => {
      const path = attributePathOf(id);
      return path === undefined ? o : followSteps(o, path, view)[0];
    });
    const filtered = (list: MirrorObject[]) => (filter ? list.filter((o) => filter(o, store)) : list);

    // A microflow / nanoflow: through the flow registry (D7). It runs while the page renders; a
    // `DS_` flow that WRITES (several do) is applied and the re-render deferred, bounded by the
    // world so a source that never settles is a marker, not a loop (./world.ts → runDataSource, R1).
    // (One that names no flow — a hand-written test source — can still be pinned by a widget binding, below.)
    const flow = type === "Pages$MicroflowSource" || type === "Pages$NanoflowSource" ? flowOf(ds) : undefined;
    if (flow) {
      const callSite: CallSite = { page: options.page, widget: req.widget, ...(req.property !== undefined ? { property: req.property } : {}), scope: req.scope, kind: flow.kind };
      try {
        // The key is the call SITE: the widget, the property and the object in scope, because the
        // same widget over two list items is two data sources (./world.ts → runDataSource).
        const key = `${flow.name} at ${req.widget.widgetId}#${req.property ?? ""}#${scopeObjectId(req.scope) ?? ""}#${role}${pageCase ? `#${pageCase}` : ""}`;
        return filtered(resultObjects(world.runDataSource(key, () => callFlow(flow, callSite)), flow.name));
      } catch (e) {
        if (!(e instanceof FlowStubError)) throw e;
        throw new UnresolvedError(
          `data source ${flow.kind} ${flow.name} has no binding: add pages["${options.page}"].dataSources["${req.widget.name}"] to the sample data (a stub: no override, generated flow or sample binding)`,
        );
      }
    }

    // Any other data source may be pinned by a widget binding (tests; a listen-to-widget source).
    const binding = chosenBinding(lookup, callSiteBinding(lookup, req), req.scope);
    if (binding !== undefined) return filtered(bound(binding, `data source of ${req.widget.name}`));

    // An OVER-AN-ASSOCIATION source: a data view or association source, and — since P6 — a list
    // source whose `entityRef` is INDIRECT (`DomainModels$IndirectEntityRef`, a path of steps from a
    // page parameter or a widget) rather than an entity to query. Studio Pro writes the list kinds
    // as `…XPathSource` either way, so the entityRef is what tells them apart: an indirect one is
    // "the order lines of THIS order" (a list view on an order's detail pop-up, a history grid over
    // one record's changes), which is an association step, not a database query. With no
    // `sourceVariable` the steps start at the enclosing data container's object (`$currentObject`):
    // Ameristar's Main.AIExtraction_Review_Dashboard lstFields compiles to a list whose `scope` is the
    // enclosing data view dvDoc (11.15.0) — 22 such lists on 9 of its pages were refused before.
    const indirect = (ds.entityRef as { $Type?: string } | undefined)?.$Type === "DomainModels$IndirectEntityRef";
    const sv = ds.sourceVariable as { pageParameter?: string; widget?: string } | null | undefined;
    if (type === "Pages$DataViewSource" || type === "Pages$AssociationSource" || (indirect && (type === "Pages$ListViewXPathSource" || type === "CustomWidgets$CustomWidgetXPathSource"))) {
      let start: Value;
      if (sv?.pageParameter) start = variable(sv.pageParameter, req.scope);
      else if (sv?.widget) start = variable(sv.widget, req.scope);
      else start = variable("currentObject", req.scope, pathStartEntity(ds.entityRef));
      const reached = followSteps(isMirrorObject(start) ? start : undefined, ds.entityRef);
      // A list source may still carry a constraint over what the association reached.
      const xpath = typeof ds.xPathConstraint === "string" && ds.xPathConstraint.trim() ? parseXPath(ds.xPathConstraint) : undefined;
      const kept = xpath ? reached.filter((o) => matchesXPath(xpath, o, { store, currentUser: user, now, variable: (name) => variable(name, req.scope) })) : reached;
      const keys = sortKeys(ds);
      return filtered(keys.length ? sortBy(kept, keys, store) : kept);
    }

    // A DATABASE-STYLE read: only through the one seam (./read-policy.ts).
    // A list view's XPath source on a direct entity is a database read too (seen on 11.15.0); an
    // indirect one was handled above as an association step.
    if (wantList && (type === "Pages$DatabaseSource" || type === "CustomWidgets$CustomWidgetXPathSource" || type === "Pages$ListViewXPathSource")) {
      const entity = (ds.entityRef as { entity?: string } | undefined)?.entity;
      if (!entity) throw new UnresolvedError(`${type} without an entity`);
      const xpath = typeof ds.xPathConstraint === "string" ? ds.xPathConstraint : "";
      const tree = xpath.trim() ? parseXPath(xpath) : undefined;
      const keys = sortKeys(ds);
      return databaseRetrieve(
        objects,
        {
          entity,
          // `$currentObject/…` in a constraint reads the object in scope (S8: a Combobox's options).
          where: (o, view) => (!tree || matchesXPath(tree, o, { store: view, currentUser: user, now, variable: (name) => variable(name, req.scope) })) && (!filter || filter(o, view)),
          ...(keys.length ? { sort: (list: readonly MirrorObject[], view: ObjectView) => sortBy(list, keys, view) } : {}),
        },
        world.databaseReadPolicy,
      );
    }
    throw new UnresolvedError(`data source ${type || "an unknown data source"} has no binding: add pages["${options.page}"].dataSources["${req.widget.name}"] to the sample data`);
  };

  /** The object an attribute request reads and writes: its start variable, through its association steps. */
  const attributeTarget = (req: Pick<AttributeRequest, "raw" | "scope">): { start: Value; target: MirrorObject | undefined } => {
    const sv = req.raw?.sourceVariable as { pageParameter?: string; widget?: string } | null | undefined;
    const attrRef = req.raw?.attributeRef as { entityRef?: unknown } | undefined;
    const entityRef = req.raw?.entityRef ?? attrRef?.entityRef;
    let start: Value;
    if (sv?.pageParameter) start = variable(sv.pageParameter, req.scope);
    else if (sv?.widget) start = variable(sv.widget, req.scope);
    else start = variable("currentObject", req.scope, pathStartEntity(entityRef));
    return { start, target: followSteps(isMirrorObject(start) ? start : undefined, entityRef)[0] };
  };

  /** Typed text → the attribute's value, or the client's validation message for text that is not one. */
  const parseText = (info: AttributeInfo, text: string, formatting: FormattingInfo | undefined): { ok: true; value: unknown } | { ok: false; message: string } => {
    const invalid = (key: string) => ({ ok: false as const, message: systemText(key) });
    switch (info.kind) {
      case "Integer":
      case "Long":
      case "AutoNumber":
      case "Decimal": {
        const n = parseNumberText(text, info.kind !== "Decimal", locale);
        return n === null ? invalid("mendix.lib.Validations.invalid_number") : { ok: true, value: n };
      }
      case "DateTime": {
        const d = parseDateText(text, dateTimePattern(dateConfigFromFormatting(formatting), locale), locale);
        return d === null ? invalid("mendix.lib.Validations.invalid_date") : { ok: true, value: d };
      }
      case "Enumeration": {
        const values = ENUMERATIONS[info.enumeration ?? ""] ?? [];
        if (text === "") return { ok: true, value: undefined };
        const hit = values.find((v) => v.value === text || v.caption === text);
        return hit ? { ok: true, value: hit.value } : invalid("mendix.lib.Validations.invalid_value");
      }
      case "Boolean":
        return text === "true" || text === "false" ? { ok: true, value: text === "true" } : invalid("mendix.lib.Validations.invalid_value");
      default:
        return { ok: true, value: text };
    }
  };

  /** The object an action runs on: the object in scope (a data view's, a list item's). */
  const scopeObject = (scope: ObjectScope | null | undefined): MirrorObject | undefined => (scope ? objectOf(scope) : undefined);

  const resolver: DataResolver = {
    object(req) {
      try {
        const objs = sourceObjects(req, false);
        return objs[0] ? scopeOf(objs[0], req) : null;
      } catch (e) {
        if (e instanceof EmptyVariableError) return null;
        if (e instanceof UnresolvedError || e instanceof XPathUnsupportedError || e instanceof FilterUnsupportedError) {
          mark(req.widget, "dataSource", e.message);
          return null;
        }
        throw e;
      }
    },
    list(req) {
      try {
        return sourceObjects(req, true).map((o) => scopeOf(o, req));
      } catch (e) {
        if (e instanceof EmptyVariableError) return [];
        if (e instanceof UnresolvedError || e instanceof XPathUnsupportedError || e instanceof FilterUnsupportedError) {
          mark(req.widget, "dataSource", e.message);
          return [];
        }
        throw e;
      }
    },
    attribute(req: AttributeRequest): AttributeState {
      const unresolved = (reason: string): AttributeState => {
        mark(req.widget, "attribute", reason, req.attribute);
        return { displayValue: UNRESOLVED_TEXT };
      };
      const found = domain.attributeByQualifiedName(req.attribute);
      if (!found) return unresolved(`attribute ${req.attribute} is not in the domain model`);
      const { info, entity } = found;
      try {
        const { start, target } = attributeTarget(req);
        const base: AttributeState = {
          displayValue: "",
          ...(info.kind === "String" && info.length ? { maxLength: info.length } : {}),
          ...universeOf(info),
          ...(info.kind === "DateTime" ? { formatPlaceholder: dateFormatPlaceholder(dateConfigFromFormatting(req.formattingInfo), locale) } : {}),
        };
        // An EMPTY start variable is unavailable (the client's EmptyVariableAccessError); an association
        // path from an object that reaches nothing is an empty value (the client returns undefined).
        if (start === undefined) return { ...base, unavailable: true };
        if (!target) return base;
        if (!domain.isA(target.$entity, entity)) return unresolved(`${req.attribute} is read from a ${target.$entity}`);
        const value = store.value(target, info.name);
        const validation = target.$validation?.[info.name];
        return {
          ...base,
          value,
          displayValue: formatAttribute(info, value, req.formattingInfo, locale),
          ...(validation ? { validation } : {}),
        };
      } catch (e) {
        if (e instanceof EmptyVariableError) return { displayValue: "", unavailable: true };
        // A date pattern token the mirror does not implement (an input's custom date format) is a
        // marker, never an uncaught throw during render.
        if (e instanceof UnresolvedError || e instanceof UnsupportedFormatError) return unresolved(e.message);
        throw e;
      }
    },
    canExecute: (req) => actionExecutable(actionFor(gates, req.widget.widgetId, req.property), role),

    setAttribute(req: AttributeRequest, input: AttributeInput): WriteResult {
      const refuse = (reason: string): WriteResult => {
        mark(req.widget, "attribute", `cannot write: ${reason}`, req.attribute, "error");
        return { ok: false, message: reason };
      };
      try {
        const { target } = attributeTarget(req);
        // No object (an empty data view): nothing to write — the input shows no value and is not editable.
        if (!target) return { ok: false, message: "there is no object to write" };
        if (domain.association(req.attribute)) {
          if (!("value" in input)) return refuse(`${req.attribute} is an association: write object ids, not text`);
          objects.set(target.$id, req.attribute, input.value as MemberValue);
          return { ok: true };
        }
        const found = domain.attributeByQualifiedName(req.attribute);
        if (!found) return refuse(`attribute ${req.attribute} is not in the domain model`);
        if (!domain.isA(target.$entity, found.entity)) return refuse(`${req.attribute} is written to a ${target.$entity}`);
        let value: unknown;
        if ("text" in input) {
          const parsed = parseText(found.info, input.text, req.formattingInfo);
          if (!parsed.ok) {
            if (input.validate !== false) objects.setValidation(target.$id, found.info.name, parsed.message);
            return parsed;
          }
          value = parsed.value;
        } else {
          // A Boolean radio button's option value is "true" / "false" (its universe).
          value = found.info.kind === "Boolean" && (input.value === "true" || input.value === "false") ? input.value === "true" : input.value;
        }
        objects.set(target.$id, found.info.name, value as MemberValue);
        return { ok: true };
      } catch (e) {
        if (e instanceof EmptyVariableError) return { ok: false, message: "there is no object to write" };
        if (e instanceof Error) return refuse(e.message);
        throw e;
      }
    },

    execute(req: ActionRequest): void {
      const markAction = (reason: string, source?: string, status: "unresolved" | "error" = "unresolved") =>
        mark(req.widget, "action", reason, source ?? (req.property !== undefined ? `${req.widget.name}.${req.property}` : undefined), status);
      if (req.action === undefined || req.action === true) {
        markAction("the action's model JSON is not carried, so it cannot run");
        return;
      }
      const gate = actionFor(gates, req.widget.widgetId, req.property);
      if (!actionExecutable(gate, role)) return; // disabled for this role: nothing runs, as in the client
      if (role === GUEST_ROLE && gate && !gate.allowedRoles.includes(role)) {
        markAction("the guest may not run this action: the client shows its login dialog instead");
        return;
      }
      const action = req.action;
      const type = String(action.$Type ?? "");
      const effects = world.effectsFor(req.widget.name);
      const closeIfAsked = () => {
        if (action.closePage === true) effects.closePage();
      };
      try {
        switch (type) {
          case "Pages$NoClientAction":
            return;
          case "Pages$SaveChangesClientAction":
            objects.commit();
            closeIfAsked();
            return;
          case "Pages$CancelChangesClientAction":
            objects.rollback();
            closeIfAsked();
            return;
          case "Pages$ClosePageClientAction":
            effects.closePage();
            return;
          case "Pages$SignOutClientAction": {
            // The client ends the session and the runtime sends the browser to the navigation
            // profile's home page — usually the app's login page. The mirror has no session to
            // end, so it drops who is signed in (src/data/signin.ts) and goes to that same page.
            signOut();
            const home = targetFor(undefined);
            if (home && "page" in home) effects.showPage(home.page);
            else markAction("sign out: the navigation profile names no home page to return to");
            return;
          }
          case "Pages$DeleteClientAction": {
            const o = scopeObject(req.scope);
            if (!o) return markAction("delete: there is no object in scope");
            objects.delete(o.$id);
            closeIfAsked();
            return;
          }
          // `Forms$…` are the NAVIGATION document's actions, which a menu item carries
          // (src/layouts/navigation.ts). They are the same two things a button does — open a page,
          // run a microflow — under the navigation model's own type names, and its page action
          // names the page `form`, not `page`.
          case "Pages$PageClientAction":
          case "Forms$FormAction": {
            const settings = action.pageSettings as { page?: string; form?: string; parameterMappings?: unknown[] } | undefined;
            const page = String(settings?.page ?? settings?.form ?? "(no page)");
            effects.showPage(page, pageArguments(settings?.parameterMappings, req.scope));
            // The effect is recorded either way. It is only a MARKER where nothing acts on it — a
            // test, `seed`, a bare render. Where a navigator is installed (the page document) the
            // click really does open the page, and calling that unresolved would be a lie.
            if (!currentNavigator()) markAction(`opens page ${page} — recorded as a client effect; nothing in this document navigates`, page);
            return;
          }
          case "Pages$CreateObjectClientAction": {
            const entity = (action.entityRef as { entity?: string } | undefined)?.entity;
            if (!entity) return markAction("create object: no entity");
            const created = objects.create(entity);
            const page = String((action.pageSettings as { page?: string } | undefined)?.page ?? "(no page)");
            effects.showPage(page, { [entity]: created });
            if (!currentNavigator())
              markAction(`creates ${created.$id} (uncommitted) and opens page ${page} — recorded as a client effect; nothing in this document navigates`, page);
            return;
          }
          case "Pages$MicroflowClientAction":
          case "Pages$CallNanoflowClientAction":
          case "Forms$MicroflowAction": {
            const flow = flowOf(action);
            if (!flow) return markAction(`${type} names no flow`);
            callFlow(flow, { page: options.page, widget: req.widget, ...(req.property !== undefined ? { property: req.property } : {}), scope: req.scope, kind: flow.kind });
            return;
          }
          default:
            return markAction(`the action ${type || "(no type)"} is not reproduced by the mirror`);
        }
      } catch (e) {
        if (e instanceof FlowStubError) return markAction(e.message, e.flow);
        if (e instanceof UnresolvedError || e instanceof EmptyVariableError || e instanceof XPathUnsupportedError) return markAction(e.message);
        if (e instanceof Error) return markAction(`failed: ${e.message}`, undefined, "error");
        throw e;
      }
    },
  };

  return { session, evaluator, resolver, registry, store, world, flows, version: options.version ?? objects.version(), user, now, hostFor: host };
}

/** One piece of a caption template: its compiled tree, or why it has none; what a marker for it names. */
interface TemplatePart {
  tree?: ExprNode;
  failure?: string;
  kind: UnresolvedKind;
  source: string;
}

/** `((a + b) + c) …` — how the compiler joins a template's pieces (src/expr/template.ts). */
function joinWithPlus(trees: readonly ExprNode[]): ExprNode {
  return trees.slice(1).reduce<ExprNode>((acc, x) => ({ type: "function", name: "+", parameters: [acc, x] }), trees[0]!);
}

/** A caption's text from an evaluated value (empty → ""). */
function captionText(value: Value): string {
  return value === undefined ? "" : typeof value === "string" ? value : String(value);
}

/** A mirror caption parameter (src/components/caption.ts) → the model's Pages$ClientTemplateParameter shape template.ts reads. */
function rawTemplateParameter(p: Extract<TemplateParameter, { attribute: string }>): RawTemplateParameter {
  return {
    attributeRef: { attribute: p.attribute, ...(p.entityRef !== undefined ? { entityRef: p.entityRef as NonNullable<RawTemplateParameter["attributeRef"]>["entityRef"] } : {}) },
    ...(p.sourceVariable !== undefined ? { sourceVariable: p.sourceVariable as RawTemplateParameter["sourceVariable"] } : {}),
    ...(p.formattingInfo !== undefined ? { formattingInfo: p.formattingInfo } : {}),
  };
}

/** An override's entry when it has the key (a `null` override means "no object"), else the dataset's. */
function pick(override: Readonly<Record<string, Binding>> | undefined, base: Readonly<Record<string, Binding>> | undefined, key: string): Binding | undefined {
  if (override && Object.prototype.hasOwnProperty.call(override, key)) return override[key];
  return base?.[key];
}

function universeOf(info: AttributeInfo): Pick<AttributeState, "universe"> {
  if (info.kind === "Enumeration") {
    const values = ENUMERATIONS[info.enumeration ?? ""];
    return values ? { universe: values.map((v) => ({ value: v.value, caption: v.caption })) } : {};
  }
  if (info.kind === "Boolean") {
    return { universe: [{ value: "true", caption: systemText("mxui.common.true") }, { value: "false", caption: systemText("mxui.common.false") }] };
  }
  return {};
}

function compareValues(a: Value, b: Value): number {
  if (a === undefined && b === undefined) return 0;
  if (a === undefined) return -1;
  if (b === undefined) return 1;
  if (a instanceof Big && b instanceof Big) return a.cmp(b);
  if (a instanceof Date && b instanceof Date) return a.getTime() - b.getTime();
  const x = String(a);
  const y = String(b);
  return x < y ? -1 : x > y ? 1 : 0;
}
