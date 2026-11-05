/**
 * The cases of flows.test.ts, which loads this file only when the app has a build (see there).
 * They run on the synthetic app in ./sample.ts, the same in every mirror.
 *
 * P1 step 2 — D7's flow registry (src/flows/registry.ts): the resolution order, the loud stub, the
 * binding adapter (src/flows/adapter.ts) and its byScope / byCase / byRole choices, what `ctx`
 * carries, the savepoint around a microflow, sub-flow calls, and the arguments
 * (src/flows/args.ts): mapped from parameterMappings, unmapped from the nearest object in scope.
 * Then the same path from the runtime: a data source and a button both call through `flows.call`.
 */
import Big from "big.js";
import { describe, expect, it } from "vitest";
import type { ObjectScope, WidgetRef } from "../../../src/context.ts";
import { createRuntime, createWorld, type Dataset, type GateTable, type MirrorObject } from "../../../src/data/index.ts";
import { bindingTier, callSiteBinding } from "../../../src/flows/adapter.ts";
import { flowArgs } from "../../../src/flows/args.ts";
import { createFlows, flowTable, FlowStubError, type CallSite, type Flow, type FlowContext } from "../../../src/flows/registry.ts";
import { CONSULTANT, HR, SAMPLE_DATASET, SAMPLE_PAGE } from "./sample.ts";

const SAMPLE_DATA = SAMPLE_DATASET as unknown as Dataset;

const PAGE = SAMPLE_PAGE;
const ref = (name: string): WidgetRef => ({ name, widgetId: `p.${PAGE}.${name}` });
const flow = (name: string, run: Flow["run"], kind: Flow["kind"] = "microflow", parameters?: Flow["parameters"]): Flow => ({ name, kind, run, ...(parameters ? { parameters } : {}) });

/** A FlowContext over a fresh world (the runtime builds the same one). */
function context(world = createWorld(SAMPLE_DATA), callSite?: CallSite): FlowContext {
  const flows = createFlows();
  return {
    session: world.objects,
    user: world.objects.working().get("acct-marcus"),
    now: new Date(2026, 8, 9, 10, 30),
    role: CONSULTANT,
    effects: world.effectsFor("test"),
    flows,
    ...(callSite ? { callSite } : {}),
  };
}

describe("resolution: override → generated → binding → stub", () => {
  const tier = (name: string) => ({ flowFor: (n: string) => (n === name ? flow(n, () => "binding") : undefined) });

  it("each tier wins over the ones after it, and reports which it was", () => {
    const flows = createFlows({
      overrides: flowTable([flow("M.A", () => "override")]),
      generated: flowTable([flow("M.A", () => "generated"), flow("M.B", () => "generated")]),
      bindings: { flowFor: (n) => (["M.A", "M.B", "M.C"].includes(n) ? flow(n, () => "binding") : undefined) },
    });
    const ctx = context();
    expect([flows.call("M.A", {}, ctx), flows.call("M.B", {}, ctx), flows.call("M.C", {}, ctx)]).toEqual(["override", "generated", "binding"]);
    expect(["M.A", "M.B", "M.C", "M.D"].map((n) => flows.resolve(n).source)).toEqual(["override", "generated", "binding", "stub"]);
    expect(createFlows({ bindings: tier("M.X") }).resolve("M.X").source).toBe("binding");
  });

  it("a stub is loud: calling it throws FlowStubError naming the flow and what the call site says it is", () => {
    const flows = createFlows();
    const site: CallSite = { page: PAGE, widget: ref("btnX"), scope: undefined, kind: "nanoflow" };
    expect(() => flows.call("Sample.NACT_Nothing", {}, context(undefined, site))).toThrow(FlowStubError);
    expect(() => flows.call("Sample.NACT_Nothing", {}, context(undefined, site))).toThrow(
      "nanoflow Sample.NACT_Nothing is a stub — no hand-written override, no generated flow and no sample binding; it did not run",
    );
  });

  it("a table refuses a flow listed twice", () => {
    expect(() => flowTable([flow("M.A", () => "1"), flow("M.A", () => "2")])).toThrow(/registered twice/);
  });
});

