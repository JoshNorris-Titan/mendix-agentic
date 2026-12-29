// Minimal read-only client for the Studio Pro connection (the mendix MCP server), for scripts
// that run outside a Claude session. Same protocol as studio-pro-authoring/scripts/mcp-call.mjs.
// Only read tools are allowed through it; a write tool name is refused before anything is sent. On Studio Pro 11.17 the
// model is read through lisp_run_script, which goes through only when every command in the script reads
// (lib/lisp.mjs); readDocument, findDocuments and listMicroflows give the same answers on either kind of connection.
import { readScript, results, readObjects, documentsListed } from "../../../../lib/lisp.mjs";

const READ_TOOLS = new Set([
  "list_modules", "ped_find_document", "ped_list_folder", "ped_read_document",
  "pg_read_page", "ped_get_schema", "ped_check_errors", "read_file", "glob", "query_handlers",
  "lisp_run_script", // only a script whose commands all read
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
      if (tool === "lisp_run_script" && readScript(args.script).writes) throw new Error("refused: this script writes; the read client only reads");
      const res = await post({ jsonrpc: "2.0", id: nextId++, method: "tools/call", params: { name: tool, arguments: args } });
      if (!res || res.error) throw new Error(`${tool}: ${JSON.stringify(res && res.error)}`);
      const text = res.result.content.map((c) => c.text ?? "").join("\n");
      if (res.result.isError) throw new Error(`${tool}: ${text}`);
      return text;
    },
    // "script" when the connection edits the model through lisp_run_script (11.17), else "documents" (ped_* tools)
    async kind() {
      if (!this._kind) {
        const res = await post({ jsonrpc: "2.0", id: nextId++, method: "tools/list", params: {} });
        const names = this.names = ((res && res.result && res.result.tools) || []).map((t) => t.name);
        this._kind = names.includes("lisp_run_script") ? "script" : "documents";
      }
      return this._kind;
    },
    // one script, its answers one per command
    async script(text) {
      return results(await this.call("lisp_run_script", { script: text }));
    },
    async json(tool, args = {}) {
      const text = await this.call(tool, args);
      if (text.startsWith("ERROR")) throw new Error(`${tool}: ${text}`);
      return JSON.parse(text);
    },
  };
}

// One document as an object ({ $Type, <prop>: value, ... }), on either kind of connection. name: "Module.Doc", a module
// for a module's domain model or security, or null for a project's settings, security or navigation.
export async function readDocument(client, documentType, name, opts = {}) {
  return (await readDocumentFull(client, documentType, name, opts)).result;
}

