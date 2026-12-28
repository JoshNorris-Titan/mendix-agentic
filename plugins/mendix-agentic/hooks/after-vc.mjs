// PostToolUse and PostToolUseFailure on the Studio Pro connection's execute_handler: after Claude's own vc_commit or
// vc_push (on a Studio Pro proven for it, SPB-153), say what really happened, from git: a commit made or not (HEAD against
// what guard-handlers.mjs noted before it), a push level with the server or not, Studio Pro's mx_metadata note.
// After a step that ran out of time it looks in git for a while and says whether the commit exists and is on the server, and
// which box holds it: the unsaved-changes question and "could not be sent" are closed (SPB-305), a sign-in is Josh's. Such a
// step may still land: it says so and that it must not be sent again.
// Every other handler is left alone.
import fs from "node:fs";
import { readEvent, reply, loadProject, projectDir } from "./lib.mjs";
import { declined, endDecline } from "../lib/decline-sign-in.mjs";
import { clearModelWrites } from "../lib/model-writes.mjs";
import { checkAfter, directRoute, noteFile as noteFor, stepOf } from "../lib/direct-vc.mjs";

const event = readEvent();
const name = String(event?.tool_input?.name || "").trim().toLowerCase();
if (!event || !stepOf(name)) process.exit(0);
const dir = projectDir(event);
const project = loadProject(dir);
if (!directRoute(project)) process.exit(0);

const noteFile = noteFor(dir, name);
let noted = null;
try { noted = JSON.parse(fs.readFileSync(noteFile, "utf8")); } catch {}
// the note is this call's when the ids match, or when either side has none (it is this handler's own note)
const mine = noted && noted.handler === name && (!noted.toolUseId || !event.tool_use_id || noted.toolUseId === event.tool_use_id);
try { fs.rmSync(noteFile, { force: true }); } catch {}
const boxes = noted ? endDecline(`${noteFile}.decline`) : 0;   // the Sign In boxes cancelled meanwhile (SPB-306)

const failed = event.hook_event_name === "PostToolUseFailure";
const text = (v) => (typeof v === "string" ? v : Array.isArray(v) ? v.map((b) => (b && b.text) || "").join("\n") : v && typeof v === "object" ? text(v.content ?? v.text ?? JSON.stringify(v)) : "");
const answer = failed ? String(event.error ?? "") : text(event.tool_response);
let r;
try { r = checkAfter({ handler: name, project, answer, failed, before: mine ? noted.head : null, was: mine ? noted.windows ?? null : null }); } catch (e) { r = { ok: false, text: `couldn't check git after the ${stepOf(name)} (${String(e.message || e).split(/\r?\n/)[0]}); check git log before going on` }; }
if (r.ok && mine && stepOf(name) === "commit") clearModelWrites(project.mprPath, Date.parse(noted.at) || 0);   // Studio Pro asked about none of them (SPB-328)
reply({ hookSpecificOutput: { hookEventName: failed ? "PostToolUseFailure" : "PostToolUse", additionalContext: `after-vc: ${r.text}${boxes ? ` ${declined(boxes)}.` : ""}` } });
process.exit(0);
