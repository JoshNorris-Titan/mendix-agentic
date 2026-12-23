// App feedback, and epics, stories and tasks on Mendix's own board (SPB-270). lib/portal.mjs plans, shows and runs the changes like
// any other; `t` is described at the top of lib/portal-deploy.mjs. skills/feedback-and-stories/scripts/look.mjs shows what is there.
//
//   * Feedback is written by the app's users: untrusted text. It is shown as marked-off data, without what can't be seen on a
//     screen, and with e-mail addresses and the sender's own name hidden (noPeople says how far that goes).
//   * A plan and the change log name feedback by its number, its date and its ID only. What goes to the board is in the plan word for word, so
//     a text with an e-mail address in it is refused. The board's own titles and names are in the plan too, the one that is
//     written over in full, because it can only be put back from there; e-mail addresses and secrets in them are hidden.
//   * Mendix finds one feedback item by its own long ID, with no app in the address. So the app lock is kept here: that ID is only
//     ever taken from the list of this project's own app, never from the caller.
//   * What is made from feedback or mentions it, and a text that is written over wait for the yes Josh types.
//
// An epic can't be changed or deleted from here: that needs its long ID, Mendix's list gives only a short one (seen 2026-12-23), and no
// call reads an epic by its long ID, so one from anywhere else can't be proven to be the epic Josh was shown.
// Not in Mendix's API, so not here: deleting or archiving a story, changing or deleting a task, putting a story in an epic,
// linking a story to feedback, the list of feedback statuses.
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { UUID, day, is, no, unsure, until } from "./portal-deploy.mjs";
import { inRepository, plain } from "./portal-deploy.mjs";
import { bare } from "./portal-hide.mjs";
const ID = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}", ONE = `(?:\\d{1,9}|${ID})`;
export const NUMBER = new RegExp(`^${ONE}$`, "i"), FROM = new RegExp(`^(?:none|${ONE}(?:\\s*,\\s*${ONE}){0,19})$`, "i"), OFFSET = /^\d{1,5}$/;
export const STORY = /^[A-Za-z0-9][\w-]{0,40}$/;
export const LEVELS = ["Active", "NextSprint", "InRefinement", "Backlog"], TYPES = ["Bug", "Feature"];

// ---- text somebody else wrote ----
// the last part starts as a word (digits stuck to it go along), and isn't the end of a file's name: 5@12.50, mermaid@10.2.1 and icon@2x.png aren't addresses
const FILE_END = "(?:png|jpe?g|gif|svg|webp|bmp|ico|pdf|docx?|xlsx?|pptx?|csv|txt|json|xml|html?|s?css|mp[34]|woff2?|m?jsx?|tsx?|mpr|mpk)(?![\\p{L}\\p{N}])", LOCAL = "[^\\s<>()[\\]\"',;:@＠|/?&=#]{1,64}";
const MAIL = new RegExp(`${LOCAL}(?:'${LOCAL}){0,3}(?:[@＠]|%(?:25)*40)[\\p{L}\\p{M}\\p{N}-]+(?:\\.[\\p{L}\\p{M}\\p{N}-]+)*\\.(?!${FILE_END})(?:xn--[\\p{L}\\p{N}-]+|\\p{L}[\\p{L}\\p{M}]+[\\p{L}\\p{M}\\p{N}]*)`, "giu");
/** Without what can't be seen on a screen: control characters, and the ones that hide or turn text around. */
export const clean = (s) => String(s ?? "").replace(/\r\n?|[\u2028\u2029]/g, "\n").replace(/[\p{Cc}\p{Cf}]/gu, (c) => (c === "\n" || c === "\t" ? c : "")).trim();
export const oneLine = (s, max = 200) => { const x = clean(s).replace(/\s+/g, " "); return x.length > max ? `${x.slice(0, max)}...` : x; };
const MARK = "(e-mail)";
export const noMail = (s) => clean(s).replace(MAIL, MARK);
// "the key is missing" says nothing secret; "the key is hunter2" does. Only these words stay, and only where the sentence ends there
// or goes on with an ordinary word: "correct horse battery" may be the secret itself.
const SAFE = "not|never|missing|required|needed|wrong|incorrect|correct|invalid|expired|empty|blank|unknown|always|still|too", CLOSE = "[)\\]\"'\\u201d\\u2019\\u00bb]*";
const ORDINARY = `${SAFE}|an?|the|and|or|but|when|if|after|before|because|for|in|on|at|by|from|to|with|of|is|as|so|then|that|this|it|i|we|you|they|my|our|your|there|here|again|now|yet|anymore|while|since|until|even|although|though|please|working|accepted|allowed|shown|sent|saved|valid|set|found|recogni[sz]ed|stored|reset|changed|updated|used|being|able|available|visible|long|short|old|weak`;
const NOT_SECRET = new RegExp(`(\\b[\\w-]*(?:password|passwd|pwd|secret|token|authorization|key)["']?\\s+i)(s\\s+(?:${SAFE}))(?=${CLOSE}(?:[.!?;\\u2026][.!?;\\u2026)\\]"'\\u201d\\u2019\\u00bb]*(?:\\s|$)|[:,]?${CLOSE}(?:\\s*$|[^\\S\\n]*\\n|\\s+(?:${ORDINARY})(?![\\p{L}\\p{N}_-]))))`, "giu");
/** `bare` for prose. */
export const noSecrets = (s) => bare(String(s ?? "").replace(/\uE000/g, "").replace(NOT_SECRET, "$1\uE000$2")).replace(/\uE000/g, "");
const NO_SPACES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]/u;
const flat = (c) => c.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
/**
 * What an app user wrote, without e-mail addresses and the name they are known by: the whole name, also written as joe.sudlow or
 * JoeSudlow, and each part of three letters or more, whatever the capitals, accents, apostrophes and hyphens. For a name that is an
 * e-mail address, the parts before the @. Without a name, or with one of a single word (a login), the parts of `mail` too, but not the words of a shared mailbox. In a web address the host stays as it is: the app's own name may be a part of someone's.
 * Nicknames, initials, shorter parts, other people's names and an e-mail address in words ("joe at x dot test") stay.
 */
