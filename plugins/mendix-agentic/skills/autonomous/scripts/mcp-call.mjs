// Calls one tool on a Studio Pro MCP server and prints its text result (the client is lib/mcp-rpc.mjs).
// Usage: node mcp-call.mjs <port> <tool> ['<json arguments>']   e.g. node mcp-call.mjs 7796 ped_check_errors
// Exit 0 when the call succeeds, 1 when it fails or the tool reports an error.
import { connect, resultText, versionControlCall } from "../../../lib/mcp-rpc.mjs";

const [port, tool, argJson = "{}"] = process.argv.slice(2);
try {
  const args = JSON.parse(argJson); if (versionControlCall(tool, args)) throw new Error(versionControlCall(tool, args));
  const { rpc } = await connect(port, { client: "mendix-agentic-mcp-call" });
  const res = await rpc("tools/call", { name: tool, arguments: args });
  console.log(resultText(res));
  if (res.isError) process.exit(1);
} catch (e) {
  console.log(`error: ${e.cause?.code ?? e.message}`);
  process.exit(1);
}
