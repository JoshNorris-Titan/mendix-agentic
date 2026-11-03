/**
 * `npm run prune:ports` — keep-last-N-per-page retention for `out/ports/`.
 *
 * DRY RUN BY DEFAULT, like `port` itself: it prints what it would delete and stops. `--apply`
 * deletes. `out/` is gitignored, so this is disk and noise, never repo weight.
 *
 * WHY THIS IS NOT JUST `rm -rf`. A port run's `ledger.json` is the **revert artifact** — the whole
 * `pg_read_page` before-value, and the only thing over MCP that can put a page back (translator/
 * port/cli.ts says so out loud: "the ledger is the ONLY MCP revert artifact, so it may not depend
 * on the write succeeding"). Deleting the wrong one turns a recoverable port into a git-only
 * recovery, with Studio Pro closed and a `.mxunit` checked out by hand. So the rule is not "keep
 * N": it is "keep N, and never the following, whatever N says".
 *
 * FOUR PINS. A run is kept regardless of age when it is:
 *   1. THE NEWEST RUN FOR ITS PAGE. Even at `--keep 0`. It is the most recent thing anyone did to
 *      that page and the first thing they will look for.
 *   2. THE NEWEST APPLIED RUN FOR ITS PAGE. `outcome.json` with `applied: true` means the model was
 *      written; its ledger is the standing undo for the page AS IT IS NOW. An older applied run's
 *      ledger reverts to a state a later port already overwrote, so only the newest is pinned.
 *   3. NOT SETTLED. `run.log` is written on every terminating path in `cli.ts` — the dry run, the
 *      success and the throw — so a run dir with no `run.log` is one whose process DIED, and
 *      cli.ts's own throw handler says the model may have been written. Also unsettled: an
 *      `outcome.json` that records a throw, or that does not parse. Never delete an unknown.
 *   4. CARRYING A FILE THIS SCRIPT DOES NOT RECOGNISE. `port` writes exactly plan.json,
 *      ledger.json, run.log and outcome.json. Anything else in the directory was put there by a
 *      person, and a retention sweep is not allowed to throw away a person's notes.
 * A directory whose `plan.json` is missing or unparseable is pinned too — it cannot be attributed
 * to a page, so it cannot be ranked, so it is not a candidate.
 *
 * WHY N = 3 BY DEFAULT, measured on this host (2026-09-19, 21 runs over 8 pages): every page that
 * was actually ported has a run history of exactly three — two dry runs and the `--apply` that
 * followed them — which is the shape `main/CLAUDE.md` prescribes ("Dry run first, always"). N = 3
 * is therefore the smallest N that keeps a completed port together with the plan it was read from.
 * `--keep 1` and `--keep 5` are there for when that stops being true; the pins hold at any N.
 *
 * WHERE IT RUNS: here, and only here. Nothing prunes during or after a port run, and no unrelated
 * command deletes a ledger as a side effect — the one failure mode that would make this rule worse
 * than the 44 MB it saves.
 *
 * Exit: 0 · 2 usage.
 */
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { UI_ROOT } from "../src/config.ts";

const KNOWN_FILES = new Set(["plan.json", "ledger.json", "run.log", "outcome.json"]);

const argv = process.argv.slice(2);
const apply = argv.includes("--apply");
const rest = argv.filter((a) => a !== "--apply");
let keep = 3;
for (let i = 0; i < rest.length; i++) {
  if (rest[i] === "--keep") {
    const n = Number(rest[i + 1]);
    if (!Number.isInteger(n) || n < 0) {
      console.error(`--keep needs a whole number >= 0, got ${JSON.stringify(rest[i + 1])}`);
      process.exit(2);
    }
    keep = n;
    i++;
  } else {
    console.error(`usage: prune:ports [--keep N] [--apply]\n  unknown argument: ${rest[i]}`);
    process.exit(2);
  }
}

const portsDir = resolve(UI_ROOT, "out", "ports");
if (!existsSync(portsDir)) {
  console.log(`prune:ports: nothing to do — ${portsDir} does not exist`);
  process.exit(0);
}

/** Bytes under a directory, recursively. */
function sizeOf(dir) {
  let total = 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const full = resolve(dir, e.name);
    total += e.isDirectory() ? sizeOf(full) : statSync(full).size;
  }
  return total;
}

