#!/usr/bin/env node
// The checks that stop a commit (SPB-129): lint, when the project turns it on, and the project's own checks
// (preCommit.checks in .claude/mendix-project.json), in that order. Josh's pre-commit sweep runs it, and a
// hands-off run's Gate 6 green runs it before the commit (gate-result.mjs), so a failure there parks the run.
//
//   node project-checks.mjs [--workspace <dir>] [--base <commit>]
//                           [--lint-output <saved lint run>] [--base-lint-output <saved lint run of the base>]
//
// Lint (lint.enabled): builds mxcli's catalog in full mode, runs the project's lint command (lint-register.mjs
// --command), saves the output under .claude/state/pre-commit/, and checks it against the lint register.
// A finding stops the commit only when the change brought it: it is on something this change touched
// (change-set.mjs, against --base, default HEAD), the register doesn't accept it, and it wasn't there at the base.
// For the last part the app as it was at the base is unpacked from git into a temporary folder and linted with
// today's rules (only when a touched element has a finding and the change modified or deleted something).
// Findings already there, and findings elsewhere, are counted, not stopped on. A run the register can't trust
// (fast-mode catalog, no result, a register missing a reason) stops it too: a lint that couldn't see is not a
// clean one. --lint-output and --base-lint-output check saved runs instead of running mxcli.
//
// The project's checks: each { "name", "run", "cwd" } runs as a shell command in cwd (relative to the
// workspace, default the workspace), in order, and every one runs; one that exits non-zero stops the commit.
// The last lines of a failed check's output are shown.
//
// Exit codes: 0 nothing stops the commit; 1 something does (lines above); 2 bad usage or no workspace.

import { spawnSync } from "node:child_process";
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { findWorkspace, readSettings } from "../../../lib/settings.mjs";
import { changeSet, touches } from "./change-set.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REGISTER = resolve(HERE, "../../lint-toolkit/scripts/lint-register.mjs");

const argv = process.argv.slice(2);
const opts = {};
for (let i = 0; i < argv.length; i++) if (argv[i].startsWith("--")) opts[argv[i].slice(2)] = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : true;

const ws = findWorkspace(typeof opts.workspace === "string" ? opts.workspace : undefined);
const s = ws ? readSettings(ws) : null;
if (!s || s.error) { console.log(`NO PROJECT ${s && s.error ? s.error : "no .claude/mendix-project.json found"}`); process.exit(2); }

const out = (tag, msg) => console.log(`${(tag + " ").padEnd(10)}${msg}`);
const tail = (text, n = 15) => String(text || "").trimEnd().split(/\r?\n/).slice(-n).map((l) => `            | ${l}`).join("\n");
const stops = [];
const base = typeof opts.base === "string" ? opts.base : "HEAD";
// mxcli by name; MXCLI names another binary (the tests use it to stand for "not installed")
const MXCLI = process.env.MXCLI || "mxcli";

// A setting this script reads that is written wrongly falls back to its default (lint off, no checks), which
// would let the commit through unchecked: say so and stop.
for (const p of s.problems) {
  if (/^(lint|preCommit)[. ]/.test(p)) { out("SETTINGS", p); stops.push("a setting for the checks before a commit is written wrongly, so they can't run as the project meant"); }
}

// mxcli keeps its catalog in .mxcli/ beside the app file. In the checkout it must be ignored, or the change list
// and a commit (a hands-off run's commit.mjs adds everything) would carry it: before anything reads the checkout,
// add it to the checkout's own local exclude list, which never reaches history.
if (s.lint.enabled && s.checkoutDir && existsSync(s.checkoutDir)) {
  const ignored = spawnSync("git", ["-C", s.checkoutDir, "check-ignore", "-q", ".mxcli/catalog"], { encoding: "utf8" });
  if (ignored.status === 1) {
    const ex = spawnSync("git", ["-C", s.checkoutDir, "rev-parse", "--git-path", "info/exclude"], { encoding: "utf8" });
    const exclude = resolve(s.checkoutDir, (ex.stdout || "").trim());
    if (ex.status === 0) { mkdirSync(dirname(exclude), { recursive: true }); appendFileSync(exclude, "\n/.mxcli/\n"); out("LINT", `added /.mxcli/ (mxcli's catalog) to ${exclude}, so it never goes into a commit`); }
  }
}

