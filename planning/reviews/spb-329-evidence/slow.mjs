// after-tool after three clean checks whose re-ask takes 9.5 s each; the list is held (its lock, or the file) from 20 s in
import http from "node:http"; import fs from "node:fs";
import { L, ws, hook, MF, holdFile } from "../review-329/common.mjs";
for (const mode of ["lock", "file"]) {
  const s = http.createServer((q, r) => { let b = ""; q.on("data", (c) => (b += c)); q.on("end", () => { const m = JSON.parse(b), send = (x) => { r.writeHead(200, { "content-type": "application/json" }); r.end(m.id === undefined ? "" : JSON.stringify({ jsonrpc: "2.0", id: m.id, result: x })); };
    if (m.method !== "tools/call") return send({}); setTimeout(() => { L.recordWrites(w.d, {}, [{ name: "Main.Z", type: MF }]); send({ content: [{ type: "text", text: '("No problems found")' }] }); }, 9500); }); });
  await new Promise((r) => s.listen(0, r)); const w = ws("11.17.0", s.address().port); fs.writeFileSync(w.d + "/.mcp.json", JSON.stringify({ mcpServers: { mendix: { url: `http://localhost:${s.address().port}/mcp` } } })); w.steady();
  L.recordWrites(w.d, {}, Array.from({ length: 60 }, (_, i) => ({ name: "Main.D" + i, type: MF })));
  let free; const t = setTimeout(async () => { if (mode === "lock") fs.writeFileSync(w.f + ".lock", process.pid + " 1 x"); else free = await holdFile(w.f); }, mode === "lock" ? 20000 : 19000);
  const r = await hook("after-tool.mjs", { hook_event_name: "PostToolUse", tool_name: "mcp__mendix__lisp_run_script", tool_use_id: "c", tool_input: { script: "(check-errors) (check-errors) (check-errors)" }, tool_response: [{ type: "text", text: '("No problems found" "No problems found" "No problems found")' }] }, w);
  console.log(mode, "held:", r.ms, "ms, limit 30000;", r.out.slice(0, 260), r.err.slice(0, 200)); clearTimeout(t); await free?.(); s.close(); s.closeAllConnections(); w.done();
}
