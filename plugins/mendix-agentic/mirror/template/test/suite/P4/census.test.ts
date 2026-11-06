/**
 * P4 step 1 — THE FLOW READER over every flow in this app's `deployment/model/model.mdp`
 * (`src/flows/read.ts`): every flow document is read with ZERO silent failures (every gap is a named
 * `unsupported` entry, no sequence flow dangles), every expression and XPath constraint either parses
 * or says why, the generator's closure is closed, a loop's body is its own walkable graph, and a
 * message template resolves its text through deployment/model/i18n.
 *
 * Suite test (SPB-172): split from Titan Time's test/P4/census.test.ts. The counts (documents, the
 * closure's kinds, action types, sequence flows, splits, loops) and the named flows stay in the app's
 * own file. What it picks from the app: every flow document; the closure the generator works on
 * (src/flows/codegen → closureFlows: the mirrored pages and the navigation); the first flow with a
 * loop over a list; the first Show message action with a text. An app with no build (no model.mdp)
 * is NOT RUN.
 *
 * Build-stale, like everything read from `deployment/`: it is the last F5, not the last save.
 */
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../../../src/config.ts";
import { readMdp, readTexts } from "../../../src/model/mdp.ts";
import { allActions, allExpressions, allNodes, allXPathConstraints, calledFlows, flowDocuments, readFlow, type FlowIR } from "../../../src/flows/read.ts";
import { closureFlows } from "../../../src/flows/codegen/index.ts";
import { notHere } from "../support/not-here.ts";

const cfg = loadConfig();
const MDP = resolve(cfg.checkout, "deployment", "model", "model.mdp");
const NO_BUILD = existsSync(MDP) ? undefined : `the app has no build (${MDP} is missing): run it once in Studio Pro`;

const mdp = NO_BUILD ? undefined : readMdp(cfg);
const texts = NO_BUILD ? new Map<string, string>() : readTexts(cfg);
/** Read once: every flow of a real app is enough IR that building it per test is wasteful. */
const ALL: FlowIR[] = mdp ? flowDocuments(mdp).map((d) => readFlow(d, { texts })) : [];
const DOCS = mdp ? flowDocuments(mdp).length : 0;

describe("P4 census — every flow in model.mdp", () => {
  it("reads every flow document with zero silent failures", (ctx) => {
    if (NO_BUILD) return notHere(ctx, NO_BUILD);
    if (ALL.length === 0) return notHere(ctx, "the model has no flow");
    // Every flow document is read, and every gap is NAMED — nothing is dropped.
    expect(ALL).toHaveLength(DOCS);
    expect(ALL.every((f) => f.name !== "" && f.body.start !== undefined)).toBe(true);
    const unsupported = ALL.flatMap((f) => f.unsupported.map((u) => ({ flow: f.name, ...u })));
    for (const u of unsupported) expect(u.modelType, `${u.flow}: an unsupported entry with no model type`).not.toBe("");
    // An `unsupported` node or action exists IF AND ONLY IF the flow reported it.
    const flagged = ALL.filter((f) => allNodes(f).some((n) => n.kind === "unsupported") || allActions(f).some((a) => a.type === "unsupported"));
    for (const f of flagged) expect(f.unsupported.length, `${f.name} has an unsupported node but reported nothing`).toBeGreaterThan(0);
    // No sequence flow dangles: both ends are nodes of the flow.
    for (const f of ALL) {
      for (const e of f.edges) {
        expect(f.nodesById.has(e.from), `${f.name}: sequence flow from an unknown node`).toBe(true);
        expect(f.nodesById.has(e.to), `${f.name}: sequence flow to an unknown node`).toBe(true);
      }
    }
  });

  it("every expression and XPath constraint either parses or says why — never neither, never both; a parsed expression is lowered", (ctx) => {
    if (NO_BUILD) return notHere(ctx, NO_BUILD);
    if (ALL.length === 0) return notHere(ctx, "the model has no flow");
    for (const f of ALL) {
      for (const e of allExpressions(f)) {
        expect(Boolean(e.tree) !== Boolean(e.error), `${f.name}: an expression that neither parsed nor said why (or both): ${JSON.stringify(e.source)}`).toBe(true);
        if (e.tree) expect(e.compiled, `${f.name}: ${JSON.stringify(e.source)} parsed but was not lowered`).toBeDefined();
      }
      for (const x of allXPathConstraints(f)) expect(Boolean(x.tree) !== Boolean(x.error), `${f.name}: an XPath constraint that neither parsed nor said why`).toBe(true);
    }
  });
});

describe("P4 census — the closure the generator works on", () => {
  it("the closure is closed: every flow it calls is in it", (ctx) => {
    if (NO_BUILD) return notHere(ctx, NO_BUILD);
    const closure = closureFlows(mdp!, texts);
    if (closure.length === 0) return notHere(ctx, "no mirrored page or menu item reaches a flow");
    const names = new Set(closure.map((f) => f.name));
    const missing = closure.flatMap((f) => calledFlows(f).filter((c) => !names.has(c)).map((c) => `${f.name} → ${c}`));
    expect(missing).toEqual([]);
  });
});

describe("P4 — the IR of a flow", () => {
  it("a loop's body is its own graph, with a start, every node of it reachable through the flow's edges", (ctx) => {
    if (NO_BUILD) return notHere(ctx, NO_BUILD);
    const withLoop = ALL.find((f) => allNodes(f).some((n) => n.kind === "loop" && n.source.kind === "list" && n.body.nodes.length > 0));
    if (!withLoop) return notHere(ctx, "no flow in the model loops over a list");
    const loop = allNodes(withLoop).find((n) => n.kind === "loop" && n.source.kind === "list" && n.body.nodes.length > 0);
    if (loop?.kind !== "loop") throw new Error("unreachable");
    expect(loop.source).toMatchObject({ kind: "list" });
    expect(loop.body.start, withLoop.name).toBeDefined();
    const reached = new Set<string>([loop.body.start!]);
    for (let grew = true; grew; ) {
      grew = false;
      for (const e of withLoop.edges) {
        if (reached.has(e.from) && !reached.has(e.to)) {
          reached.add(e.to);
          grew = true;
        }
      }
    }
    for (const n of loop.body.nodes) if (n.kind !== "annotation") expect(reached.has(n.id), `${withLoop.name}: ${n.kind} ${n.id} is unreachable in the loop body`).toBe(true);
  });

  it("a message template resolves its text through deployment/model/i18n", (ctx) => {
    if (NO_BUILD) return notHere(ctx, NO_BUILD);
    const found = ALL.flatMap((f) => allActions(f).flatMap((a) => (a.type === "showMessage" && a.template.textId !== undefined && texts.has(a.template.textId) ? [{ flow: f.name, a }] : [])))[0];
    if (!found) return notHere(ctx, "no Show message action in the model has a text in deployment/model/i18n");
    const { flow, a } = found;
    if (a.type !== "showMessage") throw new Error("unreachable");
    expect(a.template.textId, flow).toMatch(/^[0-9a-f-]{36}$/);
    expect(a.template.text, flow).toBe(texts.get(a.template.textId!));
    // Without the texts, the template carries the id and no text.
    const bare = readFlow(mdp!.get(flow), {});
    const same = allActions(bare).find((x) => x.type === "showMessage" && x.template.textId === a.template.textId);
    expect(same?.type === "showMessage" && same.template.text).toBeUndefined();
  });
});