export function noPeople(s, name, mail) {
  const one = !/\S\s+\S/.test(clean(name)), find = one ? namePattern(...[name, clean(mail).replace(/[+@＠].*$/s, "").replace(/\d+/g, " ")].map((x) => clean(x).replace(/[@＠].*$/s, "").replace(SHARED, " "))) : namePattern(name), plainPart = (x) => noMail(x.normalize("NFC")).split(MARK).map((y) => hideNames(y, find)).join(MARK);
  const keep = (x) => x.match(/^\s*/)[0] + plainPart(x) + (x.trim() ? x.match(/\s*$/)[0] : "");
  const inAddress = (x) => { let d = x; try { d = decodeURIComponent(x); } catch { /* not encoded */ } d = d.normalize("NFC"); const h = plainPart(d); return h === d ? x : h.replace(/\s/g, "%20"); };
  const address = (x) => { const [, scheme, host, rest] = x.match(/^(\w+:\/\/)([^/?#]*)(.*)$/s); return scheme + host.replace(/^.*@/, "(hidden)@") + rest.split(/([/?&=#;]+)/).map((y, i) => (i % 2 || !y ? y : inAddress(y))).join(""); };
  return String(s ?? "").split(/(https?:\/\/[^\s<>"]+)/i).map((x, i) => (i % 2 ? address(x) : keep(x))).join("");
}
// a login or mailbox that is a job and not a person: its words are ordinary ones in a text
const SHARED = /(?<!\p{L})(?:support|admin|administrator|info|test|tester|user|orders?|desk|help|help[-_.]?desk|service[-_.]?desk|(?:customer[-_.]?)?services?|sales|office|team|contact|e?mail|billing|accounting|finance|invoices?|marketing|hello|webmaster|postmaster|shop|reception|feedback|(?:do[-_.]?)?not?[-_.]?reply)(?!\p{L})/giu;
function namePattern(...names) {
  const found = names.flatMap(nameForms);
  return found.length ? new RegExp(found.map((w) => (NO_SPACES.test(w) ? w : `(?<![\\p{L}\\p{N}])${w}(?![\\p{L}\\p{N}])`)).join("|"), "gu") : null;
}
function nameForms(name) {
  const each = flat(clean(name).replace(/[@＠].*$/s, "")).split(/\s+/).map((w) => w.split(/[^\p{L}\p{N}]+/u).filter((y) => /\p{L}/u.test(y))).filter((w) => w.length);
  const between = "[\\s._+'\u2018\u2019\u02bc`\\-\u2010\u2011\u2013]*", parts = each.flat(), long = (w) => w.length > 2 || (w.length > 1 && NO_SPACES.test(w));
  return [...(parts.length > 1 ? [parts.join(between)] : []), ...each.filter((w) => w.length > 1 && long(w.join(""))).map((w) => w.join(between)), ...parts.filter(long)];
}
// looked for in a flattened copy; `at` says which character of the text each one there came from
function hideNames(text, find) {
  if (!find) return text;
  const chars = [...text], at = []; let copy = "";
  chars.forEach((c, i) => { const f = flat(c); copy += f; for (let k = 0; k < f.length; k++) at.push(i); });
  let out = "", from = 0;
  for (const m of copy.matchAll(find)) {
    const a = at[m.index], b = at[m.index + m[0].length - 1] + 1;
    if (a < from) continue;
    out += `${chars.slice(from, a).join("")}(name)`; from = b;
  }
  return out + chars.slice(from).join("");
}
/** A title or name from the board, for a plan or a list: whole, but without e-mail addresses and secrets. */
export const shownText = (s) => tidy(noSecrets(noMail(s)));
const tidy = (s) => clean(s).normalize("NFC").replace(/\s+/g, " "), hidesSome = (s) => shownText(s) !== tidy(s);
const block = (s, mark = "    ") => clean(s).split("\n").map((l) => `${mark}${l}`).join("\n");

// ---- what is there ----
const odd = (what) => Object.assign(new Error(`${what}: Mendix answered in a form this doesn't know, so what is there isn't known`), { odd: true });
const listIn = (j, key, what) => (Array.isArray(j?.[key]) ? j[key] : (() => { throw odd(what); })());
const TOTAL = { stories: "totalStories", epics: "totalEpics", labels: "totalLabels" };
async function pages(read, id, key, what) {
  const all = []; let short = false;
  for (let i = 0; ; i++) {
    let j;
    // Mendix's docs allow no second page of labels, though it answered one (2026-12-23): a no there is a list that was cut off
    try { j = await read(id, { offset: String(all.length) }); } catch (e) { if (i && e.status === 400) { short = true; break; } throw e; }
    const page = listIn(j, key, what), total = Number.isInteger(j[TOTAL[key]]) ? j[TOTAL[key]] : null;
    all.push(...page);
    const more = total === null ? page.length >= 100 : all.length < total;
    if (!more) break;
    if (!page.length || all.length >= 5000) { short = true; break; }
  }
  return Object.assign(all, { short });
}
/** What to say about a list that isn't whole, or null. */
export const cutOff = (list, what) => (list.short ? `The list of ${what} was cut off after ${list.length}; there are more` : null);
/** This app's feedback, newest first. */
export async function feedbackItems(read) {
  const got = await pages(read, "feedback-list", "items", "App feedback");
  if (got.some((x) => !UUID.test(x?.uuid ?? ""))) throw odd("App feedback");   // it can't be told from the others
  const all = new Map(got.map((x) => [x.uuid.toLowerCase(), x]));
  return Object.assign([...all.values()].sort((a, b) => (Date.parse(b.submissionDate) || 0) - (Date.parse(a.submissionDate) || 0)), { short: got.short });
}
/** The number the Portal shows, or the long ID for one without. */
export const numberOf = (x) => (Number.isInteger(x.displayId) && x.displayId > 0 ? String(x.displayId) : x.uuid.toLowerCase());
export const statusOf = (x) => oneLine(x.status, 60);
/** Feedback nobody has picked up: Mendix's first status. Its guide calls that New, and so does Titan Time; its API's examples say Inbox. A project can rename it. */
export const isNew = (x) => /^(?:new|inbox)?$/i.test(statusOf(x));
export function pickFeedback(items, number) {
  const want = /^\d+$/.test(number) ? String(Number(number)) : String(number).toLowerCase(), hits = items.filter((x) => numberOf(x) === want || is(x.uuid, want));
  if (hits.length > 1) no(`more than one feedback item has number ${want}. Use the long ID of the one you mean: ${hits.map((x) => `${x.uuid} (sent ${day(x.submissionDate)})`).join(", ")}.`);
  return hits[0] ?? no(`this app has no feedback ${want}.${items.short ? ` ${cutOff(items, "feedback")}.` : ""}`);
}
/** An item in a plan: its number, its date and the start of its ID, for two may share a number. */
const known = (x) => `${numberOf(x) === x.uuid.toLowerCase() ? "without a number" : numberOf(x)} (sent ${day(x.submissionDate)}, ID ${x.uuid.slice(0, 8).toLowerCase()})`;
/** One item for Claude to read: our own line first, then what the user sent, every line of it marked. */
export function feedbackLines(x, { people = false, max = 600 } = {}) {
  const who = (s) => noSecrets(people ? clean(s) : noPeople(clean(s), x.submitterDisplayName, x.submitterEmail));
  const text = who(x.description), sent = [
    `Subject: ${oneLine(who(x.subject))}`, ...(text.length > max ? `${text.slice(0, max)}\n(cut off here: the whole text is ${text.length} characters)` : text || "(no description)").split("\n"),
    ...[["Kind", x.issueType], ["Page", x.pageName], ["Address", x.environmentURL], ["Role", x.activeUserRoles], ["Browser", x.browser], ["Screen", x.screenSize]].filter(([, y]) => clean(y)).map(([k, y]) => `${k}: ${oneLine(who(y))}`),
    ...(people ? [`Sent by: ${oneLine(x.submitterDisplayName) || "unknown"}, ${oneLine(x.submitterEmail) || "no e-mail address"}`] : [])];
  return [`Feedback ${numberOf(x)}: sent ${day(x.submissionDate)}, status "${statusOf(x)}", priority ${oneLine(x.priority?.label, 20) || "none"}${clean(x.storyId) ? `, already on story ${oneLine(x.storyId, 40)}` : ""}`, ...sent.map((l) => `  | ${l}`)];
}
/** What the plain read prints: without who sent it. The skill's own list (feedbackLines) reads better. */
const FIELDS = /^(?:uuid|storyId|status|priority|label|issueType|submissionDate)$/;   // Mendix's or the project's own words, not the sender's
export function feedbackShown(answer) {
  const deep = (v, who, mail) => (typeof v === "string" ? noPeople(v, who, mail) : Array.isArray(v) ? v.map((x) => deep(x, who, mail))
    : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([k]) => !/^submitter/i.test(k)).map(([k, x]) => [k, FIELDS.test(k) ? deep(x, "no one's name") : deep(x, who, mail)])) : v);
  const one = (x) => deep(x, x?.submitterDisplayName, x?.submitterEmail);
  return Array.isArray(answer?.items) ? { ...deep({ ...answer, items: null }), items: answer.items.map(one) } : deep(answer);
}
const PICTURES = [["png", [0x89, 0x50, 0x4e, 0x47]], ["jpg", [0xff, 0xd8, 0xff]], ["gif", [0x47, 0x49, 0x46, 0x38]]];
// where a path really is: links and junctions followed as far as it exists
function real(p) {
  const rest = [];
  for (let d = path.resolve(p); ; d = path.dirname(d)) { try { return path.join(fs.realpathSync.native(d), ...rest); } catch { if (path.dirname(d) === d) return path.resolve(p); rest.unshift(path.basename(d)); } }
}
const within = (p, dir) => { const r = path.relative(dir, p); return !r || (!/^\.\.(?:[\\/]|$)/.test(r) && !path.isAbsolute(r)); };
/** The folder for an app's screenshots, or a refusal: they can show people's data, so never where they could be committed or are served. */
export function screenshotDir(base, app) {
  const named = path.join(path.resolve(base), plain(app)), dir = real(named), repo = inRepository(named) ?? inRepository(dir);
  if (repo) no(`${dir} is inside a repository (${repo}), where a screenshot could be committed. Nothing is saved there.`);
  const served = [path.join(os.homedir(), "Desktop", "artifacts"), process.env.MENDIX_ARTIFACTS_DIR].filter(Boolean);
  if ([named, dir].some((d) => /[\\/]desktop[\\/]artifacts(?:[\\/]|$)/i.test(d) || served.some((x) => within(d, path.resolve(x)) || within(d, real(x))))) no(`${dir} is in the artifacts folder, which is served on the network. Nothing is saved there.`);
  return dir;
}
/** Saves the screenshot of an item from feedbackItems. Returns { file } or { why }. */
export async function saveScreenshot(portal, x, dir) {
  let bytes;
  try { bytes = await portal.file("feedback-screenshot", { feedback: x.uuid }); } catch (e) { if (e.status === 404) return { why: "none" }; if (e.code || e.status === 401) throw e; return { why: `couldn't be fetched: ${noMail(e.message)}` }; }
  if (!bytes.length) return { why: "none" };
  const kind = PICTURES.find(([, m]) => m.every((b, i) => bytes[i] === b))?.[0];   // by what is in it, never by its name
  if (!kind) return { why: "Mendix sent something that isn't a PNG, JPG or GIF, so it wasn't saved" };
  const n = numberOf(x), file = path.join(dir, `feedback ${n === x.uuid.toLowerCase() ? n : `${n} ${x.uuid.slice(0, 8).toLowerCase()}`}.${kind}`), part = `${file}.${crypto.randomBytes(4).toString("hex")}.part`;
  try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(part, bytes, { flag: "wx" }); fs.renameSync(part, file); return { file }; } catch (e) {   // a new file, renamed over the old one, so a link by either name isn't followed
    try { fs.rmSync(part, { force: true }); } catch { /* the disk again */ }
    return { why: `couldn't be saved (${e.code ?? "disk error"})` };
  }
}
async function board(look) {
  try { return await look(); } catch (e) { if (e.status === 404) no("this app has no board in Mendix's Epics, or your account can't open it."); throw e; }
}
export const storyList = (read) => board(() => pages(read, "story-list", "stories", "The stories"));
export const epicList = (read) => board(() => pages(read, "epics", "epics", "The epics"));
export const tasksOf = async (read, story) => listIn(await read("tasks", { story }), "tasks", "The tasks");
export async function storyOf(read, story) { const s = await read("story", { story }); if (typeof s?.title !== "string") throw odd(`Story ${story}`); return s; }

// ---- what Claude wrote: from the arguments, or from a JSON file with the same names ----
const oneOf = (names) => (x, what) => names.find((n) => is(n, x)) ?? no(`${what} is one of ${names.join(", ")}.`);
const words = (max, lines) => (x, what, t) => {
  if (typeof x !== "string") no(`${what} has to be text.`);
  const s = clean(x);
  if (!lines && (!s || s.includes("\n"))) no(`${what} has to be one line, and not empty.`);
  if (s.length > max) no(`${what} is ${s.length} characters; at most ${max} fit.`);
  if (new RegExp(MAIL.source, "iu").test(s)) no(`${what} has an e-mail address in it. Leave people out of it.`);
  const bad = t.forbidden(s);
  if (bad.length) no(`${what} has ${bad.map((w) => `"${w}"`).join(", ")} in it, which this project doesn't allow in the Portal. Word it differently.`);
  return s;
};
const CHECK = {
  title: words(200), name: words(200), description: words(10000, true), objective: words(10000, true), status: words(60),
  type: oneOf(TYPES), level: oneOf(LEVELS),
  points: (x) => (/^\d{1,3}$/.test(String(x)) ? Number(x) : no("points is a whole number.")),
  done: (x) => (is(x, "yes") || x === true ? true : is(x, "no") || x === false ? false : no("done is yes or no.")),
  labels: (x, what, t) => [...new Set((Array.isArray(x) ? x : String(x).split(",")).map((l) => words(50)(l, "a label", t)))],
};
/** The checked fields, one object for each thing to make. After planning they travel in `content`, so the file isn't read again. */
function fields(t, v, names, { must = [], many = 1 } = {}) {
  const direct = Object.fromEntries(names.filter((n) => v[n] !== undefined).map((n) => [n, v[n]]));
  let x = direct;
  if (v.content !== undefined || v.file !== undefined) {
    if (Object.keys(direct).length) no("give the texts in the file or as arguments, not both.");
    let text = v.content;
    if (text === undefined) try { if (fs.statSync(v.file).size > 200000) no("that file is too big."); text = fs.readFileSync(v.file, "utf8").replace(/^\uFEFF/, ""); } catch (e) { if (e.refuse) throw e; no(`the file ${v.file} can't be read (${e.code}).`); }
    try { x = JSON.parse(text); } catch { no("the file isn't JSON."); }
  }
  const list = Array.isArray(x) ? x : [x];
  if (!list.length || list.length > many) no(many === 1 ? "this takes one at a time." : `this takes 1 to ${many} at a time.`);
  return list.map((o) => {
    if (!o || typeof o !== "object" || Array.isArray(o)) no("each one is an object with names and values.");
    for (const k of Object.keys(o)) if (!names.includes(k)) no(`"${oneLine(k, 40)}" isn't something this takes. It takes ${names.join(", ")}.`);
    for (const k of must) if (o[k] === undefined) no(`it needs a ${k}.`);
    return Object.fromEntries(names.filter((n) => o[n] !== undefined).map((n) => [n, CHECK[n](o[n], n, t)]));
  });
}
const packed = (x) => JSON.stringify(x);
export const unpack = (v) => JSON.parse(v.content);
const hash = (s) => crypto.createHash("sha256").update(String(s ?? "")).digest("hex").slice(0, 16);
const solid = (s) => clean(s).replace(/\s+/g, "");
// how a text reads beside another: "same", "breaks" (only line breaks and runs of spaces differ) or "other"
const lines = (s) => clean(String(s ?? "").normalize("NFC")).split("\n").map((l) => l.trimEnd()).join("\n");
// `b` is `a`, though a line break right after . ! ? or : may have come back as nothing: only there does that join no words
const joined = (a, b) => {
  const now = tidy(b); let at = 0;
  for (const [i, p] of clean(a).split(/(?<=[.!?:])[^\S\n]*\n\s*/).map(tidy).entries()) { if (i && now[at] === " ") at++; if (!now.startsWith(p, at)) return false; at += p.length; }
  return at === now.length;
};
/** How the text that is wanted (a) reads beside the one that is there (b). */
const reads = (a, b) => (lines(a) === lines(b) ? "same" : tidy(a) === tidy(b) || joined(a, b) ? "breaks" : "other");
/** What a text on the board has that its plain form doesn't show. */
export function extras(html) {
  const h = String(html ?? ""), out = [], count = (re, one, many) => { const n = (h.match(re) ?? []).length; if (n) out.push(n === 1 ? `1 ${one}` : `${n} ${many}`); };
  count(/<(?:img|svg)\b/gi, "image", "images"); count(/<(?:video|audio|iframe|object|embed)\b/gi, "film or other insert", "films or other inserts"); count(/<a\b/gi, "link", "links");
  if (/<(?!(?:p|br|div|span|img|svg|video|audio|iframe|object|embed|a)\b)[a-z]|<[a-z][^>]*\sstyle\s*=/i.test(h)) out.push("its layout");
  return out;
}
const holds = (plainText, html) => !!(solid(plainText) || extras(html).length || solid(String(html ?? "").replace(/<[^>]*>|&nbsp;|&#160;/gi, "")));
const OVER = "it writes over a text that can't be got back from here", PART = "it writes over a title that isn't shown whole here";
const because = (...why) => why.filter(Boolean).join(", and ") || null;
// What Mendix says when it refuses can hold an e-mail address; planning shows it too.
const quiet = (prepare) => async (...a) => { try { return await prepare(...a); } catch (e) { e.message = noMail(e.message); throw e; } };
// Where new texts come from. It has to be said, and a text that mentions feedback asks for the yes whatever was said.
const mentions = (...texts) => (texts.flat().some((x) => /feedback/i.test(x ?? "")) ? "its text mentions feedback, so it may hold what app users wrote" : null);
async function origin(t, v, texts) {
  if (!v.feedback) no("say where it comes from: --feedback <numbers> when it is made from app feedback, --feedback none when it isn't.");
  if (is(v.feedback, "none")) return { from: [], arg: "none", yes: mentions(texts) };
  const items = await feedbackItems(t.read), from = [...new Map(v.feedback.split(",").map((n) => pickFeedback(items, n.trim())).map((x) => [x.uuid.toLowerCase(), known(x)]))];
  // the long IDs travel on: the run then finds the same items, also when two share a number
  return { from: from.map(([, name]) => name), arg: from.map(([id]) => id).join(","), yes: "it files what app users wrote in feedback" };
}
const fromSays = (f) => (f.from.length ? [`Made from app feedback ${f.from.join(", ")}`] : []);
const describe = (s) => (s ? [`Text:\n${block(s)}`] : []);
const same = (a, b) => is(tidy(a), tidy(b));

// ---- one request, then a look ----
// A plain no from Mendix: nothing changed. A lost answer: `check` is told, and what it sees decides where it can. `before` looks at
// how it is just before sending, so what is new can be told from what was there.
// `adding` is what is added: { app, kind, on, titles }. It goes in the change log as `unclear` before sending, and again afterwards with
// only the titles that may still arrive (`check` gives those), so a run that broke off leaves them all.
async function sendAndLook(t, doing, send, check, before = async () => null, adding = null) {
  const mark = (titles, result) => { if (adding) t.note({ step: "What is added", result, unclear: { ...adding, titles } }); };
  const say = (ok, line) => ({ ok, line: noMail(line) });
  let lost = null, answer = null, was = null;
  try { was = await before(); mark(adding?.titles, "started"); await t.step(doing, async () => { try { answer = await send(); } catch (e) { if (!unsure(e)) throw e; lost = e.message; } }); }
  catch (e) { mark([], "done"); return say(false, `${e.message}. Nothing was changed.`); }
  try { const r = await t.step("Check", () => check(answer, was, lost)); mark(r.unclear ?? [], "done"); return say(r.ok, r.line); }
  catch (e) { mark(adding?.titles, "done"); return say(false, `${lost ? `${lost}. It isn't known whether it happened, and it may still arrive: ` : "Mendix took it, but it couldn't be seen: "}${e.message}. Look before trying again.`); }
}
// What Mendix said about each thing that was added. `clear`: it said yes with an ID, or no, about every one of them.
function answered(answer, key, count) {
  const all = Array.isArray(answer?.items) ? answer.items : [], bad = all.filter((x) => x?.code >= 400), good = all.filter((x) => !(x?.code >= 400) && (x?.[key]?.storyId || x?.[key]?.uuid));
  const no = (i) => all.length === count && all[i]?.code >= 400;   // the answers come in the order that was sent
  return { no, good, bad: bad.map((x) => oneLine(x.reason) || `code ${x.code}`), clear: all.length === count && good.length + bad.length === count };
}
const maybe = (lost, what, where) => `${lost ? `${lost}. ` : "Mendix didn't say what it did with it. "}${what} may or may not have been added: look at the ${where} before trying again.`;

// Adds of the last day that may still arrive, from the `unclear` of the change log; the last one of each run counts.
function unclear(t, { app, kind, on = null, titles }) {
  const last = new Map(t.journal().filter((x) => Array.isArray(x.unclear?.titles) && Date.now() - Date.parse(x.at) < 864e5).map((x) => [x.code, x]));
  return [...last.values()].filter(({ unclear: u }) => u.app === app && u.kind === kind && u.on === on)
    .flatMap((x) => x.unclear.titles.filter((n) => titles.some((y) => same(y, n))).map((n) => `An earlier try to add "${n}" (${day(x.at)}) wasn't clear, so it may be there or still arrive. Look first`));
}
const storiesOf = (v, list) => ({ app: v.app, kind: "story", on: null, titles: list.map((s) => s.title) });
const newTasksOf = (v, story, list) => ({ app: v.app, kind: "task", on: story, titles: list.map((x) => x.title) });
const epicOf = (v, e) => ({ app: v.app, kind: "epic", on: null, titles: [e.name] });

// ---- feedback: its status ----
export const prepareStatus = quiet(async (t, v) => {
  const items = await feedbackItems(t.read), x = pickFeedback(items, v.number), want = CHECK.status(v.status, "status", t);
  const there = [...new Set([...items.map(statusOf), "New", "Closed"])].find((s) => is(s, want));
  if (is(statusOf(x), want)) no(`feedback ${numberOf(x)} already has the status "${statusOf(x)}".`);
  return { args: { number: x.uuid.toLowerCase(), status: there ?? want }, id: x.uuid, name: known(x), was: statusOf(x), known: !!there };
});
export const statusSays = (v, f) => [
  `Feedback ${f.name}: its status "${f.was}" becomes "${v.status}"`,
  "Whoever sent it can see its status on the page Mendix mailed them. Whether they also get an e-mail about it isn't in Mendix's docs",
  ...(is(v.status, "Closed") ? ["Mendix moves closed feedback to the archive. Whether it can come back from there isn't in its docs"] : []),
  ...(f.known ? [] : [`No feedback of this app has the status "${v.status}" now. If the project has no such status, Mendix refuses it`]),
];
export const runStatus = (t, v, env, f) => sendAndLook(t, "Change the status", () => t.part("feedback-set-status", { feedback: f.id, status: v.status }), async (answer, was, lost) => {
  let gone = false;
  const x = await until(t, 1, "The new status", async () => {
    gone = false;
    const y = (await feedbackItems(t.read)).find((z) => is(z.uuid, f.id));
    gone = !y;
    return y && is(statusOf(y), v.status) ? y : undefined;
  }).catch((e) => { if (!gone) throw e; return null; });
  return x ? { ok: true, line: `Feedback ${f.name} has the status "${statusOf(x)}" now.` } : { ok: false, line: `${lost ? `${lost}. ` : ""}Feedback ${f.name} is no longer in the list. Look at it in the Portal.` };
});

// ---- stories ----
const STORY_FIELDS = ["title", "description", "type", "points", "level"];
export const prepareStories = quiet(async (t, v) => {
  const list = fields(t, v, STORY_FIELDS, { must: ["title"], many: 20 }).map((s) => ({ type: "Feature", level: "Backlog", ...s }));
  const { from, arg, yes } = await origin(t, v, list.flatMap((s) => [s.title, s.description])), there = await storyList(t.read);
  return { args: { content: packed(list), feedback: arg, file: undefined, ...Object.fromEntries(STORY_FIELDS.map((n) => [n, undefined])) },
    list, from, yes, tried: unclear(t, storiesOf(v, list)), short: there.short, twice: list.flatMap((s) => there.filter((x) => same(x.title, s.title)).map((x) => `${oneLine(x.storyId, 40)} "${shownText(x.title)}"`)) };
});
const NOT_ALL = "The board's list was cut off, so one with the same name may not have been seen";
export const storiesSay = (v, f) => [
  `Add ${f.list.length === 1 ? "one story" : `${f.list.length} stories`} to the app's board in Mendix, where its whole team sees ${f.list.length === 1 ? "it" : "them"}`,
  ...fromSays(f),
  ...f.list.flatMap((s) => [`${s.type}, ${s.level}${s.points === undefined ? "" : `, ${s.points} points`}: "${s.title}"`, ...describe(s.description)]),
  ...f.twice.map((x) => `The board already has a story with that title: ${x}`),
  ...f.tried, ...(f.short ? [NOT_ALL] : []),
  "A story can't be deleted from here, only on the board",
];
const nowOf = (s) => ({ title: s.title ?? "", description: s.descriptionPlain ?? "", type: s.storyType ?? null, points: s.storyPoints ?? null, level: s.storyLevel ?? null, status: s.status ?? null });
// what of `want` the board shows otherwise, in words; a text whose line breaks alone differ counts only when `strict`
function offs(want, now, strict = false) {
  return Object.keys(want).flatMap((k) => {
    if (k !== "description" && k !== "objective") return (k === "title" || k === "name" ? tidy(want[k]) === tidy(now[k]) : is(want[k], now[k])) ? [] : [`${k} is ${now[k] === null || now[k] === undefined || now[k] === "" ? "empty" : `"${shownText(now[k])}"`}, not "${want[k]}"`];
    const how = reads(want[k], now[k]);
    return how === "other" ? [`the ${k} reads differently`] : how === "breaks" && strict ? [`the line breaks of the ${k} are different`] : [];
  });
}
const breaksNote = (want, now) => (["description", "objective"].some((k) => want[k] !== undefined && reads(want[k], now[k]) === "breaks") ? " Its line breaks read differently there." : "");
// The new stories beside what was sent. Two may have the same title: the ones that read as sent are paired first, then the rest in order.
function compare(list, ids, before, stories) {
  const left = new Set(list), pair = new Map(), made = [], off = [];
  const usable = ids.filter((id) => !before.has(id) && stories.has(id)), now = (id) => nowOf(stories.get(id)), fits = (id) => [...left].filter((x) => same(x.title, now(id).title));
  const take = (id, x) => { if (x) { pair.set(id, x); left.delete(x); } };
  for (const id of usable) take(id, fits(id).find((x) => !offs(x, now(id)).length));
  for (const id of usable) if (!pair.has(id)) take(id, fits(id)[0]);
  for (const id of ids) {
    const name = oneLine(id, 40), x = pair.get(id), say = (why) => off.push({ id, why: `${name}${why}` });
    if (before.has(id)) { say(" was on the board before this"); continue; }
    if (!stories.has(id)) { made.push(name); say(" was added but couldn't be read back"); continue; }
    const d = x ? offs(x, now(id)) : null;
    made.push(`${name} "${shownText(now(id).title)}"${d && !d.length && breaksNote(x, now(id)) ? " (its line breaks read differently there)" : ""}`);
    if (!x) say(" has another title than was sent"); else if (d.length) say(`: ${d.join(", ")}`);
  }
  return { made, off, left };
}
export const runStories = (t, v, env, f) => sendAndLook(t, "Add to the board", () => t.part("story-new", { content: v.content }), async (answer, before, lost) => {
  const end = Date.now() + 2 * t.minuteMs, left = () => Math.max(0, end - Date.now()) / t.minuteMs;   // for all of them together
  const { good, bad, clear, no } = answered(answer, "story", f.list.length), need = f.list.length - bad.length;
  const ids = new Set(good.map((g) => g.story.storyId).filter(Boolean).map(String)), sure = !lost && clear && ids.size === need;
  if (!sure) {   // the board decides: what is new there with one of these titles
    try { await until(t, 1, "The new stories", async () => {
      for (const x of await storyList(t.read)) if (x.storyId && !before.has(String(x.storyId)) && f.list.some((y) => same(y.title, x.title))) ids.add(String(x.storyId));
      return ids.size >= need ? true : undefined;
    }); } catch { /* said below */ }
  }
  const stories = new Map(), refused = new Set();
  let made, off, open;
  for (let looked = false; ; looked = true) {
    ({ made, off, left: open } = compare(f.list, [...ids], before, stories));
    const again = off.filter((o) => STORY.test(o.id) && !before.has(o.id) && !refused.has(o.id));
    if (!again.length || left() <= 0) break;   // everything reads as it was sent, or the time is up
    if (looked) await t.pause();
    for (const { id } of again) if (left() > 0) try { stories.set(id, await storyOf(t.read, id)); } catch (e) { if (e.final || e.status === 401 || e.status === 403) refused.add(id); }
  }
  const whole = ids.size === need, unseen = ids.size < need || [...ids].some((id) => before.has(id) || !stories.has(id));
  return { ok: whole && !bad.length && !off.length, unclear: unseen ? f.list.filter((x, i) => open.has(x) && !no(i)).map((x) => x.title) : [], line: [made.length ? `On the board: ${made.join(", ")}.` : sure ? "No story was added." : "", ...(bad.length ? [`Mendix refused ${bad.length}: ${bad.join("; ")}.`] : []), ...off.map((x) => `Look at it: ${x.why}.`),
    ...(!whole ? [ids.size > need ? "More new stories have these titles than were sent: look at the board." : maybe(lost, made.length ? "The others" : "The stories", "board")] : [])].filter(Boolean).join(" ") };
}, async () => new Set((await storyList(t.read)).map((x) => String(x.storyId))), storiesOf(v, f.list));

const CHANGE_FIELDS = [...STORY_FIELDS, "status"];
const differs = (k, a, b) => (k === "description" ? reads(a, b) !== "same" : k === "title" ? tidy(a) !== tidy(b) : !is(a, b));
const oneStory = async (t, id) => { try { return await storyOf(t.read, id); } catch (e) { if (e.status === 404) no(`this app's board has no story ${id}.`); throw e; } };
export const prepareStoryChange = quiet(async (t, v) => {
  const [want] = fields(t, v, CHANGE_FIELDS), x = await oneStory(t, v.story), now = nowOf(x), there = holds(now.description, x.descriptionHTML);
  if (want.status !== undefined) {
    const names = listIn(await t.read("story-statuses"), "statuses", "The board's statuses").map((s) => String(s.name));
    want.status = names.find((n) => is(n, want.status)) ?? no(`the board has no status "${want.status}". It has: ${names.map((n) => oneLine(n, 60)).join(", ")}.`);
  }
  if (is(want.level, "Active") && !is(now.level, "Active") && want.status === undefined) no("a story that becomes Active needs a status too: give --status.");
  const changes = (k, y) => differs(k, y, now[k]) || (k === "description" && !y && there);   // emptied: what the plain text doesn't show goes too
  // what already is so isn't sent. A status goes along with a story that becomes Active, because Mendix asks for it.
  const send = Object.fromEntries(Object.entries(want).filter(([k, y]) => changes(k, y) || (k === "status" && is(want.level, "Active") && !is(now.level, "Active"))));
  if (!Object.keys(send).some((k) => changes(k, send[k]))) no(`story ${v.story} already is like that.`);
  const texts = [send.title, send.description].filter((y) => y !== undefined), o = texts.length ? await origin(t, v, texts) : { from: [], yes: null };
  return { args: { story: String(x.storyId ?? v.story), content: packed(send), feedback: o.arg, file: undefined, ...Object.fromEntries(CHANGE_FIELDS.map((n) => [n, undefined])) },
    send, from: o.from, was: { ...now, title: shownText(now.title), wholeTitle: hash(now.title), description: hash(`${now.description}\n${x.descriptionHTML ?? ""}`) }, there, length: clean(now.description).length, extras: extras(x.descriptionHTML),
    strict: send.description !== undefined && reads(send.description, now.description) === "breaks",
    yes: because(send.description !== undefined && there && OVER, send.title !== undefined && hidesSome(now.title) && PART, o.yes) };
});
const LABEL = { title: "Title", type: "Type", points: "Points", level: "Level", status: "Status" };
const fromTo = (send, was) => Object.entries(send).filter(([k]) => LABEL[k]).map(([k, y]) => `${LABEL[k]}: ${was[k] === null || was[k] === "" ? "none" : `"${was[k]}"`} becomes "${y}"`);
const and = (l) => (l.length > 1 ? `${l.slice(0, -1).join(", ")} and ${l.at(-1)}` : l[0]);
const newText = (what, text, f) => (text === undefined ? [] : [`${f.there ? `The ${what} that is there now (${f.length} characters${f.extras.length ? `, with ${and(f.extras)}` : ""}) is replaced and can't be got back from here${f.extras.length ? `. ${f.extras.length > 1 || !/^1 /.test(f.extras[0]) ? "Those are" : "That is"} lost with it` : ""}` : `A ${what} is added`}${text ? `. The new one:\n${block(text)}` : ". The new one is empty"}`]);
export const storyChangeSays = (v, f) => [`Change story ${v.story}, "${f.was.title}", on the app's board in Mendix`, ...fromSays(f), ...fromTo(f.send, f.was), ...newText("description", f.send.description, f)];
// looks until the board shows what was sent; after a minute it says what it shows instead
export const runStoryChange = (t, v, env, f) => sendAndLook(t, "Change the story", () => t.part("story-set", { story: v.story, content: v.content }), async (answer, before, lost) => {
  let off = [], now = null;
  await until(t, 1, `The change of ${v.story}`, async () => { now = nowOf(await storyOf(t.read, v.story)); off = offs(f.send, now, f.strict); return off.length ? undefined : true; }).catch((e) => { if (!off.length) throw e; });
  if (!off.length) return { ok: true, line: `Story ${v.story} is changed.${breaksNote(f.send, now)}` };
  return { ok: false, line: lost ? `${lost}. The answer was lost, and the board doesn't show the change now: ${off.join(", ")}. It may still arrive: look again before trying again.` : `Story ${v.story} doesn't read on the board as it was sent: ${off.join(", ")}. Look at it.` };
});

// ---- tasks ----
export const prepareTasks = quiet(async (t, v) => {
  const list = fields(t, v, ["title", "done"], { must: ["title"], many: 20 }).map((x) => ({ title: x.title, done: x.done ?? false }));
  const { from, arg, yes } = await origin(t, v, list.map((x) => x.title)), s = await oneStory(t, v.story), there = await tasksOf(t.read, v.story);
  const story = String(s.storyId ?? v.story), tried = unclear(t, newTasksOf(v, story, list));
  return { args: { story, content: packed(list), feedback: arg, file: undefined, title: undefined, done: undefined }, list, from, yes, tried, story: shownText(s.title), before: list.map((x) => alike(there, x)) };
});
// how many tasks have this title, and how many of those are ticked off like this one
const alike = (all, x) => { const l = all.filter((y) => same(y.title, x.title)); return { title: l.length, done: l.filter((y) => !!(y.isDone ?? y.done) === x.done).length }; };
export const tasksSay = (v, f) => [
  `Add ${f.list.length === 1 ? "one task" : `${f.list.length} tasks`} to story ${v.story}, "${f.story}", on the app's board in Mendix`, ...fromSays(f),
  ...f.list.map((x, i) => `"${x.title}"${x.done ? " (already done)" : ""}${f.before[i].title ? ". The story already has a task with that title" : ""}`),
  ...f.tried,
  "A task can't be changed or deleted from here, only on the board",
];
export const runTasks = (t, v, env, f) => sendAndLook(t, "Add to the story", () => t.part("task-new", { story: v.story, content: v.content }), async (answer, before, lost) => {
  const { bad, clear, no } = answered(answer, "task", f.list.length);
  if (bad.length) return { ok: false, unclear: f.list.filter((x, i) => !no(i)).map((x) => x.title), line: `Mendix refused ${bad.length} of ${f.list.length}: ${bad.join("; ")}. Look at the story for the others.` };
  const risen = (now, k) => f.list.filter((x, i) => alike(now, x)[k] >= f.before[i][k] + alike(f.list, x)[k]);   // up by as many as were added
  let now = null;
  try { await until(t, 1, "The new tasks", async () => { now = await tasksOf(t.read, v.story); return ["title", "done"].every((k) => risen(now, k).length === f.list.length) ? true : undefined; }); }
  catch (e) { if (!now || risen(now, "title").length < f.list.length) { if (!lost && clear) throw e; return { ok: false, unclear: f.list.filter((x) => !now || !risen(now, "title").includes(x)).map((x) => x.title), line: maybe(lost, "The tasks", "story") }; } }
  const right = risen(now, "done"), off = f.list.filter((x) => !right.includes(x));
  return off.length ? { ok: false, line: `The tasks are on story ${v.story}, but not ticked off as they were sent: ${off.map((x) => `"${x.title}"`).join(", ")}. Look at them.` } : { ok: true, line: `Story ${v.story} has ${f.list.length === 1 ? "the new task" : `the ${f.list.length} new tasks`}.` };
}, undefined, newTasksOf(v, v.story, f.list));

// ---- epics ----
export const prepareEpic = quiet(async (t, v) => {
  const [e] = fields(t, v, ["name", "objective", "labels"], { must: ["name"] }), there = await epicList(t.read);
  const { from, arg, yes } = await origin(t, v, [e.name, e.objective, e.labels]), known = e.labels?.length ? await pages(t.read, "labels", "labels", "The labels") : [], labels = known.map((l) => String(l.name));
  if (e.labels) e.labels = e.labels.map((l) => labels.find((x) => same(x, l)) ?? l).filter((l, i, all) => all.findIndex((x) => same(x, l)) === i);
  return { args: { content: packed(e), feedback: arg, file: undefined, name: undefined, objective: undefined, labels: undefined }, epic: e, from, yes, tried: unclear(t, epicOf(v, e)), short: there.short,
    unknown: (e.labels ?? []).filter((l) => !labels.includes(l)), cut: !!known.short, twice: there.filter((x) => same(x.name, e.name)).length };
});
export const epicSays = (v, f) => [
  `Add an epic to the app's board in Mendix, where its whole team sees it: "${f.epic.name}"`, ...fromSays(f), ...describe(f.epic.objective),
  ...(f.epic.labels?.length ? [`Labels: ${f.epic.labels.join(", ")}`] : []),
  ...(f.unknown.length ? [`${f.cut ? "These labels aren't in the part of the board's list that could be read" : "The board doesn't show these labels yet"}: ${f.unknown.join(", ")}. Mendix may add them or refuse`] : []),
  ...(f.epic.labels?.length ? ["Mendix's list doesn't show an epic's labels, so they may not be checked afterwards"] : []),
  ...(f.twice ? ["The board already has an epic with that name"] : []),
  ...f.tried, ...(f.short ? [NOT_ALL] : []),
];
const epicIds = (e) => [e?.epicId, e?.readableEpicId, e?.uuid, e?.epicUUID].filter(Boolean).map((i) => String(i).toLowerCase());
export const runEpic = (t, v, env, f) => sendAndLook(t, "Add the epic", () => t.part("epic-new", { content: v.content }), async (answer, before, lost) => {
  const mine = epicIds(answer), { labels, ...rest } = f.epic; let x = null, off = [];
  try { await until(t, 1, "The new epic", async () => {   // only one that wasn't there before; an older epic of the same name is never it
    const fresh = (await epicList(t.read)).filter((e) => epicIds(e).length && !epicIds(e).some((i) => before.has(i))), named = fresh.filter((e) => same(e.name, f.epic.name));
    const y = fresh.find((e) => epicIds(e).some((i) => mine.includes(i))) ?? (named.length === 1 ? named[0] : undefined);
    if (!y) return undefined;
    x = y; off = offs({ objective: "", ...rest }, x); return off.length ? undefined : true;
  }); } catch (e) { if (!x) return { ok: false, unclear: [f.epic.name], line: mine.length ? `Mendix says it added epic ${oneLine(answer.readableEpicId || answer.epicId, 60)}, but it wasn't seen on the board (${e.message}). Look before trying again.` : maybe(lost, "The epic", "board") }; }
  const id = oneLine(answer?.readableEpicId || x.readableEpicId || x.epicId, 60), seen = Array.isArray(answer?.labels) ? answer.labels.map((l) => String(l?.name ?? l)) : null;
  const missing = seen ? (labels ?? []).filter((l) => !seen.some((y) => same(y, l))) : [];
  if (missing.length) off = [...off, `labels without ${missing.join(", ")}`];
  return off.length ? { ok: false, line: `Epic ${id} is on the board, but not as it was sent: ${off.join(", ")}. Look at it.` }
    : { ok: true, line: `Epic ${id} is on the board.${breaksNote(rest, x)}${labels?.length && !seen ? " Mendix doesn't show an epic's labels, so those couldn't be checked." : ""}` };
}, async () => new Set((await epicList(t.read)).flatMap(epicIds)), epicOf(v, f.epic));

// the bodies Mendix wants
const inWords = (o, names) => Object.fromEntries(Object.entries(names).filter(([k]) => o[k] !== undefined).map(([k, n]) => [n, o[k]]));
const AS_STORY = { title: "title", description: "description", type: "storyType", points: "storyPoints", level: "storyLevel", status: "storyStatus" };
export const storiesBody = (v) => unpack(v).map((s) => inWords(s, AS_STORY));
export const storyBody = (v) => inWords(unpack(v), AS_STORY);
export const tasksBody = (v) => unpack(v).map((x) => inWords(x, { title: "title", done: "isDone" }));
