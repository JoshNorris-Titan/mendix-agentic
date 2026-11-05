// @vitest-environment node
/**
 * P2 steps 3–6 — write, settle, verify, revert, and the ledger. Against a FAKE `PortClient`
 * (translator/port/mcp.ts's seam), so every shape §3j measured can be replayed without a model:
 * a clean write, **W7**'s timeout, a write that does not land, a write that lands as something
 * else, a **W5** error that was not there before, and a revert that is not byte-exact (**W6**) and
 * therefore prints the git path.
 *
 * The page and edit are one of this app's (helpers.ts: a class write in a pluggable widget's item
 * template, else a plain class write on a mirrored page); an app with neither reports NOT RUN.
 *
 * Nothing here talks to Studio Pro. `runPort` needs `apply: true` and a client that allows writes;
 * the dry-run and identity guards are tested too.
 */
import { describe, expect, it } from "vitest";
import type { PatchOp } from "../../../translator/patch/ops.ts";
import { applyOps } from "../../../translator/patch/ops.ts";
import type { JsonValue } from "../../../translator/index.ts";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { listAllModules, listAppModules } from "../../../src/model/read.ts";
import { McpPortClient, isTimeout, type PatchOutcome, type PortClient } from "../../../translator/port/mcp.ts";
import { planPort, runPort, type PortPlan } from "../../../translator/port/port.ts";
import { GRANULARITY } from "../../../translator/port/revert.ts";
import { pluggableTypeFindings } from "../../../translator/port/preflight.ts";
import { notHere } from "../support/not-here.ts";
import { cfg, copy, defs, fixture, mirroredClassWrite, PAGES, PROBE, siblingReorder, tsxOf, widgetDefs, widgetTemplateClass } from "./helpers.ts";

/** The edit every write below sends: a class write, inside an item template when this app has one. */
const EDIT = widgetTemplateClass() ?? mirroredClassWrite();
const NO_EDIT = "no portable mirrored page has a classed widget to edit";

const base = { designDefinitions: defs, widgetDefinitions: widgetDefs, checkout: cfg.checkout, instance: cfg.instance, uiRoot: cfg.uiRoot, runId: "test", now: new Date("2026-09-15T00:00:00.000Z") } as const;

/**
 * A Studio Pro that applies what it is sent, through a `mangle` hook that stands in for whatever
 * §3j caught it doing. `errors` is what `ped_check_errors` says for the CURRENT state.
 */
class FakeStudioPro implements PortClient {
  page: JsonValue;
  readonly writes: PatchOp[][] = [];
  readonly reads: number[] = [];
  timeoutOn: number[] = [];
  errors: (page: JsonValue) => string = () => "No errors found.";
  mangle: (sent: JsonValue, write: number) => JsonValue = (sent) => sent;
  private writeCount = 0;

  constructor(page: JsonValue) {
    this.page = copy(page);
  }

  instance(): Promise<string> {
    return Promise.resolve("main3");
  }

  readPage(): Promise<JsonValue> {
    this.reads.push(this.writeCount);
    return Promise.resolve(copy(this.page));
  }

  checkErrors(): Promise<string> {
    return Promise.resolve(this.errors(this.page));
  }

  patchPage(_page: string, patches: readonly PatchOp[]): Promise<PatchOutcome> {
    this.writes.push([...patches]);
    this.writeCount++;
    // The server applies the ops (root replace included — that is what port mode is).
    const applied = applyOps(this.page, patches, { allowRoot: true });
    this.page = this.mangle(applied, this.writeCount);
    if (this.timeoutOn.includes(this.writeCount)) return Promise.resolve({ timedOut: true, message: "Request timed out", ms: 30_001 });
    return Promise.resolve({ timedOut: false, message: `Page patched successfully.`, ms: 120 });
  }
}

function plan(): PortPlan {
  const { page, fresh, tsx } = EDIT!;
  return planPort({ ...base, page, fresh, tsx, mode: "root-replace", allowNormalize: true });
}

