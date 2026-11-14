// The git commands that throw away uncommitted work, refused by Claude Code's own permission rules (SPB-283).
// In a Mendix workspace the model's changes stay uncommitted for a whole ticket, so these are the real risk. The list
// is Josh's (2026-11-13): exactly these six, nothing else. Commit, push, merge, rebase, branch -d and the rest are
// deliberately not refused: where a project allows the shell tools outright they run without a prompt, and the
// project's own rules (CLAUDE.md) govern when Claude commits.
//
// Each is denied as `Bash(git <cmd>:*)` and `PowerShell(git <cmd>:*)` in the project's .claude/settings.json
// (permissions.deny). The upgrade (upgrade-suite/scripts/upgrade.mjs) adds any that are missing, keeping every entry
// the project already has; the workspace doctor warns when any is missing. A rule matches the start of each command
// (and each part of a compound command), so `git -C <path> reset` is not caught; that was accepted with the list.
// Proven on Claude Code 2.1.325 (planning/reviews/spb-283-evidence/powershell-rule.txt): both forms refuse the call,
// even over an allow rule.
import fs from "node:fs";
import path from "node:path";
import { decodeText } from "./settings.mjs";

export const DENIED_GIT = ["reset", "checkout", "restore", "clean", "stash", "switch"];
export const DENY_RULES = DENIED_GIT.flatMap((c) => [`Bash(git ${c}:*)`, `PowerShell(git ${c}:*)`]);
export const CLAUDE_SETTINGS = path.join(".claude", "settings.json");

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const stripBom = (s) => (s.charCodeAt(0) === 0xfeff ? s.slice(1) : s);

// The project's .claude/settings.json: { file, exists, doc, text, bom, error }. A file that can't be read, isn't JSON,
// isn't an object, or has a permissions / permissions.deny of the wrong shape comes back with `error`.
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
  const deny = doc.permissions && doc.permissions.deny;
  if (deny !== undefined && !Array.isArray(deny)) return { file, exists: true, error: `"permissions.deny" isn't a list` };
  return { file, exists: true, doc, text, bom };
}

// The deny rules the settings don't have yet, in the suite's order. A rule counts as present only written exactly.
export function missingDenyRules(doc) {
  const have = new Set(((isObj(doc) && isObj(doc.permissions) && Array.isArray(doc.permissions.deny)) ? doc.permissions.deny : []).filter((x) => typeof x === "string"));
  return DENY_RULES.filter((r) => !have.has(r));
}

// Adds the missing deny rules to the project's .claude/settings.json, after whatever it already denies. Returns
// { added: [...], file } (added empty when it already had them all, and then the file isn't touched), or { error } and
// writes nothing. `dryRun` says what it would add without writing.
// When it does write, the file is parsed and serialised again (in its own indent, line endings and byte-order mark,
// written beside itself and renamed into place), not spliced: a duplicate key collapses to its last value, numbers are
// written in JSON's normal form, and the layout is re-indented. Every setting keeps its meaning.
export function addDenyRules(project, { dryRun = false } = {}) {
  const s = readClaudeSettings(project);
  if (s.error) return { file: s.file, error: `.claude/settings.json ${s.error}` };
  const added = missingDenyRules(s.doc);
  if (!added.length || dryRun) return { file: s.file, added };
  const doc = s.doc;
  if (!isObj(doc.permissions)) doc.permissions = {};
  doc.permissions.deny = [...(Array.isArray(doc.permissions.deny) ? doc.permissions.deny : []), ...added];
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
  return { file: s.file, added };
}
