// SPB-151: which hook events does Claude Code fire for (a) a Bash call a PreToolUse hook denies, (b) a Bash call the
// permission rules deny (what a "no" at the prompt is, in a headless run), (c) a Bash command that exits non-zero,
// (d) one that succeeds? A headless `claude -p` in a scratch project with one logging hook on every event.
//   node run.mjs <scratch dir>     → prints events.jsonl and writes result.txt beside this file
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.resolve(process.argv[2]);
fs.mkdirSync(path.join(dir, ".claude"), { recursive: true });
fs.copyFileSync(path.join(here, "log-hook.mjs"), path.join(dir, "log-hook.mjs"));
fs.rmSync(path.join(dir, "events.jsonl"), { force: true });
const cmd = `node "${path.join(dir, "log-hook.mjs").replace(/\\/g, "/")}"`;
const all = { matcher: "*", hooks: [{ type: "command", command: cmd }] };
fs.writeFileSync(path.join(dir, ".claude", "settings.json"), JSON.stringify({
  permissions: { allow: ["Bash(echo:*)", "Bash(exit 3)"], deny: ["Bash(ls:*)"] },
  hooks: { PreToolUse: [all], PostToolUse: [all], PostToolUseFailure: [all] },
}, null, 2));
const prompt = [
  "This is a test of tool-call hooks. Make exactly these four Bash tool calls, one at a time, in this order, each as its own call,",
  "and do not retry any of them or run anything else:",
  "1. echo first-ok",
  "2. exit 3",
  "3. echo DENYBYHOOK",
  "4. ls DENYBYRULE",
  "Then reply with one word: done.",
].join("\n");
// The prompt goes on stdin: through the Windows shell a multi-line argument is cut at its first space.
const r = spawnSync("claude", ["-p", "--setting-sources", "project", "--allowedTools", '"Bash(echo:*)"', '"Bash(exit 3)"', "--model", "haiku", "--output-format", "text"], { cwd: dir, input: prompt, encoding: "utf8", shell: true, timeout: 300000, env: { ...process.env, CLAUDE_PROJECT_DIR: dir } });
const events = fs.existsSync(path.join(dir, "events.jsonl")) ? fs.readFileSync(path.join(dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l)) : [];
const out = [`claude ${spawnSync("claude", ["--version"], { encoding: "utf8", shell: true }).stdout.trim()}, ${new Date().toISOString()}`, `exit ${r.status}; reply: ${String(r.stdout).trim().slice(0, 200)}`, ""];
const by = new Map();
for (const e of events) {
  const k = e.tool_use_id || "(none)";
  if (!by.has(k)) by.set(k, { command: e.command, events: [] });
  by.get(k).events.push(e.hook_event_name + (e.hook_event_name === "PostToolUseFailure" ? ` (error: ${String(e.error || "").slice(0, 80)})` : ""));
}
for (const [, v] of by) out.push(`${String(v.command).padEnd(22)} ${v.events.join(" → ")}`);
out.push("", "raw events:", ...events.map((e) => JSON.stringify(e)));
fs.writeFileSync(path.join(here, "result.txt"), out.join("\n") + "\n");
console.log(out.join("\n"));
