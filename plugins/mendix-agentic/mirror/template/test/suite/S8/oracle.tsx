/**
 * The ORACLE side of the suite's S8 goldens: a compiled element's props (deployment/web/pages/<page>.js) →
 * the runtime values the Mendix client's property wrappers give the REAL widget, over stub data.
 * Suite helper (SPB-172): ported from Titan Time's and WebCoQuote's test/S8/oracle.tsx (WebCoQuote's,
 * the later of the two: association paths, AssociationMetaDataProperty), with the client's formatter
 * found by name in whichever Mendix version the app uses (../S4/client-chunks.ts).
 *
 * Independence from the adapter (src/components/composites/): nothing here reads the model JSON,
 * the widget definitions or the DataResolver. Lists are the object ids the test names per compiled
 * `dataSourceId`; attribute values come from the store directly; expressions are the compiler's
 * trees, evaluated by S4's tree evaluator. An attribute's formatter and display text are the
 * CLIENT'S OWN: `createFormatterByType(attributeType, …, {})`, as ListAttributeProperty /
 * AttributeMetaDataProperty build them — never the mirror's formatAttribute, which is code under test
 * (Gate 3 R2: both sides sharing it hid "520.00"). An action's `canExecute` is the client's rule over
 * the COMPILED action's `allowedRoles` and the viewing role (clientCanExecute below).
 *
 * Needs the app's build: import it only behind ../S4/build.ts's check.
 */
import CheckoutDatagrid from "@checkout/deployment/web/widgets/com/mendix/widget/web/datagrid/Datagrid.mjs";
import CheckoutDateFilter from "@checkout/deployment/web/widgets/com/mendix/widget/web/datagriddatefilter/DatagridDateFilter.mjs";
import CheckoutDropdownFilter from "@checkout/deployment/web/widgets/com/mendix/widget/web/datagriddropdownfilter/DatagridDropdownFilter.mjs";
import CheckoutNumberFilter from "@checkout/deployment/web/widgets/com/mendix/widget/web/datagridnumberfilter/DatagridNumberFilter.mjs";
import CheckoutTextFilter from "@checkout/deployment/web/widgets/com/mendix/widget/web/datagridtextfilter/DatagridTextFilter.mjs";
import { Gallery as CheckoutGallery } from "@checkout/deployment/web/widgets/com/mendix/widget/web/gallery/Gallery.mjs";
import CheckoutCombobox from "@checkout/deployment/web/widgets/com/mendix/widget/web/combobox/Combobox.mjs";
import { createElement, useState, type ComponentType, type ReactElement, type ReactNode } from "react";
import { ObjectContext, type ObjectScope } from "../../../src/context.ts";
import { IdScopeContext } from "../../../src/components/universal.ts";
import { loadConfig } from "../../../src/config.ts";
import type { MirrorRuntimeParts } from "../../../src/data/index.ts";
import type { MirrorObject } from "../../../src/data/store.ts";
import { ENUMERATIONS } from "../../../src/data/enumerations.ts";
import type { ExprNode } from "../../../src/expr/ast.ts";
import { evaluateOutcome } from "../../../src/expr/evaluate.ts";
import { readCompiledFile } from "../../../src/expr/compiled-files.ts";
import { isCall, widgetNameOf, type CompiledElement, type CompiledPage } from "../../../src/expr/compiled.ts";
import * as S from "../../golden/stubs.ts";
import { n as ensureAssociationId, o as registerFilterAttribute, r as registerAssociationType, s as ensureAttributeId, t as registerAttributeType } from "mendix-internal/attribute-ids";
import { r as registerSortingAttribute } from "mendix-internal/sorting";
import "./client-env.ts";
import { clientExports } from "../S4/client-chunks.ts";
import { irNode } from "./support.tsx";
import type { JsxElement } from "../../../translator/ir.ts";

const { createFormatterByType } = (await clientExports(["createFormatterByType"])) as {
  createFormatterByType: (type: string, enumeration: () => string | undefined, config: Record<string, unknown>) => { format(v: unknown): string };
};

