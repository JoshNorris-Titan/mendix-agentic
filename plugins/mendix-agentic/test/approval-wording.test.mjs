// SPB-307: the review page has no sign-in, so nothing may say who approved; and every command and status run.md gives a run
// passes the approval hook that binds the run.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath, pathToFileURL } from "node:url";
import { removeTemp } from "./temp-helpers.mjs";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), SCRIPTS = path.join(PLUGIN, "skills", "autonomous", "scripts");
const read = (f) => fs.readFileSync(path.join(PLUGIN, f), "utf8").replace(/\r\n/g, "\n"), made = []; after(() => made.forEach(removeTemp));
const { unprovenNote } = await import(pathToFileURL(path.join(PLUGIN, "lib", "studio-pro-versions.mjs")).href);

// approve.js in a page of its own: what it says for a status, and the button it offers
async function page(status) {
  const el = () => ({ kids: [], dataset: { ticket: "T-1", gate: "plan", hash: "h" }, append(...k) { this.kids.push(...k); }, setAttribute() {}, set innerHTML(_) { this.kids = []; } }), box = el();
  vm.runInNewContext(read("skills/autonomous/scripts/approve.js"), { document: { getElementById: () => box, createElement: el }, fetch: async () => ({ ok: true, json: async () => ({ plan: status }) }), Date, encodeURIComponent });
  await new Promise((r) => setTimeout(r, 20)); return box.kids.map((k) => k.textContent).join(" | ");
}
test("the page says when the plan was approved and that who did it isn't known, never that the reader or Josh did", async () => {
  const at = "2026-12-27T10:00:00.000Z";
  assert.match(await page({ ok: true, at }), /^Approval \| Approved at .*\. Who pressed Approve isn’t known\.$/);
  assert.match(await page({ ok: false, at }), /An earlier version was approved at .* \(who pressed Approve isn’t known\), and the plan has changed since/);
  assert.match(await page({ ok: false }), /Nothing happens until the plan is approved\. \| Approve the plan$/);
  for (const s of [{ ok: true, at }, { ok: false, at }, { ok: false }]) assert.doesNotMatch(await page(s), /\bYou\b|\bYour\b|Josh/);
});
test("the run's log, its record, the next session's prompt and the server's log name nobody", () => {
  const code = ["run.mjs", "serve.mjs"].map((f) => read(`skills/autonomous/scripts/${f}`).split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n"));
  for (const t of code) assert.doesNotMatch(t, /Josh/);
  for (const f of ["skills/autonomous/scripts/approvals.mjs", "skills/autonomous/reference/run.md"]) assert.doesNotMatch(read(f), /Josh's approval(, recorded| is pinned)|what Josh approved, so/);
  assert.match(code[0], /was approved on the review page.*who pressed Approve isn't known/); assert.match(code[0], /rec\.approvedBy = null/); assert.match(code[1], /APPROVED \$\{ticket\} \$\{gate\}, by whom isn't known/);
});
test("the plan's headings and the page made of them claim no approval by anyone", () => {
  assert.doesNotMatch(read("skills/solution-architect/templates/plan.md"), /Josh approved|approved page/); assert.doesNotMatch(read("skills/autonomous/reference/run.md"), /What Josh approved|Josh approves the summary/);
  for (const f of ["skills/solution-architect/SKILL.md", "skills/qa-tester/SKILL.md", "skills/code-reviewer/SKILL.md", "agents/model-reviewer.md", "workflows/model-review.js"]) assert.match(read(f), /Summary and\s+acceptance criteria/, f);
});
test("the note for a version with no row and --unproven say the same: refused, unless it is an onboarding's proof run", () => {
  assert.match(unprovenNote("11.99.0"), /a hands-off run is refused unless it is an onboarding's proof run \(--unproven\)/);
  assert.match(read("skills/autonomous/scripts/run.mjs"), /REFUSED: Studio Pro .*--unproven for an onboarding's proof runs/);
});

const RUN = read("skills/autonomous/reference/run.md");
const fill = (s) => s.replaceAll("<scripts>", SCRIPTS.replaceAll("\\", "/")).replaceAll("<TICKET>", "T-1").replaceAll("<manifest>", "work/autonomous/T-1-plan.json").replaceAll("<roles>", "User,Admin").replaceAll("<name>:<control>", "Orders:grid1").replace(/<[^<>]+>/g, "no route for it");
const commands = [...new Set([...RUN.matchAll(/`((?:node |powershell |[\w-]+\.(?:mjs|ps1) )[^`]*)`/g)].map((m) => m[1].replace(/\s+/g, " ")))].map((c) => fill(/^(node|powershell) /.test(c) ? c : `${c.includes(".ps1") ? "powershell -File" : "node"} <scripts>/${c}`));
const state = RUN.match(/^4\. Set \*\*Status\*\* to `([^`]+)`/m)[1];
test("every command run.md gives, and the plan with the status it gives, passes the approval hook in a run", async () => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-run-md-")); made.push(ws); fs.mkdirSync(path.join(ws, "main")); fs.writeFileSync(path.join(ws, "main", "App.mpr"), ""); fs.mkdirSync(path.join(ws, ".claude"));
  fs.writeFileSync(path.join(ws, ".claude/mendix-project.json"), JSON.stringify({ name: "R", checkout: "main", mpr: "App.mpr", mcpPort: 7799, studioProVersion: "11.12.6", autonomous: { app: "r", reviewPort: 8897 } }));
  const env = { ...process.env, CLAUDE_PROJECT_DIR: ws, MENDIX_WORKSPACE: ws, MENDIX_AUTONOMOUS_RUN: "T-1" };
  const hook = (tool_name, tool_input) => new Promise((ok) => { const p = spawn(process.execPath, [path.join(PLUGIN, "hooks", "require-approval.mjs")], { cwd: ws, env, windowsHide: true }); let stderr = ""; p.stderr.on("data", (d) => (stderr += d)); p.on("close", (status) => ok({ status, stderr })); p.stdin.end(JSON.stringify({ tool_name, tool_input, cwd: ws })); });
  assert.ok(commands.length >= 14, commands.join("\n"));
  for (const tool of ["Bash", "PowerShell"]) await Promise.all(commands.map(async (c) => { const r = await hook(tool, { command: c }); assert.equal(r.status, 0, `${tool}: ${c}\n${r.stderr}`); }));
  const plan = (s) => read("skills/solution-architect/templates/plan.md").replace(/^\*\*Status:\*\* [^·]*/m, `**Status:** ${s} `), write = (s) => hook("Write", { file_path: path.join(ws, "work", "plans", "T-1.md"), content: plan(s) });
  const r = await write(state); assert.equal(r.status, 0, r.stderr); assert.equal((await write(`${state} on the review page`)).status, 2, "the wording it had, which the hook still refuses");
  assert.equal((await hook("Bash", { command: fill('node <scripts>/park.mjs --step "x" --why "read work/plans/T-1.md"') })).status, 2, "why run.md says never to name the plan's path there");
});
