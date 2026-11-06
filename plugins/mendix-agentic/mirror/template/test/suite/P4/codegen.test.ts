/**
 * P4 step 2 — THE GENERATOR (src/flows/codegen), and the REGENERATE-AND-DIFF CHECK, on this app's model:
 *
 * 1. **The generated tree matches the model, byte for byte** — the `roundtrip`-shaped check
 *    (`npm run flows:check`), run as a test so the suite catches a hand edit to a generated file or a
 *    model change nobody regenerated for.
 * 2. **What the generator refuses is NAMED**, with its reason, and every refused flow is unregistered —
 *    a sample binding or a loud stub, never a silently missing activity. Every generated flow is
 *    registered, and nothing else is; a flow's file is its module and name; generation is deterministic.
 * 3. **The assumptions the graph → program pass rests on** (src/flows/codegen/structure.ts) hold for every
 *    flow it GENERATED: no body has a cycle, every sequence flow out of a split carries exactly one case,
 *    and a boolean split has both. A flow that breaks one is refused, never written — and a graph the pass
 *    cannot structure is shown refusing.
 *
 * Suite test (SPB-172): split from Titan Time's test/P4/codegen.test.ts. How many flows are in scope,
 * generated and refused, and which by name, stay in the app's own file. What it picks from the app: the
 * closure the generator works on (the mirrored pages and the navigation), its generated tree
 * (src/flows/generated), and the first generated flow with a split on enumeration values. An app with no
 * build (no model.mdp) is NOT RUN.
 *
 * Build-stale: `model.mdp` is the last F5, not the last save.
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { loadConfig, UI_ROOT } from "../../../src/config.ts";
import { readMdp, readTexts } from "../../../src/model/mdp.ts";
import { allNodes, type FlowIR } from "../../../src/flows/read.ts";
import { closureFlows, emitFlow, fileFor, generateFlows, CodegenRefusal, type GenerateResult } from "../../../src/flows/codegen/index.ts";
import { GENERATED_FLOWS } from "../../../src/flows/generated/index.ts";
import { notHere } from "../support/not-here.ts";

const cfg = loadConfig();
const MDP = resolve(cfg.checkout, "deployment", "model", "model.mdp");
const NO_BUILD = existsSync(MDP) ? undefined : `the app has no build (${MDP} is missing): run it once in Studio Pro`;

const closure: FlowIR[] = NO_BUILD ? [] : closureFlows(readMdp(cfg), readTexts(cfg));
const result: GenerateResult | undefined = NO_BUILD ? undefined : generateFlows(cfg);
/** The flows the generator wrote (not the index). */
const written = () => result!.files.filter((f) => f.flow !== "(index)");
const generatedIR = () => closure.filter((f) => written().some((x) => x.flow === f.name));

describe("P4 step 2 — the generator", () => {
  it("regenerate and diff: every file under src/flows/generated matches the model", (ctx) => {
    if (NO_BUILD) return notHere(ctx, NO_BUILD);
    const differ: string[] = [];
    for (const file of result!.files) {
      const path = resolve(UI_ROOT, file.path);
      if (!existsSync(path) || readFileSync(path, "utf8") !== file.code) differ.push(file.path);
    }
    expect(differ, "run `npm run flows:generate`; a generated flow is never edited by hand — write an override instead").toEqual([]);
  });

  it("every flow in scope is generated or refused, and every refusal is named with its reason", (ctx) => {
    if (NO_BUILD) return notHere(ctx, NO_BUILD);
    if (result!.considered.length === 0) return notHere(ctx, "no mirrored page or menu item reaches a flow");
    console.log(`\n  in scope ${result!.considered.length}; generated ${written().length}; refused ${result!.refused.length}`);
    expect(written().length + result!.refused.length).toBe(result!.considered.length);
    expect(new Set([...written().map((f) => f.flow), ...result!.refused.map((r) => r.flow)])).toEqual(new Set(result!.considered));
    for (const r of result!.refused) expect(r.reason, `${r.flow}: refused with no reason`).not.toBe("");
  });

  it("every generated flow is registered, and nothing else is", (ctx) => {
    if (NO_BUILD) return notHere(ctx, NO_BUILD);
    const registered = GENERATED_FLOWS.map((f) => f.name).sort();
    expect(registered).toEqual(written().map((f) => f.flow).sort());
    expect(new Set(registered).size).toBe(registered.length);
    for (const f of GENERATED_FLOWS) expect(f.parameters, f.name).toBeDefined();
  });

  it("a refused flow is not written: no file, no registration", (ctx) => {
    if (NO_BUILD) return notHere(ctx, NO_BUILD);
    if (result!.refused.length === 0) return notHere(ctx, "the generator refuses no flow in this app's scope");
    for (const r of result!.refused) {
      expect(result!.files.some((f) => f.flow === r.flow)).toBe(false);
      expect(GENERATED_FLOWS.some((f) => f.name === r.flow)).toBe(false);
    }
  });

  it("the file a flow goes to is its module and name", (ctx) => {
    if (NO_BUILD) return notHere(ctx, NO_BUILD);
    if (closure.length === 0) return notHere(ctx, "no mirrored page or menu item reaches a flow");
    for (const f of closure) expect(fileFor(f)).toBe(`src/flows/generated/${f.module}/${f.name.slice(f.module.length + 1)}.ts`);
  });

  it("generation is deterministic: two runs of the emitter give the same bytes", (ctx) => {
    if (NO_BUILD) return notHere(ctx, NO_BUILD);
    if (generatedIR().length === 0) return notHere(ctx, "the generator writes no flow for this app");
    for (const flow of generatedIR()) expect(emitFlow(flow), flow.name).toBe(emitFlow(flow));
  });
});