/** The real pluggable widgets, by the compiled page's JSX tag. */
export const REAL_WIDGETS: Readonly<Record<string, ComponentType<Record<string, unknown>>>> = {
  $Datagrid: CheckoutDatagrid,
  $DatagridTextFilter: CheckoutTextFilter,
  $DatagridNumberFilter: CheckoutNumberFilter,
  $DatagridDateFilter: CheckoutDateFilter,
  $DatagridDropdownFilter: CheckoutDropdownFilter,
  $Gallery: CheckoutGallery,
  $Combobox: CheckoutCombobox,
};

const compiledCache = new Map<string, CompiledPage>();

/** A compiled page of the checkout's last build. */
export function compiledPage(page: string): CompiledPage {
  let c = compiledCache.get(page);
  if (!c) {
    c = readCompiledFile(loadConfig().deploymentWeb, `pages/${page}.js`);
    compiledCache.set(page, c);
  }
  return c;
}

export function compiledElement(page: string, name: string): CompiledElement {
  const el = compiledPage(page).byId.get(`p.${page}.${name}`);
  if (!el) throw new Error(`the compiled ${page} has no widget ${name}`);
  return el;
}

const ENUMS = ENUMERATIONS as Readonly<Record<string, ReadonlyArray<{ value: string; caption: string }>>>;

export interface OracleEnv {
  page: string;
  /** A runtime built with the same options as the <MirrorRuntime> around the oracle (for its store and tree evaluator). */
  parts: MirrorRuntimeParts;
  /**
   * The object ids each compiled data source (`dataSourceId`) holds — what the test says the list is.
   * A function gets the id of the object in scope (a list inside a list item: one list per item).
   */
  lists: Readonly<Record<string, readonly string[] | ((scopeId: string | undefined) => readonly string[])>>;
  /** The seeded mirror elements by widget name: nested non-pluggable widgets and templates render as these. */
  mirror: ReadonlyMap<string, JsxElement>;
  /** The scope the widget sits in (a DataView's object, or undefined at page level). */
  scope: ObjectScope | undefined;
  /** Per compiled data source: the page size the widget shows (ListValue.limit). */
  pageSizes?: Readonly<Record<string, number>>;
  /** The ids of a compiled data source the test does not name (default: refuse). */
  otherLists?: readonly string[];
}

/** What a data source shows — the client reloads a list when a widget calls setLimit / setOffset. */
interface ListView {
  offset: number;
  limit: number | undefined;
}

interface Ctx {
  env: OracleEnv;
  /** The widget's list views (state of the <OracleWidget> that renders it). */
  views: Readonly<Record<string, ListView>>;
  setView: (ds: string, view: ListView) => void;
  /** The scope expressions of this element see. */
  scope: ObjectScope | undefined;
  /** The widget whose props these are (its items' scopes name it). */
  widget: string;
  idScope: string;
}

function obj(env: OracleEnv, id: string): MirrorObject {
  const o = env.parts.store.get(id);
  if (!o) throw new Error(`oracle: no sample object ${id}`);
  return o;
}

/** An item's scope, as a data container gives it: the object, its entity, the enclosing scope, the widget. */
function itemScope(ctx: Ctx, id: string): ObjectScope {
  const o = obj(ctx.env, id);
  return { object: o, entity: o.$entity, parent: ctx.scope, widget: ctx.widget } as ObjectScope;
}

function evaluate(ctx: Ctx, expression: { expr: unknown }, scope: ObjectScope | undefined): unknown {
  const out = evaluateOutcome(expression.expr as ExprNode, ctx.env.parts.hostFor(scope));
  if (out.status === "available") return out.value;
  if (out.status === "unavailable") return undefined;
  throw new Error(`oracle: compiled expression ${JSON.stringify(expression.expr).slice(0, 200)} → ${out.status}: ${out.reason}`);
}

/**
 * The client's `canExecute` for a compiled action (install mendix/ActionProperty.js), from the
 * action's own `config.allowedRoles` / `namedUser` and the viewing role:
 *   hasAnyAllowedRole = session.hasSomeRole(allowedRoles)   (DPmxM6Zo.js: no list → true)
 *   isAuthorized      = hasAnyAllowedRole && !(namedUser && session.isGuest())
 *   showsLoginDialog  = session.isGuest() && !hasAnyAllowedRole
 *   canExecute        = isAuthorized || showsLoginDialog   (the arguments are always available here)
 * The guest is the Anonymous role.
 */
