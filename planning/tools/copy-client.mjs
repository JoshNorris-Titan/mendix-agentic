// A model-service client for a throwaway or proof copy, from the token open-app.ps1 writes
// (%LOCALAPPDATA%\spb-box\<app>.model-token; SPB_TOKEN_DIR=mendix-agentic for the suite's open-app.ps1, or an
// absolute folder). For proofs only: it skips the suite's approval gate (model.mjs), which
// needs a real plan approval. Same calls as model.mjs: query, list, get, create(unit, module), ops(unitId, ops), remove.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
export function copyClient(app) {
  const [port, token] = fs.readFileSync(path.resolve(process.env.LOCALAPPDATA, process.env.SPB_TOKEN_DIR ?? "spb-box", `${app}.model-token`), "utf8").trim().split(" ");
  async function req(method, p, body) {
    const r = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: { "content-type": "application/json", Authorization: `Bearer ${token}` }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(120000) });
    const t = await r.text(); if (!r.ok) throw new Error(`${method} ${p} -> ${r.status} ${t.slice(0, 600)}`);
    try { return JSON.parse(t); } catch { return t; }
  }
  const c = {
    req,
    query: (q) => req("POST", "/model/query", q),
    list: (type) => req("GET", `/model/units?documentType=${encodeURIComponent(type)}`),
    get: (id) => req("GET", `/model/unit/by-id/${id}`),
    async moduleId(name) { const m = (await c.query({ elements: { type: "Projects$Module", query: name } }))?.elements?.find((u) => u.name === name); if (!m) throw new Error(`no module ${name}`); return m.$ID; },
    async create(unit, mod) { return req("POST", "/model/units", { unitJson: unit, containerId: await c.moduleId(mod) }); },
    async ops(unitId, operations) { const contextId = crypto.randomUUID(); await req("POST", "/model/operations", { contextId, operations }); await req("PUT", `/model/unit/by-id/${unitId}`, { contextId }); },
    remove: (id) => req("DELETE", `/model/unit/by-id/${id}`),
  };
  return c;
}
