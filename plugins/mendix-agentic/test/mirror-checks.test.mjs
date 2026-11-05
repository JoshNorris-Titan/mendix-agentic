// The mirror's picture checks and port report (SPB-104): the `diff` and `port:report` commands ship
// in the engine and its npm scripts, the gates use them, and the port report says what the port's
// own output says.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const TEMPLATE = path.join(PLUGIN, "mirror", "template");
const R = await import(pathToFileURL(path.join(TEMPLATE, "scripts", "port-report.mjs")).href);
const E = await import(pathToFileURL(path.join(PLUGIN, "mirror", "engine.mjs")).href);
const read = (...p) => fs.readFileSync(path.join(...p), "utf8");

test("the diff and port:report commands are engine files with npm scripts", () => {
  const scripts = JSON.parse(read(TEMPLATE, "package.json")).scripts;
  assert.equal(scripts.diff, "node --import tsx scripts/diff.mjs");
  assert.equal(scripts["diff:reference"], "node --import tsx scripts/diff.mjs --reference");
  assert.equal(scripts["port:report"], "node scripts/port-report.mjs");
  const { engine } = E.classify();
  for (const f of ["scripts/diff.mjs", "scripts/port-report.mjs"]) assert.ok(engine.includes(f), `${f} is engine`);
  // the reference pictures are the project's: never installed, never touched
  const manifest = E.readManifest();
  assert.ok(!manifest.isMachinery("baselines/Core.Login/manifest.json"));
});

test("Gate 3 compares with the reference pictures and runs Titan Time's fast lane", () => {
  const g3 = read(PLUGIN, "skills", "gate-3-mirror", "SKILL.md");
  for (const s of ["npm run diff -- --update-reference", "npm run diff -- --reference", "--reached-by <scss file>", "VERDICT-THEME moved=N", "One human look", "never named", "stops the lane", "The set is all or nothing"]) {
    assert.ok(g3.replace(/\s+/g, " ").includes(s), `gate-3-mirror mentions ${JSON.stringify(s)}`);
  }
  assert.ok(!g3.includes("No screenshot\ncomparison"), "the old lane's 'no screenshot comparison' is gone");
  assert.ok(read(PLUGIN, "skills", "gate-4-build", "SKILL.md").includes("npm run port:report -- <Module.Page>"));
});

const plan = (over = {}) => ({
  page: "Main.Home", runId: "r1", status: "ready", mode: "op-by-op", why: "op-by-op expresses the edit",
  warnings: [], sorted: [], opByOpRefusals: [], preflight: { ok: true, problems: [] }, ...over,
});

test("port report: a dry run says nothing was sent, and ends on the departures line", () => {
  const lines = R.portReport(plan(), null);
  assert.equal(lines[0], "Port report: Main.Home (run r1)");
  assert.match(lines[1], /^How it ran: op-by-op, dry run only: nothing was sent\./);
  assert.ok(lines.includes("Warnings: none"));
  assert.ok(lines.includes("Can't be reverted exactly: nothing; nothing was written."));
  assert.match(lines.at(-1), /^Departures from the approved mirror:/);
});

test("port report: an applied root replace with W6 and an inexact revert lists both", () => {
  const outcome = {
    ok: false, applied: true, write: { timedOut: true, ms: 50000 }, classification: { state: "NEITHER" },
    newErrors: ["CE0001 something"], normalizations: [{ kind: "added-parameter-mapping", pointer: "/x", detail: "W6 detail" }],
    revert: { attempted: true, why: "a new error", exact: false },
  };
  const lines = R.portReport(plan({ mode: "root-replace", warnings: ["W5 watch this"] }), outcome).join("\n");
  assert.match(lines, /root-replace, applied \(the write timed out and landed anyway\)\. Re-read as NEITHER; NOT verified, so it was reverted \(a new error\); the revert was NOT exact\./);
  assert.match(lines, /- W5 watch this/);
  assert.match(lines, /- new error after the write: CE0001 something/);
  assert.match(lines, /- W6 detail/);
  assert.match(lines, /whole-page replace/);
  assert.match(lines, /revert was NOT exact: the exact way back is git/);
});

test("port report: a refusal names each pre-flight problem", () => {
  const lines = R.portReport(plan({ status: "refused", mode: "root-replace", why: "refused before any request was built", preflight: { ok: false, problems: [{ check: "duplicate-names", widget: "text1", detail: "two widgets named text1" }] } }), null).join("\n");
  assert.match(lines, /refused before anything was sent\./);
  assert.match(lines, /nothing was written/);
  const applied = R.portReport(plan(), { ok: false, applied: true, classification: { state: "EDITED" }, newErrors: [], normalizations: [], revert: { attempted: true, why: "W5", exact: true } }).join("\n");
  assert.match(applied, /so it was reverted \(W5\); the revert re-read exactly/);
  assert.match(applied, /nothing; it was already put back/);
  assert.match(lines, /refused \(duplicate-names, text1\): two widgets named text1/);
});

test("port report command: latest run per page, and a clear refusal when there is none", () => {
  const ui = fs.mkdtempSync(path.join(os.tmpdir(), "mx-port-report-"));
  const out = [], err = [];
  const io = { cwd: ui, log: (l) => out.push(l), error: (l) => err.push(l) };
  assert.equal(R.main([], io), 2);
  assert.match(err[0], /no port run in the last 24 hours/);
  for (const [run, mode] of [["Main.Home-a", "op-by-op"], ["Main.Home-b", "root-replace"]]) {
    const dir = path.join(ui, "out", "ports", run);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "plan.json"), JSON.stringify(plan({ runId: run, mode })));
    const t = run.endsWith("a") ? new Date(Date.now() - 60000) : new Date();
    fs.utimesSync(path.join(dir, "plan.json"), t, t);
  }
  assert.equal(R.main(["Main.Home"], io), 0);
  assert.equal(out[0], "Port report: Main.Home (run Main.Home-b)");
  assert.equal(R.main(["Main.Other"], io), 2);
});
