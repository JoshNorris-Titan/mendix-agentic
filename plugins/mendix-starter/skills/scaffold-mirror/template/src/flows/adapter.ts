/**
 * THE BINDING ADAPTER — turns a fixtures/data/sample.json binding into a flow (M5 plan D7, tier 3 of
 * ./registry.ts's resolution), so data sources the mirror cannot run yet take the SAME path as the
 * flows that replace them: `flows.call(name, args, ctx)`. Moving a DS_ flow from binding to
 * generated is registering the generated one.
 *
 * WHICH BINDING (callSiteBinding — the lookup src/data/runtime.ts used before P1, now in one place),
 * the most specific first:
 *   1. the runtime's `bindings` option (tests), by widget id, then name — `<widget>#<property>` pins
 *      one property of a pluggable widget;
 *   2. the widget's DOCUMENT entry in the dataset, by widget name: the page's
 *      `pages[…].dataSources`, or `documents[…].dataSources` for a layout's or snippet's widget;
 *   3. `microflows[<flow name>]` — what the flow returns wherever it is used.
 * A plain `<widget>` key answers a widget's data source(s) only — never a `reference` request (the
 * object(s) an association property points at), so pinning a Combobox's options cannot change its value.
 *
 * THE CHOICE (`bindingFor`, src/data/dataset.ts): byScope (the `$id` of the object in scope at the
 * call site), then byCase (the page case), then byRole, then default. A choice that picks nothing is
 * no binding — the flow is then a stub.
 *
 * WHAT IT RETURNS: the bound objects from the session's WORKING view (what the flow's result would be
 * as the client receives it): an `$id` → that object, an array → the list, `null` → no object,
 * `"$currentUser"` → the current user's account. The flow's arguments are not read — a binding is
 * the flow's result, fixed.
 */
import type { ObjectScope, UserRole, WidgetRef } from "../context.ts";
import { bindingFor, type Binding, type Dataset, type ResolvedBinding } from "../data/dataset.ts";
import { documentOf } from "../data/gates.ts";
import { isMirrorObject, type MirrorObject, type ObjectView } from "../data/store.ts";
import { UnresolvedError } from "../expr/evaluate.ts";
import type { BindingTier, CallSite, Flow, FlowContext } from "./registry.ts";

/** What a binding lookup needs to know about the runtime. */
export interface BindingLookup {
  dataset: Dataset;
  /** The qualified page name (its `pages` entry answers the page's own widgets). */
  page: string;
  /** The runtime's `bindings` option (tests). */
  overrides?: Readonly<Record<string, Binding>>;
  role: UserRole;
  /** The page case, when one is picked. */
  case?: string;
}

/** A request for a binding: the widget, the property, whether it is a `reference` (see the header). */
export interface BindingRequest {
  widget: WidgetRef;
  property?: string;
  reference?: boolean;
}

const own = (o: object | undefined, key: string): boolean => o !== undefined && Object.prototype.hasOwnProperty.call(o, key);

/**
 * The binding for a call site, the most specific first (see the header); `flow`: the flow the site
 * calls, for step 3. `which` picks one of the two sources, because they sit in DIFFERENT tiers of
 * the registry since P4: a `pinned` binding (the runtime's `bindings` option — a test or a caller
 * saying "show this here") is resolved BEFORE a generated flow, and the `dataset`'s own bindings
 * after it. Default: both, for the callers that are not the flow registry.
 */
export function callSiteBinding(lookup: BindingLookup, req: BindingRequest, flow?: string, which: "pinned" | "dataset" | "both" = "both"): Binding | undefined {
  const { widget } = req;
  const optionKeys = [
    ...(req.property ? [`${widget.widgetId}#${req.property}`, `${widget.name}#${req.property}`] : []),
    ...(req.reference ? [] : [widget.widgetId, widget.name]),
  ];
  if (which !== "dataset") {
    for (const key of optionKeys) if (own(lookup.overrides, key)) return lookup.overrides![key];
    if (which === "pinned") return undefined;
  }
  const byName = [...(req.property ? [`${widget.name}#${req.property}`] : []), ...(req.reference ? [] : [widget.name])];
  const doc = documentOf(widget.widgetId);
  const docData = doc === undefined || doc === lookup.page ? lookup.dataset.pages[lookup.page] : (lookup.dataset.documents?.[doc] ?? lookup.dataset.pages[doc]);
  const sources = docData?.dataSources;
  for (const key of byName) if (own(sources, key)) return sources![key];
  if (req.reference || flow === undefined) return undefined;
  return own(lookup.dataset.microflows, flow) ? lookup.dataset.microflows![flow] : undefined;
}

/** The `$id` of the object in a scope (a store object or an id), if any. */
export function scopeObjectId(scope: ObjectScope | null | undefined): string | undefined {
  const o = scope ? scope.object : undefined;
  return isMirrorObject(o) ? o.$id : typeof o === "string" ? o : undefined;
}

/** The binding's choice at a call site (see the header). */
export function chosenBinding(lookup: BindingLookup, binding: Binding | undefined, scope: ObjectScope | null | undefined): ResolvedBinding | undefined {
  return bindingFor(binding, lookup.role, scopeObjectId(scope), lookup.case);
}

/** A chosen binding → the bound objects, read from `view` (`$currentUser` → `user`). */
export function boundObjects(b: ResolvedBinding, view: ObjectView, user: MirrorObject | undefined, what: string, role: UserRole): MirrorObject[] {
  if (b === null) return [];
  const ids = typeof b === "string" ? [b] : b;
  return ids.map((id) => {
    if (id === "$currentUser") {
      if (!user) throw new UnresolvedError(`${what}: $currentUser, but the ${role} role has no user in the dataset`);
      return user;
    }
    return view.require(id, what);
  });
}

/**
 * A binding tier for one runtime. `which` says which source it reads (see `callSiteBinding`):
 * `pinned` is ./registry.ts → FlowsOptions.pins, resolved ahead of a generated flow, and `dataset`
 * is FlowsOptions.bindings, the tier below it.
 */
export function bindingTier(lookup: BindingLookup, which: "pinned" | "dataset" | "both" = "both"): BindingTier {
  return {
    flowFor(name: string, callSite: CallSite | undefined): Flow | undefined {
      const binding = callSite
        ? callSiteBinding(lookup, { widget: callSite.widget, ...(callSite.property !== undefined ? { property: callSite.property } : {}) }, name, which)
        : which === "pinned"
          ? undefined
          : lookup.dataset.microflows?.[name];
      const chosen = chosenBinding(lookup, binding, callSite?.scope);
      if (chosen === undefined) return undefined;
      return {
        name,
        kind: callSite?.kind ?? "microflow",
        run(_args, ctx: FlowContext) {
          const objects = boundObjects(chosen, ctx.session.working(), ctx.user, `${name} (sample binding)`, ctx.role);
          return typeof chosen === "string" ? (objects[0] ?? null) : chosen === null ? null : objects;
        },
      };
    },
  };
}