// ---- lint ----
if (!s.lint.enabled) out("LINT", "off for this project (lint.enabled is not true)");
else {
  let cs = null;
  try {
    cs = await changeSet({ checkoutDir: s.checkoutDir, base });
    out("CHANGE", `${cs.units.length} model document(s) changed since ${base} (model on disk saved ${cs.saved || "unknown"})`);
  } catch (e) {
    out("CHANGE", `could not read the change set (${e.message}); every lint finding is treated as new on this change`);
  }
  const stateDir = join(ws, ".claude", "state", "pre-commit");
  const given = (k) => (typeof opts[k] === "string" ? resolve(opts[k]) : null);
  const now = given("lint-output") ? { file: given("lint-output") } : lint(s.mprPath, join(stateDir, "lint.txt"), "the app now");
  const nowRes = now.error ? null : register(now.file, true);
  if (now.error) { out("LINT", `NOT RUN: ${now.error}. Lint is on for this project, so this stops the commit until it runs.`); stops.push("lint did not run"); }
  else if (nowRes.untrusted) stops.push("the lint run or the register can't be trusted");
  if (nowRes && !nowRes.untrusted) {
    // a finding with no element can't be placed, so it counts as on the change (the base comparison still applies)
    const onChange = nowRes.findings.filter((f) => !cs || !f.element || touches(cs.touched, f.element));
    // A finding on a touched element stops the commit only when the change brought it: lint the app as it was
    // at the base too, and leave out what was already there. Only done when there is something to compare.
    let before = null;
    if (onChange.length && cs && cs.units.some((u) => u.status !== "ADDED")) {
      const was = given("base-lint-output") ? { file: given("base-lint-output") } : lintBase(cs, join(stateDir, "lint-base.txt"));
      const wasRes = was.error ? null : register(was.file, false);
      if (!wasRes || wasRes.untrusted) out("LINT", `could not lint the app as it was at ${base} (${was.error || "the run can't be trusted"}); every finding on this change is treated as new`);
      else before = new Set(wasRes.findings.map(key));
    }
    const brought = onChange.filter((f) => !before || !before.has(key(f)));
    const already = onChange.length - brought.length;
    for (const f of brought) out("FINDING", `${f.rule} ${f.element} -- ${f.text}`);
    if (nowRes.run) out("LINT", nowRes.run);
    out("LINT", `${brought.length} new finding(s) on this change not accepted in ${s.lint.register}` +
      `${already ? `; ${already} on touched elements were already there at ${base}` : ""}` +
      `; ${nowRes.findings.length - onChange.length} elsewhere in the app. Only the new ones stop the commit.`);
    if (brought.length) stops.push(`${brought.length} new lint finding(s) on this change: fix each, or accept it in ${s.lint.register} with its reason`);
  }
}

function key(f) { return `${f.rule}|${f.element}|${f.text}`; }

