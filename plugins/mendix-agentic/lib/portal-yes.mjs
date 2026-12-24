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

/** Text with every run of spaces, line ends, control and invisible characters as one space, and none around it. */
export const flat = (s) => String(s ?? "").replace(/[\s\p{Z}\p{Cc}\p{Cf}]+/gu, " ").trim();
const plain = (s) => flat(String(s ?? "").replace(/<(ide_\w+|system-reminder)>[^]*?<\/\1>/g, " ")).replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').toLowerCase();
/** Whether Josh can be the one writing in this session: not one a program started (claude -p), not a hands-off run. */
export const typedIn = (env = process.env) => /^(?!sdk)./i.test(env.CLAUDE_CODE_ENTRYPOINT || "") && !env.MENDIX_AUTONOMOUS_RUN;
/** The code of something that isn't a Portal plan: a fingerprint of these parts. */
export const codeFor = (...parts) => crypto.createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 12);

const NO = /\b(?:no|nope|stop|cancel|abort|wait|don't|dont|do not|hold on|hold off|never ?mind|not yet|not now)\b/;
/** Whether a message takes back what he asked before: a short one with a no in it, or a longer one that starts with it. "Stop the app" is about something else. */
export function takesBack(text) {
  const t = plain(text).replace(/\b(?:no problem|no worries|don't worry|dont worry|don't forget|(?:stop|cancel) (?:the|my) (?!(?:deploy|deployment|release|restore|change|run)\b)\S+)/g, " ").replace(/^[\s,.!]+/, "");
  return NO.test(t.split(" ").length <= 6 ? t : t.match(/^(?:\S+ ){0,2}\S+/)[0]);
}
const bareWords = (s) => ` ${s.replace(/[^\p{L}\p{N}']+/gu, " ").trim()} `;
const YES = "yes yep yeah yup yea y confirm confirmed approve approved go do delete empty remove discard throw proceed absolutely definitely".split(" ");
const WITH = new Set([...YES, ..."ok okay sure please ahead for it that them this both all now and away with the thanks thank you i am i'm backup project environment webhook setting value changes".split(" ")]);
/** Whether a whole message is a plain yes: a few words, all of them ordinary in one. Any other word (a doubt, a question, a number, another subject) and Claude asks again. */
export function isYes(text) {
  const t = plain(text), w = t.replace(/[.,!]+/g, " ").trim().split(/\s+/);
  if (/^(?:ok|okay|sure)$/.test(w.join(" "))) return true;
  return w.length <= 12 && w.every((x) => WITH.has(x)) && YES.includes(w.find((x) => !["ok", "okay", "sure", "please"].includes(x)));
}

const ODD = { suggestion: "What came in was a suggestion that was accepted with one key press, so it doesn't count; a few words of his own do.",
  version: "This Claude Code version doesn't record how a message was sent, so his can't be told from an accepted suggestion. It needs a newer one (2.1.357 records it).",
  other: "Claude Code didn't record the last message as one he wrote." };
const UNKNOWN = "What Josh sent can't be read from Claude Code's record of this session, so it isn't known.";
const heard = (event, since) => fromJosh(event.transcript_path, since, event.prompt_id);

// Whether the words he is quoted with, or what comes before them in the same part of the sentence, say he doesn't want it.
function refused(text, want) {
  const parts = text.replace(/[^\p{L}\p{N}']+/gu, (x) => (/[^\s\-/()"]/.test(x) ? " | " : " ")).trim().split(/\s+/), words = parts.filter((x) => x !== "|");
  const quote = want.trim().split(" "), first = words.findIndex((_, i) => quote.every((q, j) => words[i + j] === q));
  let at = 0;
  for (let n = 0; at < parts.length; at++) if (parts[at] !== "|" && n++ === first) break;
  let from = at;
  while (from > 0 && !["|", "and", "then", "but"].includes(parts[from - 1])) from--;
  return /\b(?:don't|dont|not|never|cancel)\b/.test([...parts.slice(from, at), ...quote].join(" "));
}

/** Whether `words` are Josh's own, sent in this session: { ok: true, text } or { ok: false, why }. `once` names what the request is for: one
 *  message starts that once, unless `began(code)` says the earlier try never sent anything (null: it has noted nothing). `planned`: when the change was planned (ms). */
export function asked(event, { words, once, code, planned, began = () => true }) {
  const no = (why) => ({ ok: false, why });
  if (!safe(event.session_id)) return no("Claude Code didn't say which session this is, so what Josh asked in it can't be looked up.");
  const want = bareWords(plain(words)), got = heard(event, Date.now() - SESSION_MS);
  if (!got.known) return no(UNKNOWN);
  const odd = got.odd.at(-1), said = got.messages.filter((m) => want.trim() && bareWords(plain(m.text)).includes(want));
  if (!said.length) return no(`Josh didn't send "${words}" in this session in the last day.${odd ? ` ${ODD[odd.odd]}` : ""}`);
  const m = said.at(-1);   // the last time he said it
  if (refused(plain(m.text), want)) return no(`Josh wrote "${flat(m.text).slice(0, 80)}", which reads as not wanting it.`);
  if (want.trim().split(" ").length < 2 && m.at < planned) return no(`"${words}" is one word from before this change was planned, so it doesn't show that he asked for it. Name the words he asked with.`);
  const ended = got.messages.slice(got.messages.indexOf(m) + 1).concat(got.waiting.filter((x) => x.at >= m.at)).find((x) => takesBack(x.text));
  if (ended) return no(`After that Josh sent "${flat(ended.text).slice(0, 80)}". Ask him whether it should still go.`);
  const used = file(event.session_id, codeFor(once, m.id), "used"), before = readNote(used);
  if (before && before.code !== code && (began(before.code) ?? Date.now() - before.at < 60000)) return no("That message already started this once. Tell Josh how it went and ask whether to do it again.");
  writeNote(used, { code, at: Date.now() });   // a run that has only just started has noted nothing yet
  return { ok: true, text: flat(m.text) };
}

const show = (event, code) => writeNote(file(event.session_id, code, "shown"), { at: Date.now() });
// null when all he sent since `at` is a plain yes, else why not ("" when he sent nothing yet)
function unanswered(event, at) {
  const got = heard(event, at);
  if (!got.known) return UNKNOWN;
  if (!got.messages.length) return got.odd.length ? ODD[got.odd.at(-1).odd] : "";
  const other = got.messages.find((m) => !isYes(m.text)) ?? got.waiting.find((m) => takesBack(m.text));
  return other ? `What Josh sent since ("${flat(other.text).slice(0, 80)}") isn't a plain yes to this.` : null;
}
/** Whether Josh said yes after this was shown to him: { ok } or { ok: false, why }. Not yet, or something else: it counts as shown now,
 *  so the caller must show it. A yes is used up. `lost`: it can't be noted, so no yes can count. */
export function agreed(event, code) {
  if (!safe(event.session_id)) return { ok: false, lost: true, why: "Claude Code didn't say which session this is, so Josh's yes can't be tied to it." };
  const f = file(event.session_id, code, "shown"), n = readNote(f);
  const why = n && Date.now() - n.at < KEEP_MS ? unanswered(event, n.at) : "";
  if (why === null) { try { fs.unlinkSync(f); return { ok: true }; } catch { /* another call took it */ } }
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
    if (![...got.messages, ...got.waiting].some((m) => /^(?:no|stop)[.! ]*$/.test(plain(m.text)))) { writeNote(f, { at: Math.max(n.at, now - 60000) }); return { ok: true }; }   // a minute's slack: a message may reach the record late
    drop(f);
  }
  const a = agreed(event, code);
  if (a.ok) writeNote(f, { at: now });
  return a;
}
