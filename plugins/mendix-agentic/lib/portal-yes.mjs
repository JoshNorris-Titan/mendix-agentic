// Josh's go-ahead, read from what he himself sent in this session (lib/typed-message.mjs, SPB-298). No code to type back.
//
//   asked   A Mendix Portal change he asked for: his request is the yes. Claude names his words (run <code> --asked "<his words>"), and
//           they must be in a message of his. So Claude can't start one by itself, and a stray key press starts nothing (SPB-279, SPB-280).
//   agreed  Something that can't be undone (a deletion, emptying an environment, a git command that throws away work): it is refused and
//           shown to him once, and goes when all he sent since is a plain yes.
//   stands  As agreed, for model writes while the checkout can't be proven current (SPB-282). It covers the rest of the session, until he sends only `no` or `stop`.
//
// Whether his words really ask for this change is Claude's to judge; the guard shows him the words it went by. The notes are files
// outside every project, named <session>.<code>.<shown|stands|used>. They stop mistakes, not a program written to get round them.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { localDir } from "./mendix-token.mjs";
import { fromJosh } from "./typed-message.mjs";

const KEEP_MS = 2 * 60 * 60 * 1000;   // as long as a plan lasts
const SESSION_MS = 24 * 60 * 60 * 1000;   // how far back a request counts, and a yes that covers the session, from the last time it was used
const dir = () => path.join(localDir(), "portal-yes");
const safe = (session) => /^[\w-]{8,80}$/.test(session ?? "");
const file = (session, code, what) => path.join(dir(), `${session}.${code}.${what}`);
const drop = (f) => { try { fs.rmSync(f, { force: true }); } catch { /* in use: it ages out */ } };
const readNote = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
function writeNote(f, x) {
  fs.mkdirSync(dir(), { recursive: true });
  for (const n of fs.readdirSync(dir())) { const old = path.join(dir(), n); try { if (Date.now() - fs.statSync(old).mtimeMs > SESSION_MS) drop(old); } catch { /* gone */ } }
  const own = `${f}-${process.pid}`;   // renamed into place, so another process never reads half of it
  fs.writeFileSync(own, JSON.stringify(x)); fs.renameSync(own, f);
}

// Makes the note, unless it is there: of several calls at once only one gets true.
function claim(f, x) {
  fs.mkdirSync(dir(), { recursive: true });
  try { fs.writeFileSync(f, JSON.stringify(x), { flag: "wx" }); return true; } catch (e) { if (e.code === "EEXIST") return false; throw e; }
}

/** Text with every run of spaces, line ends, control and invisible characters as one space, and none around it. */
export const flat = (s) => String(s ?? "").replace(/[\s\p{Z}\p{Cc}\p{Cf}]+/gu, " ").trim();
const plain = (s) => flat(String(s ?? "").replace(/<(ide_\w+|system-reminder)>[^]*?<\/\1>/g, " ")).replace(/[\u2018\u2019\u00b4\u0060\u02bc\uff07]/g, "'").replace(/[\u201c\u201d]/g, '"').toLowerCase();
/** Whether Josh can be the one writing in this session: not one a program started (claude -p), not a hands-off run. */
export const typedIn = (env = process.env) => /^(?!sdk)./i.test(env.CLAUDE_CODE_ENTRYPOINT || "") && !env.MENDIX_AUTONOMOUS_RUN;
/** The code of something that isn't a Portal plan: a fingerprint of these parts. */
export const codeFor = (...parts) => crypto.createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 12);

