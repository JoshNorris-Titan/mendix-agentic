/**
 * The runtime values a pluggable widget reads — `ListValue`, `ListAttributeValue`,
 * `ListExpressionValue`, `ListWidgetValue`, `ListActionValue`, `DynamicValue`, `EditableValue`,
 * `ReferenceValue`, selection values — built from the mirror's data (S4's DataResolver) instead of
 * the Mendix client's object cache. Shapes follow the official `mendix` 11.12.2 typings and S0's
 * stub toolkit (test/golden/stubs.ts); ./adapter.ts decides which property gets which value.
 *
 * WHAT A VALUE HOLDS
 * - An item (`ObjectItem`) is `{ id }`. The id is the sample object's `$id` (S4's store objects),
 *   else its 1-based position in the list. One `ItemRegistry` per widget instance hands out ONE
 *   ObjectItem per id, so a widget that compares items by identity (a Combobox's selected value
 *   against its options) sees the same object, and remembers each item's ObjectScope and index.
 * - An item's scope is the ObjectScope DataResolver.list returned for it: attribute, expression
 *   and template values read the item through it — the same scope a ListView item gives its
 *   template (src/components/ListView.tsx).
 * - Attribute values come from DataResolver.attribute, so they are the sample data, formatted as
 *   the client formats them (S4) — asked WITHOUT a formattingInfo, because the compiled
 *   ListAttributeProperty / AttributeProperty of a custom widget carries none and the client then
 *   uses the type's default formatter (a Decimal 520 is "520", not "520.00"; see formatterFor).
 *   Attribute METADATA — the Mendix attribute type — comes from the domain model
 *   (src/data/domain.ts), which DataResolver does not expose.
 * - An attribute's `id` is registered in the CLIENT's attribute registry, as the client's property
 *   wrappers do (mendix/AttributeMetaDataProperty.js): a filter widget builds its condition with
 *   `mendix/filters/builders`, whose `attribute(id)` rejects an id the registry does not know.
 *   The id (`attr_…`) maps back to the qualified attribute name for sorting.
 *
 * THE LIST (`ListValue`) is live, like the client's: `setOffset` / `setLimit` / `setSortOrder`
 * page and sort the sample list (./adapter.ts keeps the view in React state), so paging buttons,
 * "Load more" and column sorting work in the browser. `totalCount` is always known.
 * `setFilter` (M5 P1) is APPLIED: the adapter passes the view's filter to DataResolver.list, which
 * evaluates it like the data source's own constraint (src/data/filter.ts). `reload` does nothing —
 * there is nothing to fetch: every change to the data re-renders the page from the session.
 *
 * THE SETTERS (M5 P1) write through the DataResolver into the D6 session: `EditableValue.setValue`
 * / `setTextValue` → DataResolver.setAttribute; `ReferenceValue.setValue` → setAttribute on the
 * association; `ActionValue.execute` → DataResolver.execute. A read-only value ignores a write, and
 * an action that cannot execute does not run — the client refuses both too.
 */
import Big from "big.js";
import { createElement, type ReactNode } from "react";
import {
  ObjectContext,
  type ActionRequest,
  type AttributeInput,
  type AttributeState,
  type DataResolver,
  type ModelJson,
  type ObjectScope,
  type WidgetRef,
} from "../../context.ts";
import { attributeNameOf, attributePathOf, knowsAttributeId, rememberAttributeId } from "../../data/attribute-ids.ts";
import { appDomain, type AttributeInfo } from "../../data/domain.ts";
import { formatAttribute } from "../../data/runtime.ts";
import type { Value } from "../../expr/evaluate.ts";
import {
  n as ensureAssociationId,
  o as registerFilterAttribute,
  r as registerAssociationType,
  s as ensureAttributeId,
  t as registerAttributeType,
} from "mendix-internal/attribute-ids";
import { r as registerSortingAttribute } from "mendix-internal/sorting";
import { IdScopeContext } from "../universal.ts";

// ---------------------------------------------------------------------------------- items

/** A Mendix ObjectItem: `{ id }` (the GUID-branded id is a plain string at runtime). */
export interface Item {
  readonly id: string;
}

