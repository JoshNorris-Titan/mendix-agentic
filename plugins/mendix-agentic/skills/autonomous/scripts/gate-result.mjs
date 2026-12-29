// Records how the Code Reviewer or the QA Tester ended for the current ticket, in <workspace>/.claude/state/autonomous/tickets/<id>-gates.json,
// which box-commit and box-merge read. Run it as the last step of each role.
// (The file carries a version marker, gates-file.mjs; an older one, with numbered gates, is started afresh here and never
// passes commit.mjs or merge.mjs, so an old run's results are asked for again rather than misread.)
//   node gate-result.mjs code-reviewer green | red "<reason>"
//                                                       the review's verdict: every finding fixed or dismissed with evidence
//   node gate-result.mjs qa-tester green | red "<reason>"
//                                                       QA: "green" also runs the checks that stop a commit
//                                                       (pre-commit-check/scripts/project-checks.mjs: lint, the
//                                                       project's preCommit.checks) and `mx check` itself, and
//                                                       records red instead if either fails, so a green QA result
//                                                       can't skip them. First it asks whether the unit tests
//                                                       ran clean after the review (run-unit-tests.mjs's record):
//                                                       if not, QA is red and the run parks, unless the
//                                                       change has no logic (SPB-106, unit-gate.mjs). A run
//                                                       whose tests can't be proven (exit 3) passes, noted,
//                                                       when the module counted at least one test.
//   node gate-result.mjs qa-tester green --no-logic "<why>"
//                                                       no clean unit-test run and the change is wording or
//                                                       styling only (rules/logic-or-wording.md); refused unless
//                                                       every recorded review tier is cosmetic: the plan's, and
//                                                       work/autonomous/<T>-decisions.md's, which must exist,
//                                                       hold a tier line, and name no logic or risk tier on any
//                                                       line ("cosmetic / logic" and "cosmetic: no logic" both
//                                                       refuse, SPB-112). Green, with "unit tests not run clean" and the
//                                                       reason noted as "qa-tester_note". The reason is one quoted
//                                                       argument, not starting with "-".
// Any other words after green are refused.
// code-reviewer green first has the app saved when its Studio Pro is open (save-app.ps1 -ForCommit, SPB-301): a document it takes
// for unsaved, though it is on disk, would be saved by the next start, close or commit, which changes the .mpr and makes the
// review one of other files. That save is a help, never a condition: when it can't be made or settled, the result is green
// with a note, and commit.mjs still refuses files that changed since. Two things make it red: a file other than the .mpr
// changed, or something in the .mpr did that no other file shows, a document moved to another folder say (SPB-309; in an app
// with everything in its .mpr, that file): it was unsaved, so nobody reviewed it; or a window the save
// opened is still open. Up to 4 minutes in all.
// mx: config.mjs's (lib/mx-path.mjs): MENDIX_MX when it is set, else the one in the project's Studio Pro install folder
// (SPB-113). One that can't run makes QA red, saying why.
// Each result is pinned to a fingerprint of the checkout's files (tracked and untracked, ignored ones left out), so
// box-commit refuses a result recorded before the app last changed. A generated action file that a start wrote
// by itself, and nobody changed since, counts as it is in the last commit (set-aside.mjs, SPB-299), so a start between two
// results doesn't make the first one stale. Any other change to one does.
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { clearModelWrites } from "../../../lib/model-writes.mjs";
import { cfg, currentTicket, planPath } from "./approvals.mjs";
import { GATES, GATES_VERSION, GATE_NAMES } from "./gates-file.mjs";
import { mprOnlyChanges } from "../../pre-commit-check/scripts/change-set.mjs";
import { rewritten, ticketOf } from "./set-aside.mjs";
import { readRecord, tiers, unitTestVerdict } from "./unit-gate.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));

// the git tree id the checkout's working files would have if added now (a temporary index, so nothing is staged), with
// the files in asCommitted as the last commit has them
export function fingerprint(checkout = cfg.checkout, asCommitted = []) {
  const index = path.join(os.tmpdir(), `box-fp-${process.pid}-${Date.now()}`);
  const env = { ...process.env, GIT_INDEX_FILE: index };
  try {
    execFileSync("git", ["-C", checkout, "read-tree", "HEAD"], { env });
    execFileSync("git", ["-C", checkout, "add", "-A"], { env, stdio: "ignore" });
    if (asCommitted.length) execFileSync("git", ["-C", checkout, "--literal-pathspecs", "restore", "--staged", "--source=HEAD", "--pathspec-from-file=-", "--pathspec-file-nul"], { env, input: asCommitted.join("\0") });
    return execFileSync("git", ["-C", checkout, "write-tree"], { env, encoding: "utf8" }).trim();
  } finally { fs.rmSync(index, { force: true }); }
}

