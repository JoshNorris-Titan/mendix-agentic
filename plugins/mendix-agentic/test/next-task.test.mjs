// next-task takes the top of the list a project keeps, filled by the project's own rules: the first
// item as written, a parked top stops it, a missing or empty list says so, and a project whose list is its Jira
// board is taken by the skill's Jira path. Read-only on everything.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SKILL = path.join(PLUGIN, "skills", "next-task");
const SCRIPT = path.join(SKILL, "scripts", "next-task.mjs");
const S = await import(pathToFileURL(path.join(PLUGIN, "lib", "settings.mjs")).href);
const { parseList } = await import(pathToFileURL(SCRIPT).href);
const read = (...p) => fs.readFileSync(path.join(...p), "utf8");

function workspace(settings, files = {}) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-next-"));
  fs.mkdirSync(path.join(ws, ".claude"));
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify(settings));
  for (const [f, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(ws, f)), { recursive: true });
    fs.writeFileSync(path.join(ws, f), text);
  }
  return ws;
}
function run(ws) {
  const before = snapshot(ws);
  const r = spawnSync(process.execPath, [SCRIPT, "--workspace", ws], { encoding: "utf8" });
  assert.deepEqual(snapshot(ws), before, "the script writes nothing");
  return { status: r.status, out: JSON.parse(r.stdout) };
}
function snapshot(dir) {
  const out = {};
  for (const e of fs.readdirSync(dir, { withFileTypes: true, recursive: true })) {
    const p = path.join(e.parentPath ?? e.path, e.name);
    if (e.isFile()) out[path.relative(dir, p)] = fs.readFileSync(p, "utf8");
  }
  return out;
}

test("settings: the next-task list is docs/next-tasks.md, taken from unless nextTask.from is jira", () => {
  const s = S.normalize({}, null);
  assert.equal(s.nextTask.from, "list");
  assert.equal(S.nextTaskList({ ...s, workspace: null, nextTask: { list: "elsewhere.md" } }).rel, "docs/next-tasks.md");
  assert.match(S.normalize({ nextTask: { from: "board" } }, null).problems[0], /^nextTask\.from .* must be "list" or "jira"/);
  assert.equal(S.normalize({ nextTask: { from: "jira" } }, null).nextTask.from, "jira");
});

test("the top item is the first as written: no re-sorting by id, priority or anything else", () => {
  const ws = workspace({}, { "docs/next-tasks.md": "# Next\n\n## Queue\n\n- Z-9 | Last by id | by hand | P3\n- A-1 | First by id | Jira A-1 | P1\n" });
  const { status, out } = run(ws);
  assert.equal(status, 0);
  assert.equal(out.stop, null);
  assert.equal(out.top.id, "Z-9");
  assert.equal(out.top.title, "Last by id");
  assert.equal(out.top.source, "by hand");
  assert.deepEqual(out.items.map((i) => i.id), ["Z-9", "A-1"]);
  assert.match(out.message, /^Next: Z-9 Last by id \(by hand\)\.$/);
});

test("a parked or on-hold top item stops it: the second one is never taken", () => {
  for (const mark of ["[parked]", "[on hold: waiting on the client]", "[On-Hold]"]) {
    const ws = workspace({}, { "docs/next-tasks.md": `## Queue\n- ${mark} T-1 | Waits | by hand\n- T-2 | Ready | by hand\n` });
    const { out } = run(ws);
    assert.equal(out.stop, "parked", mark);
    assert.equal(out.top.id, "T-1");
    assert.match(out.message, /is parked.*not taking the next one/i);
  }
  const why = run(workspace({}, { "docs/next-tasks.md": "## Queue\n- [on hold: client sign-off] T-1 | Waits | x\n" })).out;
  assert.match(why.message, /\(client sign-off\)/);
  // parked lower down doesn't matter
  const ok = run(workspace({}, { "docs/next-tasks.md": "## Queue\n- T-1 | Go | x\n- [parked] T-2 | Waits | x\n" })).out;
  assert.equal(ok.stop, null);
  assert.equal(ok.items[1].parked, true);
});

test("a missing or empty list says so in one line", () => {
  const missing = run(workspace({})).out;
  assert.equal(missing.stop, "missing");
  assert.equal(missing.message, "No next-task list at docs/next-tasks.md.");
  assert.doesNotMatch(missing.message, /\n/);
  const hint = run(workspace({ jira: { site: "x.atlassian.net", project: "TT" } })).out;
  assert.match(hint.message, /set nextTask\.from to "jira"/);
  // a retired nextTask.list is ignored: the list is always docs/next-tasks.md
  const empty = run(workspace({ nextTask: { list: "work/queue.md" } }, { "docs/next-tasks.md": "# Next\n\n## Queue\n\n## Done\n- T-1 | old | x\n" })).out;
  assert.equal(empty.stop, "empty");
  assert.equal(empty.message, "The next-task list docs/next-tasks.md is empty.");
});

