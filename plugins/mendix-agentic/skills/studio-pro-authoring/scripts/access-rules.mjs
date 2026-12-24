#!/usr/bin/env node
// Plan and check one change to an entity's access rules (SPB-016). Read-only: it reads the rules live over the
// Studio Pro connection (lib/mcp.mjs refuses write tools) and prints the ped_update_document calls; the session
// makes them through its own mendix MCP tool, so its hooks (model-preflight, which-app) still run.
// On Studio Pro 11.17 (no ped_* tools) it reads through a script and prints one lisp_run_script script instead: one
// update of the domain model, by element id, then the error check (SPB-071). Taking a role off a rule is a Studio Pro
// step there.
//
//   node access-rules.mjs plan --entity Mod.Entity --role Mod.Role[,Mod.Role2] [--xpath-is <exact> | --xpath-has <text> | --no-xpath]
//        <change> [--out snapshot.json] [--port N] [--version 11.12.2]
//     change, exactly one of:
//       --member A,B --rights None|ReadOnly|ReadWrite   one or more members' rights in the matched rule
//       --default-rights None|ReadOnly|ReadWrite        "default rights for new members"
//       --xpath "<new XPath>"                           replace the rule's XPath
//       --create true|false   /   --delete true|false   allow create / delete
//       --add-role R   /   --remove-role R              one module role (by array add / remove-by-index)
//       --remove-rule                                   remove the matched rule
//       --default-rights above None, --create true, --delete true or an empty --xpath (on stored data) also needs --exception "<reason>"
//       --new-rule  (with --role A[,B] --xpath "[...]" [--member A,B --rights X] [--doc text])
//                   on an entity that is never stored: no --xpath, and every member named with ReadOnly or ReadWrite (SPB-275)
//                   house style: a row constraint, no create/delete, default rights None sent explicitly,
//                   an entry for every member (copied from rule 0's list; with no rule yet, built from the entity's own
//                   attributes and the associations it owns), the named members at --rights, the rest None
//   node access-rules.mjs check --snapshot <file> [--expect none] [--port N]
//
// The rule is matched by its module roles plus XPath, never by position; a member by its qualified attribute or
// association name (or the short name). No match or more than one exits 1 listing the candidates with their XPath.
// plan saves every rule with every member (the snapshot, default .claude/state/access-rules-<Entity>-<time>.json)
// and prints one call per operation. On 11.12.2 remove rule, set default rights and set member rights are Studio Pro
// steps for Josh; on any version other than 11.12.2, 11.12.6 and 11.15.0 every change is (SPB-015).
// Member remove + add is never offered (11.12.2 half-applies it: a duplicate member).
// check re-reads live: CHANGED for each intended difference, UNEXPECTED for any other, NOT LANDED for an intended
// one that is missing, MOVED (information) when rule order changed; then the error check, which must be clean. Rules are keyed by roles + XPath, so a re-added rule still compares. Absent rights read None.
// --expect none: expect nothing to have moved (e.g. the change was dropped).
// Port and version: --port / --version, else the workspace's .claude/mendix-project.json (mcpPort, studioProVersion).
// Exit: 0 planned / every intended change landed and nothing else moved; 1 no or ambiguous match, refused input,
// or check found UNEXPECTED / NOT LANDED; 2 usage, no connection, or a read failed.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { findWorkspace, readProject, parseArgs } from "./lib/workspace.mjs";
import { connect, readDocument } from "./lib/mcp.mjs";
import { scriptFor, persistableOf, versionCaps, entityMembers, generalizationOf, firstRuleMemberCheck, normalizeRule, buildPlan, checkRules, describeRule, ruleKey, errorCheckClean, errorCheckArgs } from "./lib/access-rules-core.mjs";
import { errorCheckShape } from "../../../hooks/lib.mjs";
import { cleanCounts, some, studioProNow } from "../../../lib/error-check.mjs";

const [cmd, ...rest] = process.argv.slice(2);
const { opts } = parseArgs(rest, ["new-rule", "no-xpath", "remove-rule"]);
const stop = (code, msg) => { console.log(msg); process.exit(code); };
if (!["plan", "check"].includes(cmd)) stop(2, "usage: node access-rules.mjs plan --entity Mod.Entity --role Mod.Role <change> | check --snapshot <file>  (see the header)");

