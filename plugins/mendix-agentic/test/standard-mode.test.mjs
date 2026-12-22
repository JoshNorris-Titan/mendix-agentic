// standard Mendix mode. A project sets "standardMendixMode": true in .claude/mendix-project.json to have
// the suite build with Mendix's own widgets (Data grid 2 for tables, the stock and Marketplace widgets for the
// rest). Off by default: every other project keeps the hand-built tables and gets exactly what it got before.
// The Data grid 2 styling checks don't read the setting, so they run the same in both modes.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const STARTER = path.join(PLUGIN, "..", "mendix-starter");
const read = (...p) => fs.readFileSync(path.join(...p), "utf8").replace(/\r\n/g, "\n");
const S = await import(pathToFileURL(path.join(PLUGIN, "lib", "settings.mjs")).href);
const AUTH = path.join(PLUGIN, "skills", "studio-pro-authoring");
const { doctor } = await import(pathToFileURL(path.join(AUTH, "scripts", "workspace-doctor.mjs")).href);

function workspace(settings) {
  // in a parent folder of its own, with an empty list of the machine's workspaces: the doctor reads both (SPB-140)
  const box = fs.mkdtempSync(path.join(os.tmpdir(), "mx-standard-"));
  const ws = path.join(box, "ws");
  fs.mkdirSync(path.join(ws, ".claude"), { recursive: true });
  fs.mkdirSync(path.join(ws, "main"));
  fs.writeFileSync(path.join(ws, "main", "App.mpr"), "");
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify(settings));
  return { ws, noList: { localAppData: path.join(box, "lad"), claudeConfig: path.join(box, "no-claude", ".claude.json") }, done: () => fs.rmSync(box, { recursive: true, force: true }) };
}
const cli = (ws, ...args) => spawnSync(process.execPath, [path.join(PLUGIN, "lib", "settings.mjs"), "--workspace", ws, ...args], { encoding: "utf8" });

test("the setting: off by default, true or false only, and the reader's command line prints it", () => {
  assert.equal(S.normalize({}, null).standardMendixMode, false);
  assert.equal(S.normalize({ standardMendixMode: true }, null).standardMendixMode, true);
  const bad = S.normalize({ standardMendixMode: "yes" }, null);
  assert.equal(bad.standardMendixMode, false, "a wrong value falls back to off");
  assert.ok(bad.problems.some((p) => /^standardMendixMode .* must be true or false/.test(p)));
  const w = workspace({ standardMendixMode: true });
  try { assert.equal(cli(w.ws, "standardMendixMode").stdout.trim(), "true"); } finally { w.done(); }
});

test("session start: one line when the mode is on, nothing when it is off", () => {
  const on = S.sessionNotes(S.normalize({ standardMendixMode: true }, null));
  assert.equal(on.filter((l) => /standardMendixMode: true/.test(l)).length, 1);
  assert.match(on.join("\n"), /Data grid 2[\s\S]*pages\.md, Standard Mendix mode/);
  assert.deepEqual(S.sessionNotes(S.normalize({}, null)), [], "mode off: nothing new is said");
  assert.deepEqual(S.sessionNotes(S.normalize({ standardMendixMode: false }, null)), []);
});

test("the reviewer's facts: a Widgets line only when the mode is on; off, the brief is what it was", () => {
  const off = S.reviewBrief(S.normalize({ conventions: "starter" }, null));
  assert.ok(!off.some((l) => /^Widgets:/.test(l)), "mode off adds nothing to the brief");
  const on = S.reviewBrief(S.normalize({ conventions: "starter", standardMendixMode: true }, null));
  assert.equal(on.filter((l) => /^Widgets: standard Mendix mode/.test(l)).length, 1);
  assert.match(on.join("\n"), /not a finding/);
  assert.equal(S.reviewFacts(S.normalize({ standardMendixMode: true }, null)).standardMendixMode, true);
  const reviewer = read(PLUGIN, "agents", "model-reviewer.md");
  assert.match(reviewer, /\*\*Widgets\*\* fact/);
  assert.match(reviewer, /Widgets line saying standard Mendix mode[\s\S]{0,200}never\s+a finding/);
});

