/**
 * The adapter — model properties (the mirror component's props) → exactly the props the page
 * compiler and the Mendix client hand the REAL pluggable widget. One generic converter, driven by
 * each widget's own property definitions (./definitions.ts, read from its widget XML), so every
 * composite is: this adapter + the real `.mjs`.
 *
 * PROPS IN (the mirror component's): the keys of the model's `object`, with the `ct:` prefix of a
 * text template dropped (`ct:header` → `header`, as S3's Tooltip does), valued as the translator
 * seeds them:
 *   textTemplate  a Caption (plain text, or a template with parameters)       → ./caption.ts
 *   expression    the Mendix expression SOURCE string
 *   attribute     the qualified attribute name (the model's `attributeRef.attribute`)
 *   association   the model's entity path JSON (`DomainModels$IndirectEntityRef`)
 *   datasource    the model's data-source JSON; action: the model's action JSON
 *   widgets       JSX (the model's widgets); selection: "None" | "Single" | "Multi"
 *   object list   an array of objects keyed the same way (a Datagrid's `columns`)
 *   enumeration / boolean / integer / decimal / string  the model value
 *
 * PROPS OUT — what the compiled page's property wrappers turn into at runtime (verified against
 * deployment/web/pages/*.js; each rule is exercised by a golden in test/S8/):
 *   datasource            ListValue over DataResolver.list, paged by the widget (./values.ts); the
 *                         filter a filter widget sets goes into the request (M5 P1: applied)
 *   attribute (bound)     ListAttributeValue over its data source; bound to a data source the model
 *                         does not set (a filter's `linkedDs`) → AttributeMetaData, no values
 *   attribute (unbound)   EditableValue of the object in scope; setValue / setTextValue write it (M5 P1)
 *   association           ReferenceValue / ReferenceSetValue: the object(s) the path leads to (a
 *                         `reference` request — never answered by the widget's data-source binding);
 *                         setValue writes the path's last association (M5 P1)
 *   expression (bound)    ListExpressionValue; unbound → DynamicValue
 *   textTemplate (bound)  ListExpressionValue; EMPTY → undefined (the compiler omits it)
 *   textTemplate          DynamicValue; EMPTY → ""
 *   widgets (bound)       ListWidgetValue: the template per item, with that item as its object;
 *                         unbound → the widgets as they are (they see the ENCLOSING object — S4)
 *   action                ActionValue (bound: ListActionValue); `canExecute` per widget, property and role;
 *                         execute() → DataResolver.execute (M5 P1)
 *   selection             "None" → undefined; else a selection value (state held here)
 *   object list           each object converted by its own definitions; `../x` names the parent's x
 * A property the MODEL does not have gets what the compiler gives it: a text template its XML
 * default text (a bound one: undefined), an expression / enumeration / boolean / integer its XML
 * default value; anything else undefined. An empty widgets list is undefined (the compiler omits it).
 * Plus the system props every pluggable widget gets: `name`, `class` (`mx-name-X {class}
 * {design classes} {dynamic classes}`), `style` when set, `tabIndex` when non-zero.
 *
 * A property type or value the adapter does not know THROWS — it never renders a widget with a
 * silently missing property.
 */
