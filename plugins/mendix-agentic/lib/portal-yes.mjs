// Josh's typed yes: to one planned Mendix Portal change (SPB-279), to one git command that can throw away uncommitted work
// (hooks/guard-discard.mjs, SPB-281), and to model writes while the checkout can't be proven current (hooks/model-preflight.mjs, SPB-282).
// Claude Code's permission box isn't enough on its own: on 2026-12-23 a real restore started though he had pressed nothing;
// stray input had answered the box (SPB-280).
//
// Only a message Josh typed counts (lib/typed-message.mjs, SPB-283): the yes is noted with the message it came in, and when it is
// about to be used Claude Code's record must say that message was typed, not an accepted suggestion or sent by a program. Input
// another program types into the terminal looks typed: that can't be told apart.
//
// The Portal's change is described here; the other two work the same way, each with a code of its own (codeFor) and a few
// words saying what the yes is about (about). The one difference: a yes to writes covers the rest of the session (stands).
//
// hooks/guard-portal.mjs refuses the change, shows it to him and notes that it did (shown). hooks/portal-yes.mjs, on what he
// sends, notes a yes when his whole message is `yes <first six of the code>` (said). The change goes only after both, in
// that order, in the same session, and the guard uses the yes up as it lets the change through (takeYes). The next
// message the session gets takes it back, and it runs out after ten minutes: one sent while Claude works may not reach the hook. The notes are files outside every project, named <session>.<code>.<shown|yes>.
// Deleting a project (SPB-269) needs more than a yes: `delete <the project's exact name> <first six of the code>`. Its notes hold that name; others are empty.
// A yes that covers the session (stands) isn't taken back by just any message: the hook can't tell his own from a notice of a tool or
// an agent. A whole message of `no` or `stop` ends it, and what he is shown says so. <session>.<code>.checked: its message was looked up.
// <session>.<code>.sent holds the message his yes came in. <session>.<code>.about holds what a yes that isn't the Portal's is about; <session>.<code>.stands is one that covers the session.
// planned.<code>.name is there from the moment a change that needs his words is planned: Claude may not send those words anywhere.
// Like the keys in lib/portal.mjs they stop mistakes, not a program written to get round them.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { localDir } from "./mendix-token.mjs";
import { notTyped } from "./typed-message.mjs";