test("the workspace doctor says which mode the project is in, and warns on a wrong value", () => {
  for (const [settings, want, bad] of [
    [{ mcpPort: 7796 }, /ok {4}widgets: the suite's default/, 0],
    [{ mcpPort: 7796, standardMendixMode: true }, /--    widgets: standard Mendix mode/, 0],
    [{ mcpPort: 7796, standardMendixMode: "on" }, /WARN {2}standardMendixMode .* must be true or false/, 1],
  ]) {
    const w = workspace(settings);
    try {
      fs.writeFileSync(path.join(w.ws, ".mcp.json"), JSON.stringify({ mcpServers: { mendix: { url: "http://localhost:7796/mcp" } } }));
      const r = doctor(w.ws, S.readSettings(w.ws), w.noList);
      const text = r.lines.join("\n");
      assert.match(text, /== widgets ==/);
      assert.match(text, want);
      assert.equal(r.lines.filter((l) => /WARN/.test(l) && /widgets|standardMendixMode/.test(l)).length, bad);
    } finally { w.done(); }
  }
});

test("the authoring guide has the standard-mode recipes, and the default chapters point at them", () => {
  const pages = read(AUTH, "reference", "pages.md");
  const sec = pages.slice(pages.indexOf("## Standard Mendix mode"));
  assert.ok(pages.includes("## Standard Mendix mode"), "pages.md has the section");
  for (const want of [/standardMendixMode/, /references\/datagrid\.md/, /references\/patterns\.md/, /references\/widgets\.md/, /Layout grid/, /Group box/, /Combo box/, /Data grid 2 styling/i, /both modes/]) assert.match(sec, want);
  assert.match(read(AUTH, "reference", "grid-tables.md"), /Standard Mendix mode[\s\S]{0,400}pages\.md/);
  assert.match(read(AUTH, "SKILL.md"), /\| Tables \|[^\n]*datagrid\.md[^\n]*standard Mendix mode/i);
  assert.match(read(AUTH, "reference", "starter-house-style.md"), /Tables follow `grid-tables\.md`[^\n]*standard Mendix mode/);
});

test("the builder, the plan gate and design options follow the mode", () => {
  assert.match(read(PLUGIN, "agents", "model-builder.md"), /standardMendixMode[\s\S]{0,300}Data grid 2/);
  const plan = read(PLUGIN, "skills", "solution-architect", "SKILL.md");
  assert.match(plan, /standardMendixMode/);
  assert.match(plan, /Data grid 2/);
  assert.match(read(PLUGIN, "skills", "design-options", "reference", "workflow-args.md"), /standard Mendix mode/i);
});

test("mode off: the builder and the Solution Architect say nothing new about tables (the project's own rules decide, as before)", () => {
  // the only new text is the mode-on paragraph; it never tells a mode-off project to hand-build tables
  // the list item (or numbered step) that mentions the mode
  const para = (text) => {
    const i = text.search(/standard Mendix mode/i);
    assert.ok(i >= 0);
    const starts = [...text.slice(0, i).matchAll(/\n(- |\d+\. )/g)];
    const from = starts.length ? starts.at(-1).index : 0;
    const next = text.slice(i).search(/\n(- |\d+\. |\n)/);
    return text.slice(from, next < 0 ? undefined : i + next);
  };
  for (const [name, text] of [["model-builder.md", read(PLUGIN, "agents", "model-builder.md")], ["solution-architect", read(PLUGIN, "skills", "solution-architect", "SKILL.md")]]) {
    const p = para(text);
    assert.doesNotMatch(p, /grid-tables|hand-built|false/i, `${name}: the mode paragraph speaks only of the mode on`);
    assert.doesNotMatch(text, /grid-tables\.md/, `${name}: no table recipe for a mode-off project`);
  }
});

test("the Data grid 2 styling checks don't read the mode, so they run the same in both", () => {
  const files = [
    path.join(PLUGIN, "hooks", "model-preflight.mjs"),
    path.join(PLUGIN, "hooks", "after-page-write.mjs"),
    path.join(AUTH, "scripts", "page-guard.mjs"),
    path.join(AUTH, "scripts", "lib", "page-facts.mjs"),
    path.join(AUTH, "scripts", "lib", "page-revert.mjs"),
    path.join(AUTH, "scripts", "probe-grid-styling.mjs"),
  ];
  for (const f of files) assert.doesNotMatch(fs.readFileSync(f, "utf8"), /standardMendixMode|standard Mendix mode/i, path.basename(f));
  // and nothing else in the suite's code switches on it but the settings reader, the doctor and design options
  const hits = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) { if (!["node_modules", "test", "template"].includes(e.name)) walk(p); continue; }
    if (/\.(mjs|js)$/.test(e.name) && /standardMendixMode|standard Mendix mode/i.test(fs.readFileSync(p, "utf8"))) hits.push(path.relative(PLUGIN, p).replace(/\\/g, "/"));
  } };
  walk(PLUGIN);
  assert.deepEqual(hits.sort(), ["lib/settings.mjs", "skills/studio-pro-authoring/scripts/workspace-doctor.mjs", "workflows/design-options.js"]);
});

test("the README's settings table lists the mode", () => {
  assert.match(read(PLUGIN, "README.md"), /\| `standardMendixMode` \|/);
});

test("the starter doesn't offer the mode: a new app is always on the default", { skip: !fs.existsSync(STARTER) && "no starter beside the suite" }, () => {
  const hits = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) { if (e.name !== "node_modules") walk(p); continue; }
    if (e.name !== "CHANGELOG.md" && /standardMendixMode/.test(fs.readFileSync(p, "utf8"))) hits.push(p);
  } };
  walk(STARTER);
  assert.deepEqual(hits, []);
});
