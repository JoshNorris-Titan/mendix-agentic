// Asks a Studio Pro MCP server for its name, its tool list and the open app's modules (list_modules). Changes nothing.
// Usage: node mcp-ping.mjs <port>   Exit 0 and one JSON line when it answers; exit 1 otherwise.
import { connect } from "../../../lib/mcp-rpc.mjs";

const port = Number(process.argv[2]);
try {
  // a server that accepts but never answers mustn't hold the caller
  const { init, rpc } = await connect(process.argv[2], { timeoutMs: 15000, client: "mendix-agentic-mcp-ping" });
  const tools = (await rpc("tools/list", {})).tools.map((t) => t.name);
  // the MCP server answers before Studio Pro has finished opening the app, so also ask for the app's modules
  const res = await rpc("tools/call", { name: "list_modules", arguments: {} });
  const modules = res.content?.[0]?.text ?? "";
  if (/NO_PROJECT_OPEN/.test(modules)) throw new Error("NO_PROJECT_OPEN: the MCP server is up but the app isn't open yet");
  if (res.isError || /^\s*(Error|ERROR)/.test(modules)) throw new Error(`list_modules failed: ${modules.slice(0, 200)}`);
  console.log(JSON.stringify({ port, server: `${init.serverInfo?.name} ${init.serverInfo?.version}`, tools: tools.length, sample: tools.slice(0, 3), appOpen: true }));
} catch (e) {
  console.log(JSON.stringify({ port, error: String(e.cause?.code ?? e.message) }));
  process.exit(1);
}