describe("P4 step 2 — what the graph → program pass rests on", () => {
  /** The node ids of each body (the flow's, and each loop's). */
  const bodies = (flow: FlowIR) => {
    const out: Array<Set<string>> = [];
    const walk = (nodes: readonly { id: string; kind: string; body?: { nodes: readonly { id: string }[] } }[]) => {
      out.push(new Set(nodes.map((n) => n.id)));
      for (const n of nodes) if (n.kind === "loop" && n.body) walk(n.body.nodes as never);
    };
    walk(flow.body.nodes as never);
    return out;
  };

  it("every flow in scope is checked for a cycle: a generated flow never has one (the only loop is a loop activity), and a flow with one is refused", (ctx) => {
    if (NO_BUILD) return notHere(ctx, NO_BUILD);
    if (closure.length === 0) return notHere(ctx, "no flow is in the generator's scope for this app");
    const cyclic: string[] = [];
    for (const flow of closure) {
      for (const ids of bodies(flow)) {
        const edges = flow.edges.filter((e) => ids.has(e.from) && ids.has(e.to));
        const state = new Map<string, 1 | 2>();
        const visit = (id: string): boolean => {
          state.set(id, 1);
          for (const e of edges.filter((x) => x.from === id)) {
            if (state.get(e.to) === 1) return true;
            if (!state.has(e.to) && visit(e.to)) return true;
          }
          state.set(id, 2);
          return false;
        };
        for (const id of ids) if (!state.has(id) && visit(id)) cyclic.push(flow.name);
      }
    }
    // A model flow can loop back on itself (a retry, e.g. WebCoQuote's OIDC.GET / OIDC.POST): the pass cannot
    // structure that, so such a flow must be refused — never written.
    const refused = new Set(result!.refused.map((r) => r.flow));
    expect([...new Set(cyclic)].filter((name) => !refused.has(name)), "a flow with a cycle that the generator wrote").toEqual([]);
  });

  it("every sequence flow out of a split carries exactly one case, and a boolean split has both — in every flow in scope, or the flow is refused", (ctx) => {
    if (NO_BUILD) return notHere(ctx, NO_BUILD);
    if (closure.length === 0) return notHere(ctx, "no flow is in the generator's scope for this app");
    // A flow whose split branch carries 2 cases (two enumeration values to one target) is not structured
    // by the pass; the generator must refuse it. Every other flow in scope, generated or refused for
    // another reason, carries one case per branch.
    const refused = new Set(result!.refused.map((r) => r.flow));
    for (const flow of closure) {
      const multi = allNodes(flow).some((n) => (n.kind === "split" || n.kind === "inheritanceSplit") && flow.edges.some((e) => e.from === n.id && e.cases.length > 1));
      if (multi) {
        expect(refused.has(flow.name), `${flow.name}: a split branch carrying several cases, and the generator did not refuse it`).toBe(true);
        continue;
      }
      for (const n of allNodes(flow)) {
        if (n.kind !== "split" && n.kind !== "inheritanceSplit") continue;
        const out = flow.edges.filter((e) => e.from === n.id);
        expect(out.length, `${flow.name}: a ${n.kind} with ${out.length} branches`).toBeGreaterThan(1);
        for (const e of out) expect(e.cases.length, `${flow.name}: a branch carrying ${e.cases.length} cases`).toBe(1);
        const values = out.map((e) => (e.cases[0]!.kind === "value" ? e.cases[0]!.value : e.cases[0]!.kind));
        if (values.includes("true") || values.includes("false")) expect(values.sort(), flow.name).toEqual(["false", "true"]);
      }
    }
  });

  it("a graph the pass cannot structure REFUSES rather than emitting a node twice", (ctx) => {
    if (NO_BUILD) return notHere(ctx, NO_BUILD);
    // The safety net, shown firing: take a generated flow with a split on enumeration values and drop
    // those branches, so the split's remaining branches rejoin where one of them also reaches on its own.
    const flow = generatedIR().find((f) => allNodes(f).some((n) => n.kind === "split" && f.edges.some((e) => e.from === n.id && e.cases[0]?.kind === "value" && e.cases[0].value !== "true" && e.cases[0].value !== "false")));
    if (!flow) return notHere(ctx, "no generated flow splits on enumeration values");
    const broken: FlowIR = { ...flow, edges: flow.edges.filter((e) => e.cases.length === 0 || e.cases[0]!.kind !== "value") };
    expect(() => emitFlow(broken)).toThrow(CodegenRefusal);
  });
});
