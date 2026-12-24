// The git commands that throw away uncommitted work. hooks/guard-discard.mjs holds each one until Josh types a yes (SPB-281);
// the permission rules here are the second line behind it, for when that hook isn't loaded, so Claude Code's own box may
// still follow his typed yes. They were first deny rules, since moved to ask. In a Mendix workspace the model's changes stay uncommitted for
// a whole ticket, so these are the real risk. The list is Josh's (2026-11-13): exactly these six, nothing else.
// Commit, push, merge, rebase, branch -d and the rest are deliberately not listed: where a project allows the shell
// tools outright they run without a prompt, and the project's own rules (CLAUDE.md) govern when Claude commits.
//
// Each is an ask rule, `Bash(git <cmd>:*)` and `PowerShell(git <cmd>:*)`, in the project's .claude/settings.json
// (permissions.ask). Claude Code checks deny, then ask, then allow, so an ask rule still prompts where the project
// allows bare "Bash" / "PowerShell", and in every permission mode (bypassPermissions proven, auto per the docs); Josh can approve
// one at the prompt (2026-11-14: a plain `git switch <branch>` must be approvable, which a deny rule never is). Where
// nobody can answer a prompt (a headless `claude -p` run, dontAsk mode) the call is refused, so unattended work stays
// protected. Proven on Claude Code 2.1.325.
//
// The upgrade (upgrade-suite/scripts/upgrade.mjs) moves a project over: it takes exactly these twelve out of
// permissions.deny (2.1.0 put them there; any other deny entry stays) and adds any missing to permissions.ask, keeping
// every other entry. The workspace doctor and session start warn when any is missing from ask or still in deny. A rule
// matches the start of each command (and each part of a compound command), so `git -C <path> reset` is not caught
// by the rules; the hook catches it.
// Monitor needs no rule of its own: Claude Code applies the Bash rules to its command (its docs, tools-reference, "Monitor tool"; not tried here).
import fs from "node:fs";
import path from "node:path";
import { decodeText } from "./settings.mjs";

export const ASKED_GIT = ["reset", "checkout", "restore", "clean", "stash", "switch"];
export const ASK_RULES = ASKED_GIT.flatMap((c) => [`Bash(git ${c}:*)`, `PowerShell(git ${c}:*)`]);
export const CLAUDE_SETTINGS = path.join(".claude", "settings.json");

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const stripBom = (s) => (s.charCodeAt(0) === 0xfeff ? s.slice(1) : s);
const list = (doc, key) => ((isObj(doc) && isObj(doc.permissions) && Array.isArray(doc.permissions[key])) ? doc.permissions[key] : []);

// The project's .claude/settings.json: { file, exists, doc, text, bom, error }. A file that can't be read, isn't JSON,
// isn't an object, or has a permissions / permissions.ask / permissions.deny of the wrong shape comes back with `error`.
export function readClaudeSettings(project) {
  const file = path.join(project, CLAUDE_SETTINGS);
  if (!fs.existsSync(file)) return { file, exists: false, doc: {}, text: null, bom: "" };
  let buf;
  try { buf = fs.readFileSync(file); } catch (e) { return { file, exists: true, error: `can't be read (${e.code || e.message})` }; }
  const bom = (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) || (buf[0] === 0xff && buf[1] === 0xfe) || (buf[0] === 0xfe && buf[1] === 0xff) ? "﻿" : "";
  const text = stripBom(decodeText(buf));
  // an empty or blank file (Claude Code reads it as no settings) is taken as {}
  if (!text.trim()) return { file, exists: true, doc: {}, text: "", bom };
  let doc;
  try { doc = JSON.parse(text); } catch (e) { return { file, exists: true, error: `isn't valid JSON (${e.message})` }; }
  if (!isObj(doc)) return { file, exists: true, error: "isn't a JSON object" };
  if (doc.permissions !== undefined && !isObj(doc.permissions)) return { file, exists: true, error: `"permissions" isn't an object` };
  for (const key of ["ask", "deny"]) {
    const v = doc.permissions && doc.permissions[key];
    if (v !== undefined && !Array.isArray(v)) return { file, exists: true, error: `"permissions.${key}" isn't a list` };
  }
  return { file, exists: true, doc, text, bom };
}

// The ask rules the settings don't have yet, in the suite's order. A rule counts as present only written exactly.
export function missingAskRules(doc) {
  const have = new Set(list(doc, "ask").filter((x) => typeof x === "string"));
  return ASK_RULES.filter((r) => !have.has(r));
}

// The suite's rules still in permissions.deny (as 2.1.0 wrote them), in the suite's order: there they refuse the call
// outright, and Josh can't approve one at the prompt. Only the suite's own twelve, written exactly, count.
export function leftoverDenyRules(doc) {
  const have = new Set(list(doc, "deny").filter((x) => typeof x === "string"));
  return ASK_RULES.filter((r) => have.has(r));
}

// Moves the project's .claude/settings.json onto the suite's ask rules: takes the suite's twelve out of
// permissions.deny (every other deny entry stays, in its order; a list left empty stays as []) and adds the missing ones
// to permissions.ask, after whatever it already asks for. Returns { added: [...], removed: [...], file } (both empty when
// there is nothing to do, and then the file isn't touched), or { error } and writes nothing. `dryRun` says what it
// would do without writing.
// When it does write, the file is parsed and serialised again (in its own indent, line endings and byte-order mark,
// written beside itself and renamed into place), not spliced: a duplicate key collapses to its last value, numbers are
// written in JSON's normal form, and the layout is re-indented. Every setting keeps its meaning.
export function moveGitRulesToAsk(project, { dryRun = false } = {}) {
  const s = readClaudeSettings(project);
  if (s.error) return { file: s.file, error: `.claude/settings.json ${s.error}` };
  const added = missingAskRules(s.doc);
  const removed = leftoverDenyRules(s.doc);
  if ((!added.length && !removed.length) || dryRun) return { file: s.file, added, removed };
  const doc = s.doc;
  if (!isObj(doc.permissions)) doc.permissions = {};
  if (removed.length) {
    const gone = new Set(removed);
    doc.permissions.deny = doc.permissions.deny.filter((x) => !gone.has(x));
  }
  if (added.length) doc.permissions.ask = [...list(doc, "ask"), ...added];
  const indentMatch = s.text && s.text.match(/^[{[][^\S\r\n]*\r?\n([ \t]+)\S/);
  const indent = indentMatch ? indentMatch[1] : 2;
  const eol = s.text && /\r\n/.test(s.text) ? "\r\n" : "\n";
  const out = JSON.stringify(doc, null, indent).replace(/\n/g, eol) + eol;
  fs.mkdirSync(path.dirname(s.file), { recursive: true });
  const part = `${s.file}.${process.pid}.part`;
  try {
    fs.writeFileSync(part, s.bom + out);
    fs.renameSync(part, s.file);
  } catch (e) {
    try { fs.rmSync(part, { force: true }); } catch {}
    return { file: s.file, error: `.claude/settings.json couldn't be written (${e.code || e.message})` };
  }
  return { file: s.file, added, removed };
}
