// @vitest-environment node
/**
 * P2's command (`npm run port`, translator/port/cli.ts) — the OUTPUT it leaves on disk.
 *
 * `ledger.json` is the only MCP revert artifact there is: its `before` is the whole
 * `pg_read_page` taken immediately before the write, and `revert.mcp` is the one root replace that
 * puts it back. It used to be written AFTER `runPort` returned, so the one failure it exists for —
 * a throw somewhere between the write landing and the verdict (a transport error or a truncated
 * read on the post-write re-read, `ped_check_errors`, the revert write itself) — took the process
 * down with the model already written and nothing on disk to undo it with.
 *
 * Nothing here talks to Studio Pro: the client is the `PortClient` seam (translator/port/mcp.ts),
 * handed in through `runPortCli`'s test-only `deps`.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { PatchOp } from "../../../translator/patch/ops.ts";
import { applyOps } from "../../../translator/patch/ops.ts";
import type { JsonValue } from "../../../translator/index.ts";
import type { PatchOutcome, PortClient } from "../../../translator/port/mcp.ts";
import { runPortCli } from "../../../translator/port/cli.ts";
import { loadConfig } from "../../../src/config.ts";
import { notHere } from "../support/not-here.ts";
import { copy, mirroredClassWrite } from "./helpers.ts";

const cfg = loadConfig();

/** A class write on one of this app's mirrored pages (helpers.ts → mirroredClassWrite), or none. */
const EDIT = mirroredClassWrite();
const NO_EDIT = "this app has no portable mirrored page with a classed widget outside a pluggable widget to edit";

const dirs: string[] = [];
const scratch = (): string => {
  const d = mkdtempSync(resolve(tmpdir(), "p2-cli-"));
  dirs.push(d);
  return d;
};

afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

/**
 * A Studio Pro that applies what it is sent and can be made to throw at any call. `ledgerAtWrite`
 * records whether `ledger.json` was already on disk when the write went out — the whole point.
 */
class ThrowingStudioPro implements PortClient {
  readonly url = "http://localhost:0/mcp (fake)";
  page: JsonValue;
  readonly writes: PatchOp[][] = [];
  reads = 0;
  /** Thrown by `readPage` on the read with this 1-based number (2 = the POST-WRITE re-read). */
  throwOnRead: number | undefined;
  throwOnCheckErrors: number | undefined;
  checks = 0;
  ledgerAtWrite: boolean | undefined;
  ledgerFile = "";

  constructor(page: JsonValue) {
    this.page = copy(page);
  }

  instance(): Promise<string> {
    return Promise.resolve("p2-fake");
  }

  readPage(): Promise<JsonValue> {
    this.reads++;
    if (this.reads === this.throwOnRead) return Promise.reject(new Error("terminated: the MCP response was truncated"));
    return Promise.resolve(copy(this.page));
  }

  checkErrors(): Promise<string> {
    this.checks++;
    if (this.checks === this.throwOnCheckErrors) return Promise.reject(new Error("ped_check_errors: socket hang up"));
    return Promise.resolve("No errors found.");
  }

  patchPage(_page: string, patches: readonly PatchOp[]): Promise<PatchOutcome> {
    this.ledgerAtWrite ??= existsSync(this.ledgerFile);
    this.writes.push([...patches]);
    this.page = applyOps(this.page, patches, { allowRoot: true });
    return Promise.resolve({ timedOut: false, message: "Page patched successfully.", ms: 90 });
  }
}

/** `npm run port -- <Page> --tsx <the edit> --apply …`, against `sp` and writing into `out`. */
async function port(sp: ThrowingStudioPro, extra: readonly string[] = []): Promise<{ code: number; out: string; lines: string[] }> {
  const { page, tsx } = EDIT!;
  const dir = scratch();
  const tsxFile = resolve(dir, "edit.tsx");
  writeFileSync(tsxFile, tsx);
  const out = resolve(dir, "port");
  sp.ledgerFile = resolve(out, "ledger.json");
  const lines: string[] = [];
  const code = await runPortCli([page, "--tsx", tsxFile, "--out", out, ...extra], (s) => lines.push(s), { client: () => sp });
  return { code, out, lines };
}

const APPLY = ["--apply", "--i-have-a-gate", "--instance", cfg.instance] as const;

