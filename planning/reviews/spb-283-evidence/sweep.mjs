import { spawnSync } from "node:child_process";
import fs from "node:fs"; import path from "node:path";
const root = process.argv[2]; const HOOK = path.join(root, "hooks", "guard-git.mjs");
const files = [];
(function walk(d){ for (const e of fs.readdirSync(d,{withFileTypes:true})) { const p=path.join(d,e.name); if (e.isDirectory()) { if (!/node_modules|\.git/.test(e.name)) walk(p);} else if (/\.(mjs|js|ps1|py|sh)$/.test(e.name)) files.push(p);} })(root);
for (const f of files) {
  const interp = f.endsWith(".ps1") ? "powershell -File" : f.endsWith(".py") ? "python" : f.endsWith(".sh") ? "bash" : "node";
  const command = `${interp} "${f}"`;
  const r = spawnSync("node", [HOOK], { input: JSON.stringify({ hook_event_name:"PreToolUse", tool_name:"Bash", tool_input:{command}, cwd: root }), encoding:"utf8" });
  const out = (r.stdout||"").trim();
  if (out) { let reason=out; try { const j=JSON.parse(out); reason=(j.hookSpecificOutput?.permissionDecision||"")+": "+(j.hookSpecificOutput?.permissionDecisionReason||"").slice(0,110);} catch{} console.log(path.relative(root,f), "=>", reason); }
}