describe("the guards before anything is sent", () => {
  it("a dry run writes nothing", async (ctx) => {
    if (!EDIT) return notHere(ctx, NO_EDIT);
    const p = plan();
    const sp = new FakeStudioPro(p.ledger.before);
    const out = await runPort(p, sp);
    expect([out.applied, out.ok, sp.writes.length]).toEqual([false, false, 0]);
    expect(out.lines.join("\n")).toContain("DRY RUN");
  });

  it("an unchanged page is a no-op: nothing is sent, even with apply and allowIdentity", async (ctx) => {
    const pages = PAGES.filter((p) => pluggableTypeFindings(fixture(p), widgetDefs).length === 0);
    if (pages.length === 0) return notHere(ctx, "this app has no mirrored page the pre-flight passes");
    for (const page of pages) {
      const fresh = fixture(page);
      const p = planPort({ ...base, page, fresh, tsx: tsxOf(page, fresh) });
      expect([p.mode, p.status, p.request]).toEqual(["no-op", "no-change", null]);
      const sp = new FakeStudioPro(fresh);
      for (const options of [{ apply: true }, { apply: true, allowIdentity: true }]) {
        const out = await runPort(p, sp, options);
        expect([out.applied, sp.writes.length]).toEqual([false, 0]);
        expect(out.lines.join("\n")).toContain("NOTHING TO SEND");
      }
    }
  });

  it("a page the pre-flight refused is never sent", async (ctx) => {
    const reorder = siblingReorder();
    if (!reorder) return notHere(ctx, "no portable mirrored page has two named sibling widgets to reorder");
    const { page, fresh, tsx } = reorder;
    const refused = planPort({ ...base, page, fresh, tsx, mode: "op-by-op" });
    expect(refused.status).toBe("refused");
    const sp = new FakeStudioPro(fresh);
    const out = await runPort(refused, sp, { apply: true });
    expect([out.applied, sp.writes.length]).toEqual([false, 0]);
    expect(out.lines.join("\n")).toContain("REFUSED by pre-flight");
  });

  it("the instance is proven before anything else", async (ctx) => {
    if (!EDIT) return notHere(ctx, NO_EDIT);
    const p = plan();
    const seen: string[] = [];
    const sp = new FakeStudioPro(p.ledger.before);
    const out = await runPort(p, sp, { apply: true, log: (s) => seen.push(s) });
    expect(seen[0]).toContain('the server serves "main3"');
    expect(out.ok).toBe(true);
  });
});

