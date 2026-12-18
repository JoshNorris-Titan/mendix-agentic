// Records how Gate 4 (review) or Gate 5 (prove) ended for the current ticket, in <workspace>/.claude/state/autonomous/tickets/<id>-gates.json,
// which box-commit and box-merge read. Run it as the last step of each gate.
// (Gate numbers since 2026-11-13: review was Gate 5 and verify Gate 6 before, recorded as "5" and "6". The
// file now carries a version marker (gates-file.mjs); one without it is started afresh here and never passes
// commit.mjs or merge.mjs, so an old run's results are asked for again rather than misread.)
//   node gate-result.mjs 4 green | red "<reason>"   Gate 4's verdict: every finding fixed or dismissed with evidence
//   node gate-result.mjs 5 green | red "<reason>"   Gate 5: "green" also runs the checks that stop a commit
//                                                       (pre-commit-check/scripts/project-checks.mjs: lint, the
//                                                       project's preCommit.checks) and `mx check` itself, and
//                                                       records red instead if either fails, so a green Gate 5
//                                                       can't skip them. First it asks whether the unit tests
//                                                       ran clean after Gate 4 (run-unit-tests.mjs's record):
//                                                       if not, Gate 5 is red and the run parks, unless the
//                                                       change has no logic (SPB-106, unit-gate.mjs). A run
//                                                       whose tests can't be proven (exit 3) passes, noted,
//                                                       when the module counted at least one test.
//   node gate-result.mjs 5 green --no-logic "<why>"     no clean unit-test run and the change is wording or
//                                                       styling only (rules/logic-or-wording.md); refused unless
//                                                       every recorded review tier is cosmetic: the plan's, and
//                                                       work/autonomous/<T>-decisions.md's, which must exist,
//                                                       hold a tier line, and name no logic or risk tier on any
//                                                       line ("cosmetic / logic" and "cosmetic: no logic" both
//                                                       refuse, SPB-112). Green, with "unit tests not run clean" and the
//                                                       reason noted as "5_note". The reason is one quoted
//                                                       argument, not starting with "-".
// Any other words after green are refused.
// mx: the one in the project's Studio Pro install folder (config.mjs), or MENDIX_MX when it is set, for a machine whose
// Studio Pro isn't where the suite looks (SPB-113). MENDIX_MX wins when set; one that points at no file makes Gate 5
// red, saying so, as a missing mx does.
// Each result is pinned to a fingerprint of the checkout's files (tracked and untracked, ignored ones left out), so
// box-commit refuses a result recorded before the app last changed.
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cfg, currentTicket, planPath } from "./approvals.mjs";
import { GATES_VERSION } from "./gates-file.mjs";
import { readRecord, tiers, unitTestVerdict } from "./unit-gate.mjs";

// { mx, from, missing }: missing says why that mx can't run, or is null
export function mxPath(env = process.env, installed = cfg.mx) {
  const given = (env.MENDIX_MX ?? "").trim().replace(/^"(.*)"$/, "$1");
  if (!given) return { mx: installed, from: "the Studio Pro install folder", missing: fs.existsSync(installed) ? null : `${installed} isn't there (is Studio Pro installed at this version? set MENDIX_MX to point at mx.exe)` };
  const mx = path.resolve(given);
  let isFile = false;
  try { isFile = fs.statSync(mx).isFile(); } catch {}
  return { mx, from: "MENDIX_MX", missing: isFile ? null : `MENDIX_MX is set to ${given}, which ${fs.existsSync(mx) ? "isn't a file" : "points at nothing"}` };
}
const here = path.dirname(fileURLToPath(import.meta.url));

// the git tree id the checkout's working files would have if added now (a temporary index, so nothing is staged)
export function fingerprint(checkout = cfg.checkout) {
  const index = path.join(os.tmpdir(), `box-fp-${process.pid}-${Date.now()}`);
  const env = { ...process.env, GIT_INDEX_FILE: index };
  try {
    execFileSync("git", ["-C", checkout, "read-tree", "HEAD"], { env });
    execFileSync("git", ["-C", checkout, "add", "-A"], { env, stdio: "ignore" });
    return execFileSync("git", ["-C", checkout, "write-tree"], { env, encoding: "utf8" }).trim();
  } finally { fs.rmSync(index, { force: true }); }
}

export const gatesFile = (ticket) => path.join(path.dirname(cfg.currentTicketFile), "tickets", `${ticket}-gates.json`);

