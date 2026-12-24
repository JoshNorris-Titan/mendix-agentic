// What Josh himself sent, read from Claude Code's record of the session (lib/typed-message.mjs, SPB-283, SPB-298). Every transcript here is
// made up, in a temporary folder. What the guards make of it: portal.test.mjs, guard-discard.test.mjs and preflight.test.mjs.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fromJosh } from "../lib/typed-message.mjs";
import { queued, sent, SUGGESTED } from "./typed-helpers.mjs";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "mx-typed-"));
after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
let n = 0;
const log = () => path.join(root, `s${n++}.jsonl`), ID = () => crypto.randomUUID();
const texts = (f, id, since = 0) => { const r = fromJosh(f, since, id); assert.equal(r.known, true); return r.messages.map((m) => m.text); };

test("his messages: typed, from the desktop app, and sent while Claude worked, in order", () => {
  const f = log(); sent(f, "one"); queued(f, "two", undefined); const id = sent(f, [{ type: "text", text: "three" }, { type: "image" }], { promptSource: "sdk", entrypoint: "claude-desktop" }).prompt_id;
  assert.deepEqual(texts(f, id), ["one", "two", "three"]);
  assert.deepEqual(texts(f, id, Date.now() + 1000), []);
});

test("not his: a program's, an agent's, a notice, a tool's result, a summary; a suggestion and an odd one are named", () => {
  const f = log(), text = JSON.stringify({ type: "user", origin: { kind: "human" }, promptSource: "typed" });
  for (const e of [{ promptSource: "sdk", entrypoint: "sdk-cli" }, { entrypoint: "sdk-ts" }, { origin: undefined }, { origin: { kind: "peer" } }, { origin: "human" }, { isMeta: true }, { isSidechain: true }, { isCompactSummary: true }, { type: "assistant" }, { type: "attachment" }, { timestamp: "x" }]) sent(f, "yes", e);
  queued(f, "yes", { kind: "task-notification" }, "task-notification"); queued(f, "yes", { kind: "human" }, "bash");
  sent(f, "x", { origin: undefined, toolUseResult: { stdout: text } }); fs.appendFileSync(f, `x ${text}\n[${text}]\nnull\n"human"\n${text.slice(0, -3)}\n`);
  const id = sent(f, "end").prompt_id; assert.deepEqual(texts(f, id), ["end"]);
  for (const [e, odd] of [[SUGGESTED, "suggestion"], [{ promptSource: "typed", acceptedSuggestion: true }, "suggestion"], [{ promptSource: undefined }, "version"], [{ promptSource: "something_new" }, "other"], [{ promptSource: "sdk" }, "other"], [{ promptSource: "sdk", entrypoint: undefined }, "other"]]) {
    const g = log(), r = fromJosh(g, 0, sent(g, "yes", e).prompt_id); assert.deepEqual([r.messages, r.odd.map((o) => o.odd)], [[], [odd]], JSON.stringify(e)); }
});

test("while Claude works: an accepted suggestion is one there too, and a message that waited counts from when he sent it", () => {
  const f = log(); queued(f, "yes", undefined, undefined, { inputSource: "suggestion_accepted" }); const op = (operation, content, at) => fs.appendFileSync(f, `${JSON.stringify({ type: "queue-operation", operation, content, timestamp: new Date(at).toISOString() })}\n`);
  const now = Date.now(); op("enqueue", "yes", now - 20000); op("dequeue", undefined, now); const id = sent(f, "yes").prompt_id;
  const g = log(), gid = sent(g, "go").prompt_id; fs.appendFileSync(g, `${JSON.stringify({ type: "queue-operation", operation: "enqueue", content: "stop", timestamp: new Date().toISOString() })}\n`);
  const w = fromJosh(g, 0, gid); assert.deepEqual([w.messages.map((m) => m.text), w.waiting.map((m) => m.text)], [["go"], ["stop"]], "still waiting");
  let r = fromJosh(f, 0, id); assert.deepEqual(r.waiting, []); assert.deepEqual([r.odd.map((o) => o.odd), r.messages.length], [["suggestion"], 1]); assert.equal(r.messages[0].at, now - 20000);
  assert.equal(fromJosh(f, now - 5000, id).messages.length, 0); assert.equal(fromJosh(f, now - 5000, sent(f, "yes").prompt_id).messages.length, 1, "a new one is new");
});

test("no id, no file, no entry: not known, after a short wait", () => {
  const f = log(); sent(f);
  for (const id of [undefined, null, "", 5, "a b", "../x"]) assert.equal(fromJosh(f, 0, id).known, false);
  for (const file of [path.join(root, "none.jsonl"), undefined, root, f]) { const t = Date.now(); assert.equal(fromJosh(file, 0, ID()).known, false); assert.ok(Date.now() - t < 6000); }
});

test("an entry that comes late is waited for, and a half-written last line isn't taken for one", async () => {
  const f = log(), other = log(); sent(f, "early"); const id = sent(other, "late").prompt_id, text = fs.readFileSync(other, "utf8");
  fs.appendFileSync(f, text.slice(0, 60));
  spawn(process.execPath, ["-e", "setTimeout(() => require('fs').appendFileSync(process.argv[1], process.argv[2]), 300)", f, text.slice(60)], { stdio: "ignore" });
  await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(texts(f, id), ["early", "late"]);
});

test("a large transcript: read as far back as asked, quickly, and no further than 64 MB", () => {
  const f = log(), filler = `${JSON.stringify({ type: "assistant", timestamp: new Date().toISOString(), message: { content: "y".repeat(1024 * 1024 - 100) } })}\n`;
  sent(f, "old"); for (let i = 0; i < 10; i++) fs.appendFileSync(f, filler);
  const id = sent(f, "new").prompt_id; assert.deepEqual(texts(f, id), ["old", "new"]);
  for (let i = 0; i < 60; i++) fs.appendFileSync(f, filler);
  const last = sent(f, "last").prompt_id, t = Date.now(); assert.deepEqual(texts(f, last), ["new", "last"]); assert.ok(Date.now() - t < 3000);
});