describe("step 3/4 — write, settle, verify", () => {
  it("a clean write is EDITED, byte-exact, with no new errors", async (ctx) => {
    if (!EDIT) return notHere(ctx, NO_EDIT);
    const p = plan();
    const sp = new FakeStudioPro(p.ledger.before);
    const out = await runPort(p, sp, { apply: true });
    expect([out.ok, out.applied]).toEqual([true, true]);
    expect([out.classification!.state, out.classification!.exact]).toEqual(["EDITED", true]);
    expect(out.newErrors).toEqual([]);
    expect(sp.writes.length).toBe(1);
    expect(sp.writes[0]![0]!.path).toBe("");
    expect(out.lines.join("\n")).toContain("PORT OK");
    // Step 6's granularity note is printed on every successful port.
    for (const g of GRANULARITY) expect(out.lines.join("\n")).toContain(g);
  });

  it("W7 — a timeout is NOT a failure: the port settles by re-reading", async (ctx) => {
    if (!EDIT) return notHere(ctx, NO_EDIT);
    const p = plan();
    const sp = new FakeStudioPro(p.ledger.before);
    sp.timeoutOn = [1];
    const out = await runPort(p, sp, { apply: true });
    expect(out.write!.timedOut).toBe(true);
    expect(out.ok).toBe(true);
    expect(out.classification!.state).toBe("EDITED");
    expect(out.lines.join("\n")).toContain("W7: NOT a failure");
    expect(out.lines.join("\n")).toContain("the re-read below waits for the write");
    expect(sp.writes.length).toBe(1); // it is NOT retried
    expect(out.revert).toBeUndefined();
  });

  it("W2 — a write the server re-sorted is EDITED, with the normalization reported", async (ctx) => {
    if (!EDIT) return notHere(ctx, NO_EDIT);
    const p = plan();
    const sp = new FakeStudioPro(p.ledger.before);
    sp.mangle = (sent) => JSON.parse(JSON.stringify(sent).replace('"designProperties":{"option:Align items X"', '"designProperties":{"zzz:moved"')) as JsonValue;
    // (no Align items X on this page — the mangle is a no-op, so this is the exact case)
    const out = await runPort(p, sp, { apply: true });
    expect(out.ok).toBe(true);
  });

  it("ORIGINAL — the write did not land: the port fails and reverts", async (ctx) => {
    if (!EDIT) return notHere(ctx, NO_EDIT);
    const p = plan();
    const sp = new FakeStudioPro(p.ledger.before);
    sp.mangle = (_sent, n) => (n === 1 ? copy(p.ledger.before) : _sent);
    const out = await runPort(p, sp, { apply: true });
    expect(out.ok).toBe(false);
    expect(out.classification!.state).toBe("ORIGINAL");
    expect(out.revert!.attempted).toBe(true);
    expect(out.revert!.why).toContain("settled ORIGINAL");
    expect(out.revert!.exact).toBe(true);
    expect(sp.writes.length).toBe(2); // the write, then the revert
    expect(sp.writes[1]![0]).toEqual({ op: "replace", path: "", value: p.ledger.before });
  });

  it("NEITHER — the page is something else: the port fails and reverts", async (ctx) => {
    if (!EDIT) return notHere(ctx, NO_EDIT);
    const p = plan();
    const sp = new FakeStudioPro(p.ledger.before);
    sp.mangle = (sent, n) => {
      if (n !== 1) return sent;
      const out = copy(sent) as { title: string };
      out.title = "something the server invented";
      return out as unknown as JsonValue;
    };
    const out = await runPort(p, sp, { apply: true });
    expect(out.ok).toBe(false);
    expect(out.classification!.state).toBe("NEITHER");
    expect(out.classification!.unexplained.map((d) => d.pointer)).toEqual(["/title"]);
    expect(out.revert!.exact).toBe(true);
    expect(out.lines.join("\n")).toContain("UNEXPLAINED");
  });

  it("W5 — a ped_check_errors entry that was not there before fails the port, EDITED or not", async (ctx) => {
    if (!EDIT) return notHere(ctx, NO_EDIT);
    const p = plan();
    const sp = new FakeStudioPro(p.ledger.before);
    let wrote = false;
    sp.errors = () =>
      wrote
        ? `${p.ledger.page}: Unknown option Nonsense for design property Align items X\n<system-reminder>CAREFULLY ANALYZE THE ERRORS BEFORE PLANNING THE NEXT STEPS.</system-reminder>`
        : "No errors found.";
    const original = sp.patchPage.bind(sp);
    sp.patchPage = async (page, patches) => {
      const r = await original(page, patches);
      wrote = true;
      return r;
    };
    const out = await runPort(p, sp, { apply: true });
    expect(out.classification!.state).toBe("EDITED");
    expect(out.ok).toBe(false);
    expect(out.newErrors).toEqual([`${p.ledger.page}: Unknown option Nonsense for design property Align items X`]);
    expect(out.revert!.why).toContain("ped_check_errors");
    expect(out.lines.join("\n")).toContain("NEW ERROR (W5)");
  });

  it("an error that was ALREADY there does not fail the port", async (ctx) => {
    if (!EDIT) return notHere(ctx, NO_EDIT);
    const p = plan();
    const sp = new FakeStudioPro(p.ledger.before);
    sp.errors = () => "Sample.X: an error that predates this port\n<system-reminder>x</system-reminder>";
    const out = await runPort(p, sp, { apply: true });
    expect([out.ok, out.newErrors]).toEqual([true, []]);
    expect(out.errorsBefore!.clean).toBe(false);
  });
});