describe("ctx: the session, the user, now, the role, recorded client effects, sub-flow calls", () => {
  it("a flow reads and writes the session, asks for client effects, and calls a sub-flow through ctx.flows", () => {
    const world = createWorld(SAMPLE_DATA);
    const sub = flow("Sample.SUB_Rename", (args, ctx) => {
      ctx.session.set((args.Customer as MirrorObject).$id, "CompanyName", String(args.Name));
      return true;
    });
    const act = flow("Sample.ACT_Rename", (args, ctx) => {
      expect(ctx.user?.$id).toBe("acct-marcus");
      expect(ctx.role).toBe(CONSULTANT);
      expect(ctx.now).toEqual(new Date(2026, 8, 9, 10, 30));
      expect(ctx.savepoint).toBeDefined();
      const ok = ctx.flows.call("Sample.SUB_Rename", { Customer: args.Customer!, Name: "Renamed" }, ctx);
      ctx.session.commit();
      ctx.effects.showMessage("information", "renamed");
      ctx.effects.validationFeedback(args.Customer as MirrorObject, "ContactEmail", "Check the address");
      ctx.effects.closePage();
      return ok;
    });
    const flows = createFlows({ overrides: flowTable([act, sub]) });
    const ctx = { ...context(world), flows };
    expect(flows.call("Sample.ACT_Rename", { Customer: world.objects.working().require("cust-zenith") }, ctx)).toBe(true);
    const zen = world.objects.working().require("cust-zenith");
    expect(world.objects.committed().value(world.objects.committed().require("cust-zenith"), "CompanyName")).toBe("Renamed");
    expect(zen.$validation).toEqual({ ContactEmail: "Check the address" });
    expect(world.effects.entries()).toEqual([
      { kind: "showMessage", type: "information", text: "renamed", by: "test" },
      { kind: "validationFeedback", object: "cust-zenith", member: "ContactEmail", message: "Check the address", by: "test" },
      { kind: "closePage", by: "test" },
    ]);
  });

  it("a failing MICROFLOW is rolled back to its savepoint — its commits too — and the error goes on", () => {
    const world = createWorld(SAMPLE_DATA);
    world.objects.set("cust-acme", "CompanyName", "edited before the call");
    const failing = flow("Sample.ACT_Fails", (_args, ctx) => {
      ctx.session.set("cust-zenith", "CompanyName", "committed, then failed");
      ctx.session.commit();
      ctx.session.create("Sample.Customer");
      throw new Error("boom");
    });
    const flows = createFlows({ overrides: flowTable([failing]) });
    expect(() => flows.call("Sample.ACT_Fails", {}, { ...context(world), flows })).toThrow("boom");
    const committed = world.objects.committed();
    expect(committed.value(committed.require("cust-zenith"), "CompanyName")).toBe("Zenith Industries");
    expect(world.objects.working().all("Sample.Customer")).toHaveLength(3);
    expect(world.objects.working().value(world.objects.working().require("cust-acme"), "CompanyName")).toBe("edited before the call");
  });

  it("a failing NANOFLOW runs in the client with no transaction: what it changed stays", () => {
    const world = createWorld(SAMPLE_DATA);
    const failing = flow("Sample.NACT_Fails", (_args, ctx) => {
      ctx.session.set("cust-zenith", "CompanyName", "changed, then failed");
      throw new Error("boom");
    }, "nanoflow");
    const flows = createFlows({ overrides: flowTable([failing]) });
    expect(() => flows.call("Sample.NACT_Fails", {}, { ...context(world), flows })).toThrow("boom");
    expect(world.objects.working().value(world.objects.working().require("cust-zenith"), "CompanyName")).toBe("changed, then failed");
  });
});

