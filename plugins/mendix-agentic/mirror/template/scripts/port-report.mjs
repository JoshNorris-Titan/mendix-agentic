/**
 * `npm run port:report -- [<Module.Page> | <run folder>]…`
 *
 * The port report Gate 4 hands over for every page it ported (the suite's gate-4-build skill), read
 * from the port's own output in `out/ports/<Page>-<runId>/` (`plan.json`, and `outcome.json` when it
 * was applied). One block per port: how it ran, its warnings, what can't be reverted exactly, and a
 * line for the departures from the mirror Josh approved, which only the session knows. With a page
 * name, its latest run; with no argument, the latest run of every page ported in the last 24 hours.
 *
 * Exit 0 printed · 2 usage, no port run found, or a run folder that can't be read. Read-only.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DEPARTURES = "Departures from the approved mirror: (one line each, or \"none\")";

/** Sorted key order, as Studio Pro stores a design-property map (compound values included). */
function keysSorted(map) {
  const keys = Object.keys(map);
  if (keys.some((k, i) => i > 0 && keys[i - 1] > k)) return false;
  return Object.values(map).every((v) => v === null || typeof v !== "object" || Array.isArray(v) || keysSorted(v));
}

/** How many design-property maps in a page are out of sorted order; null when there is no page. */
export function unsortedMaps(page) {
  if (page === undefined || page === null) return null;
  let n = 0;
  const visit = (v) => {
    if (Array.isArray(v)) return v.forEach(visit);
    if (v === null || typeof v !== "object") return;
    for (const [k, x] of Object.entries(v)) {
      if (k === "designProperties" && x && typeof x === "object" && !Array.isArray(x) && Object.keys(x).length > 0) {
        if (!keysSorted(x)) n++;
      } else visit(x);
    }
  };
  visit(page);
  return n;
}

/**
 * The report for one port run, as lines. `outcome` is null for a dry run. Whether the page can be put
 * back exactly is read from the page as it was BEFORE the edit (`plan.ledger.before`): putting it
 * back over the connection is a whole-page write of that value, which Studio Pro re-sorts (W2).
 */
export function portReport(plan, outcome) {
  const lines = [`Port report: ${plan.page} (run ${plan.runId})`];
  const threw = Boolean(outcome?.threw);
  const applied = outcome?.applied === true;
  // A no-op plan has nothing to send: a throw there (the instance check runs first) wrote nothing.
  const nothingToSend = plan.status === "no-change" || plan.mode === "no-op";
  const written = Boolean(outcome && (applied || ((outcome.applied === "unknown" || threw) && !nothingToSend)));
  const putBack = Boolean(outcome?.revert?.exact);
  const unsortedBefore = unsortedMaps(plan.ledger?.before);

  // How it ran.
  let how;
  if (plan.status === "refused") how = "refused before anything was sent.";
  else if (nothingToSend && !written) how = `nothing to send: the edit changes nothing in the model${threw ? ` (the port also stopped with an error: ${outcome.threw.message})` : ""}.`;
  else if (!outcome) how = `${plan.mode}, dry run only: nothing was sent. ${plan.why}`;
  else if (threw || !applied) how = `${plan.mode}, may have been applied: the port stopped with an error (before or after the write, before the outcome was settled)${outcome.threw ? `: ${outcome.threw.message}` : ""}. Read the page again and compare it with ledger.json's before-value before anything else.`;
  else {
    const state = outcome.classification?.state ?? "not re-read";
    const timed = outcome.write?.timedOut ? " (the write timed out and landed anyway)" : "";
    const identity = plan.status === "no-change" ? " as an identity write (the page sent unchanged)" : "";
    const reverted = outcome.revert
      ? `, so it was reverted (${outcome.revert.why}); the revert ${putBack ? "re-read exactly: the page is as it was before" : "was NOT exact"}`
      : "";
    how = `${plan.mode}, applied${identity}${timed}. Re-read as ${state}; ${outcome.ok ? "verified" : "NOT verified"}${reverted}. ${plan.why}`;
  }
  lines.push(`How it ran: ${how}`);
  if (plan.status === "refused") {
    for (const p of plan.preflight?.problems ?? []) lines.push(`  refused (${p.check}, ${p.widget}): ${p.detail}`);
    for (const r of plan.opByOpRefusals ?? []) lines.push(`  op-by-op could not express (${r.widget}): ${r.reason}`);
  }

  // Warnings: the plan's, then new errors after the write.
  const warnings = [...(plan.warnings ?? [])];
  for (const e of outcome?.newErrors ?? []) warnings.push(`new error after the write: ${e}`);
  lines.push(warnings.length ? "Warnings:" : "Warnings: none");
  for (const w of warnings) lines.push(`  - ${w}`);

  // What can't be reverted exactly.
  const exact = [];
  const opByOpBack = plan.mode === "op-by-op" && plan.patch?.revert
    ? " This op-by-op port's own revert ops (the patch's `revert` in plan.json) write only what it changed and may put it back exactly; try them first and re-read."
    : "";
  const mapsLine = (n) => `${n} design-property map(s) in the page as it was before are out of sorted order. The port's own revert writes that whole page back, which sorts them (W2), so it can't restore the page byte for byte.${opByOpBack} The sure way back is git, Josh's step, with Studio Pro closed.`;
  if (written && !putBack) {
    const ifWritten = applied ? "" : "if it was written: ";
    for (const n of outcome?.normalizations ?? []) exact.push(n.detail);
    if (unsortedBefore > 0) exact.push(ifWritten + mapsLine(unsortedBefore));
    if (unsortedBefore === null) exact.push(`${ifWritten}this run kept no before-value, so whether the page can be put back exactly is unknown. The exact way back is git.`);
    if (outcome?.revert && !putBack) exact.push("the revert was NOT exact: the exact way back is git, Josh's step, with Studio Pro closed.");
  } else if (!written && plan.status === "ready" && unsortedBefore > 0) {
    exact.push(`if applied: ${mapsLine(unsortedBefore)}`);
  }
  let none;
  if (!written) none = "Can't be reverted exactly: nothing; nothing was written.";
  else if (putBack) none = "Can't be reverted exactly: nothing; it was already put back.";
  else none = "Can't be reverted exactly: nothing; the saved before-value restores it.";
  lines.push(exact.length ? "Can't be reverted exactly:" : none);
  for (const x of exact) lines.push(`  - ${x}`);
  if (written && !putBack && plan.mode === "root-replace") {
    lines.push("Undo record: the whole page's before-value as one entry (a whole-page replace), not one entry per changed property.");
  }

  lines.push(DEPARTURES);
  return lines;
}

