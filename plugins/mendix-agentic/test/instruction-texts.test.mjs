// Instruction texts that must stay true for every project: the step names, the Studio Pro version and the
// argument shapes the suite's own manuals give. Each test names the ticket that fixed the text.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(PLUGIN, rel), "utf8");

// SPB-145: the mirror engine's manual is installed into every project and can't be edited there, so it must not
// hard-code the suite's gate numbers, the workspace's CLAUDE.md as the rules file, or 11.15's save behaviour.
test("mirror manual: names steps by role and points at workflow.steps / workflow.rules", () => {
  const t = read("mirror/template/CLAUDE.md");
  assert.doesNotMatch(t, /Gate [1-7]\b(?! to 7)/, "no bare suite gate number");
  assert.doesNotMatch(t, /gates are in `\.\.\\CLAUDE\.md`/);
  assert.match(t, /`workflow\.steps`/);
  assert.match(t, /`workflow\.rules`/);
  assert.match(t, /they win/);
});

test("mirror manual: the save clock is right for 11.12.2 as well as 11.12.6 and 11.15", () => {
  const t = read("mirror/template/CLAUDE.md");
  assert.doesNotMatch(t, /on 11\.15 every write saves itself\)/);
  assert.match(t, /`studioProVersion`/);
  assert.match(t, /11\.12\.6 and 11\.15\*\* every connection\s+write saves itself/);
  assert.match(t, /11\.12\.2\*\*[^.]*until\s+Josh's Ctrl\+S/);
  assert.match(t, /on 11\.12\.x it is Josh's F5/);
});

test("mirror manual: git.freeRepos, the dev port and standard Mendix mode are the project's", () => {
  const t = read("mirror/template/CLAUDE.md");
  assert.match(t, /`git\.freeRepos`/);
  assert.match(t, /--port <port> --strictPort/);
  assert.match(t, /`standardMendixMode: true`/);
  assert.match(t, /unless the project's rules say different/);
});

test("port procedure: no hard-coded gate approval, save behaviour by version", () => {
  const t = read("mirror/template/docs/port-procedure.md");
  assert.doesNotMatch(t, /Gate 4 approval/);
  assert.doesNotMatch(t, /at Gate [1-7]\b/);
  assert.match(t, /`workflow\.steps`/);
  assert.match(t, /`workflow\.rules`/);
  assert.match(t, /`studioProVersion`/);
  assert.match(t, /11\.12\.2\*\*, where a write stays in Studio Pro's memory until Josh's Ctrl\+S/);
});
