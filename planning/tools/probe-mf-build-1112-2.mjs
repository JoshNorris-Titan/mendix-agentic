// SPB-134 probe, 11.12.2 (tt-proof): the two shapes the prove-mf-build-steps run found unsettled there.
// 1. Positions: a create with each object's position as relativeMiddlePoint {x, y} (11.12.6's shape) instead of x/y;
//    read the positions back by path.
// 2. A retrieve's range: after call 1 sets the retrieve action, read .../retrieveSource/range (11.12.2 refused the set
//    "it already has a non-null value"), then try setting it to null and then to the CustomRange, in one call.
// 3. Two other shapes for the range in call 1: inside the constructor, and a whole RetrieveAction element.
// Proof copies only; the flows (ZZ134_*) are deleted at the end unless --keep (the 2026-12-11 record was a --keep run,
// so ZZ134_* flows sat in ZZ_SaveTest until deleted by hand after it). Save with save-app.ps1 afterwards on 11.12.2.
//   node planning/tools/probe-mf-build-1112-2.mjs <app key in apps.json> [--module ZZ_SaveTest] [--entity Module.Entity] [--keep]
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { connect, resultText } from "../../plugins/mendix-agentic/lib/mcp-rpc.mjs";
import { loadApps, planToken } from "./apps.mjs";

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv.splice(i, 2)[1] : d; };
const MOD = flag("module", "ZZ_SaveTest");
const ENTITY = flag("entity", "Administration.Account");
const [app] = argv;
const here = path.dirname(fileURLToPath(import.meta.url));
const MF_BUILD = path.join(here, "../../plugins/mendix-agentic/skills/studio-pro-authoring/scripts/mf-build.mjs");
const apps = loadApps();
const A = apps.apps[app];
if (!A || A.workspace) { console.error("usage: a proof copy's apps.json key"); process.exit(2); }
const version = A.version ?? apps.version;
// The payloads are built with 11.12.6's shapes (object return type, relativeMiddlePoint, a range allowed): what this
// probe sent on 11.12.2 on 2026-12-11, before mf-build learned 11.12.2. mf-build now refuses a range on 11.12.2 itself,
// so building with the app's own version would stop at CAN'T BUILD. Re-runnable against today's mf-build.
const SHAPE = "11.12.6";
const [mport, token] = planToken(app);
const ms = async (method, p) => { const r = await fetch(`http://127.0.0.1:${mport}${p}`, { method, headers: { Authorization: `Bearer ${token}` } }); const t = await r.text(); try { return JSON.parse(t); } catch { return t; } };
const find = async (q) => (await ms("GET", "/model/units?documentType=Microflows%24Microflow")).find((u) => u.$QualifiedName === q);
const { rpc } = await connect(A.port);
const raw = async (name, args) => { const r = await rpc("tools/call", { name, arguments: args }); return { isError: !!r.isError, text: resultText(r) }; };
const readPaths = async (doc, paths) => JSON.parse((await raw("ped_read_document", { documentType: "Microflows$Microflow", documentName: doc, paths })).text).results;
const build = (spec, buildVersion) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spb134-"));
  fs.writeFileSync(path.join(dir, "spec.json"), JSON.stringify(spec));
  const r = spawnSync(process.execPath, [MF_BUILD, "--spec", path.join(dir, "spec.json"), "--version", buildVersion, "--out", path.join(dir, "out")], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(r.stdout + r.stderr);
  return { outline: JSON.parse(fs.readFileSync(path.join(dir, "out", "outline.json"), "utf8")), ops: JSON.parse(fs.readFileSync(path.join(dir, "out", "ops.json"), "utf8")), stderr: r.stderr.trim() };
};
const out = { app, version, at: new Date().toISOString() };
const del = async (q) => { const u = await find(q); if (u) await ms("DELETE", `/model/unit/by-id/${u.$ID}`); };
try {
  // ---- 1. positions as relativeMiddlePoint ---------------------------------------------------------------------
  const pos = { name: "ZZ134_Pos", module: MOD, steps: [{ kind: "log", node: "'ZZ134'", text: "pos" }] };
  await del(`${MOD}.${pos.name}`);
  const b1 = build(pos, SHAPE);
  const objs = b1.outline.documents[0].documentContent.objects;
  const want = objs.map((o) => o.relativeMiddlePoint);
  const c1 = await raw("ped_create_document", b1.outline);
  const u1 = [];
  for (const o of b1.ops) u1.push(await raw("ped_update_document", o));
  const got = await readPaths(`${MOD}.${pos.name}`, objs.map((_, k) => `/objectCollection/objects/${k}/relativeMiddlePoint`));
  out.positions = { create: c1, updates: u1, sent: want, read: got.map((r) => r.result) };
  out.positions.ok = !c1.isError && !/fail|ERROR/i.test(c1.text) && got.every((r, k) => r.result && r.result.x === want[k].x && r.result.y === want[k].y);
  console.log(`positions as relativeMiddlePoint: ${out.positions.ok ? "TAKEN" : "NOT TAKEN"}; create reply: ${c1.text.slice(0, 200)}; read: ${JSON.stringify(out.positions.read)}`);

  // ---- 2. a retrieve's range -----------------------------------------------------------------------------------
  const rs = { name: "ZZ134_Range", module: MOD, steps: [{ kind: "retrieve", entity: ENTITY, xpath: "", out: "Rows", range: { offset: 0, limit: 10 } }] };
  await del(`${MOD}.${rs.name}`);
  const b2 = build(rs, SHAPE);
  const c2 = await raw("ped_create_document", b2.outline);
  const call1 = await raw("ped_update_document", b2.ops[0]);
  const rangeOp = b2.ops.flatMap((o) => o.operations).find((o) => /retrieveSource\/range$/.test(o.path));
  const before = await readPaths(`${MOD}.${rs.name}`, [rangeOp.path, rangeOp.path.replace(/\/range$/, "")]);
  out.range = { create: c2, call1, rangeOp, readAfterCall1: before.map((r) => r.result) };
  console.log(`range after call 1: ${JSON.stringify(before[0].result)}`);
  const asSent = await raw("ped_update_document", { documentType: "Microflows$Microflow", documentName: `${MOD}.${rs.name}`, operations: [rangeOp] });
  out.range.setAsMfBuildSends = asSent;
  console.log(`set as mf-build sends it: isError ${asSent.isError}: ${asSent.text.slice(0, 300)}`);
  const nullThenSet = await raw("ped_update_document", { documentType: "Microflows$Microflow", documentName: `${MOD}.${rs.name}`, operations: [{ path: rangeOp.path, operation: { type: "set", value: null } }, rangeOp] });
  out.range.nullThenSet = nullThenSet;
  const afterNull = await readPaths(`${MOD}.${rs.name}`, [rangeOp.path]);
  out.range.readAfterNullThenSet = afterNull[0].result;
  console.log(`null then set, one call: isError ${nullThenSet.isError}: ${nullThenSet.text.slice(0, 300)}; read: ${JSON.stringify(afterNull[0].result)}`);
  const v = afterNull[0].result || {};
  out.range.ok = !/fail|ERROR/i.test(nullThenSet.text) && v.$Type === "Microflows$CustomRange" && String(v.limitExpression) === "10" && String(v.offsetExpression) === "0";
  if (!out.range.ok) {
    // two calls: null, then the range
    const n = await raw("ped_update_document", { documentType: "Microflows$Microflow", documentName: `${MOD}.${rs.name}`, operations: [{ path: rangeOp.path, operation: { type: "set", value: null } }] });
    const s = await raw("ped_update_document", { documentType: "Microflows$Microflow", documentName: `${MOD}.${rs.name}`, operations: [rangeOp] });
    const r = await readPaths(`${MOD}.${rs.name}`, [rangeOp.path]);
    out.range.twoCalls = { nullCall: n, setCall: s, read: r[0].result };
    console.log(`null, then set, two calls: ${n.text.slice(0, 150)} / ${s.text.slice(0, 150)}; read: ${JSON.stringify(r[0].result)}`);
  }

  // ---- 3. the range in call 1 instead: two other shapes for the retrieve action, each on a fresh flow --------------
  const shapes = {
    rangeInConstructor: (q) => ({ $Type: "Microflows$RetrieveAction", byDatabaseQuery: { entity: q.entity, xPathConstraint: q.xPathConstraint, range: { $Type: "Microflows$CustomRange", offsetExpression: "0", limitExpression: "10" } }, outputVariableName: "Rows" }),
    fullElement: (q) => ({ $Type: "Microflows$RetrieveAction", retrieveSource: { $Type: "Microflows$DatabaseRetrieveSource", entity: q.entity, xPathConstraint: q.xPathConstraint, range: { $Type: "Microflows$CustomRange", offsetExpression: "0", limitExpression: "10" } }, outputVariableName: "Rows" }),
  };
  out.alternatives = {};
  for (const [k, shape] of Object.entries(shapes)) {
    const name = `ZZ134_Range_${k}`;
    await del(`${MOD}.${name}`);
    const b = build({ ...rs, name }, SHAPE);
    await raw("ped_create_document", b.outline);
    const op1 = structuredClone(b.ops[0]);
    const actOp = op1.operations.find((o) => /\/action$/.test(o.path));
    actOp.operation.value = shape(actOp.operation.value.byDatabaseQuery);
    const r = await raw("ped_update_document", op1);
    const rr = await readPaths(`${MOD}.${name}`, [rangeOp.path]);
    out.alternatives[k] = { sent: actOp.operation.value, reply: r, range: rr[0].result };
    console.log(`${k}: ${r.text.slice(0, 250)}; range read: ${JSON.stringify(rr[0].result)}`);
    if (!argv.includes("--keep")) await del(`${MOD}.${name}`);
  }
} catch (e) { out.error = e.stack; console.log(`STOPPED: ${e.stack}`); }
finally {
  if (!argv.includes("--keep")) { await del(`${MOD}.ZZ134_Pos`); await del(`${MOD}.ZZ134_Range`); out.cleanedUp = true; }
  // the 2026-12-11 record is kept: a later run writes beside it, stamped
  let f = path.join(here, "..", "reviews", "SPB-134-evidence", `probe-1112-2-${app}.json`);
  if (fs.existsSync(f)) f = f.replace(/\.json$/, `-${out.at.replace(/[:.]/g, "-")}.json`);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, JSON.stringify(out, null, 1));
  console.log(`evidence: ${f}`);
}