describe("the binding adapter: a sample.json binding as a flow", () => {
  const dataset: Dataset = {
    ...SAMPLE_DATA,
    pages: {
      ...SAMPLE_DATA.pages,
      [PAGE]: {
        ...SAMPLE_DATA.pages[PAGE],
        dataSources: {
          dvWidget: { byScope: { "ts-marcus-0830": "cust-acme" }, byCase: { other: "cust-meridian" }, byRole: { [HR]: "cust-zenith" }, default: null },
        },
      },
    },
    microflows: { "Sample.DS_ByName": ["cust-acme", "cust-meridian"], "Sample.DS_Me": "$currentUser" },
  };
  const lookup = (over: Partial<Parameters<typeof bindingTier>[0]> = {}) => ({ dataset, page: PAGE, role: CONSULTANT, ...over });
  const run = (tier: ReturnType<typeof bindingTier>, name: string, site?: CallSite) => {
    const f = tier.flowFor(name, site);
    if (!f) return "(stub)";
    const r = f.run({}, context(createWorld(dataset), site));
    return r === null ? null : Array.isArray(r) ? (r as MirrorObject[]).map((o) => o.$id) : (r as MirrorObject).$id;
  };
  const site = (scope?: string): CallSite => ({ page: PAGE, widget: ref("dvWidget"), scope: scope ? { object: scope } : undefined, kind: "microflow" });

  it("choices: byScope (the object in scope), then byCase, then byRole, then default", () => {
    expect(run(bindingTier(lookup()), "Sample.DS_Any", site("ts-marcus-0830"))).toBe("cust-acme");
    expect(run(bindingTier(lookup({ case: "other" })), "Sample.DS_Any", site("ts-marcus-0830"))).toBe("cust-acme");
    expect(run(bindingTier(lookup({ case: "other" })), "Sample.DS_Any", site())).toBe("cust-meridian");
    expect(run(bindingTier(lookup({ role: HR })), "Sample.DS_Any", site())).toBe("cust-zenith");
    expect(run(bindingTier(lookup()), "Sample.DS_Any", site())).toBeNull();
  });

  it("the call site's binding first (the runtime's option, then the widget's), else microflows[<flow>]; $currentUser is the user", () => {
    expect(run(bindingTier(lookup({ overrides: { dvWidget: "cust-meridian" } })), "Sample.DS_Any", site())).toBe("cust-meridian");
    expect(run(bindingTier(lookup()), "Sample.DS_ByName", { ...site(), widget: ref("somethingElse") })).toEqual(["cust-acme", "cust-meridian"]);
    expect(run(bindingTier(lookup()), "Sample.DS_ByName", undefined)).toEqual(["cust-acme", "cust-meridian"]);
    expect(run(bindingTier(lookup()), "Sample.DS_Me", { ...site(), widget: ref("other") })).toBe("acct-marcus");
    expect(run(bindingTier(lookup()), "Sample.DS_Unbound", { ...site(), widget: ref("other") })).toBe("(stub)");
  });

  it("a widget key never answers a reference request; `<widget>#<property>` pins one property", () => {
    const l = lookup({ overrides: { cb: "cust-acme", "cb#options": "cust-meridian" } });
    expect(callSiteBinding(l, { widget: ref("cb"), property: "value", reference: true })).toBeUndefined();
    expect(callSiteBinding(l, { widget: ref("cb"), property: "options" })).toBe("cust-meridian");
    expect(callSiteBinding(l, { widget: ref("cb") })).toBe("cust-acme");
  });

  it("the bound objects come from the session's WORKING view", () => {
    const world = createWorld(dataset);
    world.objects.set("cust-acme", "CompanyName", "Acme (unsaved)");
    const f = bindingTier(lookup()).flowFor("Sample.DS_ByName", undefined)!;
    const out = f.run({}, context(world)) as MirrorObject[];
    expect(world.objects.working().value(out[0]!, "CompanyName")).toBe("Acme (unsaved)");
  });
});

