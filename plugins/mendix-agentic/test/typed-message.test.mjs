// SPB-283: only a message Josh typed counts as his yes (lib/typed-message.mjs). Every transcript here is made up, in a temporary folder.
// The Portal's yes and the one for an unproven checkout: portal.test.mjs and preflight.test.mjs.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { notTyped } from "../lib/typed-message.mjs";
import { sent } from "./typed-helpers.mjs";

const HOOKS = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "hooks");
const root = fs.mkdtempSync(path.join(os.tmpdir(), "mx-typed-"));
after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
let n = 0;
const log = () => path.join(root, `s${n++}.jsonl`);
const add = (file, ...entries) => fs.appendFileSync(file, entries.map((e) => `${typeof e === "string" ? e : JSON.stringify(e)}\n`).join(""));
const ID = () => crypto.randomUUID();
const NOT_FOUND = /isn't in Claude Code's record of this session.*type the words himself/, NO_FIELD = /version doesn't record how a message was sent.*isn't Josh's fault/;

test("only typed, and not an accepted suggestion, counts", () => {
  const check = (entry) => { const f = log(), s = sent(f, entry); return notTyped(s.prompt_id, [f]); };
  assert.equal(check({}), null);
  for (const e of [{ promptSource: "suggestion_accepted", acceptedSuggestion: true }, { promptSource: "suggestion_accepted" }, { promptSource: "typed", acceptedSuggestion: true }, { promptSource: undefined, acceptedSuggestion: true }]) assert.match(check(e), /was a suggestion that was accepted, not typed.*type the words himself/, JSON.stringify(e));
  for (const promptSource of ["sdk", "system", "queued", "something_new", "Typed"]) assert.match(check({ promptSource }), new RegExp(`recorded the message with the yes as "${promptSource}", not as typed.*type the words himself`));
  for (const promptSource of [null, "", 7, { a: 1 }, ["typed"], "typed\nBLOCKED"]) { const t = check({ promptSource }); assert.match(t, /doesn't count/, JSON.stringify(promptSource)); assert.doesNotMatch(t, /BLOCKED/); }
  assert.match(check({ promptSource: undefined }), NO_FIELD);
});

test("a session compacted after the yes: the summary's entry, with the same id, is passed over", () => {
  const f = log(), s = sent(f), summary = (id) => ({ type: "user", promptId: id, isCompactSummary: true, message: { role: "user", content: "This session is being continued" } });
  add(f, summary(s.prompt_id)); assert.equal(notTyped(s.prompt_id, [f]), null);
  const a = sent(f, { promptSource: "suggestion_accepted" }); add(f, summary(a.prompt_id)); assert.match(notTyped(a.prompt_id, [f]), /accepted, not typed/);
  const id = ID(); add(f, summary(id), { ...summary(id), promptSource: "typed" }); assert.match(notTyped(id, [f]), NOT_FOUND, "a summary alone is no message of his");
});

test("the desktop app marks his own messages sdk: refused, and he is sent to a terminal, not told to type again", () => {
  const f = log(), id = sent(f, { promptSource: "sdk" }).prompt_id;
  for (const app of ["claude-desktop", "claude-vscode"]) { const t = notTyped(id, [f], app); assert.match(t, /app doesn't record that he typed.*typing it again won't help.*session in a terminal/); assert.doesNotMatch(t, /has to type/); }
  for (const app of ["cli", ""]) assert.match(notTyped(id, [f], app), /as "sdk", not as typed/);
  assert.match(notTyped(sent(f, { promptSource: "sdk", acceptedSuggestion: true }).prompt_id, [f], "claude-desktop"), /accepted, not typed/);
});

test("no id, no file, no entry: refused after a short wait", () => {
  const f = log(); sent(f);
  for (const id of [undefined, null, "", 5, "a b", "../x"]) assert.match(notTyped(id, [f]), /didn't say which message/);
  assert.match(notTyped(ID(), []), NOT_FOUND);
  for (const files of [[path.join(root, "none.jsonl")], [undefined, null], [root], [f]]) { const t = Date.now(); assert.match(notTyped(ID(), files), NOT_FOUND); assert.ok(Date.now() - t < 6000); }
});

test("what only quotes such an entry isn't one: a tool's result, a message, another kind of entry, a nested field", () => {
  const id = ID(), entry = { type: "user", promptId: id, promptSource: "typed", message: { role: "user", content: "x" } }, text = JSON.stringify(entry);
  const quotes = [
    { type: "user", promptId: ID(), promptSource: "typed", message: { role: "user", content: `see\n${text}\n` } },
    { type: "user", promptId: id, promptSource: "typed", toolUseResult: { stdout: text }, message: { role: "user", content: [{ type: "tool_result", content: text }] } },
    { type: "user", promptId: id, promptSource: "typed", message: { role: "user", content: [{ type: "tool_result", content: text }] } },
    { type: "assistant", promptId: id, promptSource: "typed" }, { type: "system", promptId: id, promptSource: "typed" }, { type: "attachment", promptId: id, promptSource: "typed" },
    { type: "user", isMeta: true, promptId: id, promptSource: "typed" }, { type: "user", isSidechain: true, promptId: id, promptSource: "typed" },
    { type: "user", message: entry }, [entry], text.slice(0, -3), `x ${text}`, `"${id}"`, "null", ""];
  for (const q of quotes) { const f = log(); add(f, q); assert.match(notTyped(id, [f]), NOT_FOUND, JSON.stringify(q)); }
  // and beside the real one they change nothing, either way
  const f = log(); add(f, ...quotes, { ...entry, promptSource: "suggestion_accepted", acceptedSuggestion: true }, ...quotes); assert.match(notTyped(id, [f]), /accepted, not typed/);
  const g = log(); add(g, ...quotes, entry, { type: "user", promptId: id, message: { role: "user", content: [{ type: "tool_result", content: "ok" }] } }); assert.equal(notTyped(id, [g]), null);
  // two entries for one message: every one that says must say typed
  add(g, { ...entry, promptSource: "sdk" }); assert.match(notTyped(id, [g]), /as "sdk"/);
});

test("an entry that comes late is waited for, and a half-written last line isn't taken for one", async () => {
  const f = log(), id = ID(), text = JSON.stringify({ type: "user", promptId: id, promptSource: "typed" });
  add(f, { type: "user", promptId: ID(), promptSource: "typed" }); fs.appendFileSync(f, text.slice(0, 40));
  spawn(process.execPath, ["-e", "setTimeout(() => require('fs').appendFileSync(process.argv[1], process.argv[2]), 300)", f, `${text.slice(40)}\n`], { stdio: "ignore" });
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(notTyped(id, [f]), null);
});

test("a large transcript: found far from the end, quickly, and no further back than 64 MB", () => {
  const f = log(), old = sent(f).prompt_id, filler = `${JSON.stringify({ type: "assistant", message: { content: "y".repeat(1024 * 1024 - 60) } })}\n`;
  for (let i = 0; i < 10; i++) fs.appendFileSync(f, filler);
  const near = sent(f, { promptSource: "sdk" }).prompt_id;
  assert.equal(notTyped(old, [f]), null); assert.match(notTyped(near, [f]), /"sdk"/);
  for (let i = 0; i < 60; i++) fs.appendFileSync(f, filler);
  assert.match(notTyped(old, [f]), NOT_FOUND, "refused, never taken");
  const last = sent(f).prompt_id, t = Date.now(); assert.equal(notTyped(last, [f]), null); assert.ok(Date.now() - t < 1000);
});

// the library itself, with its notes in a folder of the test's own
const LIB = new URL("../lib/portal-yes.mjs", import.meta.url).href, S2 = "0c0c0c0c-1111-2222-3333-555555555555";
const notes = path.join(root, "own", "mendix-agentic", "portal-yes"), noteOf = (code, what) => path.join(notes, `${S2}.${code}.${what}`);
const age = (f, minutes) => { const t = new Date(Date.now() - minutes * 60000); fs.utimesSync(f, t, t); };
const yesLib = async () => { process.env.LOCALAPPDATA = path.join(root, "own"); return import(LIB); };

test("a message that comes in while the yes is looked up takes it back, whenever it comes; two yeses don't mix", async () => {
  const { codeFor, said, shown, takeYes, words } = await yesLib();
  const take = (code) => new Promise((done) => { const p = spawn(process.execPath, ["--input-type=module", "-e", `import { takeYes } from ${JSON.stringify(LIB)}; process.stdout.write("up "); process.stdout.write(String(takeYes("${S2}", "${code}")));`], { env: { ...process.env } }); let out = ""; const r = { up: null, done: null }; r.up = new Promise((ok) => p.stdout.on("data", (d) => { out += d; ok(); })); r.done = new Promise((ok) => p.on("close", () => ok(out.slice(3)))); done(r); });
  const entry = (id, more) => ({ type: "user", promptId: id, promptSource: "typed", ...more });
  // stopped during the look-up, then the entry turns up as typed
  let code = codeFor("a"), f = log(), id = ID(); fs.writeFileSync(f, "");
  shown(S2, code); said(S2, words(code), { prompt_id: id, transcript_path: f });
  let t = await take(code); await t.up; said(S2, "no"); add(f, entry(id)); assert.equal(await t.done, "false");
  // without the no it goes
  code = codeFor("b"); id = ID(); shown(S2, code); said(S2, words(code), { prompt_id: id, transcript_path: f });
  t = await take(code); await t.up; add(f, entry(id)); assert.equal(await t.done, "true");
  // the same words again, as an accepted suggestion, during the look-up: that yes wasn't the one checked
  code = codeFor("c"); id = ID(); const second = ID(); shown(S2, code); said(S2, words(code), { prompt_id: id, transcript_path: f });
  t = await take(code); await t.up; said(S2, words(code), { prompt_id: second, transcript_path: f }); add(f, entry(id), entry(second, { promptSource: "suggestion_accepted" })); assert.equal(await t.done, "false");
  // already claimed: a message still takes it back
  code = codeFor("d"); fs.writeFileSync(noteOf(code, "used-1"), ""); said(S2, "wait"); assert.equal(fs.existsSync(noteOf(code, "used-1")), false);
  assert.equal(takeYes(S2, code), false);
});

test("a yes that ran out says so; words shown again last two hours again, but a waiting yes is left alone", async () => {
  const { codeFor, said, shown, takeYes, words } = await yesLib(), f = log(), code = codeFor("e"), why = [];
  const take = () => takeYes(S2, code, undefined, { refused: (m) => why.push(m) }), mtime = (what) => fs.statSync(noteOf(code, what)).mtimeMs;
  shown(S2, code); said(S2, words(code), sent(f)); for (const w of ["shown", "yes"]) age(noteOf(code, w), 11);
  assert.equal(take(), false); assert.match(why.join(), /ran out: one counts for ten minutes/); assert.equal(take(), false); assert.equal(why.length, 1, "said once");
  age(noteOf(code, "shown"), 115); shown(S2, code); assert.ok(Date.now() - mtime("shown") < 60000);
  age(noteOf(code, "shown"), 5); const before = mtime("shown"); said(S2, words(code), sent(f)); shown(S2, code); assert.equal(mtime("shown"), before); assert.equal(take(), true);
});

test("a yes for the session: only no or stop ends it, a new one is looked up anew, and what it is about can't be read as something else", async () => {
  const { codeFor, said, shown, stands, takeYes, words } = await yesLib(), f = log(), code = codeFor("f"), about = { what: "x", then: "y", stands: true };
  const yes = (entry) => said(S2, words(code), sent(f, entry));
  shown(S2, code, undefined, about); assert.equal(stands(S2, code), false); assert.equal(said(S2, "no"), null, "nothing to end");
  yes(); assert.equal(stands(S2, code), true);
  for (const m of ["carry on", "no, use the other page", "stop the app", "<task-notification>stop</task-notification>"]) { said(S2, m); assert.equal(stands(S2, code), true, m); }
  for (const w of ["stands", "checked"]) age(noteOf(code, w), 5 * 60); assert.equal(stands(S2, code), true, "hours later"); assert.ok(Date.now() - fs.statSync(noteOf(code, "stands")).mtimeMs < 60000, "a use keeps it");
  for (const m of ["no", " Stop. ", "`NO`"]) { assert.deepEqual(said(S2, m), { ended: true }); assert.equal(stands(S2, code), false, m); shown(S2, code, undefined, about); yes(); assert.equal(stands(S2, code), true); }
  said(S2, "stop"); shown(S2, code, undefined, about); yes({ promptSource: "suggestion_accepted" }); assert.equal(stands(S2, code), false, "the earlier look-up doesn't cover it");
  for (const bad of ["{\"what\":", "", "null", "{}", "[]"]) {
    shown(S2, code, undefined, about); fs.writeFileSync(noteOf(code, "about"), bad);
    const r = yes(); assert.equal(r.code, null, bad); assert.equal(r.damaged, true); assert.equal(stands(S2, code), false); assert.equal(takeYes(S2, code), false);
  }
  shown(S2, code, undefined, about); assert.ok(!fs.readdirSync(notes).some((n) => /about-/.test(n))); yes(); assert.equal(stands(S2, code), true);
});

test("a damaged note of what was shown is answered as damaged, never with other words", async () => {
  const { codeFor, planned, said, shown, takeYes, words } = await yesLib(), f = log(), about = { what: "the git command", then: "y" };
  const git = codeFor("g"); shown(S2, git, undefined, about); planned(git); fs.writeFileSync(noteOf(git, "shown"), "My App");
  for (const t of [words(git), words(git, "My App")]) assert.deepEqual(said(S2, t, sent(f)), { word: git.slice(0, 6), code: null, damaged: true });
  const del = codeFor("h"); shown(S2, del, "My App"); planned(del, "My App");
  assert.equal(said(S2, words(del), sent(f)).needs, words(del, "My App"));
  for (const bad of ["", "My"]) { fs.writeFileSync(noteOf(del, "shown"), bad); for (const t of [words(del), words(del, "My App"), words(del, "My")]) assert.equal(said(S2, t, sent(f)).damaged, true, t); }
  assert.equal(takeYes(S2, del, "My App"), false);
});

test("a git command: an accepted, sent or unrecorded yes is refused, dropped and explained; a typed one goes once", () => {
  const S = "0b0b0b0b-1111-2222-3333-555555555555", f = log(), cmd = "git reset --hard";
  const env = { ...process.env, LOCALAPPDATA: path.join(root, "local"), CLAUDE_CODE_ENTRYPOINT: "cli", CLAUDE_PROJECT_DIR: root }; delete env.MENDIX_AUTONOMOUS_RUN;
  const run = (hook, event) => { const r = spawnSync(process.execPath, [path.join(HOOKS, hook)], { input: JSON.stringify({ session_id: S, cwd: root, ...event }), encoding: "utf8", env }); return r.stdout ? JSON.parse(r.stdout) : null; };
  const guard = (more) => run("guard-discard.mjs", { hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: cmd }, ...more });
  const type = (from) => run("portal-yes.mjs", { hook_event_name: "UserPromptSubmit", prompt: word, ...from }).hookSpecificOutput.additionalContext;
  const word = guard().hookSpecificOutput.permissionDecisionReason.match(/exactly `(yes [0-9a-f]{6})`/)[1];
  for (const [entry, re] of [[{ promptSource: "suggestion_accepted", acceptedSuggestion: true }, /suggestion that was accepted/], [{ promptSource: "queued" }, /as "queued"/], [{ promptSource: undefined }, NO_FIELD]]) {
    assert.match(type(sent(f, entry)), /is noted\. Whether he typed it himself.*is checked when it is used/);
    const o = guard(); assert.equal(o.hookSpecificOutput.permissionDecision, "deny");
    for (const t of [o.systemMessage, o.hookSpecificOutput.permissionDecisionReason]) { assert.match(t, re); assert.ok(t.includes(word)); }
    assert.doesNotMatch(guard().systemMessage, re, "it was dropped, so it is shown as before");
  }
  type({}); assert.match(guard().systemMessage, /didn't say which message/);
  type({ prompt_id: ID(), transcript_path: f }); assert.match(guard().systemMessage, NOT_FOUND);
  // the record named only when the yes is used
  type({ prompt_id: sent(f).prompt_id }); assert.equal(guard({ transcript_path: f }), null);
  guard(); type(sent(f)); assert.equal(guard(), null); assert.match(guard().hookSpecificOutput.permissionDecisionReason, /WAITING FOR JOSH/);
});