function readJson(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}

const RUN_FOLDER = /^(.+)-(\d{8}T\d{9}Z)-[0-9a-f]{4}$/;

/** The run folders under out/ports, newest first. The page and time come from the folder name; a folder named otherwise is read. */
function runFolders(portsDir) {
  if (!existsSync(portsDir)) return [];
  const runs = [];
  for (const name of readdirSync(portsDir)) {
    const dir = resolve(portsDir, name);
    const planFile = resolve(dir, "plan.json");
    if (!existsSync(planFile)) continue;
    const m = RUN_FOLDER.exec(name);
    if (m) {
      runs.push({ dir, page: m[1], time: m[2] });
      continue;
    }
    try {
      const plan = readJson(planFile);
      const fromId = /^\d{8}T\d{9}Z/.exec(String(plan.runId ?? ""));
      runs.push({ dir, page: plan.page, time: fromId ? fromId[0] : compact(statSync(planFile).mtimeMs) });
    } catch {
      /* a folder named otherwise whose plan can't be read: not a run this can report */
    }
  }
  return runs.sort((a, b) => (a.time < b.time ? 1 : a.time > b.time ? -1 : 0));
}

/** epoch ms → "20261029T212837243Z", the port's run-id stamp, so every run sorts on one format. */
function compact(ms) {
  return new Date(ms).toISOString().replace(/[-:.]/g, "");
}

/** "20261029T212837243Z" → epoch ms. */
function stamp(time) {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(\d{3})Z$/.exec(time);
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6], +m[7]) : NaN;
}

export function main(argv, { cwd = process.cwd(), log = console.log, error = console.error, now = Date.now() } = {}) {
  const portsDir = resolve(cwd, "out", "ports");
  const runs = runFolders(portsDir);
  let dirs;
  if (argv.length === 0) {
    const seen = new Set();
    dirs = runs.filter((r) => now - stamp(r.time) < 24 * 3600 * 1000 && !seen.has(r.page) && seen.add(r.page)).map((r) => r.dir);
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
  // Every run that can be read is reported; an unreadable one is named, and makes the exit 2.
  let code = 0;
  let printed = 0;
  for (const dir of dirs) {
    let block;
    try {
      const outcomeFile = resolve(dir, "outcome.json");
      block = [...portReport(readJson(resolve(dir, "plan.json")), existsSync(outcomeFile) ? readJson(outcomeFile) : null), `  (${basename(dir)})`];
    } catch (e) {
      error(`port:report: can't read the run in ${dir}: ${e instanceof Error ? e.message : String(e)}`);
      code = 2;
      continue;
    }
    if (printed++ > 0) log("");
    for (const l of block) log(l);
  }
  return code;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
