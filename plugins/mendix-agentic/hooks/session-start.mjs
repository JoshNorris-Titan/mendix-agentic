// SessionStart: gives the session the suite's core rules (core.md), then re-states this project's
// workflow and what is unchecked and unsaved, so a resumed or compacted session does not forget model writes
// that are live in Studio Pro but not on disk.
// Plain stdout on SessionStart is added to Claude's context. Over 10,000 characters Claude Code silently swaps
// it for a short preview, so the whole output is held under LIMIT: the core is never cut, the project lines are.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readEvent, projectDir, loadProject, loadLedger, summary, saveCommand, unwatchedConnections, MCP_PREFIX } from "./lib.mjs";
import { readSettings, sessionNotes } from "../lib/settings.mjs";
import { readClaudeSettings, missingAskRules, leftoverDenyRules } from "../lib/git-ask.mjs";
import { sessionCheckout, plainAppCheckout } from "../lib/session-checkout.mjs";
import { recurringLines } from "../lib/failures.mjs";
import { unprovenNote } from "../lib/studio-pro-versions.mjs";
import { promptAtStart } from "../lib/windows-prompt.mjs";

export const LIMIT = 9500;
export const CORE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "core.md");

// The text a session gets: the core whole, then the project's lines, as many as fit under LIMIT. When some
// don't fit, the last line kept says how many were cut. Only the unfinished-plan lines, which come last, grow
// without bound, so they are the ones cut. A core that can't be read is said, not left out silently.
export function compose(core, lines) {
  const head = core.trim() || `mendix-agentic: the suite's core rules (${CORE}) could not be read, so this session doesn't have them. Tell Josh before any work.`;
  if (!lines.length) return head;
  const sep = "\n\n## This session\n\n";
  const kept = [];
  let used = head.length + sep.length;
  for (let i = 0; i < lines.length; i++) {
    const rest = lines.slice(i);
    const fitsAll = used + rest.reduce((n, l) => n + l.length + 1, 0) <= LIMIT;
    if (fitsAll) { kept.push(...rest); break; }
    const note = `(${rest.length} more line${rest.length === 1 ? "" : "s"} cut to fit the session-start limit. They are unfinished plans: read the Status line of each file in work/plans/ before starting anything else.)`;
    if (used + lines[i].length + 1 + note.length > LIMIT) { kept.push(note); break; }
    kept.push(lines[i]);
    used += lines[i].length + 1;
  }
  return head + sep + kept.join("\n");
}

// What is wrong with the suite's git ask rules in the project's shared .claude/settings.json, as
// one line, or null: any missing from permissions.ask, and any still in permissions.deny. Said at every session start
// until the upgrade fixes it: a release is upgraded to by the previous release's upgrade script, which doesn't move
// them, so this is what closes that gap.
export function gitRulesNote(dir) {
  const s = readClaudeSettings(dir);
  if (s.error) return `mendix-agentic: .claude/settings.json ${s.error}, so the suite's git ask rules can't be checked. Fix it, then run the upgrade (upgrade-suite) to add them.`;
  const missing = missingAskRules(s.doc);
  const leftover = leftoverDenyRules(s.doc);
  // Only a rule in neither list leaves its command free to run without asking; one still denied is refused outright.
  const unguarded = missing.filter((r) => !leftover.includes(r));
  const parts = [];
  if (unguarded.length) parts.push(`mendix-agentic: .claude/settings.json is missing ${unguarded.length} of the suite's git ask rules (in neither permissions.ask nor permissions.deny), so those git commands could run without asking and throw away uncommitted model work: ${unguarded.join(", ")}. Until they are there, don't run them without Josh's say-so; run the upgrade (upgrade-suite) to add them.`);
  if (leftover.length) parts.push(`mendix-agentic: .claude/settings.json still denies ${leftover.length} of the suite's git rules, so they are refused outright, and Josh can't approve one at the prompt until the upgrade moves them: ${leftover.join(", ")}. Run the upgrade (upgrade-suite) to move them to permissions.ask.`);
  return parts.length ? parts.join(" ") : null;
}

// SPB-233: a warning, or null, when the session's folder is the Mendix checkout or a folder inside it, instead of the
// workspace (lib/session-checkout.mjs: a workspace's settings name the checkout; with no settings on the way up, only a
// folder that plainly is an app; failing both, the session's own folder or its git repository's top holding an .mpr,
// unless that folder is a real workspace). Files the session writes there (Claude Code's .claude/agent-memory/ among
// them) sit inside the app and can be committed with it. Not said when the project keeps
// .claude in its checkout on purpose (keepInCheckout), or at the top of a workspace that is its own checkout (checkout
// ".", as the throwaway is; or a settings file there that doesn't parse, which session start reports instead).
// `project`: the settings read from the session's folder, if any; without them the suite's rules weren't loaded either.
// Known limit: a session started in the checkout doesn't read the workspace's .claude/settings.json, where the suite is
// turned on, so this runs there only where the suite is turned on some other way (lib/session-checkout.mjs).
export function checkoutNote(dir, project = null) {
  const c = sessionCheckout(dir) || plainAppCheckout(dir);
  if (!c || c.kept || c.ownCheckout) return null;
  const where = c.inside ? `${c.checkout} is the app's checkout; this session's folder ${c.root} is inside it` : `${c.checkout} is the app's checkout`;
  const ws = c.workspace ? `the workspace folder, ${c.workspace}` : "the workspace folder (the one with .claude/mendix-project.json, usually just above the checkout)";
  const unloaded = project ? "" : " The project's settings and rules live in the workspace, so they weren't loaded for this session.";
  return `mendix-agentic: WARNING: this session runs from the Mendix checkout (${where}), not the workspace. Anything written under this folder, Claude Code's .claude/agent-memory/ included, is inside the app and can be committed with it.${unloaded} Before any work, tell Josh in one line, write no files here, and ask him to start the session from ${ws}.`;
}