const ws = findWorkspace();
const project = readProject(ws);

// ---------- live reads ----------
const parse = (text) => { try { return JSON.parse(text); } catch { const i = text.indexOf("{"), j = text.indexOf("["); const s = [i, j].filter((x) => x >= 0).sort((a, b) => a - b)[0]; try { return JSON.parse(text.slice(s)); } catch { return null; } } };
// the read returns the node itself or a wrapper keyed by path; take the first array/object under it
function pick(json, p) {
  if (json == null) return null;
  if (Array.isArray(json)) return json;
  if (Array.isArray(json.results)) return json.results[0]?.result ?? null;
  for (const k of [p, "result", "results", "value", "data", "nodes"]) if (json[k] !== undefined) return pick(json[k], p);
  const vals = Object.values(json);
  if (vals.length === 1 && typeof vals[0] === "object") return pick(vals[0], p);
  return json;
}
async function readArray(mcp, module, p) {
  const text = await mcp.call("ped_read_document", { documentType: "DomainModels$DomainModel", documentName: module, paths: [p] });
  const v = pick(parse(text), p);
  if (!Array.isArray(v)) throw new Error(`read ${module} ${p}: ${text.slice(0, 300)}`);
  return v;
}
// 11.17: one read of the domain model through a script (lib/mcp.mjs readDocument); the rules as on 11.15, plus the
// element ids the script needs. A by-id reference (an association's parent) reads as { $ref }.
const unref = (x) => (x && typeof x === "object" && x.$ref ? x.$ref : x);
async function readRulesScript(mcp, module, entity) {
  const dm = await readDocument(mcp, "DomainModels$DomainModel", module, { depth: 5 });
  const ents = dm.entities || [];
  const ei = ents.findIndex((e) => e.name === entity);
  if (ei < 0) throw Object.assign(new Error(`NO ENTITY: ${module}.${entity} not found (entities: ${ents.map((e) => e.name).join(", ")})`), { code: 1 });
  const e = ents[ei];
  const raw = e.accessRules || [];
  const rules = raw.map((r, i) => normalizeRule(r, r.memberAccesses || [], i));
  const g = generalizationOf(e);
  const ids = { entity: e.$id, rules: raw.map((r) => r.$id), members: raw.map((r) => (r.memberAccesses || []).map((x) => x.$id)) };
  const associations = [...(dm.associations || []), ...(dm.crossAssociations || [])].map((a) => ({ ...a, parent: unref(a.parent), child: unref(a.child) }));
  return { entityIndex: ei, rules, entity: { ...e, $ID: e.$id }, generalization: g.parent ?? null, generalizationUnknown: g.unknown ?? null, persistable: persistableOf(e), ids, attributes: e.attributes || [], associations };
}
async function readRules(mcp, module, entity) {
  if ((await mcp.kind()) === "script") return readRulesScript(mcp, module, entity);
  const ents = await readArray(mcp, module, "/entities");
  const ei = ents.findIndex((e) => e.name === entity);
  if (ei < 0) throw Object.assign(new Error(`NO ENTITY: ${module}.${entity} not found (entities: ${ents.map((e) => e.name).join(", ")})`), { code: 1 });
  const base = `/entities/${ei}/accessRules`;
  const raw = await readArray(mcp, module, base);
  const rules = [];
  for (let r = 0; r < raw.length; r++) rules.push(normalizeRule(raw[r], await readArray(mcp, module, `${base}/${r}/memberAccesses`), r));
  const e = ents[ei];
  const g = generalizationOf(e);
  // the /entities list doesn't say whether an entity is stored; its generalization, read on its own, does (SPB-275)
  let own = null;
  if (!g.parent && !g.unknown) { const p = `/entities/${ei}/generalization`; try { own = pick(parse(await mcp.call("ped_read_document", { documentType: "DomainModels$DomainModel", documentName: module, paths: [p] })), p); } catch { /* not known: treated as stored */ } }
  return { entityIndex: ei, rules, entity: e, generalization: g.parent ?? null, generalizationUnknown: g.unknown ?? null, persistable: persistableOf({ generalization: own }) };
}
// the entity's own attributes and the associations it owns (this module's /associations and /crossAssociations;
// an owner-Both association in another module where this entity is the child is not found: a known limit)
async function ownMembers(mcp, module, entity, live) {
  if (live.ids) return entityMembers({ module, entity, entityIndex: live.entityIndex, entityId: live.entity.$id, attributes: live.attributes, associations: live.associations });
  const attributes = await readArray(mcp, module, `/entities/${live.entityIndex}/attributes`);
  const associations = await readArray(mcp, module, "/associations");
  let cross = []; try { cross = await readArray(mcp, module, "/crossAssociations"); } catch { /* none */ }
  return entityMembers({ module, entity, entityIndex: live.entityIndex, entityId: live.entity.$ID ?? live.entity.id, attributes, associations: [...associations, ...cross] });
}
async function open(port) {
  if (!port) stop(2, "NO PORT: pass --port or run from a workspace whose .claude/mendix-project.json has mcpPort");
  try { return await connect(port); } catch (e) { stop(2, `NO CONNECTION on port ${port}: ${e.message}`); }
}
const show = (r) => `  ${describeRule(r)}`;

