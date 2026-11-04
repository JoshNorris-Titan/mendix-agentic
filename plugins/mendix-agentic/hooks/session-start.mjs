// SessionStart: gives the session the suite's core rules (core.md, SPB-111), then re-states this project's
// workflow and what is unchecked and unsaved, so a resumed or compacted session does not forget model writes
// that are live in Studio Pro but not on disk.
// Plain stdout on SessionStart is added to Claude's context. Over 10,000 characters Claude Code silently swaps
// it for a short preview, so the whole output is held under LIMIT: the core is never cut, the project lines are.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readEvent, projectDir, loadProject, loadLedger, summary } from "./lib.mjs";
import { readSettings, sessionNotes } from "../lib/settings.mjs";

export const LIMIT = 9500;
export const CORE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "core.md");

// The text a session gets: the core whole, then the project's lines, as many as fit under LIMIT. When some
// don't fit, the last line kept says how many were cut.
export function compose(core, lines) {
  const head = core.trim();
  if (!lines.length) return head;
  const sep = "\n\n## This session\n\n";
  const kept = [];
  let used = head.length + sep.length;
  for (let i = 0; i < lines.length; i++) {
    const rest = lines.slice(i);
    const fitsAll = used + rest.reduce((n, l) => n + l.length + 1, 0) <= LIMIT;
    if (fitsAll) { kept.push(...rest); break; }
    const note = `(${rest.length} more line${rest.length === 1 ? "" : "s"} cut to fit the session-start limit. Run \`node "<suite>/lib/settings.mjs"\` and read .claude/state for the rest.)`;
    if (used + lines[i].length + 1 + note.length > LIMIT) { kept.push(note); break; }
    kept.push(lines[i]);
    used += lines[i].length + 1;
  }
  return head + sep + kept.join("\n");
}

function projectLines(dir, settings, project) {
  const { pending, unsavedNames } = summary(dir, project);
  const lines = [];
  if (project.name) lines.push(`Mendix workspace: ${project.name} (checkout: ${project.checkout}).`);
  // The project's own workflow, house style and any safety-floor exception, once per session (lib/settings.mjs).
  lines.push(...sessionNotes(project));
  if (pending.length) lines.push(`Model documents written but not yet through a clean ped_check_errors: ${pending.join(", ")}.`);
  const parked = Object.values(loadLedger(dir).parked || {});
  if (parked.length) lines.push(`Parked, to re-check in the final pass: ${parked.map((p) => `${p.name} (${p.reason})`).join("; ")}.`);
  if (unsavedNames && unsavedNames.length) lines.push(`Written since Josh's last save, live in Studio Pro but not on disk: ${unsavedNames.join(", ")}. Disk reads of these are stale.`);
  // Parked work: plan files whose Status is not done.
  try {
    const plans = path.join(dir, "work", "plans");
    for (const f of fs.readdirSync(plans).filter((n) => n.endsWith(".md"))) {
      const status = (fs.readFileSync(path.join(plans, f), "utf8").match(/\*\*Status:\*\*\s*([^\n·]*)/) || [])[1];
      if (status && !/done/i.test(status)) lines.push(`Work in progress: work/plans/${f} (${status.trim()}). Read its Status section before starting anything else.`);
    }
  } catch {}
  return lines;
}

async function main() {
  const event = readEvent();
  if (!event) return;
  let core = "";
  try { core = fs.readFileSync(CORE, "utf8"); } catch {}
  const dir = projectDir(event);
  const settings = readSettings(dir);
  if (settings && settings.error) { process.stdout.write(compose(core, sessionNotes(settings))); return; }
  const project = loadProject(dir);
  if (!project) return;
  const lines = projectLines(dir, settings, project);
  // The mirror's engine, when the suite manages it here (mirror/engine.mjs, SPB-110).
  try {
    const { sessionLines } = await import("../mirror/engine.mjs");
    lines.splice(lines.length, 0, ...sessionLines(settings?.mirrorDir));
  } catch {}
  process.stdout.write(compose(core, lines));
}

const isMain = process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (isMain) { await main(); process.exit(0); }
