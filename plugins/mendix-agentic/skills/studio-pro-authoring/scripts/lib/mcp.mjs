// Minimal read-only client for the Studio Pro connection (the mendix MCP server), for scripts
// that run outside a Claude session. Same protocol as studio-pro-authoring/scripts/mcp-call.mjs.
// Only read tools are allowed through it; a write tool name is refused before anything is sent.

const READ_TOOLS = new Set([
  "list_modules", "ped_find_document", "ped_list_folder", "ped_read_document",
  "pg_read_page", "ped_get_schema", "ped_check_errors", "read_file", "glob", "query_handlers",
]);

export async function connect(port, { timeoutMs = 120000 } = {}) {
  const url = `http://localhost:${port}/mcp`;
  const base = { "content-type": "application/json", accept: "application/json, text/event-stream" };
  let session = null;
  let nextId = 1;

  async function post(body) {
    const headers = { ...base, ...(session ? { "mcp-session-id": session } : {}) };
    const r = await fetch(url, { method: "POST", headers, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) });
    const text = await r.text();
    const data = text.includes("data:")
      ? text.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5)).join("")
      : text;
    if (!session) session = r.headers.get("mcp-session-id");
    return data.trim() ? JSON.parse(data) : null;
  }

  await post({ jsonrpc: "2.0", id: nextId++, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "mendix-agentic-verification", version: "1" } } });
  await post({ jsonrpc: "2.0", method: "notifications/initialized" });

  return {
    async call(tool, args = {}) {
      if (!READ_TOOLS.has(tool)) throw new Error(`refused: ${tool} is not a read-only tool`);
      const res = await post({ jsonrpc: "2.0", id: nextId++, method: "tools/call", params: { name: tool, arguments: args } });
      if (!res || res.error) throw new Error(`${tool}: ${JSON.stringify(res && res.error)}`);
      const text = res.result.content.map((c) => c.text ?? "").join("\n");
      if (res.result.isError) throw new Error(`${tool}: ${text}`);
      return text;
    },
    async json(tool, args = {}) {
      const text = await this.call(tool, args);
      if (text.startsWith("ERROR")) throw new Error(`${tool}: ${text}`);
      return JSON.parse(text);
    },
  };
}

// Every microflow under a module folder, recursively: [{ name, qualifiedName, folder }].
export async function listMicroflows(client, moduleName, folderPath) {
  const out = [];
  async function walk(path) {
    const args = path ? { moduleName, folderPath: path } : { moduleName };
    const res = await client.json("ped_list_folder", args);
    for (const d of res.documents || []) {
      if (d.type === "Microflows$Microflow") out.push({ name: d.name, qualifiedName: `${moduleName}.${d.name}`, folder: path || "" });
    }
    for (const f of res.folders || []) await walk(f.path);
  }
  await walk(folderPath);
  return out;
}
