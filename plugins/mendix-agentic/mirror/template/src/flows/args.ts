/**
 * A flow's ARGUMENTS at a call site (M5 plan D7) — a data source's or a button's
 * `microflowSettings` / `nanoflowSettings` → FlowArgs, by parameter name:
 *
 *   MAPPED      each `parameterMappings` entry (Pages$MicroflowParameterMapping /
 *               Pages$NanoflowParameterMapping): `parameter` "Shop.ACT_Order_Submit.Order" → "Order", valued by
 *               its `variable` (a Pages$PageVariable: a page parameter, a data container by widget
 *               name, …) or its `expression`, both in the call site's scope;
 *   UNMAPPED    a parameter of the flow's signature with no mapping — filled the way Mendix fills it,
 *               from the NEAREST OBJECT IN SCOPE of the parameter's entity (plan §3j W6: 97 call sites
 *               on 32 pages rely on it). Only a flow that declares its signature (an override, P4's
 *               generated flows) has unmapped parameters to fill; a binding or a stub does not.
 *
 * A mapping the mirror cannot evaluate throws UnresolvedError (the caller marks the action).
 */
import type { ModelJson, ObjectScope } from "../context.ts";
import type { MirrorObject } from "../data/store.ts";
import { UnresolvedError, type Value } from "../expr/evaluate.ts";
import type { FlowArgs, FlowParameter } from "./registry.ts";

/** What building arguments needs from the runtime. */
export interface ArgsHost {
  /** A Pages$PageVariable's value in `scope` (a page parameter, a data container by widget name, …). */
  variable(variable: ModelJson, scope: ObjectScope | null | undefined): Value;
  /** An expression's value in `scope`. */
  expression(source: string, scope: ObjectScope | null | undefined): Value;
  /** The nearest object in `scope` (the scope, its parents, then the page parameters) that is an `entity`. */
  nearest(entity: string, scope: ObjectScope | null | undefined): MirrorObject | undefined;
}

interface Mapping {
  parameter?: string;
  variable?: ModelJson | null;
  expression?: string;
}

/** The short parameter name of a mapping's `parameter` ("Shop.ACT_Order_Submit.Order" → "Order"). */
export function parameterName(qualified: string): string {
  return qualified.slice(qualified.lastIndexOf(".") + 1);
}

/** The arguments for one call (see the header). `settings`: the action's / data source's flow settings JSON. */
export function flowArgs(settings: ModelJson | undefined, signature: readonly FlowParameter[] | undefined, scope: ObjectScope | null | undefined, host: ArgsHost): FlowArgs {
  const args: Record<string, Value> = {};
  const mappings = ((settings?.parameterMappings as Mapping[] | undefined) ?? []).filter((m) => typeof m.parameter === "string");
  for (const m of mappings) {
    const name = parameterName(m.parameter!);
    if (m.variable) args[name] = host.variable(m.variable, scope);
    else if (typeof m.expression === "string" && m.expression.trim() !== "") args[name] = host.expression(m.expression, scope);
    else throw new UnresolvedError(`parameter ${m.parameter} is mapped to neither a variable nor an expression`);
  }
  for (const p of signature ?? []) {
    if (Object.prototype.hasOwnProperty.call(args, p.name) || p.entity === undefined) continue;
    args[p.name] = host.nearest(p.entity, scope);
  }
  return args;
}