// Any sign of a no counts as one, wherever it is in the message and whatever it is about: a wrong guess then costs one short question,
// where guessing which no is meant started a deploy he had stopped (SPB-298's reviews). No list has every way to call something off,
// so this only backs up Claude, who has read these messages. One he hasn't read yet stops the change whatever it says (unread).
const NO = /\b(?:no|nope|nah|not|never|never ?mind|nvm|neither|nor|none|nothing|cannot|\p{L}+n't|(?:do|ca|wo|is|are|was|did|does|have|has|should|would|could)nt|stop|cancel|abort|halt|quit|kill|pause|wait|without|unless|until|hold|hang on|later|postpone|delay|forget (?:it|that|about)|my mind|second thoughts?|let me)\b/u;
// said along with a request, and no sign of a no
const HARMLESS = /\b(?:let me know|tell me) (?:how it goes|(?:when|once) (?:it's|that's|this is|it is|that is|you're|you are) (?:done|finished|live|deployed|up|through))(?=[\s.!]*$)|\bno need to (?:wait|ask|check)\b/g;
const saysNo = (text) => NO.test(plain(text).replace(HARMLESS, " "));
const DEPENDS = /\b(?:if|whether|when|once|after|(?:tonight|tomorrow)(?!'s)|at \d{1,2}(?::\d\d| ?[ap]m))\b/;   // a request for another moment, or under a condition
const ownWords = (text) => plain(String(text ?? "").replace(/<pasted_content\b([^>]*)>[^]*?(?:<\/pasted_content\1>|$)/g, " "));   // what he pasted is somebody's text, not his request
/** Whether a message sent after his request may take it back. */
export const takesBack = (text) => saysNo(text) || /\b(?:undo|revert|keep|leave|instead|skip|scrap|scratch|drop|back out|wrong|actually|other (?:one|build|package|version|backup|environment)|only (?:if|when|after|once)|tonight|roll (?:it )?back|belay|nm|too (?:early|soon)|first|tomorrow|mistake)\b/.test(plain(text));
/** The first message since `at` that Claude hasn't read yet and that isn't a plain yes. */
const unread = (got, at) => got.waiting.find((x) => x.at >= at && !isYes(x.text));
const bareWords = (s) => ` ${s.replace(/[^\p{L}\p{N}']+/gu, " ").trim()} `;
const LEAD = "yes|yep|yeah|yup|yea|y|confirm|confirmed|approve|approved|absolutely|definitely|proceed|go ahead|go for it|please do|i'm sure|that's fine", FILL = "ok|okay|sure|please|and|now|thanks|thank you";
const DOES = "(?:do|run|delete|empty|remove|discard|reset|throw) (?:it|that|this|them|(?:both|all)(?: of (?:them|these|those))?)(?:(?: all| both)? away)?", NAMES = "(?:delete|empty|remove|discard) (?:the|my|that|this) (?:backups?|projects?|environments?|webhooks?|settings?|values?|changes)", BOTH = "(?:(?:to|for) )?(?:both|all)(?: of (?:them|these|those))?";
const PLAIN_YES = new RegExp(`^(?:ok|okay|sure|(?:(?:${FILL}) )*(?:(?:${LEAD})(?: (?:${LEAD}|${FILL}|${DOES}|${NAMES}|${BOTH}))*|${DOES}(?: (?:${LEAD}|${FILL}|${BOTH}))*))$`);   // each word fits one alternative only, so a long message can't make it hang
/** Whether a whole message is a plain yes and nothing else. Naming the thing ("delete the backup") is one only after a yes: by itself it may be another request. */
export const isYes = (text) => String(text ?? "").length < 2000 && PLAIN_YES.test(plain(text).replace(/[.,!]+/g, " ").replace(/ +/g, " ").trim());

/** Whether a yes is for more than one thing. "Delete it all" is one. */
const forMore = (text) => /\b(?:both|them|these|those|(?<!\b(?:it|that|this) )all|backups|projects|environments|webhooks|settings|values)\b/.test(plain(text));
const YES_MS = 30 * 60 * 1000;   // how long before a plan a bare yes still counts

const ODD = { suggestion: "What came in was a suggestion that was accepted with one key press, so it doesn't count; a few words of his own do.",
  version: "This Claude Code version doesn't record how a message was sent, so his can't be told from an accepted suggestion. It needs a newer one (2.1.357 records it).",
  other: "Claude Code didn't record the last message as one he wrote." };
const UNKNOWN = "What Josh sent can't be read from Claude Code's record of this session, so it isn't known.";
const heard = (event, since) => fromJosh(event.transcript_path, since, event.prompt_id);

/** Whether `words` are Josh's own, sent in this session: { ok: true, text } or { ok: false, why }. `once` names what the request is for: one
 *  message starts that once, unless `began(code)` says the earlier try never sent anything (null: it has noted nothing). `planned`: when the change was planned (ms). */
export function asked(event, { words, once, code, planned, began = () => true }) {
  const no = (why) => ({ ok: false, why });
  if (!safe(event.session_id)) return no("Claude Code didn't say which session this is, so what Josh asked in it can't be looked up.");
  const want = bareWords(plain(words)), got = heard(event, Date.now() - SESSION_MS);
  if (!got.known) return no(UNKNOWN);
  const odd = got.odd.at(-1), said = got.messages.filter((m) => want.trim() && bareWords(ownWords(m.text)).includes(want));
  if (!said.length) return no(`Josh didn't send "${words}" in this session in the last day.${odd ? ` ${ODD[odd.odd]}` : ""}`);
  const m = said.at(-1);   // the last time he said it
  if (saysNo(m.text)) return no(`Josh's message ("${flat(m.text).slice(0, 80)}") also has a no in it, so it may not mean this.`);
  if (DEPENDS.test(plain(m.text).replace(HARMLESS, " "))) return no(`Josh's message ("${flat(m.text).slice(0, 80)}") has a condition or another moment in it. Ask him whether it should go now.`);
  if (want.trim().split(" ").length < 2 && m.at < planned && !(isYes(m.text) && m === got.messages.at(-1) && planned - m.at < YES_MS)) return no(`"${words}" is one word from before this change was planned, so it doesn't show that he asked for it. Name the words he asked with.`);
  const ended = got.messages.slice(got.messages.indexOf(m) + 1).concat(got.odd.filter((x) => x.at >= m.at)).find((x) => takesBack(x.text)) ?? unread(got, m.at);   // an accepted suggestion can't allow it, but can stop it
  if (ended) return no(`After that Josh sent "${flat(ended.text).slice(0, 80)}". Ask him whether it should still go.`);
  // a bare yes starts one thing, whatever it is; words that ask for something may cover two different changes
  const used = file("message", codeFor(isYes(m.text) && !forMore(m.text) ? "yes" : once, m.id), "used"), before = readNote(used);
  if (before?.gone) return no("That yes already counted for something else.");
  if (before && before.code !== code && (began(before.code) ?? Date.now() - before.at < 60000)) return no("That message already started this once. Tell Josh how it went and ask whether to do it again.");
  if (before) writeNote(used, { code, at: Date.now() });
  else if (!claim(used, { code, at: Date.now() })) return no("That message is starting this in another call right now.");   // a run that has only just started has noted nothing yet
  return { ok: true, text: flat(m.text) };
}

const show = (event, code) => writeNote(file(event.session_id, code, "shown"), { at: Date.now() });
// { yes: his messages } when all he sent since `at` is a plain yes, else { why } ("" when he sent nothing yet)
function unanswered(event, at) {
  const got = heard(event, at);
  if (!got.known) return { why: UNKNOWN };
  if (!got.messages.length) return { why: got.odd.length ? ODD[got.odd.at(-1).odd] : "" };
  const other = got.messages.find((m) => !isYes(m.text)) ?? got.odd.find((m) => takesBack(m.text)) ?? unread(got, at);
  return other ? { why: `What Josh sent since ("${flat(other.text).slice(0, 80)}") isn't a plain yes to this.` } : { yes: got.messages };
}
/** Whether Josh said yes after this was shown to him: { ok } or { ok: false, why }. Not yet, or something else: it counts as shown now,
 *  so the caller must show it. A yes is used up. `lost`: it can't be noted, so no yes can count. */
export function agreed(event, code) {
  if (!safe(event.session_id)) return { ok: false, lost: true, why: "Claude Code didn't say which session this is, so Josh's yes can't be tied to it." };
  const f = file(event.session_id, code, "shown"), n = readNote(f);
  let { yes, why } = n && Date.now() - n.at < KEEP_MS ? unanswered(event, n.at) : { why: "" };
  // one yes is for one thing, unless he said both or all: two deletions may have been shown before it
  if (yes && !yes.some((m) => forMore(m.text) || claim(file("message", codeFor("yes", m.id), "used"), { code, gone: true }))) why = "That yes already counted for something else, or in another call.";
  else if (yes && claim(file(event.session_id, `${code}-${n.at}`, "used"), {})) { drop(f); return { ok: true }; }   // else another call took it
  show(event, code);
  return { ok: false, why: why ?? "" };
}
/** As agreed, but one yes covers the session until he sends only `no` or `stop`, or a day goes by without use. */
export function stands(event, code) {
  if (!safe(event.session_id)) return agreed(event, code);
  const f = file(event.session_id, code, "stands"), n = readNote(f), now = Date.now();
  if (n && now - n.at < SESSION_MS) {
    const got = heard(event, n.at);
    if (!got.known) return { ok: false, lost: true, why: UNKNOWN };
    if (![...got.messages, ...got.waiting].some((m) => /^(?:(?:no|stop)[,.! ]*)+$/.test(plain(m.text)))) { writeNote(f, { at: Math.max(n.at, now - 60000) }); return { ok: true }; }   // a minute's slack: a message may reach the record late
    drop(f);
  }
  const a = agreed(event, code);
  if (a.ok) writeNote(f, { at: now });
  return a;
}