/** The sample object's `$id` when the handle has one. */
function objectId(object: unknown): string | undefined {
  if (typeof object === "object" && object !== null && typeof (object as { $id?: unknown }).$id === "string") return (object as { $id: string }).$id;
  if (typeof object === "string") return object;
  return undefined;
}

/** One per widget instance: the ObjectItem, scope and list position of every item it has seen. */
export class ItemRegistry {
  private readonly items = new Map<string, Item>();
  private readonly scopes = new Map<string, ObjectScope>();
  private readonly indexes = new Map<string, number>();

  /** The item for a scope at a list position (the same object every time for the same id). */
  add(scope: ObjectScope, index: number): Item {
    const id = objectId(scope.object) ?? String(index + 1);
    let item = this.items.get(id);
    if (!item) {
      item = { id };
      this.items.set(id, item);
    }
    this.scopes.set(id, scope);
    if (!this.indexes.has(id)) this.indexes.set(id, index);
    return item;
  }

  scopeOf(item: Item): ObjectScope {
    const s = this.scopes.get(item.id);
    if (!s) throw new Error(`the widget was asked about item ${item.id}, which none of its lists holds`);
    return s;
  }

  indexOf(item: Item): number {
    return this.indexes.get(item.id) ?? 0;
  }
}

// ---------------------------------------------------------------------------- the list view

/** What a list shows: the widget changes it through the ListValue setters. */
export interface ListView {
  offset: number;
  limit: number;
  sortOrder: ReadonlyArray<readonly [string, "asc" | "desc"]>;
  filter: unknown;
}

export function initialView(pageSize: number | undefined): ListView {
  return { offset: 0, limit: pageSize && pageSize > 0 ? pageSize : Number.POSITIVE_INFINITY, sortOrder: [], filter: undefined };
}

/** A `ListValue` over the scopes the data source returned, showing `view`. */
export function listValue(args: {
  scopes: readonly ObjectScope[];
  view: ListView;
  setView: (next: (v: ListView) => ListView) => void;
  registry: ItemRegistry;
  /** An item's value for a sort attribute id (a qualified attribute name). */
  sortValue: (item: Item, attributeId: string) => unknown;
}): Record<string, unknown> {
  const { scopes, view, setView, registry } = args;
  let all = scopes.map((s, i) => registry.add(s, i));
  if (view.sortOrder.length > 0) {
    all = [...all].sort((a, b) => {
      for (const [id, dir] of view.sortOrder) {
        const c = compare(args.sortValue(a, id), args.sortValue(b, id));
        if (c !== 0) return dir === "desc" ? -c : c;
      }
      return 0;
    });
  }
  const end = view.offset + view.limit;
  const items = all.slice(view.offset, Number.isFinite(end) ? end : undefined);
  const update = (patch: Partial<ListView>) =>
    setView((v) => (Object.entries(patch).every(([k, x]) => sameValue(v[k as keyof ListView], x)) ? v : { ...v, ...patch }));
  return {
    status: "available",
    items,
    offset: view.offset,
    limit: view.limit,
    totalCount: all.length,
    hasMoreItems: end < all.length,
    sortOrder: view.sortOrder,
    filter: view.filter,
    setOffset: (offset: number) => update({ offset }),
    setLimit: (limit: number | undefined) => update({ limit: limit ?? Number.POSITIVE_INFINITY }),
    setSortOrder: (sortOrder: ListView["sortOrder"] | undefined) => update({ sortOrder: sortOrder ?? [] }),
    setFilter: (filter: unknown) => update({ filter }),
    requestTotalCount() {},
    reload() {},
  };
}

function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  return JSON.stringify(a) === JSON.stringify(b);
}

function compare(a: unknown, b: unknown): number {
  if (a === undefined && b === undefined) return 0;
  if (a === undefined) return -1;
  if (b === undefined) return 1;
  if (a instanceof Big && b instanceof Big) return a.cmp(b);
  if (a instanceof Date && b instanceof Date) return a.getTime() - b.getTime();
  const x = String(a);
  const y = String(b);
  return x < y ? -1 : x > y ? 1 : 0;
}

// ------------------------------------------------------------------------------ attributes

