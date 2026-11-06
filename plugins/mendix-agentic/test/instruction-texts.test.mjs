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
  assert.match(t, /don't count on it either way[\s\S]{0,200}SPB-191 re-tests/);
  assert.match(t, /on any other version, or with no version set, it is Josh's F5/);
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
  // 11.12.2's evidence is mixed (tested-limits.md): hedged, never stated as fact
  assert.doesNotMatch(t, /where a write stays in Studio Pro's memory/);
  assert.match(t, /treat a write\s+as unsaved until Josh's Ctrl\+S, and don't count on it/);
  assert.match(t, /SPB-191/);
  // SPB-151's hook coverage of `npm run port --apply` is kept beside the by-version framing
  assert.match(t, /Since SPB-151 they recognise `--apply`/);
  assert.match(t, /expressions-and-errors\.md/);
});

// SPB-190: every place that tells a session how to call ped_check_errors gives the 11.12.x shape (documents) beside
// 11.15's (filters), and no whole-app check is given as `{}` alone.
test("error-check instructions give both argument shapes by version", () => {
  for (const rel of [
    "skills/studio-pro-authoring/SKILL.md",
    "agents/model-reviewer.md",
    "skills/studio-pro-authoring/reference/domain-model.md",
    "skills/studio-pro-authoring/reference/microflows.md",
    "skills/studio-pro-authoring/reference/expressions-and-errors.md",
    "hooks/lib.mjs", // error-gate.mjs builds its block message from errorCheckCalls here (hooks.test.mjs runs it)
    "skills/studio-pro-authoring/scripts/check-all.mjs",
  ]) {
    const t = read(rel);
    assert.match(t, /documentNamePrefix/, rel);
    assert.match(t, /documents/, rel);
    assert.match(t, /11\.12/, rel);
    assert.match(t, /11\.15/, rel);
  }
  for (const rel of ["skills/gate-6-verify/SKILL.md", "skills/studio-pro-authoring/reference/view-entities-oql.md"]) {
    assert.match(read(rel), /The whole-app check on 11\.12\.x/, rel);
  }
  assert.match(read("skills/studio-pro-authoring/reference/expressions-and-errors.md"), /\*\*The whole-app check on 11\.12\.x\*\* \(where/);
});

// SPB-200: the builder and the build step name the screen check's newer findings: field events under ACTION,
// EDITABLE, and the `{1}` a text shows under BINDING / CAPTION. Every finding they name is one pages.md's table has.
test("builder and build-step texts name events, editability and {1} among the page-check findings", () => {
  const table = read("skills/studio-pro-authoring/reference/pages.md");
  const tags = new Set([...table.matchAll(/^\| `([A-Z-]+)` \|/gm)].map((m) => m[1]));
  for (const t of ["ACTION", "EDITABLE", "BINDING", "CAPTION"]) assert.ok(tags.has(t), t);
  for (const rel of ["agents/model-builder.md", "skills/gate-4-build/SKILL.md"]) {
    const t = read(rel);
    assert.doesNotMatch(t, /widgets, captions, bindings, actions,\s+order, styling/, rel);
    for (const tag of ["ACTION", "EDITABLE", "BINDING", "CAPTION"]) assert.match(t, new RegExp("`" + tag + "`"), `${rel}: ${tag}`);
    assert.match(t, /on-change/, rel);
    assert.match(t, /\{1\}/, rel);
    // every finding tag the text names is one the screen check reports
    for (const m of t.matchAll(/`([A-Z][A-Z-]{3,})`/g)) assert.ok(tags.has(m[1]), `${rel}: ${m[1]} is not a finding in pages.md`);
  }
});
