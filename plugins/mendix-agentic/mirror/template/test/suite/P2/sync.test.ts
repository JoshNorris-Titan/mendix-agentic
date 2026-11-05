// @vitest-environment node
/**
 * M5 Gate 2 — `npm run sync`, the one command that answers "is the mirror the model right now?".
 *
 * It exists because no single command did. `npm run stale` printed `IN SYNC (60 page(s))` while
 * `flows:check` was failing and the fixtures were hours behind the model save; `npm run verify`
 * checks nearly everything but takes ~20 minutes and runs neither `stale` nor `seed:all --check`.
 *
 * This runs the real command as a child process with `--json` and holds it to the invariants that
 * must be true WHATEVER state the checkout is in — the tree it runs on is a live working copy, so
 * an assertion on a particular verdict would be a flake, not a test.
 */
import { execFile } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { beforeAll, describe, expect, it } from "vitest";
import { loadConfig } from "../../../src/config.ts";
import { notHere } from "../support/not-here.ts";

const cfg = loadConfig();

const run = promisify(execFile);
const packageJson = JSON.parse(readFileSync(resolve(cfg.uiRoot, "package.json"), "utf8")) as { scripts: Record<string, string> };
const SYNC = readFileSync(resolve(cfg.uiRoot, "scripts", "sync.mjs"), "utf8");

/** The newest mtime anywhere under `dir` — the same thing sync derives freshness from. */
function newestUnder(dir: string): number {
  let newest = 0;
  const walk = (d: string): void => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const full = join(d, e.name);
      if (e.isDirectory()) walk(full);
      else newest = Math.max(newest, statSync(full).mtimeMs);
    }
  };
  walk(dir);
  return newest;
}

interface SyncResult {
  schema: number;
  checkout: string;
  freshness: { ok: boolean; model: { ms: number }; build: { ms: number }; fixtures: { ms: number }; states: Array<{ level: string; what: string; say: string }>; problems: string[] };
  pages: { verdict: string; staleExit?: number };
  flows: { verdict: string };
  fixtures: { verdict: string; detail?: string[] };
  gates: { verdict: string };
  images: { verdict: string };
  theme: { verdict: string; edited: unknown[] };
  oracle: { verdict: string };
  pending: { pages: Array<{ page: string; byDesign: string | null }>; mirrorOnly: Array<{ page: string }>; yours: string[]; errors: unknown[] };
  unchecked: Array<{ path: string }>;
  verdict: string;
  exitCode: number;
}

let result: SyncResult;

/** Why `sync` could not judge freshness here (an app with nothing pulled yet), or undefined. */
const noFreshness = (): string | undefined =>
  result.freshness.states.length === 0 ? `sync judged no freshness here: ${result.freshness.problems.join("; ") || "no state reported"}` : undefined;
let elapsedMs = 0;

beforeAll(async () => {
  const started = Date.now();
  let stdout: string;
  try {
    ({ stdout } = await run(process.execPath, ["--import", "tsx", resolve(cfg.uiRoot, "scripts", "sync.mjs"), "--json"], { cwd: cfg.uiRoot, maxBuffer: 32 * 1024 * 1024 }));
  } catch (e) {
    // Exit 1 (out of sync) is a normal outcome and still prints the object.
    stdout = (e as { stdout?: string }).stdout ?? "";
    if (!stdout) throw e;
  }
  elapsedMs = Date.now() - started;
  result = JSON.parse(stdout) as SyncResult;
}, 120_000);