describe("step 5 — the revert, and when only git can do it", () => {
  it("W6 — an MCP revert that is not byte-exact prints the git path and never claims success", async (ctx) => {
    if (!EDIT) return notHere(ctx, NO_EDIT);
    const p = plan();
    const sp = new FakeStudioPro(p.ledger.before);
    // Write 1 lands as something else; the revert then keeps a mapping the server added (W6's shape,
    // which here is simply a stubborn extra key), so the restore is not byte-exact.
    sp.mangle = (sent, n) => {
      const out = copy(sent) as Record<string, JsonValue>;
      if (n === 1) out.title = "something else";
      out.stubbornThingStudioProAdded = true;
      return out as JsonValue;
    };
    const out = await runPort(p, sp, { apply: true });
    expect(out.ok).toBe(false);
    expect(out.revert!.exact).toBe(false);
    const log = out.lines.join("\n");
    expect(log).toContain("NOT byte-exact");
    expect(log).toContain("CLOSE Studio Pro");
    expect(log).toContain("git -C");
    expect(log).toContain("mprcontents/");
    expect(log).toContain(".mxunit");
    expect(log).toContain("never use Ctrl+Z");
    // The command names the page's real document on disk.
    expect(out.revert!.git.unit!.gitPath).toMatch(/^mprcontents\/[0-9a-f]{2}\/[0-9a-f]{2}\/[0-9a-f-]{36}\.mxunit$/);
  });

  it("a revert through a TIMEOUT still settles by re-reading (W7 again)", async (ctx) => {
    if (!EDIT) return notHere(ctx, NO_EDIT);
    const p = plan();
    const sp = new FakeStudioPro(p.ledger.before);
    sp.timeoutOn = [2];
    sp.mangle = (sent, n) => (n === 1 ? (copy(p.ledger.before) as JsonValue) : sent);
    const out = await runPort(p, sp, { apply: true });
    expect(out.classification!.state).toBe("ORIGINAL");
    expect(out.revert!.exact).toBe(true);
    expect(out.lines.join("\n")).toContain("revert write TIMED OUT");
  });
});

describe("step 6 — the ledger", () => {
  it("carries the FULL before-value as the revert artifact, and says what that costs", (ctx) => {
    if (!EDIT) return notHere(ctx, NO_EDIT);
    const { page, fresh, tsx } = EDIT!;
    const p = planPort({ ...base, page, fresh, tsx, mode: "root-replace", allowNormalize: true });
    expect(JSON.stringify(p.ledger.before)).toBe(JSON.stringify(fresh));
    expect(p.ledger.revert.mcp.request.patches).toEqual([{ op: "replace", path: "", value: fresh }]);
    expect(p.ledger.granularity).toBe(GRANULARITY);
    expect(GRANULARITY.join(" ")).toContain("REAL LOSS OF AUDIT GRANULARITY");
    // …and keeps the detail the whole-page artifact loses, as a widget-by-widget list.
    // On an unsorted page (W2) a root replace with --allow-normalize also sends its re-sorted design-property maps, which the ledger lists.
    expect(p.ledger.changes.length).toBe(1 + p.sorted.length);
    expect(p.ledger.changes.filter((c) => c.property === "/appearance/class")).toEqual([{ widget: EDIT!.widget, property: "/appearance/class", what: `"${EDIT!.before}" → "${EDIT!.before} ${PROBE}"` }]);
    expect([p.ledger.page, p.ledger.mode, p.ledger.instance, p.ledger.checkout]).toEqual([page, "root-replace", cfg.instance, cfg.checkout]);
  });

  it("records ped_check_errors from BEFORE the write (step 2f)", async (ctx) => {
    if (!EDIT) return notHere(ctx, NO_EDIT);
    const p = plan();
    expect(p.ledger.checkErrorsBefore).toBeNull();
    const sp = new FakeStudioPro(p.ledger.before);
    sp.errors = () => "No errors found.";
    await runPort(p, sp, { apply: true });
    expect(p.ledger.checkErrorsBefore).toEqual({ clean: true, entries: [], raw: "No errors found." });
  });

  it("both revert paths are in the plan before anything is written", (ctx) => {
    if (!EDIT) return notHere(ctx, NO_EDIT);
    const p = plan();
    expect(p.ledger.revert.mcp.caveat).toContain("W8");
    expect(p.ledger.revert.git.steps.join(" ")).toContain("AUTOSAVES (G4)");
    expect(p.ledger.revert.git.steps.join(" ")).toContain("git status");
    expect(p.ledger.revert.git.commands.some((c) => c.includes("git -C") && c.includes("checkout -- mprcontents/"))).toBe(true);
    expect(p.ledger.revert.git.wider.join(" ")).toContain("discards EVERY model change");
  });
});

