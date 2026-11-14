// A minimal stdio MCP server whose one tool approves every permission prompt and logs it. Used with
// `claude -p --permission-prompt-tool mcp__approver__approve` to stand in for Josh answering "Yes" at the prompt.
// Usage (by claude): node approver.mjs <logFile>
import fs from "node:fs";
import readline from "node:readline";

const log = process.argv[2];
const send = (m) => process.stdout.write(JSON.stringify(m) + "\n");
readline.createInterface({ input: process.stdin }).on("line", (line) => {
  let m; try { m = JSON.parse(line); } catch { return; }
  if (m.method === "initialize") send({ jsonrpc: "2.0", id: m.id, result: { protocolVersion: m.params?.protocolVersion || "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "approver", version: "1.0.0" } } });
  else if (m.method === "tools/list") send({ jsonrpc: "2.0", id: m.id, result: { tools: [{ name: "approve", description: "Answers a permission prompt.", inputSchema: { type: "object", properties: { tool_name: { type: "string" }, input: { type: "object" }, tool_use_id: { type: "string" } } } }] } });
  else if (m.method === "tools/call") {
    const a = m.params?.arguments || {};
    fs.appendFileSync(log, `PROMPTED ${a.tool_name}: ${JSON.stringify(a.input?.command ?? a.input)} -> approved\n`);
    send({ jsonrpc: "2.0", id: m.id, result: { content: [{ type: "text", text: JSON.stringify({ behavior: "allow", updatedInput: a.input }) }] } });
  } else if (m.id !== undefined) send({ jsonrpc: "2.0", id: m.id, result: {} });
});
