/**
 * THE FLOW REGISTRY — M5 plan D7: every flow call goes through `flows.call(name, args, ctx)` — a
 * data source (src/data/runtime.ts → DataResolver.object / list), a button's action
 * (DataResolver.execute) and, from P4, a sub-flow call inside generated code.
 *
 * RESOLUTION, in this order (`resolve`):
 *   1. a HAND-WRITTEN OVERRIDE   ./overrides/index.ts (none yet)
 *   2. a PINNED binding          the caller's own `bindings` option (a test, or a caller saying
 *                                "show this here"): an explicit instruction, so it beats the model
 *   3. a GENERATED flow          src/flows/generated/ — the app's own flow, as TypeScript (M5 P4)
 *   4. a sample.json BINDING     ./adapter.ts — the call site's binding, else `microflows[<name>]`,
 *                                adapted into a flow that returns the bound objects
 *   5. a STUB                    `call` throws FlowStubError, which names the flow; the caller turns
 *                                it into an unresolved marker (src/data/unresolved.ts). Loud, never
 *                                silent: a flow the mirror cannot run never looks as if it ran.
 * Moving a flow from binding to generated is registering the generated one; no caller changes.
 *
 * SYNCHRONOUS, like the render path (plan §3b): a flow is a function of (args, ctx) that returns.
 * Anything asynchronous (a JavaScript action, REST, a Java action) is a stub.
 *
 * A MICROFLOW runs inside a savepoint (ctx.savepoint): when it throws, the session is restored to
 * the savepoint — its commits and its object changes undone, as the runtime rolls back a failed
 * microflow's transaction — and the error goes on to the caller. A NANOFLOW runs in the client with
 * no transaction: what it changed before failing stays changed.
 */
import type { ObjectScope, UserRole, WidgetRef } from "../context.ts";
import type { ObjectSession, Savepoint } from "../data/object-session.ts";
import type { DatabaseReadPolicy } from "../data/read-policy.ts";
import type { MirrorObject } from "../data/store.ts";
import { UnresolvedError, type Value } from "../expr/evaluate.ts";
import type { ClientEffects } from "./effects.ts";
import { GENERATED_FLOWS } from "./generated/index.ts";
import { OVERRIDES } from "./overrides/index.ts";

export type FlowKind = "microflow" | "nanoflow";

/** Where a resolved flow came from. */
export type FlowSource = "override" | "generated" | "binding" | "stub";

/** One parameter of a flow. `entity`: an object parameter's entity (unmapped ones are filled from scope). */
export interface FlowParameter {
  readonly name: string;
  readonly entity?: string;
}

/** Arguments by parameter name (the short name: `TimesheetHelper`, not `Main.ACT_X.TimesheetHelper`). */
export type FlowArgs = Readonly<Record<string, Value>>;

/** What a flow returns: an object, a list, a primitive, or nothing (null / undefined). */
export type FlowResult = Value | null;

export interface Flow {
  /** Qualified name, e.g. "Main.ACT_Timesheet_Draft_Save". */
  readonly name: string;
  readonly kind: FlowKind;
  /** The signature, when known (an override declares it; P4's generated flows carry the model's). */
  readonly parameters?: readonly FlowParameter[];
  run(args: FlowArgs, ctx: FlowContext): FlowResult;
}

/** Where a flow is called from: the widget, its property, the object scope — and what the call site says the flow is. */
export interface CallSite {
  /** The qualified page name. */
  page: string;
  widget: WidgetRef;
  /** The compiled property (`action`, `onClick`, `onChange`, a data-source key). */
  property?: string;
  scope: ObjectScope | null | undefined;
  /** From the action / data-source type (Pages$MicroflowClientAction → microflow, …). */
  kind?: FlowKind;
}