const cli = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (cli) {
  const argv = process.argv.slice(2);
  const nl = argv.indexOf("--no-logic");
  // the reason is the one argument after --no-logic; a missing one (or another flag in its place) is ""
  const noLogic = nl < 0 ? undefined : (argv.splice(nl, 2)[1] ?? "");
  const [gate, verdict, ...why] = argv;
  const reason = why.join(" ").trim();
  try {
    const ticket = currentTicket();
    if (!ticket) throw new Error("no current ticket (start.mjs)");
    if (!["4", "5"].includes(gate) || !["green", "red"].includes(verdict)) throw new Error('Usage: node gate-result.mjs 4|5 green | red "<reason>"');
    if (verdict === "red" && !reason) throw new Error("a red result needs its reason");
    if (noLogic !== undefined && !(gate === "5" && verdict === "green")) throw new Error("--no-logic goes only with gate-result.mjs 5 green");
    if (noLogic !== undefined && (!noLogic.trim() || noLogic.trim().startsWith("-"))) throw new Error('--no-logic needs its reason, in quotes: --no-logic "<what the change touched, and why none of it is logic>"');
    if (verdict === "green" && why.length) throw new Error(`unexpected words after green: ${why.join(" ")}${noLogic !== undefined ? '. Put the whole --no-logic reason in one pair of quotes' : ""}`);
    let result = verdict === "green" ? "green" : `red: ${reason}`;
    const file = gatesFile(ticket);
    const old = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null;
    // Gate 5 green needs the unit tests run since Gate 4, unless the change has no logic (SPB-106)
    let note = null;
    if (gate === "5" && verdict === "green") {
      // every tier recorded for the change: the plan's forecast, then Gate 3's re-pick and the reviewers' TIER lines
      // in the decisions file (read failing closed: a missing file, or a line naming a logic tier, refuses --no-logic)
      const plan = planPath(ticket);
      const decisionsFile = path.join(cfg.workspace, "work", "autonomous", `${ticket}-decisions.md`);
      const u = unitTestVerdict({
        unitOff: cfg.settings?.tests?.unit === false,
        record: readRecord(cfg.workspace),
        since: old && old.version === GATES_VERSION ? old["4_at"] ?? null : null,
        planTiers: fs.existsSync(plan) ? tiers(fs.readFileSync(plan, "utf8")) : [],
        decisions: fs.existsSync(decisionsFile) ? { from: `work/autonomous/${ticket}-decisions.md`, text: fs.readFileSync(decisionsFile, "utf8") } : null,
        noLogic,
      });
      if (!u.ok) result = `red: ${u.reason}`;
      else {
        if (u.info) console.log(u.info);
        if (u.note) { note = u.note; console.log(note); }
      }
    }
    // Gate 5 green also runs the checks that stop a commit: lint when the project turns it on, and its
    // own preCommit.checks. First, so anything they leave behind is in the fingerprint below.
    if (gate === "5" && result === "green") {
      const pc = spawnSync(process.execPath, [path.join(here, "../../pre-commit-check/scripts/project-checks.mjs"), "--workspace", cfg.workspace], { encoding: "utf8" });
      process.stdout.write(pc.stdout || "");
      if (pc.status !== 0) {
        const last = (pc.stdout || pc.stderr || "").trim().split("\n").pop().replace(/^RESULT\s+/, "");
        result = `red: the checks before a commit stopped it (project-checks.mjs exit ${pc.status}): ${last}`;
      }
    }
    // the fingerprint is of the files the check saw: taken before mx check, and red if they changed while it ran
    const tree = fingerprint();
    if (gate === "5" && result === "green") {
      const mpr = fs.readdirSync(cfg.checkout).find((f) => f.endsWith(".mpr"));
      const mx = mxPath();
      if (mx.from === "MENDIX_MX") console.log(`mx: ${mx.mx} (from MENDIX_MX)`);
      // mx missing (Studio Pro not installed at that version, or MENDIX_MX pointing at nothing): say so rather than run it
      const r = mx.missing ? { status: null, error: new Error(mx.missing) } : spawnSync(mx.mx, ["check", path.join(cfg.checkout, mpr)], { encoding: "utf8" });
      const last = r.error ? r.error.message : `${r.stdout ?? ""}${r.stderr ?? ""}`.trim().split("\n").pop();
      if (r.status !== 0) result = `red: mx check failed (exit ${r.status}): ${last}`;
      else if (fingerprint() !== tree) result = "red: the files changed while mx check ran (is Studio Pro still writing?); run Gate 5 again";
      else console.log(`mx check: ${last}`);
    }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    // a file from before the six gates (no version marker) is started afresh, so an old "5" (the old review) can never
    // stand in for the new Gate 5 beside a new "4"
    const gates = old && old.version === GATES_VERSION ? old : { version: GATES_VERSION };
    Object.assign(gates, { [gate]: result, [`${gate}_at`]: new Date().toISOString(), [`${gate}_tree`]: tree });
    if (note) gates[`${gate}_note`] = note; else delete gates[`${gate}_note`];
    fs.writeFileSync(file, JSON.stringify(gates, null, 2) + "\n");
    console.log(`${ticket} Gate ${gate}: ${result} (files ${gates[`${gate}_tree`].slice(0, 10)})`);
    if (result !== "green") process.exit(1);
  } catch (e) { console.error(e.message); process.exit(1); }
}