const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/** One run directory, read and classified. Nothing here deletes; `pin` is why it would not be. */
const runs = [];
for (const e of readdirSync(portsDir, { withFileTypes: true })) {
  if (!e.isDirectory()) continue;
  const dir = resolve(portsDir, e.name);
  const entries = readdirSync(dir, { withFileTypes: true });
  const run = { name: e.name, dir, bytes: sizeOf(dir), pins: [] };

  let plan;
  try {
    plan = JSON.parse(readFileSync(resolve(dir, "plan.json"), "utf8"));
  } catch {
    run.pins.push("plan.json is missing or unreadable — this run cannot be attributed to a page");
  }
  run.page = typeof plan?.page === "string" ? plan.page : undefined;
  run.runId = typeof plan?.runId === "string" ? plan.runId : e.name;
  if (plan && run.page === undefined) run.pins.push("plan.json names no page");

  const unknown = entries.filter((x) => !x.isFile() || !KNOWN_FILES.has(x.name)).map((x) => x.name);
  if (unknown.length > 0) run.pins.push(`holds ${unknown.join(", ")}, which \`port\` did not write — somebody put that there`);

  if (!existsSync(resolve(dir, "run.log"))) {
    run.pins.push("no run.log: the process did not reach a terminating path, so the write state is UNKNOWN (cli.ts writes run.log on the dry run, the success and the throw alike)");
  }

  const outcomeFile = resolve(dir, "outcome.json");
  if (existsSync(outcomeFile)) {
    let outcome;
    try {
      outcome = JSON.parse(readFileSync(outcomeFile, "utf8"));
    } catch {
      run.pins.push("outcome.json does not parse — the run's verdict is UNKNOWN");
    }
    if (outcome) {
      run.applied = outcome.applied === true;
      if (outcome.threw) run.pins.push("outcome.json records a THROW: the model may have been written and was never verified — this ledger is the recovery artifact");
      if (outcome.applied !== true && outcome.applied !== false) run.pins.push(`outcome.json says applied: ${JSON.stringify(outcome.applied)} — not a settled verdict`);
    }
  } else {
    run.applied = false;
  }
  runs.push(run);
}

/** Runs by page, newest first. `runId` starts with the ISO stamp, so lexicographic IS chronological. */
const byPage = new Map();
for (const r of runs) {
  const key = r.page ?? "(unattributed)";
  byPage.set(key, [...(byPage.get(key) ?? []), r]);
}
for (const list of byPage.values()) list.sort((a, b) => b.runId.localeCompare(a.runId));

const doomed = [];
for (const [page, list] of [...byPage].sort()) {
  if (page === "(unattributed)") continue;
  const newestApplied = list.find((r) => r.applied);
  list.forEach((r, i) => {
    if (i === 0) r.pins.push("the newest run for this page");
    if (newestApplied && r === newestApplied) r.pins.push("the newest APPLIED run for this page: its ledger is the standing undo for the page as it is now");
    if (i < keep) r.pins.push(`within the newest ${keep}`);
    if (r.pins.length === 0) doomed.push(r);
  });
}

const total = runs.reduce((n, r) => n + r.bytes, 0);
const freed = doomed.reduce((n, r) => n + r.bytes, 0);

console.log(`prune:ports — ${portsDir}`);
console.log(`  ${runs.length} run(s) over ${byPage.size} page(s), ${mb(total)}; keep-last-${keep}-per-page`);
console.log("");
for (const [page, list] of [...byPage].sort()) {
  console.log(`${page}  (${list.length} run(s), ${mb(list.reduce((n, r) => n + r.bytes, 0))})`);
  for (const r of list) {
    const verdict = r.pins.length === 0 ? "PRUNE " : "keep  ";
    console.log(`  ${verdict} ${r.name}  ${mb(r.bytes).padStart(8)}${r.applied ? "  applied" : ""}`);
    for (const p of r.pins) console.log(`           ${p}`);
  }
  console.log("");
}

if (doomed.length === 0) {
  console.log(`prune:ports: nothing to prune — every run is pinned or within the newest ${keep}.`);
  process.exit(0);
}

console.log(`${doomed.length} run(s), ${mb(freed)}, would be deleted; ${mb(total - freed)} kept.`);
if (!apply) {
  console.log("DRY RUN: nothing was deleted. Add --apply to delete the runs marked PRUNE.");
  process.exit(0);
}
for (const r of doomed) {
  rmSync(r.dir, { recursive: true });
  console.log(`  deleted  ${r.name}`);
}
console.log(`prune:ports: deleted ${doomed.length} run(s), freed ${mb(freed)}.`);