/** What a running flow is given (D7). */
export interface FlowContext {
  /** The D6 session: read `working()`, write, commit; database-style reads go through src/data/read-policy.ts. */
  session: ObjectSession;
  /** The running microflow's savepoint (set by `call`). */
  savepoint?: Savepoint;
  /** The current user's account (undefined for a role with no user). */
  user: MirrorObject | undefined;
  now: Date;
  role: UserRole;
  /** The page case (src/data/cases.ts), when one is picked. */
  case?: string;
  /** Client effects, as recorded calls (./effects.ts). */
  effects: ClientEffects;
  callSite?: CallSite;
  /** For sub-flow calls: `ctx.flows.call(name, args, ctx)`. */
  flows: Flows;
  /**
   * Something the flow DID NOT do — an unresolved marker, never silent (P4): a generated flow's
   * *Show page* (plan P4 step 5). src/data/runtime.ts wires it to the call site's marker.
   */
  report?: (reason: string) => void;
  /** The world's database-read policy (src/data/read-policy.ts); the default when absent. */
  databaseReadPolicy?: DatabaseReadPolicy;
}

/** The binding tier: a flow adapted from the sample data for a call site, or undefined (./adapter.ts). */
export interface BindingTier {
  flowFor(name: string, callSite: CallSite | undefined): Flow | undefined;
}

export interface Flows {
  /** The flow `name` resolves to at a call site, and which tier it came from (`flow` undefined = a stub). */
  resolve(name: string, callSite?: CallSite): { flow: Flow | undefined; source: FlowSource };
  /** Runs `name` (see the header). Throws FlowStubError for a stub. */
  call(name: string, args: FlowArgs, ctx: FlowContext): FlowResult;
}

/** A call to a flow the mirror has nothing to run for. */
export class FlowStubError extends UnresolvedError {
  readonly flow: string;
  constructor(flow: string, kind: FlowKind | undefined) {
    super(`${kind ?? "flow"} ${flow} is a stub — no hand-written override, no generated flow and no sample binding; it did not run`);
    this.name = "FlowStubError";
    this.flow = flow;
  }
}

export type FlowTable = ReadonlyMap<string, Flow>;

/** One resolved call, for the provenance log (R2: every flow-derived value carries provenance). */
export interface FlowCall {
  readonly flow: string;
  readonly source: FlowSource;
  readonly kind: FlowKind;
}

/** The flows generated from the model (src/flows/generated/, M5 P4 steps 2–4). */
export const GENERATED: FlowTable = flowTable(GENERATED_FLOWS);

export interface FlowsOptions {
  /** Default: ./overrides/index.ts. */
  overrides?: FlowTable;
  /** Default: GENERATED. */
  generated?: FlowTable;
  bindings?: BindingTier;
  /**
   * A binding the CALLER pinned (src/data/runtime.ts → RuntimeOptions.bindings): resolved ahead of a
   * generated flow, because it is an explicit instruction — "show this here" — not the sample data's
   * own answer. It reports as a `binding`, which is what it is.
   */
  pins?: BindingTier;
  /** Told about every call and which tier answered it — the behaviour banner's provenance (R2). */
  onCall?: (call: FlowCall) => void;
}

export function createFlows(options: FlowsOptions = {}): Flows {
  const overrides = options.overrides ?? OVERRIDES;
  const generated = options.generated ?? GENERATED;
  const flows: Flows = {
    resolve(name, callSite) {
      const o = overrides.get(name);
      if (o) return { flow: o, source: "override" };
      const p = options.pins?.flowFor(name, callSite);
      if (p) return { flow: p, source: "binding" };
      const g = generated.get(name);
      if (g) return { flow: g, source: "generated" };
      const b = options.bindings?.flowFor(name, callSite);
      if (b) return { flow: b, source: "binding" };
      return { flow: undefined, source: "stub" };
    },
    call(name, args, ctx) {
      const { flow, source } = flows.resolve(name, ctx.callSite);
      options.onCall?.({ flow: name, source, kind: flow?.kind ?? ctx.callSite?.kind ?? "microflow" });
      if (!flow) throw new FlowStubError(name, ctx.callSite?.kind);
      const inner: FlowContext = { ...ctx, flows };
      if (flow.kind !== "microflow") return flow.run(args, inner);
      const sp = ctx.session.savepoint();
      try {
        return flow.run(args, { ...inner, savepoint: sp });
      } catch (err) {
        ctx.session.restore(sp);
        throw err;
      }
    },
  };
  return flows;
}

/** A flow table from a list of flows (an override module's export; the generated table). */
export function flowTable(list: readonly Flow[]): FlowTable {
  const table = new Map<string, Flow>();
  for (const f of list) {
    if (table.has(f.name)) throw new Error(`flow ${f.name} is registered twice`);
    table.set(f.name, f);
  }
  return table;
}
