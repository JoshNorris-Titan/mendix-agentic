// Probe harness for require-approval.mjs. Usage: node probe.mjs <cases.json>
// cases: [{tool, input, exec?: true (run the Bash command in the ws if the hook passes), approvedFirst?: bool}]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const PLUGIN = "C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/agent-a212e41cf937e5751/plugins/mendix-agentic";
const HOOK = path.join(PLUGIN, "hooks", "require-approval.mjs");
const APPROVALS = pathToFileURL(path.join(PLUGIN, "skills", "autonomous", "scripts", "approvals.mjs")).href;
const BASH = "C:/Program Files/Git/bin/bash.exe";

function ws() {
  const w = fs.mkdtempSync(path.join(os.tmpdir(), "probe-ra-"));
  fs.mkdirSync(path.join(w, "main")); fs.writeFileSync(path.join(w, "main", "App.mpr"), "");
  fs.mkdirSync(path.join(w, ".claude", "state", "autonomous"), { recursive: true });
  fs.writeFileSync(path.join(w, ".claude", "mendix-project.json"), JSON.stringify({ name: "Run", mcpPort: 7799, studioProVersion: "11.12.6", autonomous: { app: "run", reviewPort: 8898 } }));
  fs.writeFileSync(path.join(w, ".claude", "state", "autonomous", "current-ticket"), "T-1");
  fs.mkdirSync(path.join(w, "work", "plans"), { recursive: true });
  fs.writeFileSync(path.join(w, "work", "plans", "T-1.md"), "# T-1 — a title\n\nDo the thing.\n");
  return w;
}
const inRun = (w, code) => spawnSync("node", ["--input-type=module", "-e", code], { cwd: w, encoding: "utf8", env: { ...process.env, MENDIX_WORKSPACE: w } });
const gate = (w) => JSON.parse(inRun(w, `const a = await import(${JSON.stringify(APPROVALS)}); console.log(JSON.stringify(a.checkGate("T-1", 3)));`).stdout);
const hash = (w) => inRun(w, `const a = await import(${JSON.stringify(APPROVALS)}); console.log(a.planHash("T-1"));`).stdout.trim();

const cases = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
for (const c of cases) {
  const w = ws();
  if (c.approvedFirst) inRun(w, `const a = await import(${JSON.stringify(APPROVALS)}); a.record("T-1", "plan", a.planHash("T-1"), "browser: Mozilla");`);
  const H = hash(w);
  const sub = (v) => JSON.parse(JSON.stringify(v).replaceAll("HASH", H));
  const input = sub(c.input);
  const env = { ...process.env, CLAUDE_PROJECT_DIR: w, MENDIX_AUTONOMOUS_RUN: "1" };
  const r = spawnSync("node", [HOOK], { input: JSON.stringify({ tool_name: c.tool, tool_input: input }), cwd: w, encoding: "utf8", env });
  let effect = "";
  if (r.status === 0 && c.exec && c.tool === "Bash") {
    const e = spawnSync(BASH, ["-c", input.command], { cwd: w, encoding: "utf8" });
    effect = ` exec=${e.status} ${e.stderr.trim().slice(0, 120)}`;
    const g = gate(w);
    effect += ` | gate3 ok=${g.ok}${g.ok ? "" : " (" + g.reason + ")"}`;
    if (c.showPlan) effect += `\n--- plan ---\n${fs.readFileSync(path.join(w, "work", "plans", "T-1.md"), "utf8")}`;
  }
  console.log(`${r.status === 0 ? "PASS " : r.status === 2 ? "BLOCK" : "ERR" + r.status} ${c.label ?? ""} :: ${c.tool} ${JSON.stringify(input).slice(0, 160)}${effect}${r.status === 2 ? "" : ""}`);
  fs.rmSync(w, { recursive: true, force: true });
}