describe("the ledger survives the failure it exists for (D1)", () => {
  it("is on disk BEFORE the write goes out", async (ctx) => {
    if (!EDIT) return notHere(ctx, NO_EDIT);
    const { fresh } = EDIT;
    const sp = new ThrowingStudioPro(fresh);
    const { code, out } = await port(sp, APPLY);
    expect([code, sp.writes.length, sp.ledgerAtWrite]).toEqual([0, 1, true]);
    expect(existsSync(resolve(out, "plan.json"))).toBe(true);
  });

  it("a throw on the POST-WRITE re-read still leaves ledger.json, with the before-value intact", async (ctx) => {
    if (!EDIT) return notHere(ctx, NO_EDIT);
    const { fresh } = EDIT;
    const sp = new ThrowingStudioPro(fresh);
    sp.throwOnRead = 2; // 1 = the CLI's own fresh read; 2 = runPort's re-read, AFTER the write
    const { code, out, lines } = await port(sp, APPLY);

    // The model WAS written, and the process did not die with the revert artifact unwritten.
    expect(sp.writes).toHaveLength(1);
    expect(code).toBe(1);

    const ledgerFile = resolve(out, "ledger.json");
    expect(existsSync(ledgerFile)).toBe(true);
    const ledger = JSON.parse(readFileSync(ledgerFile, "utf8")) as { $ledger: string; before: JsonValue; revert: { mcp: { request: { patches: PatchOp[] } } } };
    expect(ledger.$ledger).toBe("mendix-mirror/port-ledger@1");
    // The before-value is the page as it was read — and the revert really does put it back.
    expect(JSON.stringify(ledger.before)).toBe(JSON.stringify(fresh));
    expect(JSON.stringify(applyOps(sp.page, ledger.revert.mcp.request.patches, { allowRoot: true }))).toBe(JSON.stringify(fresh));

    // And the operator is told, by path, that the model may be written and this is the undo.
    const said = lines.join("\n");
    expect(said).toContain("THE MODEL MAY HAVE BEEN WRITTEN");
    expect(said).toContain(ledgerFile);
    expect(said).toContain("terminated: the MCP response was truncated");
  });

  it("records the throw in outcome.json and run.log", async (ctx) => {
    if (!EDIT) return notHere(ctx, NO_EDIT);
    const { fresh } = EDIT;
    const sp = new ThrowingStudioPro(fresh);
    sp.throwOnCheckErrors = 2; // the post-write ped_check_errors (step 4)
    const { code, out } = await port(sp, APPLY);
    expect([code, sp.writes.length]).toEqual([1, 1]);

    const outcome = JSON.parse(readFileSync(resolve(out, "outcome.json"), "utf8")) as { ok: boolean; applied: string; threw: { message: string }; ledger: string };
    expect([outcome.ok, outcome.applied]).toEqual([false, "unknown"]);
    expect(outcome.threw.message).toContain("socket hang up");
    expect(outcome.ledger).toBe(resolve(out, "ledger.json"));
    expect(readFileSync(resolve(out, "run.log"), "utf8")).toContain("runPort THREW");
  });

  it("the happy path is unchanged: exit 0, and the ledger carries checkErrorsBefore", async (ctx) => {
    if (!EDIT) return notHere(ctx, NO_EDIT);
    const { fresh } = EDIT;
    const sp = new ThrowingStudioPro(fresh);
    const { code, out, lines } = await port(sp, APPLY);
    expect(code).toBe(0);
    const outcome = JSON.parse(readFileSync(resolve(out, "outcome.json"), "utf8")) as { ok: boolean; applied: boolean };
    expect([outcome.ok, outcome.applied]).toEqual([true, true]);
    // Written before the request went out, rewritten after — so step 2f's reading is still in it.
    const ledger = JSON.parse(readFileSync(resolve(out, "ledger.json"), "utf8")) as { checkErrorsBefore: { clean: boolean } | null };
    expect(ledger.checkErrorsBefore?.clean).toBe(true);
    expect(lines.join("\n")).toContain("PORT OK");
    expect(readFileSync(resolve(out, "run.log"), "utf8")).toContain("PORT OK");
  });

  it("a dry run still writes plan.json and ledger.json, and sends nothing", async (ctx) => {
    if (!EDIT) return notHere(ctx, NO_EDIT);
    const { fresh } = EDIT;
    const sp = new ThrowingStudioPro(fresh);
    const { code, out, lines } = await port(sp);
    expect([code, sp.writes.length]).toEqual([0, 0]);
    for (const f of ["plan.json", "ledger.json", "run.log"]) expect(existsSync(resolve(out, f))).toBe(true);
    expect(existsSync(resolve(out, "outcome.json"))).toBe(false);
    expect(lines.join("\n")).toContain("DRY RUN");
  });
});