describe("arguments: mapped from parameterMappings, unmapped from the nearest object in scope", () => {
  const host = (objects: Record<string, MirrorObject>) => ({
    variable: (v: Record<string, unknown>) => objects[String(v.pageParameter ?? v.widget)],
    expression: (source: string) => (source === "'x' + 'y'" ? "xy" : new Big(1)),
    nearest: (entity: string, scope: ObjectScope | null | undefined) => {
      for (let s = scope; s; s = s.parent) {
        const o = s.object as MirrorObject | undefined;
        if (o && o.$entity === entity) return o;
      }
      return undefined;
    },
  });
  const w = createWorld(SAMPLE_DATA).objects.working();
  const ts = w.require("ts-marcus-0906");
  const helper = w.require("tsh-marcus");

  it("a variable mapping and an expression mapping, by the parameter's short name", () => {
    const settings = {
      parameterMappings: [
        { parameter: "Sample.ACT_X.TimesheetHelper", variable: { pageParameter: "TimesheetHelper" } },
        { parameter: "Sample.ACT_X.Label", expression: "'x' + 'y'" },
      ],
    };
    expect(flowArgs(settings, undefined, undefined, host({ TimesheetHelper: helper }))).toEqual({ TimesheetHelper: helper, Label: "xy" });
  });

  it("an unmapped object parameter of a declared signature is the nearest object of its entity; a mapped one is never overridden", () => {
    const scope: ObjectScope = { object: w.require("ae-marcus-0906-beacon"), parent: { object: ts, parent: undefined } };
    const settings = { parameterMappings: [{ parameter: "Sample.ACT_X.TimesheetHelper", variable: { pageParameter: "TimesheetHelper" } }] };
    const signature = [
      { name: "Timesheet", entity: "Sample.Timesheet" },
      { name: "TimesheetHelper", entity: "Sample.TimesheetHelper" },
      { name: "Count" },
    ];
    expect(flowArgs(settings, signature, scope, host({ TimesheetHelper: helper }))).toEqual({ Timesheet: ts, TimesheetHelper: helper });
  });

  it("the runtime fills an unmapped parameter from the page's scope chain, then its page parameters", () => {
    const seen: unknown[] = [];
    const act = flow("Sample.ACT_Probe", (args) => void seen.push(args), "microflow", [
      { name: "Timesheet", entity: "Sample.Timesheet" },
      { name: "TimesheetHelper", entity: "Sample.TimesheetHelper" },
    ]);
    const rt = createRuntime({ page: PAGE, dataset: SAMPLE_DATA, role: CONSULTANT, flows: { overrides: flowTable([act]) } });
    rt.resolver.execute({
      action: { $Type: "Pages$MicroflowClientAction", microflowSettings: { microflow: "Sample.ACT_Probe", parameterMappings: [] } },
      widget: ref("btnProbe"),
      scope: { object: rt.store.require("ts-marcus-0906"), parent: undefined },
      property: "action",
    });
    expect(seen).toEqual([{ Timesheet: rt.store.require("ts-marcus-0906"), TimesheetHelper: rt.store.require("tsh-marcus") }]);
    expect(rt.registry.size).toBe(0);
  });
});

