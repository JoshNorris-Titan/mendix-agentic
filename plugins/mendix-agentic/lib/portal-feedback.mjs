// App feedback, and epics, stories and tasks on Mendix's own board (SPB-270). lib/portal.mjs plans, shows and runs the changes like
// any other; `t` is described at the top of lib/portal-deploy.mjs. skills/feedback-and-stories/scripts/look.mjs shows what is there.
//
//   * Feedback is written by the app's users: untrusted text. It is shown as marked-off data, without what can't be seen on a
//     screen, and with people's names and e-mail addresses hidden.
//   * A plan and the change log name feedback by its number and date only. What goes to the board is in the plan word for word, so
//     a text with an e-mail address in it is refused.
//   * Mendix finds one feedback item by its own long ID, with no app in the address. So the app lock is kept here: that ID is only
//     ever taken from the list of this project's own app, never from the caller.
//   * A story made from feedback, a deleted epic, and a text that is written over wait for the yes Josh types.
//
// Not in Mendix's API, so not here: deleting or archiving a story, changing or deleting a task, putting a story in an epic,
// linking a story to feedback, the list of feedback statuses.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { UUID, day, is, no, unsure, until } from "./portal-deploy.mjs";
import { inRepository, plain } from "./portal-backups.mjs";
import { bare } from "./portal-hide.mjs";
export const NUMBER = /^\d{1,9}$/, NUMBERS = /^\d{1,9}(?:\s*,\s*\d{1,9}){0,19}$/, OFFSET = /^\d{1,5}$/;
export const STORY = /^[A-Za-z0-9][\w-]{0,40}$/, EPIC = STORY;
export const LINK = /^https:\/\/epics\.mendix\.com\/link\/epic\/([\w-]+)--([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i;
export const LEVELS = ["Active", "NextSprint", "InRefinement", "Backlog"], TYPES = ["Bug", "Feature"];

// ---- text somebody else wrote ----
const MAIL = /[^\s<>()[\]"',;:@|]{1,64}@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu;
/** Without what can't be seen on a screen: control characters, and the ones that hide or turn text around. */
export const clean = (s) => String(s ?? "").replace(/\r\n?|[\u2028\u2029]/g, "\n").replace(/[\p{Cc}\p{Cf}]/gu, (c) => (c === "\n" || c === "\t" ? c : "")).trim();
export const oneLine = (s, max = 200) => { const x = clean(s).replace(/\s+/g, " "); return x.length > max ? `${x.slice(0, max)}...` : x; };
export const noMail = (s) => String(s ?? "").replace(MAIL, "(e-mail)");
/** What an app user wrote, without who they are. */
export function noPeople(s, name) {
  let x = noMail(s);
  const full = clean(name);
  for (const w of [full, ...full.split(/\s+/)].filter((w) => w.length > 2 && !w.includes("@"))) x = x.replace(new RegExp(`(?<![\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "gu"), "(name)");
  return x;
}
const shownText = (s) => oneLine(noMail(s));
const block = (s, mark = "    ") => clean(s).split("\n").map((l) => `${mark}${l}`).join("\n");

// ---- what is there ----
async function pages(read, id, key) {
  const all = [];
  for (let offset = 0; offset < 5000; offset += 100) {
    const page = (await read(id, { offset: String(offset) }))?.[key] ?? [];
    all.push(...page);
    if (page.length < 100) break;
  }
  return all;
}
/** This app's feedback, newest first. */
export async function feedbackItems(read) {
  const all = new Map((await pages(read, "feedback-list", "items")).filter((x) => UUID.test(x?.uuid ?? "")).map((x) => [x.uuid.toLowerCase(), x]));
  return [...all.values()].sort((a, b) => (Date.parse(b.submissionDate) || 0) - (Date.parse(a.submissionDate) || 0));
}
export const numberOf = (x) => (Number.isInteger(x.displayId) ? x.displayId : x.legacyId);
export const statusOf = (x) => oneLine(x.status, 60);
/** Feedback nobody has picked up: Mendix's first status. Its guide calls that New, its API's examples Inbox. A project can rename it. */
export const isNew = (x) => /^(?:new|inbox)?$/i.test(statusOf(x));
export function pickFeedback(items, number) {
  const hits = items.filter((x) => String(numberOf(x)) === String(Number(number)));
  if (hits.length !== 1) no(hits.length ? `more than one feedback item has number ${Number(number)}.` : `this app has no feedback ${Number(number)}.`);
  return hits[0];
}
/** One item for Claude to read: our own line first, then what the user sent, every line of it marked. */
export function feedbackLines(x, { people = false, max = 600 } = {}) {
  const who = (s) => bare(people ? clean(s) : noPeople(clean(s), x.submitterDisplayName));
  const text = who(x.description), sent = [
    `Subject: ${oneLine(who(x.subject))}`, ...(text.length > max ? `${text.slice(0, max)}\n(cut off here: the whole text is ${text.length} characters)` : text || "(no description)").split("\n"),
    ...[["Kind", x.issueType], ["Page", x.pageName], ["Address", x.environmentURL], ["Role", x.activeUserRoles], ["Browser", x.browser], ["Screen", x.screenSize]].filter(([, y]) => clean(y)).map(([k, y]) => `${k}: ${oneLine(who(y))}`),
    ...(people ? [`Sent by: ${oneLine(x.submitterDisplayName) || "unknown"}, ${oneLine(x.submitterEmail) || "no e-mail address"}`] : [])];
  return [`Feedback ${numberOf(x)}: sent ${day(x.submissionDate)}, status "${statusOf(x)}", priority ${oneLine(x.priority?.label, 20) || "none"}${clean(x.storyId) ? `, already on story ${oneLine(x.storyId, 40)}` : ""}`, ...sent.map((l) => `  | ${l}`)];
}
const PICTURES = [["png", [0x89, 0x50, 0x4e, 0x47]], ["jpg", [0xff, 0xd8, 0xff]], ["gif", [0x47, 0x49, 0x46, 0x38]]];
/** The folder for an app's screenshots, or a refusal: they can show people's data, so never where they could be committed. */
export function screenshotDir(base, app) {
  const dir = path.join(path.resolve(base), plain(app)), repo = inRepository(dir);
  if (repo) no(`${dir} is inside a repository (${repo}), where a screenshot could be committed. Nothing is saved there.`);
  return dir;
}
/** Saves the screenshot of an item from feedbackItems. Returns { file } or { why }. */
export async function saveScreenshot(portal, x, dir) {
  let bytes;
  try { bytes = await portal.file("feedback-screenshot", { feedback: x.uuid }); } catch (e) { if (e.status === 404) return { why: "none" }; if (e.code || e.status === 401) throw e; return { why: `couldn't be fetched: ${noMail(e.message)}` }; }
  if (!bytes.length) return { why: "none" };
  const kind = PICTURES.find(([, m]) => m.every((b, i) => bytes[i] === b))?.[0];   // by what is in it, never by its name
  if (!kind) return { why: "Mendix sent something that isn't a PNG, JPG or GIF, so it wasn't saved" };
  const file = path.join(dir, `feedback ${numberOf(x)}.${kind}`);
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, bytes);
  return { file };
}
async function board(look) {
  try { return await look(); } catch (e) { if (e.status === 404) no("this app has no board in Mendix's Epics, or your account can't open it."); throw e; }
}
export const storyList = (read) => board(() => pages(read, "story-list", "stories"));
export const epicList = (read) => board(() => pages(read, "epics", "epics"));

// ---- what Claude wrote: from the arguments, or from a JSON file with the same names ----
const oneOf = (names) => (x, what) => names.find((n) => is(n, x)) ?? no(`${what} is one of ${names.join(", ")}.`);
const words = (max, lines) => (x, what, t) => {
  if (typeof x !== "string") no(`${what} has to be text.`);
  const s = clean(x);
  if (!lines && (!s || s.includes("\n"))) no(`${what} has to be one line, and not empty.`);
  if (s.length > max) no(`${what} is ${s.length} characters; at most ${max} fit.`);
  if (new RegExp(MAIL.source, "u").test(s)) no(`${what} has an e-mail address in it. Leave people out of it.`);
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
const describe = (s) => (s ? [`Text:\n${block(s)}`] : []);
const same = (a, b) => is(oneLine(a), oneLine(b));

// ---- one request, then a look ----
// A plain no from Mendix: nothing changed. A lost answer: `check` is told, and what it sees decides where it can.
async function sendAndLook(t, doing, send, check, lostLine) {
  const say = (ok, line) => ({ ok, line: noMail(line) });
  let lost = null, answer = null;
  try { await t.step(doing, async () => { try { answer = await send(); } catch (e) { if (!unsure(e)) throw e; lost = e.message; } }); }
  catch (e) { return say(false, `${e.message}. Nothing was changed.`); }
  if (lost && lostLine) return say(false, `${lost}. ${lostLine}`);
  try { const r = await t.step("Check", () => check(answer)); return say(r.ok, r.line); }
  catch (e) { return say(false, `${lost ? `${lost}. It isn't known whether it happened: ` : "Mendix took it, but it couldn't be seen: "}${e.message}. Look before trying again.`); }
}

// ---- feedback: its status ----
export async function prepareStatus(t, v) {
  const items = await feedbackItems(t.read), x = pickFeedback(items, v.number), want = CHECK.status(v.status, "status", t);
  const known = [...new Set([...items.map(statusOf), "New", "Closed"])].find((s) => is(s, want));
  if (is(statusOf(x), want)) no(`feedback ${numberOf(x)} already has the status "${statusOf(x)}".`);
  return { args: { number: String(numberOf(x)), status: known ?? want }, id: x.uuid, sent: day(x.submissionDate), was: statusOf(x), known: !!known };
}
export const statusSays = (v, f) => [
  `Feedback ${v.number}, sent ${f.sent}: its status "${f.was}" becomes "${v.status}"`,
  "Whoever sent it can see its status on the page Mendix mailed them. Whether they also get an e-mail about it isn't in Mendix's docs",
  ...(is(v.status, "Closed") ? ["Mendix moves closed feedback to the archive. Whether it can come back from there isn't in its docs"] : []),
  ...(f.known ? [] : [`No feedback of this app has the status "${v.status}" now. If the project has no such status, Mendix refuses it`]),
];
export const runStatus = (t, v, env, f) => sendAndLook(t, "Change the status", () => t.part("feedback-set-status", { feedback: f.id, status: v.status }), async () => {
  const x = await until(t, 1, "The new status", async () => {
    const y = (await feedbackItems(t.read)).find((z) => is(z.uuid, f.id));
    return !y || is(statusOf(y), v.status) ? y ?? null : undefined;
  });
  return x ? { ok: true, line: `Feedback ${v.number} has the status "${statusOf(x)}" now.` } : { ok: false, line: `Feedback ${v.number} is no longer in the list${is(v.status, "Closed") ? ", which may be because closed feedback is archived" : ""}. Look at it in the Portal.` };
});

// ---- stories ----
const STORY_FIELDS = ["title", "description", "type", "points", "level"];
export async function prepareStories(t, v) {
  const list = fields(t, v, STORY_FIELDS, { must: ["title"], many: 20 }).map((s) => ({ type: "Feature", level: "Backlog", ...s }));
  const from = v.feedback ? [...new Set(v.feedback.split(",").map((n) => Number(n)))] : [];
  if (from.length) { const items = await feedbackItems(t.read); from.forEach((n) => pickFeedback(items, n)); }
  const there = await storyList(t.read);
  return { args: { content: packed(list), ...(from.length ? { feedback: from.join(",") } : {}), file: undefined, ...Object.fromEntries(STORY_FIELDS.map((n) => [n, undefined])) },
    list, from, twice: list.flatMap((s) => there.filter((x) => same(x.title, s.title)).map((x) => `${oneLine(x.storyId, 40)} "${shownText(x.title)}"`)),
    yes: from.length ? "it files what app users wrote in feedback" : null };
}
export const storiesSay = (v, f) => [
  `Add ${f.list.length === 1 ? "one story" : `${f.list.length} stories`} to the app's board in Mendix, where its whole team sees ${f.list.length === 1 ? "it" : "them"}`,
  ...(f.from.length ? [`Made from app feedback ${f.from.join(", ")}`] : []),
  ...f.list.flatMap((s) => [`${s.type}, ${s.level}${s.points === undefined ? "" : `, ${s.points} points`}: "${s.title}"`, ...describe(s.description)]),
  ...f.twice.map((x) => `The board already has a story with that title: ${x}`),
  "A story can't be deleted from here, only on the board",
];
const taken = (answer, key) => { const all = answer?.items ?? []; return { good: all.filter((x) => x[key]?.uuid || x[key]?.storyId), bad: all.filter((x) => !(x[key]?.uuid || x[key]?.storyId)).map((x) => oneLine(x.reason) || `code ${x.code}`) }; };
export const runStories = (t, v, env, f) => sendAndLook(t, "Add to the board", () => t.part("story-new", { content: v.content }), async (answer) => {
  const { good, bad } = taken(answer, "story"), made = [], odd = [];
  for (const g of good) {
    const id = oneLine(g.story.storyId, 40) || "a story without a number";
    let s;
    try { s = await until(t, 1, `Story ${id}`, async () => await t.read("story", { story: id }) ?? undefined); } catch { made.push(id); odd.push(`${id} was added but couldn't be read back`); continue; }
    const want = f.list.find((x) => same(x.title, s.title));
    made.push(`${id} "${shownText(s.title)}"`);
    if (!want) odd.push(`${id} has another title than was sent`);
    else if (solid(want.description) !== solid(s.descriptionPlain)) odd.push(`the text of ${id} reads differently on the board than it was sent`);
  }
  const lines = [made.length ? `On the board: ${made.join(", ")}.` : "No story was added.", ...(bad.length ? [`Mendix refused ${bad.length}: ${bad.join("; ")}.`] : []), ...odd.map((x) => `Look at it: ${x}.`)];
  return { ok: made.length === f.list.length && !bad.length && !odd.length, line: lines.join(" ") };
}, "The stories may or may not have been added: look at the board before trying again.");

const CHANGE_FIELDS = [...STORY_FIELDS, "status"];
const nowOf = (s) => ({ title: s.title ?? "", description: s.descriptionPlain ?? "", type: s.storyType ?? null, points: s.storyPoints ?? null, level: s.storyLevel ?? null, status: s.status ?? null });
const differs = (k, a, b) => (k === "description" ? solid(a) !== solid(b) : k === "title" ? clean(a) !== clean(b) : !is(a, b));
const oneStory = async (t, id) => { try { return await t.read("story", { story: id }); } catch (e) { if (e.status === 404) no(`this app's board has no story ${id}.`); throw e; } };
export async function prepareStoryChange(t, v) {
  const [want] = fields(t, v, CHANGE_FIELDS), x = await oneStory(t, v.story), now = nowOf(x);
  if (want.status !== undefined) {
    const names = ((await t.read("story-statuses"))?.statuses ?? []).map((s) => String(s.name));
    want.status = names.find((n) => is(n, want.status)) ?? no(`the board has no status "${want.status}". It has: ${names.map((n) => oneLine(n, 60)).join(", ")}.`);
  }
  if (is(want.level, "Active") && !is(now.level, "Active") && want.status === undefined) no("a story that becomes Active needs a status too: give --status.");
  // what already is so isn't sent. A status goes along with Active, because Mendix asks for it.
  const send = Object.fromEntries(Object.entries(want).filter(([k, y]) => differs(k, y, now[k]) || (k === "status" && is(want.level, "Active"))));
  if (!Object.keys(send).some((k) => differs(k, send[k], now[k]))) no(`story ${v.story} already is like that.`);
  const over = send.description !== undefined && !!solid(now.description);
  return { args: { story: String(x.storyId ?? v.story), content: packed(send), file: undefined, ...Object.fromEntries(CHANGE_FIELDS.map((n) => [n, undefined])) },
    send, was: { ...now, title: shownText(now.title), description: hash(now.description) }, length: clean(now.description).length, yes: over ? "it writes over a text that can't be got back from here" : null };
}
const LABEL = { title: "Title", type: "Type", points: "Points", level: "Level", status: "Status", name: "Name" };
const fromTo = (send, was) => Object.entries(send).filter(([k]) => LABEL[k]).map(([k, y]) => `${LABEL[k]}: ${was[k] === null || was[k] === "" ? "none" : `"${was[k]}"`} becomes "${y}"`);
const newText = (what, text, length) => (text === undefined ? [] : [`${length ? `The ${what} that is there now (${length} characters) is replaced and can't be got back from here` : `A ${what} is added`}${text ? `. The new one:\n${block(text)}` : ". The new one is empty"}`]);
export const storyChangeSays = (v, f) => [`Change story ${v.story}, "${f.was.title}", on the app's board in Mendix`, ...fromTo(f.send, f.was), ...newText("description", f.send.description, f.length)];
export const runStoryChange = (t, v, env, f) => sendAndLook(t, "Change the story", () => t.part("story-set", { story: v.story, content: v.content }), async () => {
  let off = [];
  await until(t, 1, `The change of ${v.story}`, async () => { const now = nowOf(await t.read("story", { story: v.story })); off = Object.keys(f.send).filter((k) => differs(k, f.send[k], now[k])); return off.length ? undefined : true; }).catch((e) => { if (!off.length) throw e; });
  return off.length ? { ok: false, line: `On the board, ${v.story} doesn't read as it was sent: ${off.join(", ")}. Look at it.` } : { ok: true, line: `Story ${v.story} is changed.` };
});

// ---- tasks ----
export async function prepareTasks(t, v) {
  const list = fields(t, v, ["title", "done"], { must: ["title"], many: 20 }).map((x) => ({ title: x.title, done: x.done ?? false }));
  const s = await oneStory(t, v.story), there = (await t.read("tasks", { story: v.story }))?.tasks ?? [];
  return { args: { story: String(s.storyId ?? v.story), content: packed(list), file: undefined, title: undefined, done: undefined }, list, story: shownText(s.title),
    before: list.map((x) => there.filter((y) => same(y.title, x.title)).length) };
}
export const tasksSay = (v, f) => [
  `Add ${f.list.length === 1 ? "one task" : `${f.list.length} tasks`} to story ${v.story}, "${f.story}", on the app's board in Mendix`,
  ...f.list.map((x, i) => `"${x.title}"${x.done ? " (already done)" : ""}${f.before[i] ? ". The story already has a task with that title" : ""}`),
  "A task can't be changed or deleted from here, only on the board",
];
export const runTasks = (t, v, env, f) => sendAndLook(t, "Add to the story", () => t.part("task-new", { story: v.story, content: v.content }), async (answer) => {
  const { bad } = taken(answer, "task");
  if (bad.length) return { ok: false, line: `Mendix refused ${bad.length} of ${f.list.length}: ${bad.join("; ")}. Look at the story for the others.` };
  await until(t, 1, "The new tasks", async () => { const now = (await t.read("tasks", { story: v.story }))?.tasks ?? []; return f.list.every((x, i) => now.filter((y) => same(y.title, x.title)).length > f.before[i]) ? true : undefined; });
  return { ok: true, line: `Story ${v.story} has ${f.list.length === 1 ? "the new task" : `the ${f.list.length} new tasks`}.` };
}, "The tasks may or may not have been added: look at the story before trying again.");

// ---- epics ----
export async function prepareEpic(t, v) {
  const [e] = fields(t, v, ["name", "objective", "labels"], { must: ["name"] }), there = await epicList(t.read);
  const labels = e.labels?.length ? ((await t.read("labels"))?.labels ?? []).map((l) => String(l.name)) : [];
  if (e.labels) e.labels = e.labels.map((l) => labels.find((x) => is(x, l)) ?? l);
  return { args: { content: packed(e), file: undefined, name: undefined, objective: undefined, labels: undefined }, epic: e,
    unknown: (e.labels ?? []).filter((l) => !labels.includes(l)), twice: there.filter((x) => same(x.name, e.name)).length };
}
export const epicSays = (v, f) => [
  `Add an epic to the app's board in Mendix, where its whole team sees it: "${f.epic.name}"`, ...describe(f.epic.objective),
  ...(f.epic.labels?.length ? [`Labels: ${f.epic.labels.join(", ")}`] : []),
  ...(f.unknown.length ? [`The board doesn't show these labels yet: ${f.unknown.join(", ")}. Mendix may add them or refuse`] : []),
  ...(f.twice ? ["The board already has an epic with that name"] : []),
];
export const runEpic = (t, v, env, f) => sendAndLook(t, "Add the epic", () => t.part("epic-new", { content: v.content }), async (answer) => {
  const x = await until(t, 1, "The new epic", async () => { const l = (await epicList(t.read)).filter((e) => same(e.name, f.epic.name)); return l.length > f.twice ? l.find((e) => [e.epicId, e.readableEpicId].some((i) => i && [answer?.epicId, answer?.readableEpicId].includes(i))) ?? l[0] : undefined; });
  const id = oneLine(answer?.readableEpicId || x.epicId, 60);
  return solid(x.objective) === solid(f.epic.objective) ? { ok: true, line: `Epic ${id} is on the board.` } : { ok: false, line: `Epic ${id} is on the board, but its objective reads differently than it was sent. Look at it.` };
}, "The epic may or may not have been added: look at the board before trying again.");

// Mendix's list may give an epic only its short number, while a change needs the long ID; Josh's link to the epic has both.
async function findEpic(t, v) {
  const hits = (await epicList(t.read)).filter((e) => [e.epicId, e.readableEpicId].some((i) => is(i, v.epic)));
  if (hits.length !== 1) no(`the app's board has ${hits.length ? "more than one" : "no"} epic ${v.epic}.`);
  const e = hits[0], link = v.link?.match(LINK);
  let id = [e.epicId, e.uuid, e.epicUUID].find((i) => UUID.test(i ?? ""));
  if (!id && link) id = [e.epicId, e.readableEpicId].some((i) => is(i, link[1])) ? link[2] : no(`that link is for epic ${link[1]}, not for ${v.epic}.`);
  if (!id) no(`Mendix's list doesn't give the long ID of ${v.epic}, and a change needs it. Ask Josh to open the epic on the board, press Copy Link, and give it with --link.`);
  return { id: id.toLowerCase(), name: String(e.name ?? ""), objective: String(e.objective ?? ""), stories: e.numberOfStories ?? null };
}
export async function prepareEpicChange(t, v) {
  const [want] = fields(t, v, ["name", "objective"]), x = await findEpic(t, v);
  const send = { ...(want.name !== undefined && clean(want.name) !== clean(x.name) ? { name: want.name } : {}), ...(want.objective !== undefined && solid(want.objective) !== solid(x.objective) ? { objective: want.objective } : {}) };
  if (!Object.keys(send).length) no(`epic ${v.epic} already is like that.`);
  return { args: { epic: v.epic, link: v.link, content: packed(send), file: undefined, name: undefined, objective: undefined }, send, id: x.id, was: { name: shownText(x.name), objective: hash(x.objective) }, length: clean(x.objective).length,
    yes: send.objective !== undefined && solid(x.objective) ? "it writes over a text that can't be got back from here" : null };
}
export const epicChangeSays = (v, f) => [`Change epic ${v.epic}, "${f.was.name}", on the app's board in Mendix`, ...fromTo(f.send, f.was), ...newText("objective", f.send.objective, f.length)];
export const runEpicChange = (t, v, env, f) => sendAndLook(t, "Change the epic", () => t.part("epic-set", { epicId: f.id, content: v.content }), async () => {
  await until(t, 1, `The change of ${v.epic}`, async () => { const x = await findEpic(t, v); return (f.send.name === undefined || clean(x.name) === clean(f.send.name)) && (f.send.objective === undefined || solid(x.objective) === solid(f.send.objective)) ? true : undefined; });
  return { ok: true, line: `Epic ${v.epic} is changed.` };
});
export async function prepareEpicDelete(t, v) {
  const x = await findEpic(t, v);
  return { args: { epic: v.epic, link: v.link }, id: x.id, name: shownText(x.name), stories: x.stories, objective: hash(x.objective) };
}
export const epicDeleteSays = (v, f) => [
  `Delete epic ${v.epic}, "${f.name}", from the app's board in Mendix`, "It can't be brought back",
  f.stories === 0 ? "It has no stories" : `It has ${f.stories ?? "an unknown number of"} ${f.stories === 1 ? "story" : "stories"}. What happens to them isn't in Mendix's docs`,
];
export const runEpicDelete = (t, v, env, f) => sendAndLook(t, "Delete the epic", () => t.part("epic-remove", { epicId: f.id }), async () => {
  await until(t, 1, "Deleting", async () => ((await epicList(t.read)).some((e) => [e.epicId, e.readableEpicId].some((i) => is(i, v.epic))) ? undefined : true));
  return { ok: true, line: `Epic ${v.epic} is gone from the board.` };
});
// the bodies Mendix wants
const inWords = (o, names) => Object.fromEntries(Object.entries(names).filter(([k]) => o[k] !== undefined).map(([k, n]) => [n, o[k]]));
const AS_STORY = { title: "title", description: "description", type: "storyType", points: "storyPoints", level: "storyLevel", status: "storyStatus" };
export const storiesBody = (v) => unpack(v).map((s) => inWords(s, AS_STORY));
export const storyBody = (v) => inWords(unpack(v), AS_STORY);
export const tasksBody = (v) => unpack(v).map((x) => inWords(x, { title: "title", done: "isDone" }));
