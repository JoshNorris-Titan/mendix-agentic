// SPB-150 proof: one headless Claude Code session in wq-proof (standardMendixMode on, WebCoQuote's real CLAUDE.md)
// with the released suite 1.18.0 loaded from the plugin cache. Saves the transcript (.jsonl) and a readable summary
// (.txt): every tool call, every refusal, and the final reply. Based on spb-149-evidence/run-proof.mjs.
// Usage: node run-proof.mjs <prompt file> <name>
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const [promptFile, name = "build-on"] = process.argv.slice(2);
const WS = "C:/Users/Josh/Mendix/wq-proof";
const PLUGIN = path.join(os.homedir(), ".claude", "plugins", "cache", "mendix-agentic", "mendix-agentic", "1.18.0").replace(/\\/g, "/");
const prompt = fs.readFileSync(promptFile, "utf8");
const allow = ["Read", "Write", "Edit", "Glob", "Grep", "Skill", "Agent", "Task", "ToolSearch", "ReadMcpResourceTool", "ListMcpResourcesTool",
  "Bash(node:*)", "PowerShell(node:*)", "mcp__mendix"].join(",");
const args = ["-p", "--plugin-dir", `"${PLUGIN}"`, "--mcp-config", `"${path.join(WS, ".mcp.json")}"`, "--output-format", "stream-json", "--verbose", "--allowedTools", `"${allow}"`];
const r = spawnSync("claude", args, { cwd: WS, input: prompt, encoding: "utf8", shell: true, maxBuffer: 256 * 1024 * 1024, timeout: 60 * 60 * 1000 });
fs.writeFileSync(path.join(here, `${name}.jsonl`), r.stdout || "");
const out = [`# ${name}`, `workspace: ${WS}`, `plugin: ${PLUGIN}`, `prompt: ${prompt.trim()}`, `exit: ${r.status}`, ""];
for (const line of (r.stdout || "").split("\n")) {
  let m; try { m = JSON.parse(line); } catch { continue; }
  if (m.type === "system" && m.subtype === "init") out.push(`plugins: ${JSON.stringify((m.plugins ?? []).filter((p) => /mendix/.test(p.name)))}`, "");
  if (m.type === "assistant") for (const c of m.message?.content ?? []) if (c.type === "tool_use") out.push(`${m.parent_tool_use_id ? "  (sub) " : ""}TOOL ${c.name} ${JSON.stringify(c.input).slice(0, 400)}`);
  if (m.type === "user") for (const c of m.message?.content ?? []) if (c.type === "tool_result" && c.is_error) out.push(`  ERROR/REFUSED: ${JSON.stringify(c.content).slice(0, 600)}`);
  if (m.type === "result") out.push("", "## Final reply", m.result ?? "(none)", "", `session: ${m.session_id}`, `denials: ${JSON.stringify(m.permission_denials ?? []).slice(0, 3000)}`);
}
if (r.stderr) out.push("", "stderr:", r.stderr.slice(-2000));
fs.writeFileSync(path.join(here, `${name}.txt`), out.join("\n"));
console.log(out.slice(-40).join("\n"));
