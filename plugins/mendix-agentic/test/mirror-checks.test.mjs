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
  for (const s of ["npm run diff -- --update-reference", "npm run diff -- --reference", "--reached-by <scss file>", "VERDICT-THEME moved=N", "One human look", "never named", "stops the lane", "A page that can't be shot cleanly is left out, not the set", "baselines/left-out.json", "never PASS"]) {
    assert.ok(g3.replace(/\s+/g, " ").includes(s), `gate-3-mirror mentions ${JSON.stringify(s)}`);
  }
  assert.ok(!/no screenshot\s+comparison/i.test(g3), "the old lane's 'no screenshot comparison' is gone");
  assert.ok(g3.replace(/\s+/g, " ").includes("Before anything is changed, check the set is current"));
  assert.ok(read(PLUGIN, "skills", "gate-4-build", "SKILL.md").includes("npm run port:report -- <Module.Page>"));
});

const plan = (over = {}) => ({
  page: "Main.Home", runId: "r1", status: "ready", mode: "op-by-op", why: "op-by-op expresses the edit",
  warnings: [], sorted: [], opByOpRefusals: [], preflight: { ok: true, problems: [] }, ledger: { before: page() }, ...over,
});
// A page whose design-property maps are sorted, or with `unsorted` of them out of order.
function page(unsorted = 0) {
  const widgets = [{ name: "a", appearance: { designProperties: { "option:Color": "x", "option:Size": "y" } } }];
  for (let i = 0; i < unsorted; i++) widgets.push({ name: `u${i}`, appearance: { designProperties: { "option:Weight": "b", "option:Color": "a" } } });
  return { widgets };
}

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
  assert.match(lines, /Undo record: the whole page's before-value as one entry/);
  assert.match(lines, /revert was NOT exact: the exact way back is git/);
});

test("port report: whether a page can be put back exactly is read from the page as it was before", () => {
  const applied = { ok: true, applied: true, classification: { state: "EDITED" }, newErrors: [], normalizations: [] };
  assert.equal(R.unsortedMaps(page(2)), 2);
  assert.equal(R.unsortedMaps(page()), 0);
  // the before-value has unsorted maps, even though the edited page has none
  const lines = R.portReport(plan({ sorted: [], ledger: { before: page(2) } }), applied);
  const at = lines.indexOf("Can't be reverted exactly:");
  assert.ok(at > 0, lines.join("\n"));
  assert.ok(lines[at + 1].startsWith("  - 2 design-property map(s) in the page as it was before are out of sorted order"));
  assert.ok(!lines.join("\n").includes("the saved before-value restores it"));
  // the edited page has unsorted maps but the before-value is sorted: putting it back is exact
  assert.ok(R.portReport(plan({ sorted: [{}, {}], ledger: { before: page() } }), applied).includes("Can't be reverted exactly: nothing; the saved before-value restores it."));
  // a run that kept no before-value says it can't tell
  assert.ok(R.portReport(plan({ ledger: undefined }), applied).join("\n").includes("kept no before-value"));
  // a refused plan sent nothing: no W2 line, whatever its maps
  const refused = R.portReport(plan({ status: "refused", mode: "root-replace", sorted: [{}], ledger: { before: page(1) }, opByOpRefusals: [{ widget: "w1", reason: "a move" }] }), null).join("\n");
  assert.ok(!refused.includes("W2"));
  assert.ok(refused.includes("op-by-op could not express (w1): a move"));
  // a dry run that would be applied says so, flagged "if applied"
  assert.ok(R.portReport(plan({ ledger: { before: page(1) } }), null).join("\n").includes("- if applied: 1 design-property map"));
  // a reverted-exactly root replace carries no undo-record line
  const back = R.portReport(plan({ mode: "root-replace" }), { ...applied, ok: false, revert: { attempted: true, why: "W5", exact: true } }).join("\n");
  assert.ok(!back.includes("Undo record"));
  // an op-by-op port with its own revert ops is told to try them first
  const ops = R.portReport(plan({ patch: { revert: {} }, ledger: { before: page(1) } }), applied).join("\n");
  assert.ok(ops.includes("own revert ops") && ops.includes("The sure way back is git"));
  // a no-op plan that threw (the instance check runs first) wrote nothing
  const noop = R.portReport(plan({ status: "no-change", mode: "no-op", ledger: { before: page(1) } }), { ok: false, applied: "unknown", threw: { message: "no instance" } }).join("\n");
  assert.ok(noop.includes("nothing to send") && noop.includes("nothing was written"));
  // a throw may have happened before the write: "may have", and "if it was written"
  const threw = R.portReport(plan({ mode: "root-replace", ledger: { before: page(1) } }), { ok: false, applied: "unknown", threw: { message: "timeout" } }).join("\n");
  assert.ok(threw.includes("may have been applied"));
  assert.ok(threw.includes("- if it was written: 1 design-property map"));
  // an identity proof write (--identity --apply) was applied, not "nothing to send"
  const identity = R.portReport(plan({ status: "no-change", mode: "root-replace" }), applied).join("\n");
  assert.ok(identity.includes("root-replace, applied as an identity write"));
  assert.ok(!identity.includes("nothing to send"));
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

test("port report command: latest run per page, and a clear refusal when there is none", (t) => {
  const ui = fs.mkdtempSync(path.join(os.tmpdir(), "mx-port-report-"));
  t.after(() => fs.rmSync(ui, { recursive: true, force: true }));
  const out = [], err = [];
  const io = { cwd: ui, log: (l) => out.push(l), error: (l) => err.push(l) };
  assert.equal(R.main([], io), 2);
  assert.match(err[0], /no port run in the last 24 hours/);
  const ago = (ms) => new Date(Date.now() - ms).toISOString().replace(/[-:.]/g, "");
  const runs = [[`${ago(60000)}-aaaa`, "op-by-op"], [`${ago(0)}-bbbb`, "root-replace"]];
  for (const [run, mode] of runs) {
    const dir = path.join(ui, "out", "ports", `Main.Home-${run}`);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "plan.json"), JSON.stringify(plan({ runId: run, mode })));
  }
  // a broken plan in another page's folder doesn't stop the report
  fs.mkdirSync(path.join(ui, "out", "ports", "odd-folder"), { recursive: true });
  fs.writeFileSync(path.join(ui, "out", "ports", "odd-folder", "plan.json"), "{ truncated");
  assert.equal(R.main(["Main.Home"], io), 0);
  assert.equal(out[0], `Port report: Main.Home (run ${runs[1][0]})`);
  out.length = 0;
  assert.equal(R.main([], io), 0, "no argument: the last 24 hours");
  assert.equal(out[0], `Port report: Main.Home (run ${runs[1][0]})`);
  assert.equal(R.main(["Main.Other"], io), 2);
  assert.equal(R.main([path.join(ui, "out", "ports", "odd-folder")], io), 2, "an unreadable run is exit 2, not a crash");
});
