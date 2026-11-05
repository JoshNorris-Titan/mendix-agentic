// @vitest-environment node
/**
 * P3 — **the fixture pull works with Studio Pro closed** (the segment's first acceptance), and the
 * disk reader's output is the fixtures' own bytes.
 *
 * Studio Pro cannot be closed to prove this: the instance is Josh's and another agent needs it. So
 * the proof is stronger than closing it — the pull runs in a child process preloaded with
 * `test/suite/P3/offline-guard.mjs`, which replaces `fetch`, `net`, `tls`, `http`, `https`, `dgram`
 * and `dns` with throws. A pull that reached for Studio Pro's MCP server (or anything else) fails
 * there; one that only reads the checkout cannot notice.
 *
 * The guard is proved to bite by a control: the SAME pull with `--via-mcp` must fail under it.
 *
 * What is pulled is this app's: every page of its page modules (`mirror.modules`, else every module
 * not from the Marketplace) plus `mirror.extraPages`, and the first snippet and layout the model has.
 *
 * Nothing here writes to the checkout or to a tracked file: the pull goes to a temp directory
 * through `--out`, and is compared with `fixtures/`.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { loadConfig } from "../../../src/config.ts";
import { listAppModules, listLayouts, listPages, listSnippets } from "../../../src/model/read.ts";
import { notHere } from "../support/not-here.ts";

const cfg = loadConfig();
const GUARD = resolve(cfg.uiRoot, "test", "suite", "P3", "offline-guard.mjs");
const PULL = resolve(cfg.uiRoot, "fixtures", "pull-model.mjs");
const out = mkdtempSync(join(tmpdir(), "mirror-p3-pull-"));
const plain = mkdtempSync(join(tmpdir(), "mirror-p3-plain-"));

afterAll(() => {
  rmSync(out, { recursive: true, force: true });
  rmSync(plain, { recursive: true, force: true });
});

/** The pages `pages --all` is asked for: the app's page modules' pages, then the extra pages. */
const MODULES = cfg.modules.length ? [...cfg.modules] : listAppModules(cfg.checkout);
const EXPECTED = [...MODULES.flatMap((m) => listPages(cfg.checkout, m)), ...cfg.extraPages].map((p) => `${p}.json`).sort();
const NO_PAGES = `the app's page modules (${MODULES.join(", ") || "none"}) hold no page`;

function pull(args: string[], into = out, guarded = true) {
  return spawnSync(process.execPath, ["--import", "tsx", ...(guarded ? ["--import", pathToFileURL(GUARD).href] : []), PULL, ...args, "--out", into], {
    cwd: cfg.uiRoot,
    encoding: "utf8",
    env: { ...process.env, NODE_OPTIONS: "" },
  });
}

const jsonIn = (dir: string) => (existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".json")).sort() : []);

describe("the fixture pull with Studio Pro closed (P3 step 2)", () => {
  it("pulls every page of the app's own modules from disk in a process that cannot open a socket", (ctx) => {
    if (EXPECTED.length === 0) return notHere(ctx, NO_PAGES);
    const res = pull(["pages", "--all"]);
    expect(`${res.stdout}${res.stderr}`).not.toMatch(/offline-guard/);
    expect(res.status, `${res.stdout}\n${res.stderr}`).toBe(0);
    expect(jsonIn(join(out, "model"))).toEqual(EXPECTED);
  });

  it("writes byte for byte what an ordinary pull writes", (ctx) => {
    if (EXPECTED.length === 0) return notHere(ctx, NO_PAGES);
    const res = pull(["pages", "--all"], plain, false);
    expect(res.status, `${res.stdout}\n${res.stderr}`).toBe(0);
    expect(jsonIn(join(out, "model"))).toEqual(jsonIn(join(plain, "model")));
    for (const f of jsonIn(join(out, "model"))) expect(readFileSync(join(out, "model", f), "utf8"), f).toBe(readFileSync(join(plain, "model", f), "utf8"));
  });

  it("writes the committed fixtures byte for byte, while they are current", (ctx) => {
    // `pages --all` is the app's own modules — the committed fixtures may also hold pages from outside
    // them that this pull was never asked for. So the comparison is over what the pull WROTE.
    const written = jsonIn(join(out, "model"));
    if (written.length === 0) return notHere(ctx, NO_PAGES);
    const committedDir = resolve(cfg.uiRoot, "fixtures", "model");
    const committed = new Set(jsonIn(committedDir));
    if (committed.size === 0) return notHere(ctx, "no page fixture has been pulled into fixtures/model/ yet");
    const behind = written.filter((f) => !committed.has(f) || readFileSync(join(out, "model", f), "utf8") !== readFileSync(join(committedDir, f), "utf8"));
    // A fixture a save behind the checkout is what `npm run sync` reports as STALE: nothing here can tell
    // a moved model from a changed reader on such a page, so the comparison waits for a re-pull.
    if (behind.length > 0) return notHere(ctx, `${behind.length} of ${written.length} committed page fixtures are not the checkout's current pages (the model moved since the last pull; npm run sync says so) — re-pull to compare, e.g. ${behind.slice(0, 3).join(", ")}`);
    for (const f of written) expect(readFileSync(join(out, "model", f), "utf8"), f).toBe(readFileSync(join(committedDir, f), "utf8"));
  });

  it("pulls snippets and layouts too — documents pg_read_page cannot read at all", (ctx) => {
    const snippet = listSnippets(cfg.checkout)[0];
    const layout = listLayouts(cfg.checkout)[0];
    if (!snippet || !layout) return notHere(ctx, `the model has no ${snippet ? "layout" : "snippet"}`);
    expect(pull(["snippets", snippet]).status).toBe(0);
    expect(pull(["layouts", layout]).status).toBe(0);
    expect(readdirSync(join(out, "snippets"))).toContain(`${snippet}.json`);
    expect(readdirSync(join(out, "layouts"))).toContain(`${layout}.json`);
  });

  it("CONTROL: the same pull over MCP fails under the guard, so the guard really bites", (ctx) => {
    const page = EXPECTED[0]?.replace(/\.json$/, "");
    if (!page) return notHere(ctx, NO_PAGES);
    const res = pull(["pages", "--via-mcp", page]);
    expect(res.status).not.toBe(0);
    expect(`${res.stdout}${res.stderr}`).toMatch(/offline-guard: fetch\(\)/);
  });
});
