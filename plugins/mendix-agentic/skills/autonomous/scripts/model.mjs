// The box's route into the app model with no add-on: Studio Pro's internal model service, which the suite's launches
// (open-app.ps1, and Josh's own open-studio-pro.ps1) start on 127.0.0.1 with a fresh token for an app that has an
// app and a modelPort in its autonomous settings.
// The token is read from %LOCALAPPDATA%\mendix-agentic\<app>.model-token only (tokenFileFor); there is no fallback to
// the plan's old %LOCALAPPDATA%\spb-box folder, whose token could belong to an earlier launch (SPB-044).
// The same endpoints Studio Pro's own ModelAccessApi uses: /model/units, /model/unit/by-id/, /model/query,
// /model/operations. Every write first checks that the build is approved (approvals.mjs writeGate: the review-page approval in
// a hands-off run; in a session Josh drives, that or his approval of the work with the plan written), because the approval hook only
// sees MCP tools and a few commands, not this. Writes go only to the workspace's own app (config.mjs).
// Each command reads its write back and refuses on a mismatch (expect()).
// Raw writes skip what Studio Pro's editors add, and Studio Pro's Errors pane can miss problems, so check with
// `mx check` after writing. A unit open in an editor tab is on disk too, but
// Studio Pro goes on taking it for unsaved and asks at the next commit, run or close: save-app.ps1 -ForCommit settles that (SPB-301). ops() notes what it changed, so
// that a commit over the connection has it settled first (lib/model-writes.mjs, SPB-328).
// Library: import { model } from "./model.mjs"; const m = model(); await m.list("Pages$Layout") ...
// CLI:     node model.mjs [--app <app>] list <type> | get <unit id> | by-name <type> <Module.Name>
//                              | create <unit.json> <Module> | ops <unit id> <ops.json> | delete <unit id>
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cfg, writeGate } from "./approvals.mjs";
import { readModelToken, tokenFileFor } from "../../../lib/model-token.mjs";
import { noteModelWrite } from "../../../lib/model-writes.mjs";

// Where every launcher writes an app's model-service token: one file per app, named by the workspace's autonomous.app
// (lib/model-token.mjs, which scripts outside a workspace import instead of this file; SPB-090).
export { tokenFileFor };

export function model(app = cfg.app) {
  if (app === undefined || app === null || app === "") throw new Error("no app for the model service: the workspace's autonomous settings need an app (autonomous.app in .claude/mendix-project.json) and a modelPort");
  // the one reader (lib/model-token.mjs): a missing file, a bad name or a port that isn't 1-65535 each says so plainly
  const { port, token } = readModelToken(app);
  async function req(method, p, body) {
    let r, text;
    try {
      // a time limit (the reply's body included): a request Studio Pro never answers (seen once on a module DELETE, SPB-028) must not hang a session
      r = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: { "content-type": "application/json", Authorization: `Bearer ${token}` }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(120000) });
      text = await r.text();
    } catch (e) {
      if (e.name === "TimeoutError") throw new Error(`the model service on 127.0.0.1:${port} didn't answer ${method} ${p} within 2 minutes; Studio Pro may be stuck. Check what the call changed, then restart Studio Pro through the suite`);
      throw new Error(`the model service on 127.0.0.1:${port} didn't answer (${e.cause?.code ?? e.message}); is ${app} open, and was it opened through the suite (the open-studio-pro skill, or open-app.ps1)? A Studio Pro opened any other way has no model service`);
    }
    if (!r.ok) throw new Error(`${method} ${p} -> ${r.status} ${text.slice(0, 400)}`);
    try { return JSON.parse(text); } catch { return text; }
  }
  function gate() {
    // the approval is for the current ticket on the workspace's app (config.mjs): not a licence to write another app
    if (app !== cfg.app) throw new Error(`REFUSED: the current ticket is on ${cfg.app}; model writes to ${app} aren't covered by its approval`);
    const r = writeGate();
    if (!r.ok) throw new Error(`REFUSED: ${r.reason}. ${r.fix}`);
  }
  // the unit with its full name, for the note of what was changed: only the lists are sure to give that. Asked once a unit
  const names = new Map();
  async function named(id) {
    if (!names.has(id)) try {
      const u = await m.get(id), full = u.$QualifiedName || u.$ModuleName ? u : (await m.list(u.$Type)).find((x) => x.$ID === id);
      names.set(id, { $Type: u.$Type, name: u.name, $ModuleName: full?.$ModuleName, $QualifiedName: full?.$QualifiedName });
    } catch { return null; }
    return names.get(id);
  }
  // the name it has now, when the change gave it another
  const renamed = (was, now) => (was?.$ModuleName && now?.name && now.name !== was.name ? { ...was, name: now.name, $QualifiedName: `${was.$ModuleName}.${now.name}` } : was ?? now);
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
      const was = await named(unitId); let unit = null;   // asked before: a write can land and its answer or the read after it still fail
      try {
        await req("POST", "/model/operations", { contextId, operations });
        await req("PUT", `/model/unit/by-id/${unitId}`, { contextId });
        return unit = await m.get(unitId);
      } finally { noteModelWrite(cfg.mpr, renamed(was, unit)); }   // also one that failed half way
    },
    async remove(unitId) { gate(); return req("DELETE", `/model/unit/by-id/${unitId}`); },
    // every unit of the app with its content, in one read (~1.3 s, 13 MB on the throwaway; SPB-037)
    all: () => req("GET", "/model/units"),
    // a unit posted as given, its own ids kept (restructure.mjs's undo and folders); create() makes fresh ids
    async createAs(unitJson, containerId) { gate(); return req("POST", "/model/units", { unitJson, containerId }); },
  };
  return m;
}

// expect(): every command reads its write back and calls it (it lives in unit-json.mjs so a library can use it
// without loading the workspace's settings)
export { expect, freshIds } from "./unit-json.mjs";
import { freshIds } from "./unit-json.mjs";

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
