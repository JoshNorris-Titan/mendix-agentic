// Josh's typed yes to one planned Mendix Portal change (SPB-279). Claude Code's permission box isn't enough on its own: on
// 2026-12-23 a real restore started without his answer though the guard had asked (Claude Code 2.1.357, cause unknown).
//
// hooks/guard-portal.mjs refuses the change, shows it to him and notes that it did (shown). hooks/portal-yes.mjs, on what he
// sends, notes a yes when his whole message is `yes <first six of the code>` (said). The change goes only after both, in
// that order, in the same session. The notes are empty files outside every project, named <session>.<code>.<shown|yes>.
// Like the keys in lib/portal.mjs they stop mistakes, not a program written to get round them.
import fs from "node:fs";
import path from "node:path";
import { localDir } from "./mendix-token.mjs";

const KEEP_MS = 24 * 60 * 60 * 1000;
const dir = () => path.join(localDir(), "portal-yes");
const safe = (session) => (/^[\w-]{8,80}$/.test(session ?? "") ? session : null);
const file = (session, code, what) => path.join(dir(), `${session}.${code}.${what}`);
const at = (f) => { try { return fs.statSync(f).mtimeMs; } catch { return null; } };
export const words = (code) => `yes ${code.slice(0, 6)}`;

function note(session, code, what) {
  fs.mkdirSync(dir(), { recursive: true });
  for (const f of fs.readdirSync(dir())) { const full = path.join(dir(), f); if (Date.now() - (at(full) ?? Date.now()) > KEEP_MS) fs.rmSync(full, { force: true }); }
  fs.writeFileSync(file(session, code, what), "");
}
/** The guard showed Josh this change. Only the first time counts: showing it again doesn't undo a yes. False: it can't be noted. */
export function shown(session, code) {
  if (!safe(session)) return false;
  if (at(file(session, code, "shown")) === null) note(session, code, "shown");
  return true;
}
/** What Josh sent: null (nothing about a change), or { word, code } with code null when no shown change has that word. */
export function said(session, prompt) {
  const m = String(prompt ?? "").trim().match(/^["'`]?yes[ \t]+([0-9a-f]{6}|[0-9a-f]{12})["'`]?[.!]?$/i);
  if (!m) return null;
  const word = m[1].toLowerCase();
  let codes = [];
  if (safe(session)) try { codes = fs.readdirSync(dir()).map((f) => f.split(".")).filter(([s, c, w]) => s === session && w === "shown" && c.startsWith(word)).map(([, c]) => c); } catch { /* none shown yet */ }
  if (codes.length !== 1) return { word, code: null };
  note(session, codes[0], "yes");
  return { word, code: codes[0] };
}
/** Whether Josh said yes to this change, in this session, after it was shown. */
export function hasYes(session, code) {
  if (!safe(session)) return false;
  const s = at(file(session, code, "shown")), y = at(file(session, code, "yes"));
  return s !== null && y !== null && y >= s;
}