describe("npm run sync", () => {
  it("is a script, and does NOT displace the deep gate", () => {
    expect(packageJson.scripts.sync).toBe("node --import tsx scripts/sync.mjs");
    expect(packageJson.scripts.verify).toBe("node scripts/verify.mjs");
  });

  it("prints only the result object with --json, and finishes in seconds", () => {
    expect(result.schema).toBe(1);
    expect(result.checkout).toBe(cfg.checkout);
    // The point of the command: `verify` is ~20 minutes, this is the one you run every time.
    expect(elapsedMs).toBeLessThan(60_000);
  });

  it("covers every staleness source, including the two nothing else runs", () => {
    for (const section of ["freshness", "pages", "flows", "fixtures", "gates", "images", "theme"] as const) {
      expect(result[section], section).toBeTruthy();
    }
    for (const section of ["pages", "flows", "fixtures", "gates", "images", "theme"] as const) {
      expect(typeof result[section].verdict, section).toBe("string");
    }
    expect(typeof result.freshness.ok).toBe("boolean");
    // gates.json is only asserted inside the ~17-minute `test`; images.json had no runner at all.
    expect(SYNC).toContain("gates-build.ts");
    expect(SYNC).toContain("images-build.ts");
  });

  it("names what no check covers rather than implying it is fine", () => {
    expect(result.unchecked.map((u) => u.path)).toEqual(["fixtures/domain/**", "fixtures/data/enumerations.json", "fixtures/schema/**"]);
  });

  it("leaves `oracle` out unless asked — it needs Studio Pro running", () => {
    expect(result.oracle.verdict).toBe("NOT RUN");
  });

  it("derives freshness from real mtimes, not from fixtures/SOURCE.md", (ctx) => {
    const why = noFreshness();
    if (why) return notHere(ctx, why);
    const mprName = readFileSync(join(cfg.checkout, "mprcontents", "mprname"), "utf8").trim();
    const save = Math.max(statSync(join(cfg.checkout, mprName)).mtimeMs, newestUnder(join(cfg.checkout, "mprcontents")));
    expect(result.freshness.model.ms).toBe(save);
    expect(result.freshness.build.ms).toBeGreaterThan(0);
    expect(result.freshness.states.map((s) => s.what)).toEqual(["build", "fixtures", "SOURCE.md"]);
  });

  it("checks the save/build skew — the one thing nothing else in the build checks", (ctx) => {
    const why = noFreshness();
    if (why) return notHere(ctx, why);
    const build = result.freshness.states.find((s) => s.what === "build")!;
    const saved = result.freshness.model.ms > result.freshness.build.ms + 1000;
    expect(build.level).toBe(saved ? "STALE" : "OK");
    if (saved) expect(build.say).toContain("SAVED BUT NOT BUILT");
  });

  it("cross-checks fixtures/SOURCE.md instead of believing it", (ctx) => {
    const why = noFreshness();
    if (why) return notHere(ctx, why);
    // `stale`'s olderSide() reasons from that hand-written table (translator/patch/provenance.ts),
    // and it has been wrong: it claimed a pull the fixtures on disk were not from.
    const md = result.freshness.states.find((s) => s.what === "SOURCE.md")!;
    expect(["OK", "STALE"]).toContain(md.level);
    expect(md.say).toContain("SOURCE.md");
  });

  it("never lets `stale`'s IN SYNC stand while the fixtures do not describe the model", (ctx) => {
    const why = noFreshness();
    if (why) return notHere(ctx, why);
    const fixtures = result.freshness.states.find((s) => s.what === "fixtures")!;
    if (fixtures.level === "STALE") expect(result.pages.verdict).not.toBe("OK");
    if (result.pages.verdict === "OK") expect(result.pages.staleExit).toBe(0);
    // Its answer is one of these four, and never a bare "IN SYNC".
    expect(["OK", "UNKNOWN", "STALE", "CANNOT CHECK"]).toContain(result.pages.verdict);
  });

  it("proves fixture freshness by CONTENT, so a byte-identical rewrite cannot fake it", () => {
    // A git checkout or a copy moves a fixture's mtime without moving its content: the mtime alone
    // would then read "newer than the save" for a fixture that is a save behind.
    expect(SYNC).toContain("driftedFixtures");
    const fixtures = result.freshness.states.find((s) => s.what === "fixtures")!;
    if (result.fixtures.verdict !== "OK" && /fixtures\/model\//.test(JSON.stringify(result.fixtures))) expect(fixtures.level).toBe("STALE");
  });

  it("treats pending local work as PENDING, never as a failure", (ctx) => {
    // A check that could not run at all (no build to read, nothing pulled) is exit 2 by design: the
    // PENDING contract below is about a mirror sync can judge.
    const errors = [result.freshness.problems.length ? "freshness" : "", ...(["pages", "flows", "fixtures", "gates", "images", "theme"] as const).filter((k) => result[k].verdict === "ERROR")].filter(Boolean);
    if (errors.length > 0) {
      expect(result.exitCode).toBe(2);
      return notHere(ctx, `sync could not check ${errors.join(", ")} here, so it exits 2 (correctly) and there is no pending state to judge`);
    }
    // A page TSX ahead of its fixture and an SCSS edit awaiting F5 are what Gate 2 looks like from
    // the inside; the exit code must survive both. THREE verdicts since 2026-09-18 (Tier 2):
    // PENDING also exits 0 and says what would clear it, so OUT OF SYNC is now only ever something
    // a re-pull or a rebuild fixes.
    const verdicts = [result.freshness.ok ? "OK" : "STALE", result.pages.verdict, result.flows.verdict, result.fixtures.verdict, result.gates.verdict, result.images.verdict, result.theme.verdict];
    const failing = verdicts.filter((v) => v !== "OK" && v !== "PENDING" && v !== "NOT RUN");
    const pending = verdicts.filter((v) => v === "PENDING").length + result.pending.yours.length + result.theme.edited.length;
    expect(result.exitCode).toBe(failing.length === 0 ? 0 : 1);
    expect(result.verdict).toBe(failing.length > 0 ? "OUT OF SYNC" : pending > 0 ? "PENDING" : "IN SYNC");
    expect(result.exitCode).not.toBe(2);
  });

  it("a fixture check whose only differences are hand-edited pages is PENDING, not STALE", () => {
    // Live red #3 in docs/mirror-simplification.md: `seed:all --check` counted a hand-edited page
    // TSX as "out of date", so `sync` exited 1 naming three files that its own PENDING block, four
    // lines below on the same screen, correctly explained as Gate 2 work. It now reads seed:all's
    // machine verdict line, which classifies each differing file with the SAME function the
    // clobber guard uses.
    expect(SYNC).toContain("seed:all: VERDICT stale=");
    expect(["OK", "PENDING", "STALE"]).toContain(result.fixtures.verdict);
    // The half that must not go soft: a STALE fixture is still STALE, the only road to PENDING is
    // stale=0, and a MISSING verdict line stays STALE — a check that did not run never pends.
    expect(SYNC).toContain("const fixtures = { verdict: \"STALE\"");
    if (result.fixtures.verdict === "PENDING") {
      expect(result.pending.yours.length).toBeGreaterThan(0);
      expect(JSON.stringify(result.fixtures.detail)).not.toContain("fixtures/model/");
    }
  });

  it("separates a hand-built page from somebody's pending edit", () => {
    for (const p of result.pending.pages) expect(typeof p.byDesign === "string" || p.byDesign === null).toBe(true);
    expect(result.pending.yours).toEqual(result.pending.pages.filter((p) => !p.byDesign).map((p) => p.page));
    expect(result.pending.errors).toEqual([]);
  });

  it("rejects an unknown option with exit 2", async () => {
    await expect(run(process.execPath, ["--import", "tsx", resolve(cfg.uiRoot, "scripts", "sync.mjs"), "--nonsense"], { cwd: cfg.uiRoot })).rejects.toMatchObject({ code: 2 });
  });
});