describe("the runtime calls through flows.call: data sources and buttons", () => {
  it("a microflow data source answered by an OVERRIDE rather than its sample binding (tier 1 beats tier 3)", () => {
    const override = flow("Sample.DS_Timesheet_Get", (_args, ctx) => ctx.session.working().require("ts-marcus-0830"));
    const rt = createRuntime({ page: PAGE, dataset: SAMPLE_DATA, role: CONSULTANT, flows: { overrides: flowTable([override]) } });
    const ds = { $Type: "Pages$MicroflowSource", microflowSettings: { microflow: "Sample.DS_Timesheet_Get", parameterMappings: [] } };
    expect((rt.resolver.object({ dataSource: ds, widget: ref("dvTimesheet"), scope: undefined })?.object as MirrorObject).$id).toBe("ts-marcus-0830");
    // The tier below the override is the GENERATED flow (P4), not the sample binding: registering the
    // generated flow is the move, and no caller changed. A generated table of our own stands in for the app's.
    const generatedFlow = flow("Sample.DS_Timesheet_Get", (_args, ctx) => ctx.session.working().require("ts-marcus-0816"));
    const generated = createRuntime({ page: PAGE, dataset: SAMPLE_DATA, role: CONSULTANT, flows: { generated: flowTable([generatedFlow]) } });
    expect(generated.flows.resolve("Sample.DS_Timesheet_Get", { page: PAGE, widget: ref("dvTimesheet"), scope: undefined }).source).toBe("generated");
    expect((generated.resolver.object({ dataSource: ds, widget: ref("dvTimesheet"), scope: undefined })?.object as MirrorObject).$id).toBe("ts-marcus-0816");
    // …and an override beats it.
    const both = createRuntime({ page: PAGE, dataset: SAMPLE_DATA, role: CONSULTANT, flows: { overrides: flowTable([override]), generated: flowTable([generatedFlow]) } });
    expect((both.resolver.object({ dataSource: ds, widget: ref("dvTimesheet"), scope: undefined })?.object as MirrorObject).$id).toBe("ts-marcus-0830");
  });

  it("a data-source flow MAY change data: the write is applied and the re-render deferred (P4, plan R1)", () => {
    // P1 refused it (ObjectSession.readOnly). P4 needs it: Sample.DS_Timesheet_Get fills the
    // TimesheetHelper's week, and Sample.DS_Timesheet_TotalHours CREATES the object it returns. The
    // write lands, the listeners are told in a microtask, and the source is not re-run until
    // something outside a render changes the session (src/data/world.ts → runDataSource).
    const writes = flow("Sample.DS_Writes", (_args, ctx) => ctx.session.create("Sample.Customer"));
    const rt = createRuntime({ page: PAGE, dataset: SAMPLE_DATA, role: CONSULTANT, flows: { overrides: flowTable([writes]) } });
    const ds = { $Type: "Pages$MicroflowSource", microflowSettings: { microflow: "Sample.DS_Writes", parameterMappings: [] } };
    const first = rt.resolver.object({ dataSource: ds, widget: ref("dvX"), scope: undefined })?.object as MirrorObject;
    expect(first.$entity).toBe("Sample.Customer");
    expect(rt.registry.size).toBe(0);
    expect(rt.world.objects.version()).toBe(1);
    // Run once, then frozen: the second render gets the same object, and creates no other.
    expect((rt.resolver.object({ dataSource: ds, widget: ref("dvX"), scope: undefined })?.object as MirrorObject).$id).toBe(first.$id);
    expect(rt.world.objects.version()).toBe(1);
  });

  it("an unbound microflow data source is a stub: marked, naming the flow", () => {
    const rt = createRuntime({ page: PAGE, dataset: SAMPLE_DATA, role: CONSULTANT });
    const ds = { $Type: "Pages$MicroflowSource", microflowSettings: { microflow: "Sample.DS_Nowhere", parameterMappings: [] } };
    expect(rt.resolver.list({ dataSource: ds, widget: ref("lvNowhere"), scope: undefined })).toEqual([]);
    expect(rt.registry.entries()[0]?.reason).toMatch(/^data source microflow Sample\.DS_Nowhere has no binding: .* \(a stub: no override, generated flow or sample binding\)$/);
  });

  it("a microflow button runs its override; an unregistered one is marked as a stub naming the flow", () => {
    const ran: string[] = [];
    const clear = flow("Sample.ACT_Timesheet_Clear", (args, ctx) => {
      ran.push((args.TimesheetHelper as MirrorObject).$id);
      ctx.session.set("ts-marcus-0906", "Monday", new Big(0));
    });
    const rt = createRuntime({ page: PAGE, dataset: SAMPLE_DATA, role: CONSULTANT, flows: { overrides: flowTable([clear]) } });
    const action = (microflow: string) => ({
      $Type: "Pages$MicroflowClientAction",
      microflowSettings: { microflow, parameterMappings: [{ parameter: `${microflow}.TimesheetHelper`, variable: { pageParameter: "TimesheetHelper" } }] },
    });
    rt.resolver.execute({ action: action("Sample.ACT_Timesheet_Clear"), widget: ref("btnClear"), scope: undefined, property: "action" });
    expect(ran).toEqual(["tsh-marcus"]);
    expect(rt.world.objects.working().value(rt.world.objects.working().require("ts-marcus-0906"), "Monday")).toEqual(new Big(0));
    expect(rt.registry.size).toBe(0);

    // A flow the model does not have is still a loud stub (P4 generated the closure, not everything).
    rt.resolver.execute({ action: action("Sample.ACT_NotInTheModel"), widget: ref("btnSubmit"), scope: undefined, property: "action" });
    expect(rt.registry.entries()).toEqual([
      expect.objectContaining({ widget: "btnSubmit", kind: "action", source: "Sample.ACT_NotInTheModel", reason: expect.stringMatching(/^microflow Sample\.ACT_NotInTheModel is a stub/) }),
    ]);
  });

  it("a failing flow behind a button is marked as an error and its microflow's commits are undone", () => {
    const failing = flow("Sample.ACT_Timesheet_Draft_Save", (_args, ctx) => {
      ctx.session.set("ts-marcus-0906", "Status", "Approved");
      ctx.session.commit();
      throw new Error("validation failed in the flow");
    });
    const rt = createRuntime({ page: PAGE, dataset: SAMPLE_DATA, role: CONSULTANT, flows: { overrides: flowTable([failing]) } });
    rt.resolver.execute({ action: { $Type: "Pages$MicroflowClientAction", microflowSettings: { microflow: "Sample.ACT_Timesheet_Draft_Save", parameterMappings: [] } }, widget: ref("btnSaveDraft"), scope: undefined, property: "action" });
    expect(rt.registry.entries()[0]).toMatchObject({ kind: "action", status: "error", reason: "failed: validation failed in the flow" });
    const c = rt.world.objects.committed();
    expect(c.value(c.require("ts-marcus-0906"), "Status")).toBe("Draft");
  });

  it("a button the role may not run does nothing; the guest gets the login-dialog marker instead", () => {
    // A compiled action that only the consultant may run, for named users only (the build's gates.json shape).
    const gates: GateTable = {
      staleness: "build-stale",
      builtFrom: { checkout: "(synthetic)", builtAt: "", mtimes: {}, newestMtime: "", oldestMtime: "" },
      gates: {},
      actions: { [`p.${PAGE}.btnEntryDocs`]: { file: `pages/${PAGE}.js`, properties: { action: { allowedRoles: [CONSULTANT], namedUser: true } } } },
    };
    const ran: string[] = [];
    const docs = flow("Sample.ACT_AssignmentEntry_Docs", (_args, ctx) => void ran.push(ctx.role ?? "?"));
    const overrides = { overrides: flowTable([docs]) };
    const action = { $Type: "Pages$MicroflowClientAction", microflowSettings: { microflow: "Sample.ACT_AssignmentEntry_Docs", parameterMappings: [] } };
    for (const role of [HR, "Anonymous"] as const) {
      const rt = createRuntime({ page: PAGE, dataset: SAMPLE_DATA, role, gates, flows: overrides });
      rt.resolver.execute({ action, widget: ref("btnEntryDocs"), scope: undefined, property: "action" });
      expect(rt.registry.entries().map((e) => e.reason), role).toEqual(role === "Anonymous" ? ["the guest may not run this action: the client shows its login dialog instead"] : []);
    }
    expect(ran).toEqual([]);
    // …and the role the gate names does run it (the control: the gate, not the action, stopped the others).
    const allowed = createRuntime({ page: PAGE, dataset: SAMPLE_DATA, role: CONSULTANT, gates, flows: overrides });
    allowed.resolver.execute({ action, widget: ref("btnEntryDocs"), scope: undefined, property: "action" });
    expect(ran).toEqual([CONSULTANT]);
  });
});
