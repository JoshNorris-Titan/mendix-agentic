// Josh's typed yes to one planned Mendix Portal change (SPB-279). Claude Code's permission box isn't enough on its own: on
// 2026-12-23 a real restore started without his answer though the guard had asked (Claude Code 2.1.357, cause unknown).
//
// hooks/guard-portal.mjs refuses the change, shows it to him and notes that it did (shown). hooks/portal-yes.mjs, on what he
// sends, notes a yes when his whole message is `yes <first six of the code>` (said). The change goes only after both, in
// that order, in the same session, and the guard uses the yes up as it lets the change through (takeYes). The next
// message the session gets takes it back, and it runs out after ten minutes: one sent while Claude works may not reach the hook. The notes are files outside every project, named <session>.<code>.<shown|yes>.
// Deleting a project (SPB-269) needs more than a yes: `delete <the project's exact name> <first six of the code>`. Its notes hold that name; others are empty.
// planned.<code>.name is there from the moment a deletion is planned: Claude may not send those words anywhere.
// Like the keys in lib/portal.mjs they stop mistakes, not a program written to get round them.
import fs from "node:fs";
import path from "node:path";
import { localDir } from "./mendix-token.mjs";

const KEEP_MS = 2 * 60 * 60 * 1000;   // as long as a plan lasts
const YES_MS = 10 * 60 * 1000;
const dir = () => path.join(localDir(), "portal-yes");
const safe = (session) => (/^[\w-]{8,80}$/.test(session ?? "") ? session : null);
const file = (session, code, what) => path.join(dir(), `${session}.${code}.${what}`);
const at = (f) => { try { const t = fs.statSync(f).mtimeMs; return Date.now() - t > KEEP_MS ? null : t; } catch { return null; } };
const drop = (f) => { try { fs.rmSync(f, { force: true }); } catch { /* in use: it ages out */ } };
const notes = () => { try { return fs.readdirSync(dir()).map((f) => { const [session, code, what] = f.split("."); return { session, code, what, full: path.join(dir(), f) }; }).filter((n) => { const fresh = at(n.full) !== null; if (!fresh) drop(n.full); return fresh; }); } catch { return []; } };
const note = (session, code, what, name) => { fs.mkdirSync(dir(), { recursive: true }); fs.writeFileSync(file(session, code, what), name ?? ""); };
const nameIn = (f) => { try { return fs.readFileSync(f, "utf8"); } catch { return null; } };   // null: can't be read, so nothing fits it

/** Text with every run of spaces, line ends, control and invisible characters as one space, and none around it. What Josh sends and
 *  what Claude may send are both read this way, so nothing counts as a yes that wasn't watched for. */
export const flat = (s) => String(s ?? "").replace(/[\s\p{Z}\p{Cc}\p{Cf}]+/gu, " ").trim();
const strings = (x) => (typeof x === "string" ? [x] : x && typeof x === "object" ? Object.entries(x).flatMap(([k, v]) => [k, ...strings(v)]) : []);

/** The words Josh types for a change; `name` only when they must hold one (a plan's `typed`). */
export const words = (code, name) => `${name ? `delete ${name}` : "yes"} ${code.slice(0, 6)}`;
/** Whether Josh can be the one typing in this session: not one a program started (claude -p), not a hands-off run. */
export const typedIn = (env = process.env) => /^(?!sdk)./i.test(env.CLAUDE_CODE_ENTRYPOINT || "") && !env.MENDIX_AUTONOMOUS_RUN;
/** Whether something Claude is about to send or run holds the words of a yes. */
export const holdsYes = (x) => {
  const all = strings(x), deletions = notes().filter((n) => n.session === "planned");
  if (all.some((s) => /\byes\s+(?:[0-9a-f]{6}|[0-9a-f]{12})\b/i.test(flat(s)))) return true;
  if (!deletions.length) return false;
  // a deletion's words are known from the moment it is planned, so only those count; quotes and escapes a shell takes away don't hide them
  const bare = (s) => flat(s.replace(/["'`^\\]/g, "")).toLowerCase(), texts = all.flatMap((s) => [bare(s), bare(s.replace(/[\\`][nrtfv]/g, " "))]);
  return deletions.some((n) => { const name = nameIn(n.full); return name && texts.some((s) => s.includes(bare(words(n.code, name)))); });
};
/** A deletion was planned: its words are watched for from now on, as long as the plan lasts. */
export const planned = (code, name) => note("planned", code, "name", name);

/** The guard showed Josh this change. Only the first time counts: showing it again doesn't undo a yes. False: it can't be noted. */
export function shown(session, code, name) {
  if (!safe(session)) return false;
  if (at(file(session, code, "shown")) === null) note(session, code, "shown", name);
  return true;
}
/** What Josh sent: null (nothing about a yes), or { word, code }: code null when no shown change has that word, both null when the words
 *  are only part of the message; `needs` the words that change does take, when these were others. Whatever it is, a yes from before is taken back. */
export function said(session, prompt) {
  if (!safe(session)) return null;
  const text = flat(prompt), m = text.match(/^["'`]?(?:yes|delete (?<name>\S.*?)) (?<word>[0-9a-f]{6}|[0-9a-f]{12})["'`]?[.!]?$/i);
  const mine = notes().filter((n) => n.session === session);
  mine.filter((n) => n.what === "yes").forEach((n) => drop(n.full));
  if (!m) return mine.some((n) => n.what === "shown" && text.toLowerCase().includes(words(n.code, nameIn(n.full)).toLowerCase())) ? { word: null, code: null } : null;
  const word = m.groups.word.toLowerCase(), hits = mine.filter((n) => n.what === "shown" && n.code.startsWith(word));
  if (hits.length !== 1) return m.groups.name && !/\d/.test(word) ? null : { word, code: null };   // "delete the facade" is no yes to anything
  const name = nameIn(hits[0].full);
  if (name !== (m.groups.name ?? "")) return { word, code: null, needs: name === null ? null : words(hits[0].code, name) };   // letter for letter
  note(session, hits[0].code, "yes", name);
  return { word, code: hits[0].code };
}
/** Josh said yes to this change, in this session, after it was shown: true once, and the yes is used up. */
export function takeYes(session, code, name) {
  if (!safe(session)) return false;
  const s = at(file(session, code, "shown")), y = at(file(session, code, "yes"));
  if (s === null || y === null || y < s || Date.now() - y > YES_MS) return false;
  if (nameIn(file(session, code, "yes")) !== (name ?? "")) return false;
  drop(file(session, code, "yes")); drop(file(session, code, "shown"));
  return at(file(session, code, "yes")) === null;
}
