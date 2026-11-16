// Reads a project's next-task list and says what /next-task does with it. Read-only.
//   node next-task.mjs [--workspace <dir>]
// Prints JSON: { from, list: { path, rel, exists }, fillRules: [{ file, heading, text }], items, top, stop, message }
//   stop  null     take `top`
//         "jira"   nextTask.from is "jira": the list is the board's To Do column; take it by the skill's Jira path
//         "missing" / "empty"   say `message` in one line and stop
//         "parked" the top item is parked or on hold: say `message`, and ask; never take the second one
//         "no-project" / "error"   no settings file, or one that doesn't parse
// Exit 0 whenever it could read the settings (a stop is an answer, not a failure); 2 otherwise.
//
// The list (templates/next-tasks.md): top-level list items under a "## Queue" heading (or, with no such
// heading, anywhere in the file), first one first. Each is "<id> | <title> | <source> | <note>"; a leading
// "[parked]" or "[on hold]" (optionally "[parked: why]") marks one that waits, and so does "parked" or "on hold"
// anywhere in its note or in an indented detail line under it. A line with no "|" is a title alone.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const SETTINGS = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "lib", "settings.mjs");
const { findWorkspace, readSettings, nextTaskList } = await import(pathToFileURL(SETTINGS).href);

const PARKED = /^\[\s*(parked|on[ -]?hold)\s*(?::\s*([^\]]*))?\]\s*/i;
const PARKED_WORD = /\b(parked|on[ -]?hold)\b/i;

export function parseList(text) {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/);
  const q = lines.findIndex((l) => /^##\s+queue\s*$/i.test(l.trim()));
  let body = lines;
  if (q >= 0) {
    const end = lines.findIndex((l, i) => i > q && /^#{1,2}\s/.test(l));
    body = lines.slice(q + 1, end < 0 ? undefined : end);
  }
  const items = [];
  let fence = false;
  for (const line of body) {
    if (/^\s*(```|~~~)/.test(line)) { fence = !fence; continue; }
    if (fence) continue;
    const m = /^(?:[-*+]|\d+[.)])\s+(.+?)\s*$/.exec(line); // top level only: an indented line is detail
    if (!m) {
      // an indented line under an item is that item's detail
      const d = /^\s+(?:(?:[-*+]|\d+[.)])\s+)?(.+?)\s*$/.exec(line);
      if (d && items.length) items.at(-1).details.push(d[1]);
      continue;
    }
    let t = m[1];
    const p = PARKED.exec(t);
    if (p) t = t.slice(p[0].length);
    const parts = t.split(/\s+\|\s+/).map((x) => x.trim());
    const one = parts.length === 1;
    items.push({
      position: items.length + 1,
      id: one ? null : parts[0] || null,
      title: one ? parts[0] : parts[1] || "",
      source: one ? null : parts[2] || null,
      note: one ? null : parts.slice(3).join(" | ") || null,
      parked: !!p,
      parkedWhy: p ? (p[2] || "").trim() || null : null,
      details: [],
      line: m[1],
    });
  }
  // Parked is also said in the note column or a detail line ("waiting: parked until May", "On hold: client").
  // When in doubt it stops and asks: taking a parked item is worse than one question.
  for (const it of items) {
    if (it.parked) continue;
    const said = [it.note, ...it.details].find((x) => x && PARKED_WORD.test(x));
    if (said) { it.parked = true; it.parkedWhy = said; }
  }
  return items;
}

// The fill rules: every section in the project's rule files headed exactly "Next-task list" (any level; the
// hyphen may be a space, any case), up to the next heading at the same level or above. Headings inside fenced
// code are neither starts nor ends.
const FILL_HEADING = /^(#{1,6})\s+next[- ]task\s+list\s*#*\s*$/i;
export function fillRules(s) {
  const out = [];
  for (const rel of (s.workflow && s.workflow.rules) || []) {
    const file = path.resolve(s.workspace, rel);
    let text;
    try { text = fs.readFileSync(file, "utf8"); } catch { continue; }
    const lines = text.split(/\r?\n/);
    let fence = false;
    let open = null; // { level, start }
    const close = (end) => { out.push({ file, heading: lines[open.start].replace(/^#+\s+|\s*#*\s*$/g, ""), text: lines.slice(open.start, end).join("\n").trim() }); open = null; };
    for (let i = 0; i < lines.length; i++) {
      if (/^\s*(```|~~~)/.test(lines[i])) { fence = !fence; continue; }
      if (fence) continue;
      const h = /^(#{1,6})\s/.exec(lines[i]);
      if (!h) continue;
      if (open && h[1].length <= open.level) close(i);
      if (!open && FILL_HEADING.test(lines[i])) open = { level: h[1].length, start: i };
    }
    if (open) close(lines.length);
  }
  return out;
}

const label = (it) => [it.id, it.title].filter(Boolean).join(" ");

export function nextTask(s) {
  const list = nextTaskList(s);
  const base = { from: list.from, list: { path: list.path, rel: list.rel, exists: list.exists }, fillRules: fillRules(s), items: [], top: null };
  const board = s.jira && s.jira.site && s.jira.project;
  if (list.from === "jira") {
    return { ...base, stop: "jira", message: board
      ? `This project's list is its Jira board (nextTask.from: "jira"): taking the top To Do ticket from the board (the Jira path).`
      : `nextTask.from is "jira", but this workspace has no ticket board set (jira.site, jira.project).` };
  }
  if (!list.exists) {
    return { ...base, stop: "missing", message: `No next-task list at ${list.rel} (nextTask.list).${board ? ` This project has a Jira board: set nextTask.from to "jira" to take from it, or say "next ticket".` : ""}` };
  }
  const items = parseList(fs.readFileSync(list.path, "utf8"));
  if (!items.length) return { ...base, items, stop: "empty", message: `The next-task list ${list.rel} is empty.` };
  const top = items[0];
  if (top.parked) {
    return { ...base, items, top, stop: "parked", message: `The top of ${list.rel}, ${label(top)}, is parked${top.parkedWhy ? ` (${top.parkedWhy})` : ""}. Not starting it, and not taking the next one: what should happen?` };
  }
  return { ...base, items, top, stop: null, message: `Next: ${label(top)}${top.source ? ` (${top.source})` : ""}.` };
}

const cli = process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (cli) {
  const args = process.argv.slice(2);
  const wi = args.indexOf("--workspace");
  const start = wi >= 0 ? args[wi + 1] : undefined;
  const ws = findWorkspace(start);
  const s = ws && readSettings(ws);
  if (!s) { console.log(JSON.stringify({ stop: "no-project", message: "This isn't a mendix-agentic workspace (no .claude/mendix-project.json)." }, null, 2)); process.exit(2); }
  if (s.error) { console.log(JSON.stringify({ stop: "error", message: s.error }, null, 2)); process.exit(2); }
  console.log(JSON.stringify(nextTask(s), null, 2));
}
