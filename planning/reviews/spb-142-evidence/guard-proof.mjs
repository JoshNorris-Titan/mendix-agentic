// Feeds the suite's guard-exec.mjs PreToolUse events for the Titan Time workspace and prints each decision.
import { spawnSync } from "node:child_process";
const [hook, ws] = process.argv.slice(2);
const cases = [
  ["Bash", "mxcli exec x.mdl"],
  ["PowerShell", "mxcli exec x.mdl"],
  ["Bash", 'mxcli -p "main/Titan Timee.mpr" -c "CREATE ENTITY Main.X (Name: String)"'],
  ["Bash", 'mxcli -p "main/Titan Timee.mpr" -c "SHOW ENTITIES IN Main"'],
  ["Bash", "echo hi > main/javasource/x.java"],
  ["Bash", "echo hi > main/theme/web/x.scss"],
  ["Bash", "echo hi > main/docs/x.md"],
  ["Bash", "echo hi > main/.claude/lint-rules/x.star"],
  ["PowerShell", "Set-Content main/Main/x.txt hi"],
  ["Bash", "git status"],
];
console.log(`# guard-exec.mjs: ${hook}\n# workspace: ${ws}\n# run ${new Date().toISOString()}`);
for (const [tool, command] of cases) {
  const ev = { hook_event_name: "PreToolUse", tool_name: tool, tool_input: { command }, cwd: ws, session_id: "proof" };
  const r = spawnSync(process.execPath, [hook], { input: JSON.stringify(ev), encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: ws } });
  let d = "allow (no output)";
  try { const o = JSON.parse(r.stdout); d = `${o.hookSpecificOutput.permissionDecision}: ${o.hookSpecificOutput.permissionDecisionReason}`; } catch { if (r.stdout.trim()) d = r.stdout.trim(); }
  console.log(`\n--- ${tool}: ${command}\nexit ${r.status}${r.stderr.trim() ? ` stderr: ${r.stderr.trim()}` : ""}\n${d}`);
}