function clientCanExecute(ctx: Ctx, arg: Record<string, unknown>): boolean {
  const config = ((arg.action as { config?: { allowedRoles?: string[]; namedUser?: boolean } } | undefined)?.config) ?? {};
  const role = ctx.env.parts.session.role;
  const hasAnyAllowedRole = config.allowedRoles === undefined ? true : role !== undefined && config.allowedRoles.includes(role);
  const guest = role === "Anonymous";
  const isAuthorized = hasAnyAllowedRole && !((config.namedUser ?? false) && guest);
  const showsLoginDialog = guest && !hasAnyAllowedRole;
  return isAuthorized || showsLoginDialog;
}

/** A list attribute over the sample store (type, universe and captions from the attribute's own type). */
function listAttribute(ctx: Ctx, arg: Record<string, unknown>, withValues: boolean): Record<string, unknown> {
  const entity = String(arg.entity);
  const name = String(arg.attribute);
  const found = ctx.env.parts.store.domain.attribute(entity, name);
  if (!found) throw new Error(`oracle: ${entity}.${name} is not in the domain model`);
  const enumValues = found.kind === "Enumeration" ? ENUMS[found.enumeration!] : undefined;
  const universe = found.kind === "Boolean" ? [true, false] : enumValues?.map((v) => v.value);
  // The client's formatter for the compiled attribute type — no compiled ListAttributeProperty
  // carries a `formatting`, so `config.formatting ?? {}` is always {}.
  const formatter = createFormatterByType(String(arg.attributeType), () => found.enumeration, (arg.formatting as Record<string, unknown> | undefined) ?? {});
  // The client's AttributeMetaDataProperty / ListAttributeProperty register the id like this.
  // A path (`System.UserRoles/System.UserRole`) is part of the id: the client registers `${path}/${attribute}`.
  const attributePath = arg.path ? `${String(arg.path)}/${name}` : name;
  const id = ensureAttributeId(attributePath, `oracle:${String(arg.dataSourceId)}`);
  registerAttributeType(id, String(arg.attributeType), found.kind === "DateTime" && found.localizeDate === false, arg.attributeType === "Enum" ? universe : undefined);
  registerSortingAttribute(id, arg.sortable !== false);
  registerFilterAttribute(id, arg.filterable !== false);
  const meta = {
    id,
    type: String(arg.attributeType),
    sortable: arg.sortable !== false,
    filterable: arg.filterable !== false,
    isList: false,
    formatter,
    universe,
  };
  if (!withValues) return meta;
  return {
    ...meta,
    get: (item: { id: string }) => {
      let o: MirrorObject | undefined = obj(ctx.env, item.id);
      // The client follows the path's associations (association/entity pairs) from the item; a set
      // yields its first object, and an association that reaches nothing leaves the value empty.
      const steps = String(arg.path ?? "").split("/").filter(Boolean);
      for (let i = 0; i < steps.length && o; i += 2) o = ctx.env.parts.store.follow(o, steps[i]!).objects[0];
      const value = o ? ctx.env.parts.store.value(o, name) : undefined;
      // ListAttributeProperty: displayValue = formatter.format(value).
      return S.editable(value as never, { readOnly: true, displayValue: formatter.format(value), formatter: formatter as never, universe: universe as never });
    },
  };
}

/**
 * A client-shaped list attribute (registered id, type, universe, formatter, `get`) for a host widget
 * a test builds itself — e.g. the one-column Datagrid a filter golden places its filter in.
 */
export function hostAttribute(parts: MirrorRuntimeParts, entity: string, attribute: string, attributeType: string, dataSourceId: string): Record<string, unknown> {
  const env: OracleEnv = { page: "", parts, lists: {}, mirror: new Map(), scope: undefined };
  return listAttribute({ env, scope: undefined, widget: "host", idScope: "", views: {}, setView: () => {} }, { entity, attribute, attributeType, dataSourceId, sortable: true, filterable: true }, true);
}

/** The ids of a compiled data source, for the object in scope. */
function idsOf(ctx: Ctx, ds: string): readonly string[] {
  const l = ctx.env.lists[ds] ?? ctx.env.otherLists;
  if (!l) throw new Error(`oracle: the test names no objects for data source ${ds}`);
  return typeof l === "function" ? l((ctx.scope?.object as MirrorObject | undefined)?.$id) : l;
}