if (cmd === "plan") {
  const [module, entity, extra] = String(opts.entity ?? "").split(".");
  if (!module || !entity || extra) stop(2, "--entity Mod.Entity is required");
  const list = (v) => (typeof v === "string" ? v.split(",").map((s) => s.trim()).filter(Boolean) : []);
  const bool = (v) => (v === "true" ? true : v === "false" ? false : null);
  const kinds = ["member", "default-rights", "xpath", "create", "delete", "add-role", "remove-role", "new-rule", "remove-rule"].filter((k) => opts[k] !== undefined);
  const isNew = !!opts["new-rule"];
  const changeKinds = isNew ? ["new-rule"] : kinds;
  if (changeKinds.length !== 1) stop(2, `exactly one change is needed (got ${kinds.join(", ") || "none"})`);
  const kind = changeKinds[0];
  const change = { exception: opts.exception, roles: list(opts.role), xpathHas: opts["xpath-has"], xpathIs: typeof opts["xpath-is"] === "string" ? opts["xpath-is"] : undefined, noXPath: !!opts["no-xpath"] };
  if (kind === "new-rule") Object.assign(change, { type: "new-rule", xpath: opts.xpath, members: list(opts.member), rights: opts.rights, documentation: typeof opts.doc === "string" ? opts.doc : "" });
  else if (kind === "member") Object.assign(change, { type: "member-rights", members: list(opts.member), rights: opts.rights });
  else if (kind === "default-rights") Object.assign(change, { type: "default-rights", rights: opts["default-rights"], exception: opts.exception });
  else if (kind === "remove-rule") Object.assign(change, { type: "remove-rule" });
  else if (kind === "xpath") Object.assign(change, { type: "xpath", xpath: opts.xpath });
  else if (kind === "create" || kind === "delete") { const v = bool(opts[kind]); if (v === null) stop(2, `--${kind} true|false`); Object.assign(change, { type: kind, value: v }); }
  else Object.assign(change, { type: kind, role: opts[kind] });

  const version = typeof opts.version === "string" ? opts.version : project.studioProVersion;
  const caps = versionCaps(version);
  const port = opts.port ?? project.mcpPort;
  const mcp = await open(port);
  let live;
  try { live = await readRules(mcp, module, entity); } catch (e) { stop(e.code ?? 2, e.code ? e.message : `READ FAILED: ${e.message}`); }

  // first rule on an entity: its own attributes and associations give the member list
  let members = null;
  if (kind === "new-rule" && (!live.rules.length || live.persistable === false) && !live.generalization && !live.generalizationUnknown) {
    try { members = await ownMembers(mcp, module, entity, live); } catch (e) { stop(2, `READ FAILED: ${e.message}`); }
  }
  const plan = buildPlan({ module, entity, entityIndex: live.entityIndex, rules: live.rules, caps, change, entityMembers: members, generalization: live.generalization, generalizationUnknown: live.generalizationUnknown, persistable: live.persistable });
  console.log(`== ${module}.${entity} (entity ${live.entityIndex}), ${live.rules.length} rules, Studio Pro ${caps.version}, port ${port}`);
  if (plan.error) {
    console.log(plan.error);
    if (plan.candidates) { console.log("candidates:"); for (const c of plan.candidates) console.log(typeof c === "string" ? `  ${c}` : show(c)); }
    process.exit(1);
  }
  for (const n of plan.notes) console.log(n);

  const snapshot = { takenAt: new Date().toISOString(), port: Number(port), studioProVersion: caps.version, module, entity, entityIndex: live.entityIndex, change, intent: plan.intent, rules: live.rules };
  const stamp = snapshot.takenAt.replace(/[:.]/g, "-");
  const outFile = typeof opts.out === "string" ? path.resolve(opts.out)
    : path.join(ws ? path.join(ws, ".claude", "state") : os.tmpdir(), `access-rules-${module}.${entity}-${stamp}.json`);
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify(snapshot, null, 2));
  console.log(`SNAPSHOT ${outFile} (every rule, every member)`);

  if (plan.studioProSteps.length) {
    console.log(`\nSTUDIO PRO STEPS for Josh (${caps.note}; no MCP call is offered):`);
    plan.studioProSteps.forEach((s, i) => console.log(`  ${i + 1}. ${s}`));
  }
  if (caps.script && (plan.calls.length || plan.fallback.length)) {
    let text;
    try { text = scriptFor(plan.calls, { module, ids: live.ids }); } catch (e) { stop(2, `CAN'T BUILD the script: ${e.message}`); }
    console.log(`\nSCRIPT (Studio Pro ${caps.version}): send it as one lisp_run_script call; its update saves only when every operation succeeds, and its last form is the error check:\n${text}`);
    console.log(`Then: node access-rules.mjs check --snapshot "${outFile}"${opts.port ? ` --port ${port}` : ""}`);
    process.exit(0);
  }
  if (plan.calls.length) {
    console.log(`\nCALLS: ${plan.calls.length}, one operation each, in order; read back after each (run check):`);
    plan.calls.forEach((c, i) => console.log(`--- call ${i + 1} of ${plan.calls.length}: ${c.tool}\n${JSON.stringify(c.args)}`));
  }
  if (plan.fallback.length) {
    console.log(`\nFALLBACK only if the call above is refused (Studio Pro ${caps.version} can remove a rule): remove the rule, then add it back with the change. Run check after both:`);
    plan.fallback.forEach((c, i) => console.log(`--- fallback ${i + 1} of ${plan.fallback.length}: ${c.tool}\n${JSON.stringify(c.args)}`));
  }
  if (!caps.tested) console.log(`\nNOTE: ${caps.note}`);
  console.log(`\nThen: node access-rules.mjs check --snapshot "${outFile}"${opts.port ? ` --port ${port}` : ""}`);
  process.exit(0);
}