/** The Mendix attribute type names the client gives `ListAttributeValue.type`. */
const CLIENT_TYPES: Readonly<Record<string, string>> = {
  String: "String",
  HashString: "HashString",
  Boolean: "Boolean",
  Integer: "Integer",
  Long: "Long",
  AutoNumber: "AutoNumber",
  Decimal: "Decimal",
  DateTime: "DateTime",
  Enumeration: "Enum",
  Binary: "Binary",
};

/** The domain model's entry for an attribute. Throws for one the fixtures do not have. */
export function attributeInfo(qualifiedName: string): AttributeInfo {
  const found = appDomain().attributeByQualifiedName(qualifiedName);
  if (!found) throw new Error(`attribute ${qualifiedName} is not in the domain model (fixtures/domain)`);
  return found.info;
}

/** The raw value the client holds for an option in `universe` ("true" → true for a Boolean). */
function universeValue(info: AttributeInfo, v: string): unknown {
  return info.kind === "Boolean" ? v === "true" : v;
}

/**
 * The formatter the client gives a pluggable widget's attribute: `createFormatterByType(type, …,
 * config.formatting ?? {})` (install mendix/zCFmxUcY.js). No compiled page passes a `formatting` to a
 * custom widget's attribute, so it is always the type's DEFAULT formatter:
 *   Enum                   DefaultEnumFormatter                        the value's caption
 *   DateTime               DefaultDateTimeFormatter({ type: "date" })  type "datetime", config, placeholder
 *   Integer, Long, Decimal DefaultNumberFormatter({ groupDigits: false }) — no fixed precision; type "number", config
 *   anything else          formatValue(v, type) — String(v), a Boolean's system text; no type, no config
 * `format` is formatAttribute(info, v, undefined) (src/data/runtime.ts), the mirror's port of those —
 * the same text DataResolver.attribute gives as `displayValue` when asked without a formattingInfo.
 */
function formatterFor(info: AttributeInfo, meta: AttributeState): Record<string, unknown> {
  return {
    format(v: unknown): string {
      if (v === undefined || v === null) return "";
      return formatAttribute(info, v as Value, undefined);
    },
    parse(s: string) {
      return { valid: true, value: s === "" ? undefined : s };
    },
    ...(info.kind === "DateTime" ? { type: "datetime", config: { type: "date" }, getFormatPlaceholder: () => meta.formatPlaceholder } : {}),
    ...(["Decimal", "Integer", "Long"].includes(info.kind) ? { type: "number", config: { groupDigits: false } } : {}),
  };
}

export interface AttributeArgs {
  attribute: string;
  resolver: DataResolver;
  widget: WidgetRef;
  /** The data source it is bound to (a registry key only: one id per attribute and data source). */
  dataSourceKey: string;
  /**
   * `attributeRef.entityRef` — association steps from the object in scope to the attribute's
   * object (M5 §3i's indirect `AttributeRef`). The resolver follows them; the id registered for
   * the attribute is per path, so `OrderLine_Order/Order.Number` and a direct `Order.Number` on the
   * same grid are different columns.
   */
  entityRef?: ModelJson;
}

/** The qualified attribute name behind a registered attribute id (a ListValue sort order and a filter hold ids). */
export { attributeNameOf, attributePathOf };

/** The client-registry id of an attribute on a data source, registered as the client registers it. */
function registeredId(info: AttributeInfo, qualifiedName: string, dataSourceKey: string, universe: unknown[] | undefined, entityRef?: unknown): string {
  const id = ensureAttributeId(qualifiedName, dataSourceKey);
  if (!knowsAttributeId(id)) {
    const type = CLIENT_TYPES[info.kind] ?? info.kind;
    registerAttributeType(id, type, info.kind === "DateTime" && info.localizeDate === false, type === "Enum" ? universe : undefined);
    registerSortingAttribute(id, true);
    registerFilterAttribute(id, true);
    rememberAttributeId(id, qualifiedName, entityRef);
  }
  return id;
}

/** Metadata the resolver gives without an object: the universe, the placeholder (scope `null` = no object). */
function metaState(a: AttributeArgs): AttributeState {
  return a.resolver.attribute({ attribute: a.attribute, formattingInfo: undefined, widget: a.widget, scope: null, raw: attributeRaw(a) });
}

/** The `raw` a resolver request carries for an attribute read over association steps (none when direct). */
function attributeRaw(a: AttributeArgs): ModelJson | undefined {
  return a.entityRef === undefined ? undefined : ({ entityRef: a.entityRef } as ModelJson);
}

