/**
 * `npm run port:report -- [<Module.Page> | <run folder>]…`
 *
 * The port report Gate 4 hands over for every page it ported (the suite's gate-4-build skill), read
 * from the port's own output in `out/ports/<Page>-<runId>/` (`plan.json`, and `outcome.json` when it
 * was applied). One block per port: how it ran, its warnings, what can't be reverted exactly, and a
 * line for the departures from the mirror Josh approved, which only the session knows. With a page
 * name, its latest run; with no argument, the latest run of every page ported in the last 24 hours.
 *
 * Exit 0 printed · 2 usage, or no port run found. Read-only.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DEPARTURES = "Departures from the approved mirror: (one line each, or \"none\")";

/** The report for one port run, as lines. `outcome` is null for a dry run. */
export function portReport(plan, outcome) {
  const lines = [`Port report: ${plan.page} (run ${plan.runId})`];

  // How it ran.
  let how;
  if (plan.status === "refused") how = "refused before anything was sent.";
  else if (plan.status === "no-change" || plan.mode === "no-op") how = "nothing to send: the edit changes nothing in the model.";
  else if (!outcome) how = `${plan.mode}, dry run only: nothing was sent. ${plan.why}`;
  else if (outcome.threw) how = `${plan.mode}, applied, then the port stopped with an error before it could verify: ${outcome.threw.message}. The model may have been written; the before-value is in ledger.json.`;
  else {
    const state = outcome.classification?.state ?? "not re-read";
    const timed = outcome.write?.timedOut ? " (the write timed out and landed anyway)" : "";
    const reverted = outcome.revert
      ? `, so it was reverted (${outcome.revert.why}); the revert ${outcome.revert.exact ? "re-read exactly: the page is as it was before" : "was NOT exact"}`
      : "";
    how = `${plan.mode}, applied${timed}. Re-read as ${state}; ${outcome.ok ? "verified" : "NOT verified"}${reverted}. ${plan.why}`;
  }
  const written = Boolean(outcome && (outcome.applied === true || outcome.applied === "unknown" || outcome.threw));
  lines.push(`How it ran: ${how}`);
  if (plan.status === "refused") {
    for (const p of plan.preflight?.problems ?? []) lines.push(`  refused (${p.check}, ${p.widget}): ${p.detail}`);
    for (const r of plan.opByOpRefusals ?? []) lines.push(`  refused (${r.widget}): ${r.reason}`);
  }

  // Warnings: the plan's, then new errors after the write.
  const warnings = [...(plan.warnings ?? [])];
  for (const e of outcome?.newErrors ?? []) warnings.push(`new error after the write: ${e}`);
  lines.push(warnings.length ? "Warnings:" : "Warnings: none");
  for (const w of warnings) lines.push(`  - ${w}`);

  // What can't be reverted exactly.
  const exact = [];
  const fired = outcome?.normalizations ?? [];
  for (const n of fired) exact.push(n.detail);
  if (!outcome && plan.mode === "root-replace" && (plan.sorted ?? []).length > 0) {
    exact.push(`if applied, ${plan.sorted.length} design-property map(s) are sent sorted (W2): their widgets' class order changes and the page can't be put back byte for byte over the connection.`);
  }
  if (plan.mode === "root-replace" && plan.status === "ready") {
    exact.push("a whole-page replace: the undo record is the whole page's before-value as one entry, not one entry per changed property.");
  }
  if (outcome?.revert && !outcome.revert.exact) {
    exact.push("the revert was NOT exact: the exact way back is git, Josh's step, with Studio Pro closed.");
  }
  const none = !written
    ? "Can't be reverted exactly: nothing; nothing was written."
    : outcome?.revert?.exact
      ? "Can't be reverted exactly: nothing; it was already put back."
      : "Can't be reverted exactly: nothing; the saved before-value restores it.";
  lines.push(exact.length ? "Can't be reverted exactly:" : none);
  for (const x of exact) lines.push(`  - ${x}`);

  lines.push(DEPARTURES);
  return lines;
}

function readJson(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}

/** The run folders under out/ports, newest first. */
function runFolders(portsDir) {
  if (!existsSync(portsDir)) return [];
  return readdirSync(portsDir)
    .map((name) => resolve(portsDir, name))
    .filter((dir) => existsSync(resolve(dir, "plan.json")))
    .map((dir) => ({ dir, time: statSync(resolve(dir, "plan.json")).mtimeMs, page: readJson(resolve(dir, "plan.json")).page }))
    .sort((a, b) => b.time - a.time);
}

export function main(argv, { cwd = process.cwd(), log = console.log, error = console.error, now = Date.now() } = {}) {
  const portsDir = resolve(cwd, "out", "ports");
  const runs = runFolders(portsDir);
  let dirs;
  if (argv.length === 0) {
    const seen = new Set();
    dirs = runs.filter((r) => now - r.time < 24 * 3600 * 1000 && !seen.has(r.page) && seen.add(r.page)).map((r) => r.dir);
  } else {
    dirs = [];
    for (const a of argv) {
      const asDir = isAbsolute(a) ? a : resolve(cwd, a);
      if (existsSync(resolve(asDir, "plan.json"))) dirs.push(asDir);
      else {
        const hit = runs.find((r) => r.page === a);
        if (!hit) {
          error(`port:report: no port run for "${a}" in ${portsDir}`);
          return 2;
        }
        dirs.push(hit.dir);
      }
    }
  }
  if (dirs.length === 0) {
    error(`port:report: no port run in the last 24 hours in ${portsDir}; name a page or a run folder`);
    return 2;
  }
  dirs.forEach((dir, i) => {
    const outcomeFile = resolve(dir, "outcome.json");
    const lines = portReport(readJson(resolve(dir, "plan.json")), existsSync(outcomeFile) ? readJson(outcomeFile) : null);
    if (i > 0) log("");
    for (const l of lines) log(l);
    log(`  (${basename(dir)})`);
  });
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