// ---------- check ----------
if (typeof opts.snapshot !== "string") stop(2, "check --snapshot <file> is required");
let snap;
try { snap = JSON.parse(fs.readFileSync(opts.snapshot, "utf8")); } catch (e) { stop(2, `SNAPSHOT UNREADABLE: ${e.message}`); }
const intent = opts.expect === "none" ? { type: "none" } : snap.intent;
const port = opts.port ?? snap.port ?? project.mcpPort;
const mcp = await open(port);
let live;
try { live = await readRules(mcp, snap.module, snap.entity); } catch (e) { stop(2, `READ FAILED: ${e.message}`); }
let res;
try { res = checkRules(snap.rules, intent, live.rules); } catch (e) { stop(2, `CHECK FAILED: ${e.message}`); }
console.log(`== ${snap.module}.${snap.entity}: snapshot ${snap.takenAt} (${snap.rules.length} rules) vs live (${live.rules.length} rules), intent ${intent.type}${intent.ruleKey ? ` on ${intent.ruleKey}` : ""}`);
// rules are keyed by roles + XPath, so on a retire the corrected copy carries the old rule's key and the retired
// original shows up as the "added" [false()] rule
if (intent.type === "retire") console.log("NOTE: retire (11.12.2): the rule listed with XPath [false()] is the retired original; the rule under the original roles + XPath is the new copy");
for (const d of res.changed) console.log(`CHANGED     ${d.text}`);
// a first rule: did Studio Pro add members the plan didn't send, or does the count differ from the entity's own?
if (intent.type === "new-rule" && !snap.rules.length) {
  let extra = [];
  try { extra = firstRuleMemberCheck(intent.rule, live.rules, await ownMembers(mcp, snap.module, snap.entity, live)); } catch (e) { extra = [`entity members not read: ${e.message}`]; }
  for (const t of extra) res.unexpected.push({ text: t });
  if (extra.length) res.ok = false;
}
for (const d of res.unexpected) console.log(`UNEXPECTED  ${d.text}`);
for (const d of res.missing) console.log(`NOT LANDED  ${d.text}`);
for (const d of res.moved) console.log(`MOVED       ${d.text} (information only)`);
if (!res.changed.length && !res.unexpected.length && !res.missing.length) console.log("no differences");
// the error check: a write can be accepted and still break the entity (another module's roles, "Entity access is
// out of date"), so check fails unless it is clean
// a version with no row: the connection's own tool list says script or not, then filters is tried before documents
let shape = errorCheckShape(snap.studioProVersion);
if (!shape) { try { shape = (await mcp.kind()) === "script" ? "script" : "filters"; } catch { shape = "filters"; } }
let checkText;
async function errorCheck() {
if (shape === "script") {
  // 11.17: the module's domain model, by type and exact name (a prefix: Mod also covers Mod2, which only adds checks)
  try { checkText = (await mcp.script(`(check-errors :type DomainModels$DomainModel :document ${snap.module})`))[0]; } catch (e) { checkText = `ERROR CHECK FAILED: ${e.message}`; }
} else try {
  // a refused argument comes back as an answer or as an error, by version
  try { checkText = await mcp.call("ped_check_errors", errorCheckArgs(shape, snap.module)); } catch (e) { if (shape !== "filters") throw e; checkText = e.message; }
  if (shape === "filters" && !errorCheckClean(checkText) && /filters|documents|invalid|required/i.test(checkText) && !/Check ID/i.test(checkText)) checkText = await mcp.call("ped_check_errors", errorCheckArgs("documents", snap.module));
} catch (e) { checkText = `ERROR CHECK FAILED: ${e.message}`; }
return shape === "script" ? /^\s*No problems found/.test(String(checkText ?? "")) : errorCheckClean(checkText);
}
let clean = await errorCheck();
// just after Studio Pro opens it can answer clean for a model it hasn't looked at (lib/error-check.mjs)
let elsewhere = [];
for (let n = 0; clean && ws; n++) {
  const c = await cleanCounts({ root: ws, stateDir: path.join(ws, ".claude", "state"), project, studioPro: studioProNow(project, Number(port)), kind: shape, ask: (tool, a) => mcp.call(tool, a), docs: [{ name: snap.module, type: null }] });
  if (c.elsewhere?.length) elsewhere = c.elsewhere;
  if (c.ok) break;
  if (c.again && n < 4) { clean = await errorCheck(); continue; }
  clean = false; checkText = c.errors ? `mx check of the saved app: ${some(c.errors)}` : `Studio Pro answered clean, but it can't be believed yet: ${c.why ?? "the app was changed each time it was checked"}`;
}
if (elsewhere.length) console.log(`ELSEWHERE: mx check also lists ${elsewhere.length} error(s) in other documents of the saved app: ${some(elsewhere)}`);
console.log(clean ? "ERROR CHECK clean" : `ERROR CHECK NOT CLEAN: ${String(checkText).slice(0, 600)}`);
const ok = res.ok && clean;
console.log(ok ? "OK: every intended change landed, nothing else moved, and the error check is clean" : "FAILED");
if (ok && live.rules.length) for (const r of live.rules) if (ruleKey(r) && r.members.length === 0) console.log(`NOTE: ${describeRule(r)} has no member entries`);
process.exit(ok ? 0 : 1);