/**
 * The client's list for a data source: the test's ids, paged by the view. Like the client (and
 * unlike S0's inert stub), `setLimit` / `setOffset` reload it — e.g. a read-only Combobox with lazy
 * loading sets its limit to 0, and the client then holds no options.
 */
function listValue(ctx: Ctx, arg: Record<string, unknown>): unknown {
  const ds = String(arg.dataSourceId);
  const ids = idsOf(ctx, ds);
  const size = ctx.env.pageSizes?.[ds];
  const view = ctx.views[ds] ?? { offset: 0, limit: size && size > 0 ? size : undefined };
  const items = ids.map((id) => ({ id }) as never);
  const end = view.limit === undefined ? items.length : view.offset + view.limit;
  const shown = items.slice(view.offset, end);
  const set = (patch: Partial<ListView>) => {
    const next = { ...view, ...patch };
    if (next.offset !== view.offset || next.limit !== view.limit) ctx.setView(ds, next);
  };
  return S.listValue(shown, {
    offset: view.offset,
    ...(view.limit !== undefined ? { limit: view.limit } : {}),
    totalCount: ids.length,
    hasMoreItems: end < ids.length,
    setLimit: (limit: number | undefined) => set({ limit }),
    setOffset: (offset: number) => set({ offset }),
  });
}

/** The template's widgets for one item: the mirror's seeded elements, under the item's scope and id scope. */
function template(ctx: Ctx, arg: Record<string, unknown>): (item: { id: string }) => ReactNode {
  const els = ((arg.children as { $template?: unknown }).$template ?? []) as Array<{ $element: string }>;
  const ids = idsOf(ctx, String(arg.dataSourceId));
  return function itemTemplate(item) {
    const inner: Ctx = { ...ctx, scope: itemScope(ctx, item.id), idScope: `${ctx.idScope}_${ids.indexOf(item.id)}` };
    return createElement(
      IdScopeContext.Provider,
      { value: inner.idScope },
      createElement(ObjectContext.Provider, { value: inner.scope }, ...els.map((e) => element(inner, e.$element))),
    );
  };
}

/** One compiled prop value → its runtime value. */
function value(ctx: Ctx, v: unknown, key: string): unknown {
  if (Array.isArray(v)) {
    if (v.length > 0 && v.every((x) => x && typeof x === "object" && "$element" in (x as object))) {
      return v.map((x) => element(ctx, (x as { $element: string }).$element));
    }
    return v.map((x) => value(ctx, x, key));
  }
  if (isCall(v)) {
    const arg = v.arg as Record<string, unknown>;
    switch (v.$call) {
      case "ExpressionProperty":
        return S.dynamic(evaluate(ctx, arg.expression as { expr: unknown }, ctx.scope) ?? "");
      case "TextProperty":
        return S.text(String(arg.value));
      case "ListExpressionProperty":
        return S.listExpression((item) => (evaluate(ctx, arg.expression as { expr: unknown }, itemScope(ctx, item.id)) ?? "") as never);
      case "ListAttributeProperty":
        return listAttribute(ctx, arg, true);
      case "AttributeMetaDataProperty":
        return listAttribute(ctx, arg, false);
      case "AssociationMetaDataProperty": {
        // The client's AssociationMetaDataProperty (mendix/AssociationMetaDataProperty.js): the registered
        // association id and whether it can be filtered, from the same registry functions it calls.
        const path = `${String(arg.attribute)}/${String(arg.endpointEntity)}`;
        const full = arg.path ? `${String(arg.path)}/${path}` : path;
        const id = ensureAssociationId(full, arg.dataSourceId as string | undefined, arg.selectableObjectsId as string | undefined);
        const filterable = arg.filterable !== false;
        registerAssociationType(id, arg.type);
        registerFilterAttribute(id, filterable);
        return { id, filterable };
      }
      case "DatabaseObjectListProperty":
      case "AssociationObjectListProperty":
      case "MicroflowObjectListProperty":
        return listValue(ctx, arg);
      case "TemplatedWidgetProperty":
        return S.listWidget(template(ctx, arg));
      case "ActionProperty":
        return S.action({ canExecute: clientCanExecute(ctx, arg), disabledDuringExecution: (arg.action as { disabledDuringExecution?: boolean }).disabledDuringExecution === true });
      case "ListActionProperty":
        return S.listAction({ canExecute: clientCanExecute(ctx, arg), disabledDuringExecution: (arg.action as { disabledDuringExecution?: boolean }).disabledDuringExecution === true });
      case "SelectionProperty":
        return arg.selectionType === "Multi" ? S.multiSelection() : S.singleSelection();
      case "AssociationProperty": {
        const from = ctx.scope?.object as MirrorObject | undefined;
        const targets = from ? ctx.env.parts.store.follow(from, String(arg.attribute)).objects : [];
        const editable = arg.isEditable ? evaluate(ctx, arg.isEditable as { expr: unknown }, ctx.scope) === true : true;
        return {
          status: "available",
          type: arg.type,
          value: arg.type === "Reference" ? (targets[0] ? { id: targets[0].$id } : undefined) : targets.map((t) => ({ id: t.$id })),
          readOnly: !editable,
          validation: undefined,
          setValue() {},
          setValidator() {},
        };
      }
      case "DerivedUniqueIdProperty":
        return String(arg.widgetId) + ctx.idScope;
      case "ValidationProperty":
        return S.dynamic(false);
      case "DynamicClassProperty": {
        const a = arg as { staticClasses: string; dynamicClasses: { expr: unknown } };
        const dyn = evaluate(ctx, a.dynamicClasses, ctx.scope);
        return [a.staticClasses, dyn].filter((x) => typeof x === "string" && x !== "").join(" ");
      }
      default:
        throw new Error(`oracle: compiled property ${v.$call} (${key}) is not converted`);
    }
  }
  if (v !== null && typeof v === "object" && !("$element" in (v as object))) {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) if (x !== undefined) out[k] = value(ctx, x, k);
    return out;
  }
  return v;
}

