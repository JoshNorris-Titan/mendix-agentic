// SPB-283's after-sweep. sweep.mjs ran each suite script's command through hooks/guard-git.mjs; that hook is gone, so
// this checks it is gone (file and hooks.json), then runs the same commands through every PreToolUse hook that
// hooks.json still sends a Bash call to, and through the deny rules (lib/git-deny.mjs), and prints any refusal.
//   node sweep-after.mjs <plugin folder>      (cwd = that folder)
import { spawnSync } from "node:child_process";
import fs from "node:fs"; import path from "node:path"; import { pathToFileURL } from "node:url";
const root = path.resolve(process.argv[2]);
const cfg = JSON.parse(fs.readFileSync(path.join(root, "hooks", "hooks.json"), "utf8"));
console.log(`guard-git.mjs exists: ${fs.existsSync(path.join(root, "hooks", "guard-git.mjs"))}`);
console.log(`hooks.json names guard-git: ${JSON.stringify(cfg).includes("guard-git")}`);
const hooks = cfg.hooks.PreToolUse.filter((g) => new RegExp(`^(?:${g.matcher === "*" ? ".*" : g.matcher})$`).test("Bash"))
  .flatMap((g) => g.hooks.map((h) => h.command.match(/hooks\/([\w-]+\.mjs)/)[1]));
console.log(`PreToolUse hooks a Bash call reaches: ${hooks.join(", ")}`);
const { DENY_RULES } = await import(pathToFileURL(path.join(root, "lib", "git-deny.mjs")).href);
const prefixes = DENY_RULES.filter((r) => r.startsWith("Bash(")).map((r) => r.slice(5, -3));
const files = [];
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) { if (!/node_modules|\.git/.test(e.name)) walk(p); } else if (/\.(mjs|js|ps1|py|sh)$/.test(e.name)) files.push(p); } })(root);
let refused = 0;
for (const f of files) {
  const interp = f.endsWith(".ps1") ? "powershell -File" : f.endsWith(".py") ? "python" : f.endsWith(".sh") ? "bash" : "node";
  const command = `${interp} "${f}"`;
  if (prefixes.some((p) => command === p || command.startsWith(p + " "))) { refused++; console.log(path.relative(root, f), "=> deny rule"); }
  for (const h of hooks) {
    const r = spawnSync("node", [path.join(root, "hooks", h)], { input: JSON.stringify({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command }, cwd: root }), encoding: "utf8", env: { ...process.env, CLAUDE_PLUGIN_ROOT: root, CLAUDE_PROJECT_DIR: root } });
    const out = (r.stdout || "").trim();
    if (!out) continue;
    let d = "", why = out;
    try { const j = JSON.parse(out); d = j.hookSpecificOutput?.permissionDecision || j.decision || ""; why = (j.hookSpecificOutput?.permissionDecisionReason || j.reason || "").slice(0, 110); } catch {}
    if (/deny|ask|block/.test(d)) {
      refused++;
      console.log(path.relative(root, f), `=> ${h} ${d}: ${why}`, /\bgit\b/i.test(why) ? "(mentions git)" : "");
    }
  }
}
console.log(`${files.length} scripts swept; ${refused} refusal(s).`);
