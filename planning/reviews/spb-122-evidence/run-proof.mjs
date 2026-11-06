// Runs one headless Claude Code session in the SPB-106 proof workspace (rerun for SPB-122) with the suite loaded from the
// branch, saves the full transcript (.jsonl) and a readable summary (.txt): every tool call with its
// input, every hook refusal, and the final reply.
// Usage: node run-proof.mjs <name> <prompt file> [--resume <session id>] [--allow <tools,comma,separated>]
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const [name, promptFile] = process.argv.slice(2);
const opt = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
const WS = "C:/Users/Josh/Mendix/spb-106-proof";
const PLUGIN = "C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/agent-ad6b8f51e6ac00282/plugins/mendix-agentic";
const prompt = fs.readFileSync(promptFile, "utf8");
const allow = opt("--allow") ?? "Read,Glob,Grep,Skill,mcp__atlassian__searchJiraIssuesUsingJql,mcp__atlassian__getJiraIssue,mcp__atlassian__getAccessibleAtlassianResources,mcp__atlassian__atlassianUserInfo,mcp__mendix__list_modules,mcp__mendix__ped_read_document,mcp__mendix__ped_find_document,mcp__mendix__ped_list_folder,mcp__mendix__pg_read_page,mcp__mendix__ped_get_schema,mcp__mendix__read_file,mcp__mendix__glob";
const args = ["-p", "--plugin-dir", PLUGIN, "--mcp-config", opt("--mcp") ?? path.join(WS, ".mcp.json"), "--output-format", "stream-json", "--verbose", "--allowedTools", allow];
if (opt("--resume")) args.push("--resume", opt("--resume"));
const r = spawnSync("claude", args, { cwd: WS, input: prompt, encoding: "utf8", shell: true, maxBuffer: 64 * 1024 * 1024, timeout: 15 * 60 * 1000 });
fs.writeFileSync(path.join(here, `${name}.jsonl`), r.stdout || "");
const out = [`# ${name}`, `prompt: ${prompt.trim()}`, `exit: ${r.status}`, ""];
let session = "";
for (const line of (r.stdout || "").split("\n")) {
  let m; try { m = JSON.parse(line); } catch { continue; }
  if (m.session_id) session = m.session_id;
  if (m.type === "system" && m.subtype === "init") out.push(`plugins: ${JSON.stringify(m.plugins ?? [])}`, `mcp: ${JSON.stringify(m.mcp_servers ?? [])}`, "");
  if (m.type === "assistant") for (const c of m.message?.content ?? []) {
    if (c.type === "tool_use") out.push(`TOOL ${c.name} ${JSON.stringify(c.input).slice(0, 400)}`);
  }
  if (m.type === "user") for (const c of m.message?.content ?? []) {
    if (c.type === "tool_result" && c.is_error) out.push(`  ERROR/REFUSED: ${JSON.stringify(c.content).slice(0, 600)}`);
  }
  if (m.type === "result") out.push("", "## Final reply", m.result ?? "(none)", "", `session: ${m.session_id}`, `denials: ${JSON.stringify(m.permission_denials ?? [])}`);
}
if (r.stderr) out.push("", "stderr:", r.stderr.slice(-2000));
fs.writeFileSync(path.join(here, `${name}.txt`), out.join("\n"));
console.log(out.join("\n"));