/** The association path, as a suffix of the registry key, so each path gets its own attribute id. */
function pathKey(a: AttributeArgs): string {
  const steps = (a.entityRef as { steps?: Array<{ association?: string }> } | undefined)?.steps;
  return steps?.length ? `/${steps.map((s) => s.association ?? "?").join("/")}` : "";
}

/**
 * `AssociationMetaData` — a filter's linked association (the Drop-down filter's `refEntity`): the
 * registered association id and whether it can be filtered; no values. The client registers the id
 * from `<association>/<endpoint entity>`, prefixed by the steps before it, per data source and per
 * selectable-objects source (mendix/AssociationMetaDataProperty.js; the same calls and the same export
 * letters on 11.12.2 and 11.15.0).
 */
export function associationMetaData(a: { path: ModelJson; widget: WidgetRef; dataSourceKey: string; selectableObjectsKey?: string }): Record<string, unknown> {
  const steps = (a.path.steps as Array<{ association: string; destinationEntity?: string }> | undefined) ?? [];
  const last = steps[steps.length - 1];
  const info = last ? appDomain().association(last.association) : undefined;
  if (!last || !info) throw new Error(`widget "${a.widget.name}": association ${last?.association ?? "(none)"} is not in the domain model`);
  const before = steps.slice(0, -1).map((s) => s.association);
  const full = [...before, last.association, last.destinationEntity ?? info.to].join("/");
  const id = ensureAssociationId(full, a.dataSourceKey, a.selectableObjectsKey);
  registerAssociationType(id, info.type);
  registerFilterAttribute(id, true);
  return { id, filterable: true };
}

/** `AttributeMetaData` — a filter's linked attribute: type, universe, formatter; no values. */
export function attributeMetaData(a: AttributeArgs): Record<string, unknown> {
  const info = attributeInfo(a.attribute);
  const meta = metaState(a);
  const universe = meta.universe?.map((u) => universeValue(info, u.value));
  return {
    id: registeredId(info, a.attribute, `${a.dataSourceKey}${pathKey(a)}`, universe, a.entityRef),
    type: CLIENT_TYPES[info.kind] ?? info.kind,
    sortable: true,
    filterable: true,
    isList: false,
    formatter: formatterFor(info, meta),
    universe,
  };
}

/**
 * An `EditableValue` from an attribute state. `write`: where `setValue` (a typed value) and
 * `setTextValue` (text, parsed by the resolver) go; none, or `readOnly`, and a write is ignored.
 */
export function editableFrom(
  state: AttributeState,
  formatter: Record<string, unknown>,
  universe: unknown[] | undefined,
  readOnly: boolean,
  write?: (input: AttributeInput) => void,
): Record<string, unknown> {
  const accept = (input: AttributeInput) => {
    if (!readOnly && write) write(input);
  };
  return {
    status: "available",
    readOnly,
    value: state.value,
    displayValue: state.displayValue,
    validation: state.validation,
    formatter,
    universe,
    isList: false,
    setValidator() {},
    setValue: (value: unknown) => accept({ value }),
    setTextValue: (text: string) => accept({ text }),
    setFormatter() {},
  };
}

/** `ListAttributeValue` — `get(item)` reads the attribute of that item through the resolver (read-only, as the client's is). */
export function listAttribute(a: AttributeArgs, registry: ItemRegistry): Record<string, unknown> {
  const md = attributeMetaData(a);
  return {
    ...md,
    get: (item: Item) => {
      const state = a.resolver.attribute({ attribute: a.attribute, formattingInfo: undefined, widget: a.widget, scope: registry.scopeOf(item), raw: attributeRaw(a) });
      return editableFrom(state, md.formatter as Record<string, unknown>, md.universe as unknown[] | undefined, true);
    },
  };
}

/** `EditableValue` for an attribute of the object in scope (a property without a data source); it writes that object. */
export function editableAttribute(a: AttributeArgs, scope: ObjectScope | null | undefined, readOnly: boolean): Record<string, unknown> {
  const info = attributeInfo(a.attribute);
  const request = { attribute: a.attribute, formattingInfo: undefined, widget: a.widget, scope, raw: attributeRaw(a) };
  const state = a.resolver.attribute(request);
  return editableFrom(state, formatterFor(info, state), state.universe?.map((u) => universeValue(info, u.value)), readOnly || state.readOnly === true, (input) => {
    a.resolver.setAttribute(request, input);
  });
}

