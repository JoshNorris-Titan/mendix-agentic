// SessionStart: re-states what is unchecked and unsaved, so a resumed or compacted
// session does not forget model writes that are live in Studio Pro but not on disk.
// Plain stdout on SessionStart is added to Claude's context.
import fs from "node:fs";
import path from "node:path";
import { readEvent, projectDir, loadProject, loadLedger, summary } from "./lib.mjs";

const event = readEvent();
if (!event) process.exit(0);
const dir = projectDir(event);
const project = loadProject(dir);
if (!project) process.exit(0);

const { pending, unsavedNames } = summary(dir, project);
const lines = [];
if (project.name) lines.push(`Mendix starter workspace: ${project.name} (checkout: ${project.checkout || "app"}).`);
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
if (lines.length > 1 || event.source === "compact") process.stdout.write(lines.join("\n"));
process.exit(0);