// Run mxcli lint on an app file and save the output. { file } or { error }.
function lint(mprPath, file, what) {
  const which = spawnSync(process.platform === "win32" ? "where" : "which", [MXCLI], { encoding: "utf8" });
  if (which.error) return { error: `couldn't look for mxcli (${which.error.message})` };
  if (which.status !== 0) return { error: "mxcli is not installed on this machine" };
  if (!mprPath) return { error: `no .mpr found in ${s.checkoutDir}` };
  // mxcli can't open a Windows path written with backslashes, and its catalog cache is keyed on the path
  // string, so the search and the lint use the same forward-slash path.
  const mpr = mprPath.replace(/\\/g, "/");
  // a full catalog first: lint builds a fast one when the cache is stale, and fast mode hides access rules
  spawnSync(MXCLI, ["search", "anything", "-q", "--format", "names", "-p", mpr], { encoding: "utf8", cwd: ws, timeout: 600000 });
  const args = ["lint", "-p", mpr, ...s.lint.exclude.flatMap((m) => ["--exclude", m])];
  const r = spawnSync(MXCLI, args, { encoding: "utf8", cwd: ws, timeout: 900000, maxBuffer: 1 << 28 });
  if (r.error) return { error: `mxcli lint failed to start (${r.error.message})` };
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${r.stdout || ""}${r.stderr || ""}`);
  out("LINT", `${what}: mxcli ${args.map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(" ")}  → ${file}`);
  return { file };
}

// The app as it was at the base, unpacked from git into a temporary folder (the .mpr and mprcontents only), linted.
function lintBase(cs, file) {
  const mprName = s.mprPath ? s.mprPath.split(/[/\\]/).pop() : null;
  if (!mprName) return { error: "no .mpr" };
  const tmp = mkdtempSync(join(tmpdir(), "pre-commit-base-"));
  try {
    const tar = join(tmp, "base.tar");
    const a = spawnSync("git", ["-C", cs.checkout, "archive", "--format=tar", "-o", tar, cs.sha, "--", mprName, "mprcontents"], { encoding: "utf8" });
    if (a.status !== 0) return { error: `git archive failed: ${(a.stderr || "").trim()}` };
    const app = join(tmp, "app");
    mkdirSync(app);
    // relative paths: Git's GNU tar reads "C:" in a path as a remote host
    const x = spawnSync("tar", ["-xf", "base.tar", "-C", "app"], { encoding: "utf8", cwd: tmp });
    if (x.status !== 0) return { error: `tar failed: ${(x.stderr || "").trim()}` };
    // mxcli loads the project's own rules from .claude/lint-rules beside the app file: lint the old app with
    // today's rules, so a difference is the change's, not a rule's
    const rules = join(s.checkoutDir, ".claude", "lint-rules");
    if (existsSync(rules)) cpSync(rules, join(app, ".claude", "lint-rules"), { recursive: true });
    return lint(join(app, mprName), file, `the app at ${cs.base} (${cs.sha.slice(0, 8)})`);
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

// Check a saved lint run against the register: the findings it doesn't accept, and whether the run can be trusted.
function register(file, say) {
  if (!existsSync(file)) { if (say) out("LINT", `NOT RUN: no saved run at ${file}`); return { untrusted: true, findings: [] }; }
  const r = spawnSync(process.execPath, [REGISTER, "--workspace", ws, "--output", file], { encoding: "utf8" });
  const lines = (r.stdout || "").split(/\r?\n/).filter(Boolean);
  const findings = [];
  for (const l of lines) {
    const m = l.match(/^FINDING\s+(\S+)\s+(\S*)\s+--\s+(.*)$/);
    if (m) findings.push({ rule: m[1], element: m[2], text: m[3] });
    else if (say && !/^(RESULT|OFF|RUN|EXCLUDED)\b/.test(l)) out("LINT", l.trim());
  }
  const untrusted = r.status === 1 || r.status === 2;
  if (untrusted && say) out("LINT", `CAN'T TRUST the run or the register (lint-register.mjs exit ${r.status}, lines above). Fix that and run again; it is not a clean lint.`);
  const run = lines.find((l) => /^RUN\b/.test(l));
  return { untrusted, findings, run: run ? run.replace(/^RUN\s+/, "") : null };
}

// ---- the project's own checks ----
const checks = s.preCommit.checks;
if (!checks.length) out("CHECKS", "none set for this project (preCommit.checks)");
for (const c of checks) {
  const cwd = resolve(ws, c.cwd || ".");
  if (!existsSync(cwd)) { out("FAIL", `${c.name}: its folder ${cwd} doesn't exist`); stops.push(`${c.name} could not run`); continue; }
  const started = Date.now();
  const r = spawnSync(c.run, { shell: true, cwd, encoding: "utf8", timeout: 1800000, maxBuffer: 1 << 28, env: { ...process.env, CLAUDE_PROJECT_DIR: ws } });
  const secs = Math.round((Date.now() - started) / 1000);
  if (r.status === 0) out("PASS", `${c.name} (${secs}s): ${c.run}`);
  else {
    const why = r.error ? r.error.message : r.signal ? `stopped by ${r.signal}` : `exit ${r.status}`;
    out("FAIL", `${c.name} (${why}, ${secs}s): ${c.run}  in ${cwd}`);
    console.log(tail(`${r.stdout || ""}${r.stderr || ""}`));
    stops.push(`${c.name} failed`);
  }
}

if (stops.length) { out("RESULT", `STOP: the commit should not go out. ${stops.join("; ")}.`); process.exit(1); }
out("RESULT", "nothing here stops the commit");