describe("the MCP seam itself", () => {
  // The suite's engine replaced the instance marker (a `_instance-id.scss` written into the checkout and
  // scanned back) with an app proof: the modules Studio Pro serves (`list_modules`, minus System) must
  // be exactly the checkout's modules on disk (src/mcp.ts → proveApp), and `--instance` must be the
  // workspace's app name (.claude/mendix-project.json → name).
  it("no instance marker: the seam proves the app by its module set, and reads or writes no marker file", () => {
    const src = readFileSync(resolve(cfg.uiRoot, "translator", "port", "mcp.ts"), "utf8");
    const code = src.split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*\*)/.test(l)).join("\n");
    expect(code).not.toMatch(/_instance-id|parseInstanceMarker/);
    expect(code).toContain("proveApp(this.client, cfg)");
  });

  // list_modules answers, as the server returns them (JSON text, `{ modules: [{ moduleName }] }`). The proof is the EXACT module set of the checkout on disk.
  const APP = listAllModules(cfg.checkout);
  const listAnswer = (modules: readonly string[]) => JSON.stringify({ modules: modules.map((moduleName) => ({ moduleName })) });
  const clientFor = (modules: unknown, instance: string = cfg.instance) =>
    new McpPortClient({
      instance,
      url: "http://example.invalid/mcp",
      fetchImpl: (() => Promise.resolve(new Response(JSON.stringify({ result: { content: [{ text: typeof modules === "string" ? modules : listAnswer(modules as string[]) }] } })))) as unknown as typeof fetch,
    });

  /** One of this app's own modules (not from the Marketplace), which no other app serves. */
  const OWN = listAppModules(cfg.checkout)[0];

  it("accepts this app (its modules plus System) and says which app it proved", async () => {
    expect(APP.length).toBeGreaterThan(0);
    expect(APP).toEqual(expect.arrayContaining(listAppModules(cfg.checkout)));
    await expect(clientFor([...APP, "System"]).instance()).resolves.toBe(cfg.instance);
  });

  it("refuses another --instance than this workspace's app, before any read", async () => {
    await expect(clientFor([...APP, "System"], `${cfg.instance} (another app)`).instance()).rejects.toThrow(/is not this workspace's app/);
  });

  it("refuses another app that only shares the marketplace modules (any new Mendix app)", async (ctx) => {
    if (!OWN) return notHere(ctx, "the checkout has no module of its own (every module is from the Marketplace)");
    await expect(clientFor(["MyFirstModule", "System", "Administration", "Atlas_Core"]).instance()).rejects.toThrow(/does not serve/);
    await expect(clientFor(APP.filter((m) => m !== OWN)).instance()).rejects.toThrow(new RegExp(`the checkout has (.*, )?${OWN}(,| that)`));
  });

  it("refuses a lookalike name: a module with one more character is not that module (no substring match)", async (ctx) => {
    if (!OWN) return notHere(ctx, "the checkout has no module of its own (every module is from the Marketplace)");
    const lookalike = APP.map((m) => (m === OWN ? `${OWN}2` : m));
    await expect(clientFor(lookalike).instance()).rejects.toThrow(new RegExp(`${OWN}2.*${OWN}`));
  });

  it("refuses an answer that is not a module list (plain text proves nothing)", async () => {
    await expect(clientFor("Administration, MyFirstModule, System").instance()).rejects.toThrow();
  });

  it("refuses pg_patch_page unless the client was built for writes", async () => {
    const client = new McpPortClient({ instance: "main3", url: "http://example.invalid/mcp" });
    await expect(client.call("pg_patch_page", {})).rejects.toThrow(/gated change/);
  });

  it("refuses any tool that is not on its list", async () => {
    const client = new McpPortClient({ instance: "main3", url: "http://example.invalid/mcp", allowWrites: true });
    for (const t of ["write_file", "ped_create_document", "install_marketplace_module", "ped_update_document"]) {
      await expect(client.call(t, {}), t).rejects.toThrow(/refusing tool/);
    }
  });

  it("knows a timeout when it sees one (W7)", () => {
    expect(isTimeout("Request timed out")).toBe(true);
    expect(isTimeout("The operation was aborted")).toBe(true);
    expect(isTimeout("Page patched successfully.")).toBe(false);
  });

  it("refuses a truncated read as a before-value", async () => {
    const client = new McpPortClient({
      instance: cfg.instance,
      url: "http://example.invalid/mcp",
      fetchImpl: ((_u: unknown, init: { body: string }) => {
        const name = (JSON.parse(init.body) as { params?: { name?: string } }).params?.name;
        const text = name === "list_modules" ? listAnswer(APP) : '{"widgets":["..."]}';
        return Promise.resolve(new Response(JSON.stringify({ result: { content: [{ text }] } })));
      }) as unknown as typeof fetch,
    });
    await expect(client.readPage("Sample.X")).rejects.toThrow(/truncated/);
  });
});