// readDocument with the document's folder: { result, folderPath } (folderPath undefined on 11.17's script reads), and
// for a path-by-path read `calls`, the ped_read_document calls it took, `refused`, the connection's own words refusing
// `depth`, and `cut`, how many values had more below the last level read (11.15 marks those "$stub": true in the answer;
// a path read marks nothing; on 11.17, the levels its cap of 8 left out of the depth asked for). `path` (a JSON pointer, default the whole document) is where the read starts; `depth`
// counts from there.
// 11.12.x's ped_read_document refuses `depth` and reads one level below the path it is given (nested objects come back
// as {$Type} stubs, or with a few of their values); there the document is read path by path, `depth` levels down
// (SPB-056), level by level with many paths per call, within a budget: `maxMs` (120 s) is the real limit, `maxCalls`
// (2000) only a backstop (a large domain model takes hundreds of calls in well under a second each). Past either the
// read stops with a ReadBudgetError rather than run on. The refusal is remembered per connection, so it is paid once.
export async function readDocumentFull(client, documentType, name, { depth = 4, path: asked = "/", maxCalls = 2000, maxMs = 120000 } = {}) {
  const steps = pointerSteps(asked, `${documentType} ${name ?? ""}`.trim());
  const path = steps.length ? asked : "/";
  if ((await client.kind()) === "script") {
    // a script reads at most 8 levels: what the cap leaves out of the depth asked for counts in `cut`. A path's array
    // indexes count as levels here, so `cut` can over-count (a warning that wasn't needed), never under-count.
    const levels = Math.max(1, depth + steps.length);
    const [answer] = await client.script(`(read (${documentType} ${name ?? "nil"} :depth ${Math.min(8, levels)}))`);
    const r = readObjects(answer)[0];
    if (!r) throw new Error(`read ${documentType} ${name}: ${String(answer).slice(0, 200)}`);
    const value = steps.reduce((v, k) => (v == null ? undefined : v[k]), r.value);
    if (value === undefined) throw new Error(`read ${documentType} ${name ?? ""} ${path}: not in the answer`);
    return { result: value, folderPath: undefined, cut: Math.max(0, levels - 8) };
  }
  const named = name ? { documentName: name } : {};
  if (client._depthRefused) return readByPaths(client, documentType, named, depth, { path, maxCalls, maxMs });
  let res;
  try { res = await client.json("ped_read_document", { documentType, ...named, ...(steps.length ? { paths: [path] } : {}), depth }); }
  catch (e) {
    if (!/nrecognized key/.test(e.message) || !/depth/.test(e.message)) throw e;
    client._depthRefused = e.message;
    return readByPaths(client, documentType, named, depth, { path, maxCalls, maxMs });
  }
  // the connection's own words when the read failed, whole document or path (an empty answer is a failure too)
  const first = Array.isArray(res.results) ? res.results[0] : undefined;
  if (!first || first.error) throw new Error(`read ${documentType} ${name ?? ""} ${path}: ${first ? first.error : "no answer in the reply"}`);
  return { result: first.result, folderPath: res.folderPath };
}