const KEEP_MS = 2 * 60 * 60 * 1000;   // as long as a plan lasts
const YES_MS = 10 * 60 * 1000;
const SESSION_MS = 24 * 60 * 60 * 1000;   // a yes that covers the session, from the last time it was used
const dir = () => path.join(localDir(), "portal-yes");
const safe = (session) => (/^[\w-]{8,80}$/.test(session ?? "") ? session : null);
const file = (session, code, what) => path.join(dir(), `${session}.${code}.${what}`);
const at = (f) => { try { const t = fs.statSync(f).mtimeMs; return Date.now() - t > (/\.(stands|checked)$/.test(f) ? SESSION_MS : KEEP_MS) ? null : t; } catch { return null; } };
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
  const all = strings(x), waiting = notes().filter((n) => n.session === "planned");
  if (all.some((s) => /\byes\s+(?:[0-9a-f]{6}|[0-9a-f]{12})\b/i.test(flat(s)))) return true;
  if (!waiting.length) return false;
  // Quotes and escapes a shell takes away don't hide the words of a planned change. Only those count here: read this way, a search for
  // "yes" in a file with a name like a code would be one too.
  // An escaped line end is nothing in bash and a real line end inside PowerShell's quotes, so both are looked at.
  const low = (s) => flat(unquoted(s)).toLowerCase(), ends = /[\\`^]\r?\n/g;
  const texts = all.flatMap((s) => [s, s.replace(/[\\`][nrtfv]/g, " ")]).flatMap((s) => [low(s.replace(ends, "")), low(s.replace(ends, " "))]);
  return waiting.some((n) => { const name = nameIn(n.full); return name !== null && texts.some((s) => s.includes(low(words(n.code, name)))); });
};
/** Text without the quotes and escapes a shell takes away. */
const unquoted = (s) => String(s).replace(/["'`^\\]/g, "");
/** The code of something that isn't a Portal plan: a fingerprint of these parts. Its first six hold a letter and a digit, as a plan's do. */
export function codeFor(...parts) {
  for (let i = 0; ; i++) {
    const code = crypto.createHash("sha256").update(JSON.stringify([...parts, i])).digest("hex").slice(0, 12);
    if (/^(?=[a-f]*\d)(?=\d*[a-f])/.test(code.slice(0, 6))) return code;
  }
}
/** A change that needs his words was planned: they are watched for from now on, as long as the plan lasts. */
export const planned = (code, name) => note("planned", code, "name", name);

// null: there is none (a Portal change); DAMAGED: there is one that can't be read, so what the yes is about isn't known
const DAMAGED = Symbol("damaged");
const aboutOf = (session, code) => {
  try { const a = JSON.parse(fs.readFileSync(file(session, code, "about"), "utf8")); return typeof a?.what === "string" && typeof a.then === "string" ? a : DAMAGED; }
  catch (e) { return e.code === "ENOENT" ? null : DAMAGED; }
};
// through a file of its own and a rename, so another process never reads half of it
const noteAbout = (session, code, about) => { note(session, code, `about-${process.pid}`, JSON.stringify(about)); fs.renameSync(file(session, code, `about-${process.pid}`), file(session, code, "about")); };
/** The guard showed Josh this change. Shown again, its two hours start again, except while a yes to it is waiting. False: it can't be noted.
 *  `about` ({ what, then, stands }) for anything but a Portal change: what it is, what Claude does after the yes, and whether the yes covers the session. */
export function shown(session, code, name, about) {
  if (!safe(session)) return false;
  if (about) noteAbout(session, code, about);
  const y = at(file(session, code, "yes"));
  if (at(file(session, code, "shown")) === null || y === null || Date.now() - y > YES_MS) note(session, code, "shown", name);
  return true;
}
/** What Josh sent: null (nothing about a yes), or { word, code }: code null when no shown change has that word, both null when the words
 *  are only part of the message, or { ended: true } when a `no` or `stop` ended a yes that covered the session; `needs` the words that change does take, when these were others; `about` as it was shown; `damaged` when that can't be read. Whatever it is, a yes from before is taken back.
 *  `from`: the hook's prompt_id and transcript_path, kept with the yes until it is used. */
export function said(session, prompt, from = {}) {
  if (!safe(session)) return null;
  const text = flat(prompt), m = text.match(/^["'`]?(?:yes|delete (?<name>\S.*?)) (?<word>[0-9a-f]{6}|[0-9a-f]{12})["'`]?[.!]?$/i);
  const all = notes(), mine = all.filter((n) => n.session === session);
  mine.filter((n) => n.what === "yes").forEach((n) => drop(n.full));
  notes().filter((n) => n.session === session && n.what?.startsWith("used-")).forEach((n) => drop(n.full));   // and one being used right now
  if (/^["'`]?(no|stop)["'`]?[.!]?$/i.test(text)) {
    const standing = mine.filter((n) => n.what === "stands");
    standing.forEach((n) => drop(n.full));
    return standing.length ? { ended: true } : null;
  }
  if (!m && mine.some((n) => n.what === "shown" && text.toLowerCase().includes(words(n.code, nameIn(n.full)).toLowerCase()))) return { word: null, code: null };
  const word = m?.groups.word.toLowerCase() ?? null, hits = mine.filter((n) => word && n.what === "shown" && n.code.startsWith(word));
  if (hits.length !== 1) {
    if (!m) return null;
    if (!m.groups.name) return { word, code: null };
    // "delete ticket 123456" is no yes to anything. Only the code of a deletion that was shown or planned, or its name and
    // something that looks like such a code (lib/portal.mjs: always letters and digits), makes it one that failed.
    const coded = /^(?=[a-f]*\d)(?=\d*[a-f])(?:.{6}|.{12})$/.test(word);
    const about = (n) => { const name = nameIn(n.full); return name && (n.code.startsWith(word) || (coded && name.toLowerCase() === m.groups.name.toLowerCase())); };
    const near = mine.filter((n) => n.what === "shown" && about(n)).sort((a, b) => at(b.full) - at(a.full))[0];   // the one shown last
    if (near) return { word, code: null, needs: words(near.code, nameIn(near.full)) };
    return all.some((n) => n.session === "planned" && about(n)) ? { word, code: null } : null;
  }
  const name = nameIn(hits[0].full), about = aboutOf(session, hits[0].code), plan = all.find((n) => n.session === "planned" && n.code === hits[0].code);
  // only a Portal deletion has a name, the one its plan has
  if (name === null || about === DAMAGED || (about && name !== "") || (plan && nameIn(plan.full) !== name)) return { word, code: null, damaged: true };
  if (name !== (m.groups.name ?? "")) return { word, code: null, needs: words(hits[0].code, name) };   // letter for letter
  const message = JSON.stringify({ id: from.prompt_id ?? null, transcript: from.transcript_path ?? null });
  if (about?.stands) note(session, hits[0].code, "stands", message);
  else { note(session, hits[0].code, "sent", message); note(session, hits[0].code, "yes", name); }
  return { word, code: hits[0].code, ...(about ? { about } : {}) };
}
// null when Josh typed the message this note names, else why it doesn't count
const untyped = (message, transcript) => {
  let from = null;
  try { from = JSON.parse(message); } catch { /* no note of it: it can't be checked */ }
  return notTyped(from?.id, [from?.transcript, transcript]);
};
/** Josh typed yes to this change, in this session, after it was shown: true once, and the yes is used up. One he didn't type, or that
 *  ran out, is dropped, and `refused` gets the reason. A message that comes in meanwhile (the look-up can take two seconds) takes it back. `transcript`: the hook's transcript_path. */
export function takeYes(session, code, name, { transcript, refused } = {}) {
  if (!safe(session)) return false;
  const s = at(file(session, code, "shown")), y = at(file(session, code, "yes"));
  if (y === null || nameIn(file(session, code, "yes")) !== (name ?? "")) return false;
  const message = nameIn(file(session, code, "sent")), dropYes = () => { drop(file(session, code, "yes")); drop(file(session, code, "sent")); };
  if (Date.now() - y > YES_MS) { dropYes(); refused?.("Josh's yes ran out: one counts for ten minutes, and this came later. He has to type the words again."); return false; }
  if (s === null || y < s) return false;
  const odd = untyped(message, transcript);
  if (odd) { if (nameIn(file(session, code, "sent")) === message) dropYes(); refused?.(odd); return false; }
  // taken by renaming it: of two calls at once only one can
  const mine = file(session, code, `used-${process.pid}`);
  try { fs.renameSync(file(session, code, "yes"), mine); } catch { return false; }
  if (nameIn(file(session, code, "sent")) !== message) { drop(mine); return false; }   // another message's yes, not looked up
  drop(file(session, code, "sent"));
  drop(file(session, code, "shown"));
  try { fs.unlinkSync(mine); } catch { return false; }   // gone: a message came in and took it back
  return at(file(session, code, "yes")) === null;
}
/** Josh typed a yes that covers the session (about.stands), after it was shown, and hasn't ended it. Not used up; it goes a day after its last use.
 *  Ask it before every write: its message is looked up only the first time. */
export function stands(session, code, { transcript, refused } = {}) {
  if (!safe(session)) return false;
  const yes = file(session, code, "stands"), checked = file(session, code, "checked");
  const message = at(yes) === null ? null : nameIn(yes);
  if (!message) return false;
  if (at(checked) === null || nameIn(checked) !== message) {
    const odd = untyped(message, transcript);
    if (odd) { if (nameIn(yes) === message) drop(yes); refused?.(odd); return false; }
    note(session, code, "checked", message);
  }
  const now = new Date();
  try { for (const f of [yes, checked]) fs.utimesSync(f, now, now); } catch { return false; }   // ended meanwhile
  return nameIn(yes) === message;
}