import { useContext, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import {
  evaluateBoolean,
  evaluateString,
  useDataResolver,
  useExpressionEvaluator,
  type DataResolver,
  type ExpressionEvaluator,
  type ModelJson,
  type ObjectScope,
  type WidgetRef,
} from "../../context.ts";
import { appDomain } from "../../data/domain.ts";
import type { MirrorObject } from "../../data/index.ts";
import { useCaptionResolver, type Caption } from "../caption.ts";
import { IdScopeContext, type ResolvedUniversal } from "../universal.ts";
import type { PropertyDefinition, WidgetDefinition } from "./definition-types.ts";
import { WIDGET_DEFINITIONS } from "./definitions.ts";
import {
  actionValue,
  associationMetaData,
  attributeMetaData,
  attributeNameOf,
  attributePathOf,
  dynamic,
  editableAttribute,
  initialView,
  ItemRegistry,
  listAction,
  listAttribute,
  listExpression,
  listValue,
  listWidget,
  referenceValue,
  selectionValue,
  type Item,
  type ListView,
} from "./values.ts";

/** A widget's definition, by pluggable widget id. */
export function definitionOf(widgetId: string): WidgetDefinition {
  const d = WIDGET_DEFINITIONS[widgetId];
  if (!d) throw new Error(`no definition for pluggable widget ${widgetId} (src/components/composites/definitions.ts)`);
  return d;
}

/** The mirror prop name of a model `object` key: `ct:header` → `header`. */
export function propName(modelKey: string): string {
  return modelKey.replace(/^c?t:/, "");
}

/** The model key a property is stored under (a text template's is `ct:{key}`). */
export function modelKey(p: PropertyDefinition): string {
  return p.type === "textTemplate" ? `ct:${p.key}` : p.type === "translatableString" ? `t:${p.key}` : p.key;
}

interface Env {
  widget: WidgetRef;
  scope: ObjectScope | null | undefined;
  resolver: DataResolver;
  evaluator: ExpressionEvaluator;
  caption: (c: Caption, scope: ObjectScope | null | undefined) => string;
  idScope: string;
  registry: ItemRegistry;
  selections: Readonly<Record<string, readonly Item[]>>;
  setSelection: (key: string, items: readonly Item[]) => void;
  /** Read-only state of the widget's attribute / association values (editability). */
  readOnly: boolean;
}

function has(props: Readonly<Record<string, unknown>>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(props, key) && props[key] !== undefined;
}

function isEmptyWidgets(v: unknown): boolean {
  return v === undefined || v === null || v === false || (Array.isArray(v) && v.length === 0);
}

/** What an expression evaluates to, by its return type. */
function evaluateExpression(env: Env, p: PropertyDefinition, source: string, scope: ObjectScope | null | undefined): unknown {
  const req = { source, widget: env.widget, scope };
  if (p.returnType === "Boolean") return evaluateBoolean(env.evaluator, { ...req, kind: "visible" });
  if (p.returnType === "String") return evaluateString(env.evaluator, { ...req, kind: /class$/i.test(p.key) ? "dynamicClass" : "caption" });
  throw new Error(`widget "${env.widget.name}": expression property ${p.key} returns ${p.returnType ?? "?"}, which the mirror cannot evaluate`);
}

/** The data source a bound property reads: `x` at this level, `../x` the parent's. */
function boundList(p: PropertyDefinition, lists: Readonly<Record<string, Record<string, unknown>>>, parent: Readonly<Record<string, Record<string, unknown>>> | undefined): { name: string; list: Record<string, unknown> | undefined } | undefined {
  if (p.dataSource === undefined) return undefined;
  if (p.dataSource.startsWith("../")) {
    const name = p.dataSource.slice(3);
    return { name, list: parent?.[name] };
  }
  return { name: p.dataSource, list: lists[p.dataSource] };
}

/** One property's runtime value. `undefined` = the compiled page does not pass it. */
function convert(
  env: Env,
  p: PropertyDefinition,
  props: Readonly<Record<string, unknown>>,
  lists: Readonly<Record<string, Record<string, unknown>>>,
  parentLists: Readonly<Record<string, Record<string, unknown>>> | undefined,
): unknown {
  const key = p.key; // the mirror prop: the model key with a text template's `ct:` dropped
  const set = has(props, key);
  const v = props[key];
  const bound = boundList(p, lists, parentLists);
  switch (p.type) {
    case "datasource":
      return set ? lists[key] : undefined;

    case "attribute": {
      if (!set) return undefined;
      // Direct: the qualified name. Indirect (M5 §3i): the name plus the association steps the
      // resolver follows from the object in scope — `{ attribute, entityRef }`.
      const ref = typeof v === "string" ? { attribute: v, entityRef: undefined } : (v as { attribute?: unknown; entityRef?: ModelJson });
      if (typeof ref.attribute !== "string") throw new Error(`widget "${env.widget.name}": attribute property ${key} must be a qualified attribute name, or { attribute, entityRef }`);
      const args = { attribute: ref.attribute, entityRef: ref.entityRef, resolver: env.resolver, widget: env.widget, dataSourceKey: `${env.widget.widgetId}/${bound?.name ?? key}` };
      if (bound) return bound.list ? listAttribute(args, env.registry) : attributeMetaData(args);
      return editableAttribute(args, env.scope, env.readOnly);
    }

    case "association": {
      if (!set) return undefined;
      const path = v as ModelJson;
      // `isMetaData` (the Drop-down filter's refEntity): the page compiler passes the registered id, not a value.
      if (p.isMetaData) {
        return associationMetaData({
          path,
          widget: env.widget,
          dataSourceKey: `${env.widget.widgetId}/${bound?.name ?? key}`,
          ...(p.selectableObjects ? { selectableObjectsKey: `${env.widget.widgetId}/${p.selectableObjects}` } : {}),
        });
      }
      const steps = (path.steps as Array<{ association: string }> | undefined) ?? [];
      const last = steps[steps.length - 1];
      const info = last ? appDomain().association(last.association) : undefined;
      if (!info) throw new Error(`widget "${env.widget.name}": association ${last?.association ?? "(none)"} is not in the domain model`);
      // The object(s) the association points at — NOT a data source (`reference`), so a binding that
      // pins the widget's options (its data source) can never answer it.
      const ds = { $Type: "Pages$AssociationSource", entityRef: path, forceFullObjects: false };
      const req = { dataSource: ds, widget: env.widget, scope: env.scope, property: key, reference: true };
      const targets =
        info.type === "Reference"
          ? [env.resolver.object(req)].filter((s): s is ObjectScope => s !== null)
          : [...env.resolver.list(req)];
      // setValue writes the path's LAST association on the object its earlier steps reach.
      const before = steps.slice(0, -1);
      const write = (ids: string | readonly string[] | null) => {
        env.resolver.setAttribute(
          { attribute: last!.association, formattingInfo: undefined, widget: env.widget, scope: env.scope, raw: before.length ? { entityRef: { ...path, steps: before } } : undefined },
          { value: ids },
        );
      };
      // The association's validation message (a microflow's *Show validation message* on it): read off
      // the object in scope when the path is that object's own association. The real widget renders it
      // as the client does — the alert under the control, and aria-invalid.
      const owner = before.length === 0 ? env.scope?.object : undefined;
      const validation = owner && typeof owner === "object" && "$validation" in owner ? (owner as MirrorObject).$validation?.[last!.association] : undefined;
      return referenceValue(info.type, targets.map((s, i) => env.registry.add(s, i)), env.readOnly, write, validation);
    }

    case "expression": {
      const source = set ? v : p.optional ? undefined : p.defaultValue;
      if (source === undefined) return undefined;
      if (typeof source !== "string") throw new Error(`widget "${env.widget.name}": expression property ${key} must be an expression string`);
      if (bound) {
        if (!bound.list) return undefined;
        return listExpression((scope) => evaluateExpression(env, p, source, scope), env.registry);
      }
      return dynamic(evaluateExpression(env, p, source, env.scope));
    }

    case "textTemplate": {
      if (bound) {
        if (!set || v === "" || !bound.list) return undefined;
        return listExpression((scope) => env.caption(v as Caption, scope), env.registry);
      }
      const caption = set ? (v as Caption) : p.defaultText;
      return caption === undefined ? undefined : dynamic(env.caption(caption, env.scope));
    }

    case "widgets": {
      if (!set || isEmptyWidgets(v)) return undefined;
      if (bound) return bound.list ? listWidget(v as ReactNode, env.registry, env.idScope) : undefined;
      return v;
    }

    case "action": {
      if (!set) return undefined;
      const action = v as ModelJson;
      const request = (scope: ObjectScope | null | undefined) => ({ action, widget: env.widget, scope, property: key });
      if (bound) {
        if (!bound.list) return undefined;
        return listAction((scope) => env.resolver.canExecute(request(scope)), action, env.registry, env.resolver, request);
      }
      return actionValue(env.resolver.canExecute(request(env.scope)), action, env.resolver, request(env.scope));
    }

    case "selection": {
      const type = set ? String(v) : "None";
      if (type === "None" || (bound && !bound.list)) return undefined;
      if (type !== "Single" && type !== "Multi") throw new Error(`widget "${env.widget.name}": selection ${key} is "${type}"`);
      return selectionValue(type, env.selections[key] ?? [], (items) => env.setSelection(key, items));
    }

    case "object": {
      if (!p.isList) throw new Error(`widget "${env.widget.name}": object property ${key} is not a list`);
      const list = set ? v : [];
      if (!Array.isArray(list)) throw new Error(`widget "${env.widget.name}": ${key} must be an array of objects`);
      return list.map((o) => convertAll(env, p.properties ?? [], o as Record<string, unknown>, {}, lists));
    }

    case "enumeration":
    case "string":
      return set ? v : p.defaultValue;
    case "boolean":
      return set ? v : p.defaultValue === undefined ? undefined : p.defaultValue === "true";
    case "integer":
    case "decimal":
      return set ? v : p.defaultValue === undefined ? undefined : Number(p.defaultValue);

    default:
      if (set) throw new Error(`widget "${env.widget.name}": property ${key} has type ${p.type}, which the mirror does not reproduce`);
      return undefined;
  }
}

function convertAll(
  env: Env,
  defs: readonly PropertyDefinition[],
  props: Readonly<Record<string, unknown>>,
  lists: Readonly<Record<string, Record<string, unknown>>>,
  parentLists: Readonly<Record<string, Record<string, unknown>>> | undefined,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const known = new Set(defs.map((p) => p.key));
  for (const k of Object.keys(props)) {
    if (!known.has(k) && props[k] !== undefined) throw new Error(`widget "${env.widget.name}": "${k}" is not a property of this widget`);
  }
  // An action another property runs on change is folded into that property by the compiler (the
  // XML's onChange="…": Shop.Order_NewEdit.cbCustomer's onChangeDatabaseEvent rides on its
  // optionsSourceDatabaseItemSelection) and is not passed on its own.
  const folded = new Set(defs.map((p) => p.onChange).filter((x): x is string => x !== undefined));
  for (const p of defs) {
    if (folded.has(p.key)) continue;
    const value = convert(env, p, props, lists, parentLists);
    if (value !== undefined) out[p.key] = value;
  }
  return out;
}

export interface PluggableOptions {
  /** Read-only state for attribute / association values (Combobox editability). Default false. */
  readOnly?: boolean;
}

/**
 * The real widget's props for one mirror composite. `props` are the component's model props (the
 * universal ones — name, class, style, … — are ignored here and come from `u`). Call it
 * unconditionally (it holds React state); when `u.visible` is false it returns null.
 */
export function usePluggableProps(
  widgetId: string,
  componentProps: object,
  u: ResolvedUniversal,
  modelProps: readonly string[],
  options: PluggableOptions = {},
): Record<string, unknown> | null {
  const def = definitionOf(widgetId);
  const props = componentProps as Readonly<Record<string, unknown>>;
  const resolver = useDataResolver();
  const evaluator = useExpressionEvaluator();
  const resolveCaption = useCaptionResolver();
  const idScope = useContext(IdScopeContext);
  const [views, setViews] = useState<Readonly<Record<string, ListView>>>({});
  const [selections, setSelections] = useState<Readonly<Record<string, readonly Item[]>>>({});
  // One registry per widget instance: the same ObjectItem for the same id across renders.
  const registry = useMemo(() => new ItemRegistry(), []);

  const model: Record<string, unknown> = {};
  for (const k of modelProps) if (props[k] !== undefined) model[k] = props[k];

  const dataSources = def.properties.filter((p) => p.type === "datasource" && has(model, p.key));
  const sourceKey = JSON.stringify(dataSources.map((p) => model[p.key]));
  // A filter widget's condition (setFilter) is part of the request: the resolver applies it (M5 P1).
  const filters = dataSources.map((p) => views[p.key]?.filter);
  const filterKey = JSON.stringify(filters);
  const scopeObject = u.scope ? u.scope.object : u.scope;
  const scopes = useMemo(() => {
    const out: Record<string, readonly ObjectScope[]> = {};
    if (!u.visible) return out;
    dataSources.forEach((p, i) => {
      const filter = filters[i];
      out[p.key] = resolver.list({ dataSource: model[p.key] as ModelJson, widget: u.widget, scope: u.scope, property: p.key, ...(filter !== undefined ? { filter } : {}) });
    });
    return out;
    // `sourceKey` / `filterKey` stand for the data-source props and the filters; the scope's object
    // identifies the scope; a new resolver is a new version of the data (M5 P1).
  }, [resolver, sourceKey, filterKey, scopeObject, u.visible, u.widget.widgetId]);

  if (!u.visible) return null;

  const pageSize = typeof model.pageSize === "number" ? model.pageSize : undefined;
  const env: Env = {
    widget: u.widget,
    scope: u.scope,
    resolver,
    evaluator,
    caption: (c, scope) => resolveCaption(c, u.widget, scope) ?? "",
    idScope,
    registry,
    selections,
    setSelection: (key, items) => queueMicrotask(() => setSelections((s) => ({ ...s, [key]: items }))),
    readOnly: options.readOnly === true,
  };
  const lists: Record<string, Record<string, unknown>> = {};
  for (const p of dataSources) {
    const view = views[p.key] ?? initialView(pageSize);
    lists[p.key] = listValue({
      scopes: scopes[p.key] ?? [],
      view,
      // Deferred: a widget may call setLimit / setOffset while it renders (a read-only Combobox with
      // lazy loading does) — the client's list is a MobX store, this is React state of the mirror
      // component, which React must not update during a child's render.
      setView: (next) =>
        queueMicrotask(() =>
          setViews((vs) => {
            const cur = vs[p.key] ?? initialView(pageSize);
            const n = next(cur);
            return n === cur ? vs : { ...vs, [p.key]: n };
          }),
        ),
      registry,
      sortValue: (item, attributeId) =>
        resolver.attribute({
          attribute: attributeNameOf(attributeId),
          formattingInfo: undefined,
          widget: u.widget,
          scope: registry.scopeOf(item),
          // A column read over association steps sorts by the value at the end of the path.
          raw: attributePathOf(attributeId) === undefined ? undefined : ({ entityRef: attributePathOf(attributeId) } as ModelJson),
        }).value,
    });
  }
  const out = convertAll(env, def.properties, model, lists, undefined);
  const system: Record<string, unknown> = { name: u.widget.name, class: u.className };
  if (u.style !== undefined) system.style = u.style as CSSProperties;
  if (typeof props.tabIndex === "number" && props.tabIndex !== 0) system.tabIndex = props.tabIndex;
  return { ...system, ...out };
}

/** The model prop names of a widget (its `object` keys, `ct:` dropped) — what a composite passes to usePluggableProps. */
export function modelPropNames(widgetId: string): string[] {
  return definitionOf(widgetId).properties.map((p) => p.key);
}