// the pid of the Studio Pro that has this app open, or null
function openIn(mpr) {
  let pid; try { pid = Number(JSON.parse(fs.readFileSync(`${mpr}.lock`, "utf8").replace(/^\uFEFF/, "")).ProcessId); } catch { return null; }
  if (!pid) return null;
  const r = spawnSync("tasklist", ["/FI", `PID eq ${pid}`, "/NH", "/FO", "CSV"], { encoding: "utf8", windowsHide: true });
  return r.error || r.status !== 0 || /^"studiopro\.exe"/im.test(r.stdout) ? pid : null; // not known: taken as open
}

const mprOf = () => path.join(cfg.checkout, fs.readdirSync(cfg.checkout).find((f) => f.endsWith(".mpr")));
// the files that differ between two fingerprints, as paths in the checkout's folder
const changedBetween = (a, b) => a === b ? [] : execFileSync("git", ["-C", cfg.checkout, "diff-tree", "-r", "-z", "--no-renames", "--name-only", "--relative", a, b], { encoding: "utf8", maxBuffer: 1 << 28 }).split("\0").filter(Boolean);
// The save before the review's green: { ok, open, said }. The input lock held by another agent is tried again for 30 s. The script
// ends by itself about 10 s after -Seconds; the limit here is well past that, so it isn't stopped with the Commit window open
function saveFirst(mpr) {
  for (let t0 = Date.now(), at = t0; ; at = Date.now(), Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 3000)) {
    const r = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(here, "save-app.ps1"), "-Mpr", mpr, "-StateDir", path.join(cfg.workspace, ".claude", "state"), "-ForCommit", "-Seconds", "150"], { encoding: "utf8", windowsHide: true, timeout: 200000 });
    const out = `${r.stdout ?? ""}${r.stderr ?? ""}`.trim().replace(/\s+/g, " ").replace(/ At [A-Z]:\\.*/, "");   // whole: what follows is decided on it, and it names the documents
    if (r.status !== 0 && /refused: another agent/.test(out) && Date.now() - t0 < 27000) continue;
    const said = r.error?.code === "ETIMEDOUT" ? `stopped after 200 s, so Studio Pro's Commit window may still be open. ${out}`.trim() : r.error?.message || out || `it said nothing (exit ${r.status})`;
    if (r.status === 0) clearModelWrites(mpr, at);   // Studio Pro asks about none of them now (SPB-328)
    return { ok: r.status === 0, open: r.status !== 0 && /LOOK AT STUDIO PRO:|Commit window may still be open/.test(said), said };
  }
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
    if (!GATES.includes(gate) || !["green", "red"].includes(verdict)) throw new Error('Usage: node gate-result.mjs code-reviewer|qa-tester green | red "<reason>"');
    if (verdict === "red" && !reason) throw new Error("a red result needs its reason");
    if (noLogic !== undefined && !(gate === "qa-tester" && verdict === "green")) throw new Error("--no-logic goes only with gate-result.mjs qa-tester green");
    if (noLogic !== undefined && (!noLogic.trim() || noLogic.trim().startsWith("-"))) throw new Error('--no-logic needs its reason, in quotes: --no-logic "<what the change touched, and why none of it is logic>"');
    if (verdict === "green" && why.length) throw new Error(`unexpected words after green: ${why.join(" ")}${noLogic !== undefined ? '. Put the whole --no-logic reason in one pair of quotes' : ""}`);
    let result = verdict === "green" ? "green" : `red: ${reason}`;
    const file = gatesFile(ticket);
    const old = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null;
    // QA green needs the unit tests run since the review, unless the change has no logic (SPB-106)
    let note = null;
    if (gate === "qa-tester" && verdict === "green") {
      // every tier recorded for the change: the plan's forecast, then the Developer's re-pick and the reviewers' TIER lines
      // in the decisions file (read failing closed: a missing file, or a line naming a logic tier, refuses --no-logic)
      const plan = planPath(ticket);
      const decisionsFile = path.join(cfg.workspace, "work", "autonomous", `${ticket}-decisions.md`);
      const u = unitTestVerdict({
        unitOff: cfg.settings?.tests?.unit === false,
        record: readRecord(cfg.workspace),
        since: old && old.version === GATES_VERSION ? old["code-reviewer_at"] ?? null : null,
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
    let before = null;
    if (gate === "code-reviewer" && result === "green" && openIn(mprOf())) {
      before = fingerprint();
      const s = saveFirst(mprOf()); console.log(`save-app.ps1 -ForCommit: ${s.said}`);
      if (s.open) result = `red: a window the save before this result opened may still be open in Studio Pro: ${s.said}. Close it there with Cancel, never Commit (one that is Committing or Pushing: let it finish), then run gate-result.mjs code-reviewer green again; the review itself stands`;
      else if (!s.ok) { note = `the app couldn't be saved first (${s.said}). If Studio Pro still counts a document as unsaved, the next start, close or commit saves it, and commit.mjs then refuses: record the review again, and QA after it`; console.log(`note: ${note}`); }
    }
    // QA green also runs the checks that stop a commit: lint when the project turns it on, and its
    // own preCommit.checks. First, so anything they leave behind is in the fingerprint below.
    if (gate === "qa-tester" && result === "green") {
      const pc = spawnSync(process.execPath, [path.join(here, "../../pre-commit-check/scripts/project-checks.mjs"), "--workspace", cfg.workspace], { encoding: "utf8" });
      process.stdout.write(pc.stdout || "");
      if (pc.status !== 0) {
        const last = (pc.stdout || pc.stderr || "").trim().split("\n").pop().replace(/^RESULT\s+/, "");
        result = `red: the checks before a commit stopped it (project-checks.mjs exit ${pc.status}): ${last}`;
      }
    }
    // the fingerprint is of the files the check saw: taken before mx check, and red if they changed while it ran
    const aside = async () => (await rewritten(ticketOf(cfg, ticket))).aside, own = await aside(), tree = fingerprint(cfg.checkout, own);
    // what that save wrote besides the .mpr was only in Studio Pro's memory when the review read the files. Compared after the
    // result's own fingerprint, so nothing falls between the two
    if (before) {
      const single = !fs.existsSync(path.join(cfg.checkout, "mprcontents")), mpr = path.basename(mprOf());
      const saved = fingerprint(), changed = changedBetween(before, saved), late = changed.filter((f) => single || f !== mpr);
      // the .mpr's own transaction number changes with every save; anything else in it that no file above shows is named
      if (!single && changed.includes(mpr)) late.push(...await mprOnlyChanges({ checkoutDir: cfg.checkout, mpr, before, after: saved, changed }));
      if (late.length) { note = null; result = `red: saved only now, not reviewed: ${late.map((f) => f === ".gitignore" ? `${f} (Studio Pro adds its own lines to it when its Commit window opens; the known ones are taken back, so look at what is left)` : f).join(", ")}. Review ${late.length === 1 ? "it" : "them"} again, then record the result again${result.startsWith("red: ") ? `. Also: ${result.slice(5)}` : ""}`; }
    }
    if (own.length) console.log(`${own.length} generated file(s) Studio Pro rewrote by itself aren't part of this result`);
    if (gate === "qa-tester" && result === "green") {
      const mpr = fs.readdirSync(cfg.checkout).find((f) => f.endsWith(".mpr"));
      const mx = { mx: cfg.mx, from: cfg.mxFrom, missing: cfg.mxMissing };
      if (mx.from === "MENDIX_MX") console.log(`mx: ${mx.mx} (from MENDIX_MX)`);
      // mx missing (Studio Pro not installed at that version, or MENDIX_MX pointing at nothing): say so rather than run it
      const r = mx.missing ? { status: null, error: new Error(mx.missing) } : spawnSync(mx.mx, ["check", path.join(cfg.checkout, mpr)], { encoding: "utf8" });
      const last = r.error ? r.error.message : `${r.stdout ?? ""}${r.stderr ?? ""}`.trim().split("\n").pop();
      if (r.status !== 0) result = `red: mx check failed (exit ${r.status}): ${last}`;
      else if (fingerprint(cfg.checkout, await aside()) !== tree) result = "red: the files changed while mx check ran (is Studio Pro still writing?); run QA again";
      else console.log(`mx check: ${last}`);
    }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    // a file from an older version is started afresh, so an old result can never stand in for another role's
    const gates = old && old.version === GATES_VERSION ? old : { version: GATES_VERSION };
    Object.assign(gates, { [gate]: result, [`${gate}_at`]: new Date().toISOString(), [`${gate}_tree`]: tree });
    if (note) gates[`${gate}_note`] = note; else delete gates[`${gate}_note`];
    fs.writeFileSync(file, JSON.stringify(gates, null, 2) + "\n");
    console.log(`${ticket} ${GATE_NAMES[gate]}: ${result} (files ${gates[`${gate}_tree`].slice(0, 10)})`);
    if (result !== "green") process.exit(1);
  } catch (e) { console.error(e.message); process.exit(1); }
}