// ------------------------------------------------------------------------ dynamic & list values

/** `DynamicValue` — `{ status: "available", value }`. */
export function dynamic<T>(value: T): Record<string, unknown> {
  return { status: "available", value };
}

/** `ListExpressionValue` (also a text template bound to a data source) — `get(item)` → DynamicValue. */
export function listExpression(evaluate: (scope: ObjectScope) => unknown, registry: ItemRegistry): Record<string, unknown> {
  return { get: (item: Item) => dynamic(evaluate(registry.scopeOf(item))) };
}

/**
 * `ListWidgetValue` — `get(item)` renders the template (the model's widgets) for that item: its
 * object scope, and the element-id scope `{outer}_{index}` a ListView item gives (universal.ts).
 */
export function listWidget(template: ReactNode, registry: ItemRegistry, idScope: string): Record<string, unknown> {
  return {
    get: (item: Item) =>
      createElement(
        IdScopeContext.Provider,
        { value: `${idScope}_${registry.indexOf(item)}` },
        createElement(ObjectContext.Provider, { value: registry.scopeOf(item) }, template),
      ),
  };
}

/**
 * `ActionValue` for a model action: `canExecute` from the resolver; `execute()` runs it through
 * DataResolver.execute (`request`) when it can execute. Actions run synchronously, so `isExecuting`
 * is never observed true.
 */
export function actionValue(canExecute: boolean, action: ModelJson, resolver?: DataResolver, request?: ActionRequest): Record<string, unknown> {
  return {
    canExecute,
    isExecuting: false,
    isAuthorized: true,
    disabledDuringExecution: action.disabledDuringExecution === true,
    execute() {
      if (canExecute && resolver && request) resolver.execute(request);
    },
  };
}

/** `ListActionValue` — `get(item)` → the ActionValue for that item (run with the item as its object). */
export function listAction(
  canExecute: (scope: ObjectScope) => boolean,
  action: ModelJson,
  registry: ItemRegistry,
  resolver?: DataResolver,
  request?: (scope: ObjectScope) => ActionRequest,
): Record<string, unknown> {
  return {
    get: (item: Item) => {
      const scope = registry.scopeOf(item);
      return actionValue(canExecute(scope), action, resolver, request?.(scope));
    },
  };
}

/** A selection value (`SelectionSingleValue` / `SelectionMultiValue`) over the widget's selection state. */
export function selectionValue(type: "Single" | "Multi", selected: readonly Item[], set: (items: readonly Item[]) => void): Record<string, unknown> {
  if (type === "Single") {
    return {
      type: "Single",
      selection: selected[0],
      setSelection: (item: Item | undefined) => set(item ? [item] : []),
      setKeepSelection() {},
    };
  }
  return {
    type: "Multi",
    selection: [...selected],
    setSelection: (items: readonly Item[]) => set(items),
    setKeepSelection() {},
  };
}

/**
 * A `ReferenceValue` (Reference) or `ReferenceSetValue` (ReferenceSet) — the object(s) an association
 * points at. `setValue(item | items | undefined)` hands `write` the object ids (an item's id is its
 * object's `$id`); read-only, or no `write`, and it is ignored. `validation`: the owner's validation
 * feedback on the association, which the real widget shows under its control.
 */
export function referenceValue(
  type: "Reference" | "ReferenceSet",
  targets: readonly Item[],
  readOnly: boolean,
  write?: (ids: string | readonly string[] | null) => void,
  validation?: string,
): Record<string, unknown> {
  return {
    status: "available",
    type,
    value: type === "Reference" ? targets[0] : [...targets],
    readOnly,
    validation,
    setValue(value: Item | readonly Item[] | undefined) {
      if (readOnly || !write) return;
      if (type === "Reference") write(value && !Array.isArray(value) ? (value as Item).id : null);
      else write(Array.isArray(value) ? (value as readonly Item[]).map((i) => i.id) : []);
    },
    setValidator() {},
  };
}
