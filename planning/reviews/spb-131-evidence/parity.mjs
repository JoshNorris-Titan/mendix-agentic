// SPB-131 evidence: the suite's guard-exec.mjs against Titan Time's own guard-exec.sh (the copy SPB-142 retires;
// WebCoQuote's is the same rules) on the same tool calls. Titan's script is only read and run on stdin; nothing in
// Titan Time changes. Run: node planning/reviews/spb-131-evidence/parity.mjs > planning/reviews/spb-131-evidence/parity.txt
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const SUITE = path.join(ROOT, "plugins", "mendix-agentic", "hooks", "guard-exec.mjs");
const TITAN = "C:/Users/Josh/Mendix/Titan Time/main/.claude/hooks/guard-exec.sh";

// a throwaway workspace shaped like Titan Time's: checkout "main" with a .mpr and a theme
const ws = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "spb131-")));
for (const d of ["main/theme/web", "main/themesource/titan_theme/web", "main/javasource", "main/.claude/lint-rules"]) fs.mkdirSync(path.join(ws, d), { recursive: true });
fs.writeFileSync(path.join(ws, "main", "Titan Timee.mpr"), "x");
fs.mkdirSync(path.join(ws, ".claude"));
const settings = { name: "Titan Time", checkout: "main", checkoutWrites: { allowedPaths: ["theme/web", "themesource/titan_theme/web", ".claude/lint-rules"] } };
fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify(settings));

const cases = [
  ["Bash", "mxcli exec script.mdl"], ["Bash", "mxcli -p main/App.mpr -c \"CREATE ENTITY Main.X (A: String)\""],
  ["Bash", "mxcli rename -p main/App.mpr Main.A Main.B"], ["Bash", "mxcli init main"], ["Bash", "mxcli widget init -p main/App.mpr"],
  ["Bash", "mxcli docker build -p main/App.mpr"], ["PowerShell", "& mxcli.exe exec x.mdl"], ["PowerShell", "mxcli -p main\\App.mpr -c 'DROP ENTITY Main.X'"],
  ["Bash", "mxcli new Thing"], ["Bash", "mxcli test tests/ -p main/App.mpr"], ["Bash", "mxcli -p main/App.mpr"],
  ["Bash", "mxcli -p main/App.mpr -c \"SET SETTINGS x\""], ["Bash", "mx convert main/App.mpr"],
  ["Bash", "mxcli -p main/App.mpr -c \"SHOW ENTITIES\""], ["Bash", "mxcli -p main/App.mpr -c \"REFRESH CATALOG FULL\""],
  ["Bash", "mxcli lint -p main/App.mpr --exclude System > lint.txt"], ["Bash", "mxcli search \"anything\" -q --format names"],
  ["Bash", "mxcli exec --help"], ["Bash", "mxcli help exec"], ["Bash", "echo \"mxcli exec is refused\""], ["Bash", "grep -n \"mxcli exec\" notes.md"],
  ["Bash", "echo x > main/javasource/A.java"], ["Bash", "cp notes.md main/"], ["PowerShell", "Set-Content main\\x.txt 'y'"], ["Bash", "rm -rf main/mprcontents"],
  ["Bash", "echo 'a{}' >> main/theme/web/main.scss"], ["PowerShell", "Add-Content main\\themesource\\titan_theme\\web\\_x.scss 'b{}'"],
  ["Bash", "cp rules/x.star main/.claude/lint-rules/"], ["Bash", "mxcli lint -p main/App.mpr > main/lint.txt"],
];

const decide = (out) => { try { const o = JSON.parse(out); return o.hookSpecificOutput ? o.hookSpecificOutput.permissionDecision : "allow"; } catch { return "allow"; } };
const lines = [`suite guard-exec.mjs vs ${TITAN}`, `workspace ${ws}, settings ${JSON.stringify(settings)}`, "", "titan  suite  tool        command"];
for (const [tool, command] of cases) {
  const event = JSON.stringify({ hook_event_name: "PreToolUse", tool_name: tool, tool_input: { command }, cwd: ws });
  const t = fs.existsSync(TITAN) ? spawnSync("sh", [TITAN], { input: event, encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: ws } }) : null;
  const titan = !t ? "n/a" : t.status === 2 ? "deny" : "allow";
  const s = spawnSync("node", [SUITE], { input: event, encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: ws } });
  lines.push(`${titan.padEnd(6)} ${decide(s.stdout).padEnd(6)} ${tool.padEnd(11)} ${command.replace(/\n/g, "\\n")}`);
}
fs.rmSync(ws, { recursive: true, force: true });
console.log(lines.join("\n"));
