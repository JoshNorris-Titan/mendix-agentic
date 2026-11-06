// The design-options workflow checks designs against the right screen rules (SPB-170): the starter's only for a
// project marked conventions: "starter", otherwise the project's own rule files from the project facts.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (...p) => fs.readFileSync(path.join(...p), "utf8");
const workflow = read(PLUGIN, "workflows", "design-options.js");
const skill = read(PLUGIN, "skills", "design-options", "SKILL.md");

// Runs the workflow with stub agents; returns every prompt, by phase.
async function run(args) {
  const src = workflow.replace(/^export const meta/m, "const meta");
  const prompts = { Directions: [], Design: [], Check: [] };
  const agent = async (p, opts) => {
    prompts[opts.phase].push(p);
    if (opts.phase === "Directions") return { directions: [1, 2, 3, 4].map((i) => ({ name: `d${i}`, idea: `idea ${i}` })) };
    if (opts.phase === "Design") return { title: "t", summary: "s", markup: "", css: "", script: "", good: [], watchOut: [], size: "Small", buildNotes: [], newClasses: [], a11y: [] };
    return { verdict: "ok", issues: [] };
  };
  const pipeline = (items, first, then) => Promise.all(items.map(async (x) => then(await first(x), x)));
  const out = await new Function("args", "phase", "agent", "pipeline", "log", `return (async () => {${src}})()`)(args, () => {}, agent, pipeline, () => {});
  return { prompts, out };
}

// What `node lib/settings.mjs review` prints for a workspace with these settings.
function facts(settings) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-design-"));
  try {
    fs.mkdirSync(path.join(ws, ".claude"));
    fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify(settings));
    const r = spawnSync(process.execPath, [path.join(PLUGIN, "lib", "settings.mjs"), "--workspace", ws, "review"], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  } finally {
    fs.rmSync(ws, { recursive: true, force: true });
  }
}

const base = { element: "Orders filter bar", brief: "filters" };
const all = (p) => [...p.Directions, ...p.Design, ...p.Check];

test("a starter-style project's designs are checked against the starter's screen rules", async () => {
  const { prompts, out } = await run({ ...base, projectFacts: facts({ conventions: "starter" }) });
  assert.equal(out.options.length, 4);
  for (const p of all(prompts)) {
    assert.match(p, /the starter's house style/);
    assert.match(p, /No Atlas: no Atlas classes/);
    assert.match(p, /WCAG 2\.2 AA/);
  }
  for (const p of prompts.Check) assert.match(p, /Report only real breaks: Atlas use, inline styles/);
});

test("any other project designs to its own rule files, and the starter's rules are not checked (SPB-170)", async () => {
  const f = facts({ workflow: { rules: ["main/CLAUDE.md"] } });
  assert.match(f, /^House style: the project's own/m);
  const { prompts } = await run({ ...base, projectFacts: f });
  for (const p of all(prompts)) {
    assert.doesNotMatch(p, /No Atlas: no Atlas classes/);
    assert.doesNotMatch(p, /hand-built CSS-grid tables/);
    assert.match(p, /follows its own screen and styling rules, not the starter's/);
    assert.match(p, /Project facts:\n[\s\S]*Project rule files[^\n]*main.CLAUDE\.md/);
    // what the connection can build, and accessibility, hold on every project
    assert.match(p, /No snippets, no new layouts, no nanoflows/);
    assert.match(p, /WCAG 2\.2 AA/);
  }
  for (const p of prompts.Check) {
    assert.match(p, /Report only real breaks: anything the project's own rule files forbid/);
    assert.match(p, /Do not report a starter-only rule/);
    assert.doesNotMatch(p, /Report only real breaks: Atlas use/);
  }
});

test("no project facts given: each agent is told to get them, and the starter's rules are conditional", async () => {
  const { prompts } = await run(base);
  for (const p of all(prompts)) {
    assert.match(p, /Project facts: not given\. Run node "\$\{CLAUDE_PLUGIN_ROOT\}\/lib\/settings\.mjs" review/);
    assert.match(p, /If its House style line says starter, these starter rules apply/);
  }
  for (const p of prompts.Check) assert.match(p, /starter-only rules count only when the House style line says starter/);
  // standard Mendix mode is decided the same way: from the review output the agent fetches (SPB-149)
  for (const p of all(prompts)) assert.match(p, /If its output has a "Widgets: standard Mendix mode" line, this replaces every rule above about which widgets to use[\s\S]*A table is a Data grid 2/);
  for (const p of prompts.Check) assert.match(p, /If the project facts have a "Widgets: standard Mendix mode" line, a Data grid 2, layout grid, table widget or another stock or Marketplace widget is never a break/);
});

test("the skill hands the workflow the project facts", () => {
  assert.match(skill, /lib\/settings\.mjs" review/);
  assert.match(skill, /"projectFacts":/);
  assert.match(workflow, /a\.projectFacts/);
});

test("standard Mendix mode: designs use Data grid 2 and stock widgets, which are never a break (SPB-149)", async () => {
  for (const settings of [{ conventions: "starter", standardMendixMode: true }, { workflow: { rules: ["main/CLAUDE.md"] }, standardMendixMode: true }]) {
    const f = facts(settings);
    assert.match(f, /^Widgets: standard Mendix mode/m);
    const { prompts } = await run({ ...base, projectFacts: f });
    for (const p of all(prompts)) {
      assert.match(p, /Standard Mendix mode is on for this project: design with Mendix's own widgets\. A table is a Data grid 2/);
      assert.doesNotMatch(p, /Tables are hand-built CSS-grid tables/);
      assert.doesNotMatch(p, /No layout grid, group box or table widget/);
    }
    for (const p of prompts.Check) assert.doesNotMatch(p, /Report only real breaks: [^\n]*a layout grid or table widget/);
  }
});

test("standard Mendix mode off: the starter's designs keep hand-built tables, word for word as before", async () => {
  const f = facts({ conventions: "starter", standardMendixMode: false });
  assert.doesNotMatch(f, /^Widgets:/m);
  const { prompts } = await run({ ...base, projectFacts: f });
  for (const p of all(prompts)) {
    assert.match(p, /No layout grid, group box or table widget\. Tables are hand-built CSS-grid tables with server-side paging/);
    assert.match(p, /Filters, sort, paging, mode and error text live on a non-persistent holder object/);
    assert.doesNotMatch(p, /Standard Mendix mode/);
  }
  for (const p of prompts.Check) assert.match(p, /Report only real breaks: Atlas use, inline styles, raw colours, a layout grid or table widget/);
});