// A read's starting path as its keys, each decoded (RFC 6901: "~1" is "/", "~0" is "~"). "" and "/" are the whole document on every connection; a path ending in "/" is
// refused rather than read as a key named "" (11.15 and 11.12.x answer it differently).
function pointerSteps(path, what) {
  if (path == null || path === "" || path === "/") return [];
  if (!String(path).startsWith("/") || String(path).endsWith("/")) throw new Error(`read ${what} ${path}: a path is a JSON pointer such as "/" or "/entities/0", with no "/" at the end`);
  return String(path).slice(1).split("/").map((k) => k.replace(/~1/g, "/").replace(/~0/g, "~"));
}
// one key as a JSON pointer token (RFC 6901): "~" is "~0", "/" is "~1"
const token = (k) => String(k).replace(/~/g, "~0").replace(/\//g, "~1");

/** A path-by-path read (11.12.x) that went past its budget of calls or time. */
export class ReadBudgetError extends Error {
  constructor(message) { super(message); this.name = "ReadBudgetError"; }
}

// Some properties of one document by JSON pointer: { [path]: value }, undefined for a path the read couldn't find; a
// reply with no answer for a path is an error. On
// 11.17 (a script connection) the document is read and the paths looked up in it. 11.15 leaves defaults out of a whole
// read (a Void microflowReturnType isn't there) but answers them read by path (SPB-056).
// The answer to path p (the k-th asked) in a multi-path read: by its path when the answers carry paths (a dropped answer
// is then missing, never another path's), by position only when none does. undefined: no answer at all.
function answerFor(results, p, k) {
  const list = Array.isArray(results) ? results : [];
  return list.some((r) => r && typeof r === "object" && "path" in r) ? list.find((r) => r && r.path === p) : list[k];
}

export async function readProperties(client, documentType, name, paths) {
  const at = (doc, p) => p.split("/").filter(Boolean).reduce((v, k) => (v == null ? undefined : v[k]), doc);
  if ((await client.kind()) === "script") {
    const doc = await readDocument(client, documentType, name, { depth: 3 });
    return Object.fromEntries(paths.map((p) => [p, at(doc, p)]));
  }
  const res = await client.json("ped_read_document", { documentType, ...(name ? { documentName: name } : {}), paths });
  return Object.fromEntries(paths.map((p, i) => {
    const r = answerFor(res.results, p, i);
    if (!r) throw new Error(`read ${documentType} ${name ?? ""} ${p}: no answer for this path in the reply`);
    return [p, r.error ? undefined : r.result];
  }));
}

const PATHS_PER_CALL = 25;
async function readByPaths(client, documentType, named, depth, { path, maxCalls, maxMs }) {
  const what = `${documentType} ${named.documentName ?? ""}`.trim();
  const started = Date.now();
  let calls = 0, cut = 0, folderPath;
  // read many paths in as few calls as the batch size allows, inside the budget; a path the read can't find is an error
  async function readMany(paths) {
    const out = [];
    for (let i = 0; i < paths.length; i += PATHS_PER_CALL) {
      if (calls >= maxCalls || Date.now() - started > maxMs) throw new ReadBudgetError(`reading ${what} path by path stopped after ${calls} call(s) and ${Math.round((Date.now() - started) / 1000)} s (budget ${maxCalls} calls, ${Math.round(maxMs / 1000)} s): too much for 11.12.x's path reads at depth ${depth}; read less (a lower depth, or the paths you need with readProperties)`);
      const chunk = paths.slice(i, i + PATHS_PER_CALL);
      calls++;
      const res = await client.json("ped_read_document", { documentType, ...named, paths: chunk });
      folderPath ??= res.folderPath;
      chunk.forEach((p, k) => {
        const r = answerFor(res.results, p, k);
        if (!r || r.error) throw Object.assign(new Error(`read ${what} ${p}: ${r ? r.error : "no answer for this path in the reply"}`), { path: p });
        out.push(r.result);
      });
    }
    return out;
  }
  const join = (p, k) => (p === "/" ? `/${token(k)}` : `${p}/${token(k)}`);
  const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
  // a value as read at path p (its own values in full, its children partial): its child objects and lists of objects
  // are read next level, `left` levels still to go
  function children(v, p, left, next) {
    for (const [k, x] of Object.entries(v)) {
      if (k.startsWith("$") || !(isObj(x) || (Array.isArray(x) && x.some(isObj)))) continue;
      if (left <= 0) cut++;
      else next.push({ path: join(p, k), left: left - 1, put: (nv) => { v[k] = nv; } });
    }
  }
  let root;
  let level = [{ path, left: depth - 1, put: (v) => { root = v; } }];
  while (level.length) {
    const values = await readMany(level.map((e) => e.path));
    const next = [];
    level.forEach((e, i) => {
      const v = values[i];
      e.put(v);
      if (isObj(v)) children(v, e.path, e.left, next);
      else if (Array.isArray(v)) v.forEach((item, j) => { if (isObj(item)) children(item, join(e.path, j), e.left, next); });
    });
    level = next;
  }
  return { result: root, folderPath, calls, cut, refused: client._depthRefused };
}

// The documents of one type in a module: [{ qualifiedName, name, folder }].
export async function findDocuments(client, moduleName, documentType) {
  if ((await client.kind()) === "script") {
    const [answer] = await client.script(`(find-document ${documentType} ${moduleName})`);
    if (/^\s*\(?['"]?error:/i.test(answer)) throw new Error(answer.split("\n")[0]);
    return documentsListed(answer).map(({ qualifiedName, name, folder }) => ({ qualifiedName, name, folder }));
  }
  const found = await client.json("ped_find_document", { moduleName, documentType });
  return (found.foundDocuments || []).map((d) => ({ qualifiedName: d.qualifiedName, name: d.qualifiedName.split(".").pop(), folder: d.folderPath || d.folder || "" }));
}

// Every microflow under a module folder, recursively: [{ name, qualifiedName, folder }].
export async function listMicroflows(client, moduleName, folderPath) {
  if ((await client.kind()) === "script") {
    const all = await findDocuments(client, moduleName, "Microflows$Microflow");
    const base = (folderPath || "").replace(/^\/+|\/+$/g, "");
    return all.filter((d) => !base || d.folder === base || d.folder.startsWith(`${base}/`));
  }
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