/** The runtime props of a compiled pluggable widget. */
export function oracleProps(
  env: OracleEnv,
  el: CompiledElement,
  scope: ObjectScope | undefined = env.scope,
  idScope = "",
  views: Readonly<Record<string, ListView>> = {},
  setView: (ds: string, view: ListView) => void = () => {},
): Record<string, unknown> {
  const name = widgetNameOf(el.widgetId);
  const ctx: Ctx = { env, scope, widget: name, idScope, views, setView };
  const out: Record<string, unknown> = { name };
  for (const [k, v] of Object.entries(el.props)) {
    if (k === "key" || k === "$widgetId" || v === undefined) continue;
    out[k] = value(ctx, v, k);
  }
  return out;
}

/** A nested compiled element: the real widget when pluggable, else the mirror's seeded element of that name. */
function element(ctx: Ctx, widgetId: string): ReactElement {
  const el = compiledPage(ctx.env.page).byId.get(widgetId);
  if (!el) throw new Error(`oracle: no compiled element ${widgetId}`);
  if (REAL_WIDGETS[el.component]) return createElement(OracleWidget, { key: widgetId, env: ctx.env, el, scope: ctx.scope, idScope: ctx.idScope });
  const name = widgetNameOf(widgetId);
  const m = ctx.env.mirror.get(name);
  if (!m) throw new Error(`oracle: the seeded mirror tree has no widget ${name} (for ${widgetId})`);
  return createElement(ObjectScopeKeep, { key: widgetId }, irNode(m));
}

/**
 * The real pluggable widget of a compiled element, fed its oracle props, holding its data sources'
 * list views as state — what the client's data sources do for a widget.
 */
export function OracleWidget(props: { env: OracleEnv; el: CompiledElement; scope?: ObjectScope; idScope?: string }): ReactNode {
  const [views, setViews] = useState<Readonly<Record<string, ListView>>>({});
  const Real = REAL_WIDGETS[props.el.component];
  if (!Real) throw new Error(`oracle: ${props.el.component} is not a pluggable widget`);
  const real = oracleProps(props.env, props.el, props.scope ?? props.env.scope, props.idScope ?? "", views, (ds, view) => queueMicrotask(() => setViews((v) => ({ ...v, [ds]: view }))));
  return createElement(Real, real);
}

/** A keyed wrapper that adds no DOM (so an array of elements needs no key on the inner element). */
function ObjectScopeKeep({ children }: { children?: ReactNode }): ReactNode {
  return children;
}
