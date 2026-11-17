// The box's route into the app model with no add-on: Studio Pro's internal model service, which
// open-app.ps1 starts on 127.0.0.1 with a fresh token for an app that has a modelPort in its autonomous settings.
// The same endpoints Studio Pro's own ModelAccessApi uses: /model/units, /model/unit/by-id/, /model/query,
// /model/operations. Every write first checks that Gate 3 may start (gate.mjs), because the approval hook only
// sees MCP tools and a few commands, not this. Writes go only to the workspace's own app (config.mjs).
// Each command reads its write back and refuses on a mismatch (expect()).
// Raw writes skip what Studio Pro's editors add, and Studio Pro's Errors pane can miss problems, so check with
// `mx check` after writing. A unit open in an editor tab is written but not saved.
// Library: import { model } from "./model.mjs"; const m = model(); await m.list("Pages$Layout") ...
// CLI:     node model.mjs [--app <app>] list <type> | get <unit id> | by-name <type> <Module.Name>
//                              | create <unit.json> <Module> | ops <unit id> <ops.json> | delete <unit id>
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cfg, checkGate, currentTicket } from "./approvals.mjs";

export function model(app = cfg.app) {
  const tokenFile = path.join(process.env.LOCALAPPDATA ?? "", "mendix-agentic", `${app}.model-token`);
  if (!fs.existsSync(tokenFile)) throw new Error(`no model service token for ${app}; open it with open-app.ps1 (the workspace's autonomous settings need a modelPort)`);
  const [port, token] = fs.readFileSync(tokenFile, "utf8").trim().split(" ");
  async function req(method, p, body) {
    let r, text;
    try {
      // a time limit (the reply's body included): a request Studio Pro never answers (seen once on a module DELETE, SPB-028) must not hang a session
      r = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: { "content-type": "application/json", Authorization: `Bearer ${token}` }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(120000) });
      text = await r.text();
    } catch (e) {
      if (e.name === "TimeoutError") throw new Error(`the model service on 127.0.0.1:${port} didn't answer ${method} ${p} within 2 minutes; Studio Pro may be stuck. Check what the call changed, then restart Studio Pro through the suite`);
      throw new Error(`the model service on 127.0.0.1:${port} didn't answer (${e.cause?.code ?? e.message}); is ${app} open?`);
    }
    if (!r.ok) throw new Error(`${method} ${p} -> ${r.status} ${text.slice(0, 400)}`);
    try { return JSON.parse(text); } catch { return text; }
  }
  function gate() {
    // the approval is for the current ticket on the workspace's app (config.mjs): not a licence to write another app
    if (app !== cfg.app) throw new Error(`REFUSED: the current ticket is on ${cfg.app}; model writes to ${app} aren't covered by its approval`);
    const r = checkGate(currentTicket(), 3);
    if (!r.ok) throw new Error(`REFUSED: ${r.reason}. Model writes wait for Josh's approval on the review page.`);
  }
  const m = {
    list: (type) => req("GET", `/model/units?documentType=${encodeURIComponent(type)}`),
    get: (id) => req("GET", `/model/unit/by-id/${id}`),
    query: (q) => req("POST", "/model/query", q),
    async byName(type, qname) {
      const [mod, name] = qname.split(".");
      const hit = (await m.list(type)).find((u) => u.$ModuleName === mod && u.name === name);
      if (!hit) throw new Error(`no ${type} named ${qname}`);
      return m.get(hit.$ID);
    },
    // every module role in the app, as Module.Role (System's included), to refuse a typo before it's written
    async moduleRoles() {
      const names = new Set();
      for (const s of await m.list("Security$ModuleSecurity")) for (const r of (await m.get(s.$ID)).moduleRoles) names.add(`${s.$ModuleName}.${r.name}`);
      return names;
    },
    async requireRoles(list) {
      const known = await m.moduleRoles();
      const bad = list.filter((r) => !known.has(r));
      if (bad.length) throw new Error(`no module role ${bad.join(", ")}`);
    },
    async moduleId(name) {
      // the unit list can miss a module created moments ago (seen on 11.12.6 and 11.12.2, SPB-027); ask by name then
      const mod = (await m.list("Projects$Module")).find((u) => u.name === name)
        ?? (await m.query({ elements: { type: "Projects$Module", query: name } }))?.elements?.find((u) => u.name === name);
      if (!mod) throw new Error(`no module ${name}`);
      return mod.$ID;
    },
    async create(unitJson, moduleName) {
      gate();
      return req("POST", "/model/units", { unitJson: freshIds(unitJson), containerId: await m.moduleId(moduleName) });
    },
    async ops(unitId, operations) {
      gate();
      const contextId = crypto.randomUUID();
      await req("POST", "/model/operations", { contextId, operations });
      await req("PUT", `/model/unit/by-id/${unitId}`, { contextId });
      return m.get(unitId);
    },
    async remove(unitId) { gate(); return req("DELETE", `/model/unit/by-id/${unitId}`); },
  };
  return m;
}

// Every command reads its write back and calls this: a write is only reported done when the model says what was
// written. Studio Pro can accept an operation and change something else, or nothing (seen in earlier reviews).
export function expect(what, got, want) {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`READ-BACK MISMATCH: ${what} is ${JSON.stringify(got)}, not ${JSON.stringify(want)}`);
}

// A unit or element read from the model, made ready to create again: every $ID new (references by $ID inside the
// copy are rewritten to match) and the read-only fields Studio Pro adds on reading taken out.
export function freshIds(json) {
  const map = new Map();
  const collect = (v) => { if (Array.isArray(v)) v.forEach(collect); else if (v && typeof v === "object") { if (v.$ID) map.set(v.$ID, crypto.randomUUID()); Object.values(v).forEach(collect); } };
  collect(json);
  const rewrite = (v) => {
    if (Array.isArray(v)) return v.map(rewrite);
    if (v && typeof v === "object") {
      const o = {};
      for (const [k, x] of Object.entries(v)) if (!["$UnitID", "$BaseTypes", "$ModuleName", "$QualifiedName", "$ContainerID"].includes(k)) o[k] = rewrite(x);
      return o;
    }
    return typeof v === "string" && map.has(v) ? map.get(v) : v;
  };
  return rewrite(json);
}

const cli = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (cli) {
  const args = process.argv.slice(2);
  let app = (await import("./approvals.mjs")).cfg.app; // the configured app (the workspace's, config.mjs)
  const ai = args.indexOf("--app");
  if (ai >= 0) { app = args[ai + 1]; args.splice(ai, 2); }
  const [cmd, a, b] = args;
  const m = model(app);
  const read = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
  const out = await ({ list: () => m.list(a), get: () => m.get(a), "by-name": () => m.byName(a, b),
    create: () => m.create(read(a), b), ops: () => m.ops(a, read(b)), delete: () => m.remove(a) }[cmd] ?? (() => { throw new Error("Usage: see the header of model.mjs"); }))()
    .catch((e) => { console.error(e.message); process.exit(1); });
  console.log(JSON.stringify(out, null, 2));
}