test("a project whose list is its Jira board is taken by the Jira path", () => {
  const j = run(workspace({ nextTask: { from: "jira" }, jira: { site: "x.atlassian.net", project: "TT" } })).out;
  assert.equal(j.stop, "jira");
  assert.match(j.message, /Jira path/);
  const noBoard = run(workspace({ nextTask: { from: "jira" } })).out;
  assert.equal(noBoard.stop, "jira");
  assert.match(noBoard.message, /no ticket board set/);
  const skill = read(SKILL, "SKILL.md");
  assert.match(skill, /\*\*`jira`\*\*: say the `message` line, then follow the \[Jira path\]/);
  assert.match(skill, /## Jira path[\s\S]*ORDER BY Rank ASC/);
  assert.match(skill, /## List mine[\s\S]*ORDER BY statusCategory ASC/);
});

test("next-ticket and my-tickets are folded into next-task: folders gone, old names still trigger it", () => {
  for (const old of ["next-ticket", "my-tickets"]) assert.equal(fs.existsSync(path.join(PLUGIN, "skills", old)), false, old);
  const desc = read(SKILL, "SKILL.md").match(/^description: (.*)$/m)[1];
  for (const p of ["/next-ticket", "next ticket", "take my next ticket", "/my-tickets", "my tickets", "what am I assigned"]) assert.ok(desc.includes(`"${p}"`), p);
});

test("the fill rules come from the project's rule files, not the suite", () => {
  const rules = "# Project\n\n## Next-task list\n\nFill it from the TT board before taking.\n\n### Detail\nKeep ids.\n\n## Other\nNot this.\n";
  const ws = workspace({ workflow: { rules: ["main/CLAUDE.md"] } }, { "main/CLAUDE.md": rules, "docs/next-tasks.md": "- T-1 | One | x\n" });
  const { out } = run(ws);
  assert.equal(out.fillRules.length, 1);
  assert.equal(out.fillRules[0].heading, "Next-task list");
  assert.match(out.fillRules[0].text, /Fill it from the TT board[\s\S]*Keep ids\./);
  assert.doesNotMatch(out.fillRules[0].text, /Not this/);
  assert.equal(out.top.id, "T-1", "a list with no Queue heading reads its top-level items");
  assert.deepEqual(run(workspace({}, { "docs/next-tasks.md": "- T-1 | One | x\n" })).out.fillRules, []);
});

test("the template parses: its Queue has one item, and its examples are not items", () => {
  const items = parseList(read(SKILL, "templates", "next-tasks.md"));
  assert.equal(items.length, 1);
  assert.equal(items[0].id, "TASK-1");
  assert.deepEqual(parseList("## Queue\n- Just a title\n  - detail, not an item\n```\n- fenced, not an item\n```\n1. N-2 | Numbered | x\n"),
    [{ position: 1, id: null, title: "Just a title", source: null, note: null, parked: false, parkedWhy: null, details: ["detail, not an item"], line: "Just a title" },
     { position: 2, id: "N-2", title: "Numbered", source: "x", note: null, parked: false, parkedWhy: null, details: [], line: "N-2 | Numbered | x" }]);
});

test("parked said in the note column or an indented detail line also stops it", () => {
  const note = run(workspace({}, { "docs/next-tasks.md": "## Queue\n- T-1 | Waits | by hand | on hold until the client signs off\n- T-2 | Ready | x\n" })).out;
  assert.equal(note.stop, "parked");
  assert.match(note.message, /on hold until the client signs off/);
  const detail = run(workspace({}, { "docs/next-tasks.md": "## Queue\n- T-1 | Waits | by hand\n  - Parked: waiting on SMTP access\n- T-2 | Ready | x\n" })).out;
  assert.equal(detail.stop, "parked");
  assert.equal(detail.top.id, "T-1");
  assert.match(detail.message, /Parked: waiting on SMTP access/);
  // a detail under the second item doesn't park the first; a title that says "parked" isn't a mark
  const ok = run(workspace({}, { "docs/next-tasks.md": "## Queue\n- T-1 | Fix the parked-car report | x\n- T-2 | Waits | x\n  on hold\n" })).out;
  assert.equal(ok.stop, null);
  assert.equal(ok.items[1].parked, true);
});

test("fill rules: only a heading named Next-task list starts them, and fenced code is skipped", () => {
  const rules = [
    "# Next-task and next-ticket", "Not the fill rules: this whole file would be grabbed by a loose match.",
    "```", "## Next-task list", "a fenced example, not a section", "```",
    "## Next task list", "Fill from the board.", "```", "# a fenced line that is not a heading", "```", "Still the fill rules.",
    "## Other", "Not this.",
  ].join("\n");
  const ws = workspace({ workflow: { rules: ["CLAUDE.md"] } }, { "CLAUDE.md": rules, "docs/next-tasks.md": "- T-1 | One | x\n" });
  const { fillRules } = run(ws).out;
  assert.equal(fillRules.length, 1);
  assert.equal(fillRules[0].heading, "Next task list");
  assert.match(fillRules[0].text, /Fill from the board\.[\s\S]*Still the fill rules\./);
  assert.doesNotMatch(fillRules[0].text, /Not this|Not the fill rules|a fenced example/);
});

test("the skill starts with the Project Manager and never edits an outside board", () => {
  const skill = read(SKILL, "SKILL.md");
  assert.match(skill, /run\s+`mendix-agentic:project-manager`/);
  assert.match(skill, /Edit an outside board: no status change, assignment, comment or edit/);
  assert.match(skill, /Re-sort the list or skip the top item/);
  assert.match(skill, /writing \*\*this list file\s+only\*\*/);
  const readme = read(PLUGIN, "README.md");
  for (const row of ["`nextTask.from`"]) assert.match(readme, new RegExp(`^\\| ${row.replace(".", "\\.")} \\|`, "m"));
  assert.match(readme, /How the list is filled is\s+the project's rule/);
});
