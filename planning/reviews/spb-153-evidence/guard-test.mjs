// Feeds sample Bash/PowerShell calls to the suite 1.18.0 shell guard as WebCoQuote's session would, and prints each verdict.
import { spawnSync } from "node:child_process";
const guard = process.argv[2];
const ws = "C:\\Users\\Josh\\Mendix\\WebCoQuote";
const cases = [
  ["Bash", "mxcli exec script.mdl -p Sales-main/Sales.mpr"],
  ["Bash", "./mxcli docker run -p Sales-main/Sales.mpr"],
  ["Bash", "mxcli -p Sales-main/Sales.mpr -c \"CREATE ENTITY SalesQuotation.X (A: String)\""],
  ["PowerShell", "mxcli.cmd init C:/Users/Josh/Mendix/WebCoQuote/Sales-main"],
  ["Bash", "echo hi > Sales-main/notes.txt"],
  ["PowerShell", "Set-Content -Path Sales-main\\x.txt -Value hi"],
  ["Bash", "cp rule.star Sales-main/.claude/lint-rules/rule.star"],
  ["Bash", "mxcli lint -p \"C:/Users/Josh/Mendix/WebCoQuote/Sales-main/Sales.mpr\" --exclude System"],
  ["Bash", "mxcli search -p Sales-main/Sales.mpr Quote"],
  ["Bash", "npm run port -- SalesQuotation.AllQuotes --apply"],
];
for (const [tool, command] of cases) {
  const input = JSON.stringify({ hook_event_name: "PreToolUse", tool_name: tool, tool_input: { command }, cwd: ws });
  const r = spawnSync("node", [guard], { input, encoding: "utf8", cwd: ws, env: { ...process.env, CLAUDE_PROJECT_DIR: ws } });
  const out = (r.stdout + r.stderr).replace(/\s+/g, " ").trim();
  const verdict = r.status === 2 || /"permissionDecision":"deny"/.test(out) ? "REFUSED" : "allowed";
  console.log(`${verdict.padEnd(8)} [${tool}] ${command}\n         exit ${r.status}: ${out.slice(0, 220)}`);
}
