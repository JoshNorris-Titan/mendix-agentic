// The one plain-MCP-over-HTTP client for scripts that call a Studio Pro MCP server outside a Claude session:
// autonomous/scripts/mcp-call.mjs and mcp-ping.mjs, and studio-pro-authoring/scripts/mcp-call.mjs.
// connect(port, { timeoutMs, client }) sends initialize and notifications/initialized and returns
// { init, rpc(method, params) }; rpc returns the JSON-RPC result and throws on an HTTP error or a JSON-RPC error.
// Each request has its own timeout, so a server that accepts but never answers can't hold the caller.
export async function connect(port, { timeoutMs = 120000, client = "mendix-agentic" } = {}) {
  const url = `http://localhost:${port}/mcp`;
  let session, id = 1;
  async function rpc(method, params, notify = false) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...(session && { "Mcp-Session-Id": session }) },
      signal: AbortSignal.timeout(timeoutMs),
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
  const init = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: client, version: "1.0.0" } });
  await rpc("notifications/initialized", undefined, true);
  return { init, rpc: (method, params) => rpc(method, params) };
}

// A tool result's text: every content item's text (or the item as JSON), one per line.
export const resultText = (res) => (res?.content ?? []).map((c) => c.text ?? JSON.stringify(c)).join("\n");

// The raw callers (mcp-call.mjs) know a port, not an app, and check nothing: a commit or push over them could be another app's, or go
// over errors. → why not, or "" (SPB-300)
export const versionControlCall = (tool, args) => (/^execute_handler$/i.test(String(tool)) && /^\s*vc_/i.test(String(args?.name ?? ""))
  ? "REFUSED: a commit or push goes through vc.mjs (version-control) or commit.mjs (a hands-off run), which check whose Studio Pro answers and the app's errors first. Nothing was sent" : "");
