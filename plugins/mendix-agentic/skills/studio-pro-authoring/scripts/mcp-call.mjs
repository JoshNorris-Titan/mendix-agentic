// Call the Studio Pro connection directly, outside a Claude session.
// Used by the connection re-test (see ../reference/tested-limits.md) and for diagnosis.
//
//   node mcp-call.mjs <port> tools                      list tools with their input schemas
//   node mcp-call.mjs <port> <tool> '<json arguments>'  call one tool, print its text result
//   node mcp-call.mjs <port> <tool> @<file.json>       the same, arguments read from a file
//                                                      (a whole page is too long for a command line)
//
// It speaks plain MCP over HTTP (the suite's one client, lib/mcp-rpc.mjs): initialize, then one request. It does
// nothing a Claude session could not do, and none of the starter's hooks run for calls made through it.
import fs from "node:fs";
import { connect, resultText, versionControlCall } from "../../../lib/mcp-rpc.mjs";

const [port, tool, argArg] = process.argv.slice(2);
const argJson = argArg && argArg.startsWith("@") ? fs.readFileSync(argArg.slice(1), "utf8") : argArg;
if (!port || !tool) {
  console.error("usage: node mcp-call.mjs <port> tools | <tool> '<json arguments>'");
  process.exit(2);
}

const args = argJson ? JSON.parse(argJson) : {}, no = versionControlCall(tool, args);
if (no) { console.error(no); process.exit(2); }

const { rpc } = await connect(port, { client: "mendix-agentic" });

if (tool === "tools") {
  for (const t of (await rpc("tools/list")).tools) {
    console.log(`## ${t.name}\n${(t.description || "").trim()}\ninput: ${JSON.stringify(t.inputSchema)}\n`);
  }
} else {
  const started = Date.now();
  let res, text;
  try {
    res = await rpc("tools/call", { name: tool, arguments: args });
    text = resultText(res);
  } catch (e) { text = e.message; }
  console.log(`${!res ? "ERROR" : res.isError ? "TOOL ERROR" : "OK"} (${Date.now() - started} ms)\n${text}`);
}
