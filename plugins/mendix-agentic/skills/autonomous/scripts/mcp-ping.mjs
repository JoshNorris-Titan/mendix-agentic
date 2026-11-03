// Asks a Studio Pro MCP server for its name, its tool list and the open app's modules (list_modules). Changes nothing.
// Usage: node mcp-ping.mjs <port>   Exit 0 and one JSON line when it answers; exit 1 otherwise.
const url = `http://localhost:${process.argv[2]}/mcp`;
let session, id = 1;
async function rpc(method, params, notify = false) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...(session && { "Mcp-Session-Id": session }) },
    signal: AbortSignal.timeout(15000), // a server that accepts but never answers mustn't hold the caller
    body: JSON.stringify({ jsonrpc: "2.0", method, ...(params && { params }), ...(!notify && { id: id++ }) }),
  });
  session = res.headers.get("mcp-session-id") ?? session;
  if (notify) return null;
  const text = await res.text();
  if (!res.ok) throw new Error(`${method}: HTTP ${res.status} ${text.slice(0, 200)}`);
  const json = (res.headers.get("content-type") ?? "").includes("text/event-stream")
    ? JSON.parse(text.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5)).pop())
    : JSON.parse(text);
  if (json.error) throw new Error(`${method}: ${JSON.stringify(json.error)}`);
  return json.result;
}
try {
  const init = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "mendix-agentic-mcp-ping", version: "1.0.0" } });
  await rpc("notifications/initialized", undefined, true);
  const tools = (await rpc("tools/list", {})).tools.map((t) => t.name);
  // the MCP server answers before Studio Pro has finished opening the app, so also ask for the app's modules (SPB-017)
  const res = await rpc("tools/call", { name: "list_modules", arguments: {} });
  const modules = res.content?.[0]?.text ?? "";
  if (/NO_PROJECT_OPEN/.test(modules)) throw new Error("NO_PROJECT_OPEN: the MCP server is up but the app isn't open yet");
  if (res.isError || /^\s*(Error|ERROR)/.test(modules)) throw new Error(`list_modules failed: ${modules.slice(0, 200)}`);
  console.log(JSON.stringify({ port: Number(process.argv[2]), server: `${init.serverInfo?.name} ${init.serverInfo?.version}`, tools: tools.length, sample: tools.slice(0, 3), appOpen: true }));
} catch (e) {
  console.log(JSON.stringify({ port: Number(process.argv[2]), error: String(e.cause?.code ?? e.message) }));
  process.exit(1);
}
