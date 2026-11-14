// Records how Gate 4 (review) or Gate 5 (prove) ended for the current ticket, in <workspace>/.claude/state/autonomous/tickets/<id>-gates.json,
// which box-commit and box-merge read (SPB-071). Run it as the last step of each gate.
// (Gate numbers since SPB-265, 2026-11-13: review was Gate 5 and verify Gate 6 before, recorded as "5" and "6". The
// file now carries a version marker (gates-file.mjs); one without it is started afresh here and never passes
// commit.mjs or merge.mjs, so an old run's results are asked for again rather than misread.)
//   node gate-result.mjs 4 green | red "<reason>"   Gate 4's verdict: every finding fixed or dismissed with evidence
//   node gate-result.mjs 5 green | red "<reason>"   Gate 5: "green" also runs the checks that stop a commit
//                                                       (pre-commit-check/scripts/project-checks.mjs: lint, the
//                                                       project's preCommit.checks) and `mx check` itself, and
//                                                       records red instead if either fails, so a green Gate 5
//                                                       can't skip them
// Each result is pinned to a fingerprint of the checkout's files (tracked and untracked, ignored ones left out), so
// box-commit refuses a result recorded before the app last changed.
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cfg, currentTicket } from "./approvals.mjs";
import { GATES_VERSION } from "./gates-file.mjs";

const MX = cfg.mx;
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
  const [gate, verdict, ...why] = process.argv.slice(2);
  const reason = why.join(" ").trim();
  try {
    const ticket = currentTicket();
    if (!ticket) throw new Error("no current ticket (start.mjs)");
    if (!["4", "5"].includes(gate) || !["green", "red"].includes(verdict)) throw new Error('Usage: node gate-result.mjs 4|5 green | red "<reason>"');
    if (verdict === "red" && !reason) throw new Error("a red result needs its reason");
    let result = verdict === "green" ? "green" : `red: ${reason}`;
    // Gate 5 green also runs the checks that stop a commit (SPB-129): lint when the project turns it on, and its
    // own preCommit.checks. First, so anything they leave behind is in the fingerprint below.
    if (gate === "5" && verdict === "green") {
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
      const r = spawnSync(MX, ["check", path.join(cfg.checkout, mpr)], { encoding: "utf8" });
      const last = (r.stdout + r.stderr).trim().split("\n").pop();
      if (r.status !== 0) result = `red: mx check failed (exit ${r.status}): ${last}`;
      else if (fingerprint() !== tree) result = "red: the files changed while mx check ran (is Studio Pro still writing?); run Gate 5 again";
      else console.log(`mx check: ${last}`);
    }
    const file = gatesFile(ticket);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    // a file from before the six gates (no version marker) is started afresh, so an old "5" (the old review) can never
    // stand in for the new Gate 5 beside a new "4"
    const old = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null;
    const gates = old && old.version === GATES_VERSION ? old : { version: GATES_VERSION };
    Object.assign(gates, { [gate]: result, [`${gate}_at`]: new Date().toISOString(), [`${gate}_tree`]: tree });
    fs.writeFileSync(file, JSON.stringify(gates, null, 2) + "\n");
    console.log(`${ticket} Gate ${gate}: ${result} (files ${gates[`${gate}_tree`].slice(0, 10)})`);
    if (result !== "green") process.exit(1);
  } catch (e) { console.error(e.message); process.exit(1); }
}
