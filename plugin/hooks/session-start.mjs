// SessionStart: re-states what is unchecked and unsaved, so a resumed or compacted
// session does not forget model writes that are live in Studio Pro but not on disk.
// Plain stdout on SessionStart is added to Claude's context.
import { readEvent, projectDir, loadProject, summary } from "./lib.mjs";

const event = readEvent();
if (!event) process.exit(0);
const dir = projectDir(event);
const project = loadProject(dir);
if (!project) process.exit(0);

const { pending, unsavedNames } = summary(dir, project);
const lines = [];
if (project.name) lines.push(`Mendix starter workspace: ${project.name} (checkout: ${project.checkout || "app"}).`);
if (pending.length) lines.push(`Model documents written but not yet through a clean ped_check_errors: ${pending.join(", ")}.`);
if (unsavedNames && unsavedNames.length) lines.push(`Written since Josh's last save, live in Studio Pro but not on disk: ${unsavedNames.join(", ")}. Disk reads of these are stale.`);
if (lines.length > 1 || event.source === "compact") process.stdout.write(lines.join("\n"));
process.exit(0);