// SPB-309: a line, or null, when this session also reaches Studio Pro under a name the suite's hooks don't watch.
export async function unwatchedNote(dir, project, options) {
  const found = await unwatchedConnections(dir, project, options);
  if (!found.length) return null;
  const tools = found.map((s) => `mcp__${s.name.replace(/[^A-Za-z0-9_-]/g, "_")}__*`).join(", "), list = (l) => l.map((s) => `"${s.name}" (port ${s.port}, in ${s.from})`).join(", ");
  const sure = found.filter((s) => s.sure), maybe = found.filter((s) => !s.sure), says = [];
  if (sure.length) says.push(`${list(sure)} also connect${sure.length === 1 ? "s" : ""} this session to Studio Pro.`);
  // by its name only, as with a documentation server: what it is isn't known, so removing it isn't advised
  if (maybe.length) says.push(`${list(maybe)} ${maybe.length === 1 ? "is" : "are"} named like a Studio Pro connection, and what answers there isn't known (nothing did, or it didn't say); if it is a Studio Pro, this holds for it too.`);
  return `mendix-agentic: WARNING: ${says.join(" ")} The suite watches only the connection named "mendix": a change to the app through another gets no restore point, no check of which app it is and no error check. Don't change the app through ${tools}; use ${MCP_PREFIX}* tools.${sure.length ? ` Tell Josh in one line: remove "${sure[0].name}" (claude mcp remove "${sure[0].name}"), or name it "mendix" if there is no other.` : ""}`;
}

async function projectLines(dir, settings, project) {
  const { pending, unsavedNames } = summary(dir, project);
  const lines = [];
  // first, so the session-start limit never cuts it
  const inCheckout = checkoutNote(dir, project);
  if (inCheckout) lines.push(inCheckout);
  // said before any work, not found when a finished change is waiting to be tested (SPB-273)
  const question = promptAtStart();
  if (question) lines.push(`${question} Tell Josh about it in your first reply unless you may answer it yourself, as it says.`);
  if (project.name) lines.push(`Mendix workspace: ${project.name} (checkout: ${project.checkout}).`);
  // a version the suite has no facts for, said once a session (SPB-254)
  const unproven = unprovenNote(project.studioProVersion);
  if (unproven) lines.push(unproven);
  // The project's own workflow, house style and any safety-floor exception, once per session (lib/settings.mjs).
  lines.push(...sessionNotes(project));
  const git = gitRulesNote(dir);
  if (git) lines.push(git);
  try { const other = await unwatchedNote(dir, project); if (other) lines.push(other); } catch {}
  if (pending.length) lines.push(`Model documents written but not yet through a clean error check (ped_check_errors, or check-errors on 11.17): ${pending.join(", ")}.`);
  const parked = Object.values(loadLedger(dir).parked || {});
  if (parked.length) lines.push(`Parked, to re-check in the final pass: ${parked.map((p) => `${p.name} (${p.reason})`).join("; ")}.`);
  if (unsavedNames && unsavedNames.length) lines.push(`Not yet saved, live in Studio Pro but not on disk: ${unsavedNames.join(", ")}. Save now, yourself, without asking Josh: ${saveCommand(project, dir)}`);
  // What keeps failing here (SPB-193), at most four lines
  lines.push(...recurringLines(dir));
  // Parked work: plan files whose Status is neither done nor cancelled.
  try {
    const plans = path.join(dir, "work", "plans");
    for (const f of fs.readdirSync(plans).filter((n) => n.endsWith(".md"))) {
      const status = (fs.readFileSync(path.join(plans, f), "utf8").match(/\*\*Status:\*\*\s*([^\n·]*)/) || [])[1];
      if (status && !/\b(done|cancell?ed)\b/i.test(status)) lines.push(`Work in progress: work/plans/${f} (${status.trim()}). Read its Status section before starting anything else.`);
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
  if (settings && settings.error) { process.stdout.write(compose(core, [checkoutNote(dir), ...sessionNotes(settings)].filter(Boolean))); return; }
  const project = loadProject(dir);
  // not a suite workspace: quiet, unless it is a Mendix checkout a session was started in by mistake (SPB-233)
  if (!project) { const note = checkoutNote(dir); if (note) process.stdout.write(note); return; }
  const lines = await projectLines(dir, settings, project);
  process.stdout.write(compose(core, lines));
}

// Run as the hook, not imported by a test. Compared as real paths: the plugin may be reached through a link.
const real = (p) => { try { return fs.realpathSync(path.resolve(p)).toLowerCase(); } catch { return path.resolve(p).toLowerCase(); } };
const isMain = process.argv[1] && real(process.argv[1]) === real(fileURLToPath(import.meta.url));
if (isMain) { await main(); process.exit(0); }
