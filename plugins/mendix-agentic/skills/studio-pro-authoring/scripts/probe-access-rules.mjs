// Access-rule write probe (SPB-015). Changes the app: everything goes into a throwaway module (default
// ZZ_AccessRules) that Josh deletes in Studio Pro afterwards; the connection has no delete tool. Run only on
// the throwaway or a proof copy, never on a real checkout.
//   node probe-access-rules.mjs <port> [--module ZZ_AccessRules] [--entity ZZ_Item] [--roles A[,B]] [--out <file.json>]
//
// --roles is used only when the module roles can't be created (11.12.x); when they can, it is ignored. Give roles
// of <module> itself (a rule rejects another module's roles at the error check); one role is allowed.
//
// Setup (idempotent): the module, two module roles (ZZ_RoleA, ZZ_RoleB), a persistent entity <entity> with two
// attributes, a second entity <entity>Group, an association <entity>_<entity>Group, and three baseline rules on
// <entity>, each listing every member. Setup refuses to go on if <entity> already has rules: use a new --entity.
// Then eight attempts, each on its own: add a rule, in-place `set` of xPathConstraint, allowCreate, allowDelete,
// moduleRoles, defaultMemberAccessRights and one member's accessRights, and remove a rule. For each it records
// the call, the reply, the rules before and after (every member read), the error check, and an outcome:
//   works            the intended change read back, nothing else on the entity moved, and the error check is clean
//   works-but-errors as works, but the error check reports something
//   read-error       a rules or member read failed, so nothing can be compared
//   no-effect        accepted, but the rules read back exactly as before
//   side-effects     accepted, the intended change landed, and something else moved too
//   wrong            accepted, the intended change did not land, and something else moved
//   refused          the call returned an error
// A missing accessRights / defaultMemberAccessRights on read counts as None (the element default).
import fs from "node:fs";
import { connect, resultText } from "../../../lib/mcp-rpc.mjs";

const argv = process.argv.slice(2);
const port = argv[0];
const opt = (name, dflt) => { const i = argv.indexOf(`--${name}`); return i > 0 ? argv[i + 1] : dflt; };
const mod = opt("module", "ZZ_AccessRules");
const ent = opt("entity", "ZZ_Item");
const out = opt("out");
if (!port) { console.error("usage: node probe-access-rules.mjs <port> [--module M] [--entity E] [--out file.json]"); process.exit(2); }

const { init, rpc } = await connect(port, { client: "mendix-agentic-probe", timeoutMs: 180000 });
const tools = (await rpc("tools/list")).tools;
const checkSchema = JSON.stringify(tools.find((t) => t.name === "ped_check_errors")?.inputSchema ?? {});
const checkTakesFilters = checkSchema.includes('"filters"');
const log = { port, studioPro: init?.serverInfo, module: mod, entity: ent, started: new Date().toISOString(), setup: [], attempts: [] };

async function call(tool, args) {
  const t = Date.now();
  try {
    const res = await rpc("tools/call", { name: tool, arguments: args });
    const text = resultText(res);
    // a refused operation can come back as a normal result: "Applying operations failed (1 of 1): ERROR: ..."
    return { ok: !res.isError && !/^(ERROR|Error)|operations failed|^\s*ERROR:/m.test(text), text, ms: Date.now() - t };
  } catch (e) { return { ok: false, text: `CALL FAILED ${e.message}`, ms: Date.now() - t }; }
}
const parse = (text) => { try { return JSON.parse(text); } catch { const i = text.indexOf("{"); try { return JSON.parse(text.slice(i)); } catch { return null; } } };
const dm = { documentType: "DomainModels$DomainModel", documentName: mod };
const update = (operations) => call("ped_update_document", { ...dm, operations });
const readPath = async (p) => { const r = await call("ped_read_document", { ...dm, paths: [p] }); return { raw: r, json: r.ok ? parse(r.text) : null }; };
// the read returns either the node or a wrapper keyed by path; find the first array/object under it
function pick(json, p) {
  if (json == null) return null;
  if (Array.isArray(json)) return json;
  if (Array.isArray(json.results)) return json.results[0]?.result ?? null;
  for (const k of [p, "result", "results", "value", "data", "nodes"]) if (json[k] !== undefined) return pick(json[k], p);
  const vals = Object.values(json);
  if (vals.length === 1 && typeof vals[0] === "object") return pick(vals[0], p);
  return json;
}
async function readArray(p) { const r = await readPath(p); const v = pick(r.json, p); return { arr: Array.isArray(v) ? v : null, raw: r.raw.text }; }
const errorCheck = () => call("ped_check_errors", checkTakesFilters
  ? { filters: { documentType: "DomainModels$DomainModel", documentNamePrefix: mod } }
  : { documents: [{ documentType: "DomainModels$DomainModel", documentName: mod }] });
const step = async (label, tool, args) => { const r = await call(tool, args); log.setup.push({ label, tool, args, ...r }); console.log(`setup: ${label}: ${r.ok ? "ok" : "FAILED"} ${r.text.slice(0, 300)}`); return r; };

async function entities() { return (await readArray("/entities")).arr ?? []; }
async function entityIndex(name) { const es = await entities(); return es.findIndex((e) => e.name === name); }

// ---------- setup ----------
const mods = await call("list_modules", {});
if (!mods.text.includes(`"${mod}"`) && !new RegExp(`\\b${mod}\\b`).test(mods.text)) await step("create module", "ped_create_module", { moduleName: mod });
const secRead = await call("ped_read_document", { documentType: "Security$ModuleSecurity", documentName: mod, paths: ["/moduleRoles"] });
let rolesOk = true;
for (const role of ["ZZ_RoleA", "ZZ_RoleB"]) {
  if (!secRead.text.includes(`"${role}"`)) rolesOk = (await step(`add module role ${role}`, "ped_update_document", { documentType: "Security$ModuleSecurity", documentName: mod, operations: [{ path: "/moduleRoles", operation: { type: "add", value: { $Type: "Security$ModuleRole", name: role } } }] })).ok && rolesOk;
}
// where module roles can't be created over the connection (11.12.2), fall back to two existing roles (--roles A,B)
const fallback = opt("roles");
log.moduleRolesCreated = rolesOk;
if (!rolesOk && !fallback) { log.blocked = "module roles could not be created; rerun with --roles <Mod.RoleA>,<Mod.RoleB> (existing roles)"; finish(); }
// a rule only takes roles from the entity's own module; on 11.12.6's throwaway only MyFirstModule.User exists, so
// one role is allowed (--roles MyFirstModule.User) and the role-list attempts then remove and re-add that one role
const [roleA, roleB = roleA] = rolesOk ? [`${mod}.ZZ_RoleA`, `${mod}.ZZ_RoleB`] : fallback.split(",");
const single = roleA === roleB;
log.roles = [roleA, roleB];
const grp = `${ent}Group`, assoc = `${ent}_${grp}`;
if ((await entityIndex(ent)) < 0) await step(`add entity ${ent}`, "ped_update_document", { ...dm, operations: [{ path: "/entities", operation: { type: "add", value: { $Type: "DomainModels$Entity", name: ent, attributes: [{ name: "Label", type: "String" }, { name: "Amount", type: "Integer" }] } } }] });
if ((await entityIndex(grp)) < 0) await step(`add entity ${grp}`, "ped_update_document", { ...dm, operations: [{ path: "/entities", operation: { type: "add", value: { $Type: "DomainModels$Entity", name: grp, attributes: [{ name: "Name", type: "String" }] } } }] });
const ei = await entityIndex(ent), gi = await entityIndex(grp);
if (ei < 0 || gi < 0) { log.blocked = "entities not created"; finish(); }
const assocs = (await readArray("/associations")).arr ?? [];
if (!assocs.some((a) => a.name === assoc)) await step(`add association ${assoc}`, "ped_update_document", { ...dm, operations: [{ path: "/associations", operation: { type: "add", value: { $Type: "DomainModels$Association", name: assoc, parentEntity: `$id(/entities/${ei})`, childEntity: `$id(/entities/${gi})` } } }] });
const hasAssoc = ((await readArray("/associations")).arr ?? []).some((a) => a.name === assoc);
log.associationCreated = hasAssoc;

const members = (rights) => [
  { $Type: "DomainModels$MemberAccess", attribute: `${mod}.${ent}.Label`, accessRights: rights[0] },
  { $Type: "DomainModels$MemberAccess", attribute: `${mod}.${ent}.Amount`, accessRights: rights[1] },
  ...(hasAssoc ? [{ $Type: "DomainModels$MemberAccess", association: `${mod}.${assoc}`, accessRights: rights[2] }] : []),
];
const rule = (roles, xpath, rights, doc) => ({ $Type: "DomainModels$AccessRule", moduleRoles: roles, allowCreate: false, allowDelete: false, defaultMemberAccessRights: "None", xPathConstraint: xpath, documentation: doc, memberAccesses: members(rights) });
const rulesPath = `/entities/${ei}/accessRules`;

// ---------- snapshot: every rule and every member, normalised ----------
async function snapshot() {
  const { arr, raw } = await readArray(rulesPath);
  if (!arr) return { error: raw };
  const rules = [];
  for (let r = 0; r < arr.length; r++) {
    const mr = await readArray(`${rulesPath}/${r}/memberAccesses`);
    if (!mr.arr) return { error: `rule ${r} memberAccesses: ${mr.raw}` };
    const m = mr.arr;
    const x = arr[r];
    rules.push({
      moduleRoles: [...(x.moduleRoles ?? [])].map(String),
      xPathConstraint: x.xPathConstraint ?? "",
      allowCreate: x.allowCreate ?? false,
      allowDelete: x.allowDelete ?? false,
      defaultMemberAccessRights: x.defaultMemberAccessRights ?? "None",
      documentation: x.documentation ?? "",
      members: m.map((a) => ({ member: a.attribute || a.association || "?", accessRights: a.accessRights ?? "None" })),
    });
  }
  return { rules };
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

async function attempt(name, operations, expect) {
  const before = await snapshot();
  const reply = await update(operations);
  const after = await snapshot();
  const check = await errorCheck();
  const expected = expect(structuredClone(before.rules ?? []));
  let outcome;
  const clean = /No errors found/.test(check.text);
  if (before.error || after.error) outcome = "read-error";
  else if (!reply.ok) outcome = same(after.rules, before.rules) ? "refused" : "refused-but-changed";
  else if (same(after.rules, expected)) outcome = clean ? "works" : "works-but-errors";
  else if (same(after.rules, before.rules)) outcome = "no-effect";
  else {
    // did the intended part land? compare only what the attempt meant to change
    outcome = "wrong";
    const diffs = [];
    const n = Math.max(after.rules?.length ?? 0, expected.length);
    for (let i = 0; i < n; i++) if (!same(after.rules?.[i], expected[i])) diffs.push({ index: i, expected: expected[i] ?? null, actual: after.rules?.[i] ?? null });
    log.lastDiff = diffs;
    const intendedIdx = expected.findIndex((r, i) => !same(r, before.rules?.[i]));
    if (intendedIdx >= 0 && same(after.rules?.[intendedIdx], expected[intendedIdx])) outcome = "side-effects";
    var unexpected = diffs;
  }
  const entry = { name, call: { tool: "ped_update_document", args: { ...dm, operations } }, accepted: reply.ok, reply: reply.text, ms: reply.ms, before: before.rules ?? before, after: after.rules ?? after, expected, errorCheck: check.text, othersUnchanged: ["works", "works-but-errors", "no-effect", "refused"].includes(outcome), errorCheckClean: clean, outcome, ...(unexpected && { differences: unexpected }) };
  log.attempts.push(entry);
  console.log(`\n=== ${name}: ${outcome} (accepted: ${reply.ok}, ${reply.ms} ms)\nreply: ${reply.text.slice(0, 400)}\nerror check: ${check.text.slice(0, 400)}`);
  return entry;
}

// ---------- baseline rules ----------
const base = await snapshot();
if (base.error) { log.blocked = `cannot read rules: ${base.error}`; finish(); }
if (base.rules.length) { log.blocked = `${mod}.${ent} already has ${base.rules.length} rules; rerun with a new --entity`; finish(); }
const baseline = [
  rule([roleA], "[Amount > 0]", ["ReadWrite", "ReadOnly", "ReadOnly"], "R0 baseline"),
  rule([roleB], "[Label != empty]", ["ReadOnly", "ReadOnly", "None"], "R1 baseline"),
  rule(single ? [roleA] : [roleA, roleB], "[Amount < 1000]", ["None", "ReadOnly", "None"], "R2 baseline"),
];
for (const [i, r] of baseline.entries()) await step(`baseline rule R${i}`, "ped_update_document", { ...dm, operations: [{ path: rulesPath, operation: { type: "add", value: r } }] });
log.baseline = await snapshot();
log.baselineCheck = (await errorCheck()).text;
if ((log.baseline.rules ?? []).length !== 3) { log.blocked = `baseline rules read back as ${(log.baseline.rules ?? []).length}, expected 3`; finish(); }
// find rules by documentation, never by position
const idx = (doc) => (log.baseline.rules ?? []).findIndex((r) => r.documentation === doc);
const R0 = idx("R0 baseline"), R1 = idx("R1 baseline"), R2 = idx("R2 baseline");
log.ruleIndexes = { R0, R1, R2 };
const memberIdx = (rules, r, name) => rules[r].members.findIndex((m) => m.member === name);
const amount = `${mod}.${ent}.Amount`;
const snapRule = (r) => ({ moduleRoles: r.moduleRoles, xPathConstraint: r.xPathConstraint, allowCreate: false, allowDelete: false, defaultMemberAccessRights: "None", documentation: r.documentation, members: r.memberAccesses.map((m) => ({ member: m.attribute || m.association, accessRights: m.accessRights })) });

// ---------- attempts ----------
const R3 = rule([roleB], "[Amount > 100]", ["None", "ReadOnly", "None"], "R3 added by probe");
await attempt("add rule", [{ path: rulesPath, operation: { type: "add", value: R3 } }], (rs) => [...rs, snapRule(R3)]);
await attempt("set xPathConstraint", [{ path: `${rulesPath}/${R1}/xPathConstraint`, operation: { type: "set", value: "[Amount > 5]" } }], (rs) => { rs[R1].xPathConstraint = "[Amount > 5]"; return rs; });
await attempt("set allowCreate", [{ path: `${rulesPath}/${R0}/allowCreate`, operation: { type: "set", value: true } }], (rs) => { rs[R0].allowCreate = true; return rs; });
await attempt("set allowDelete", [{ path: `${rulesPath}/${R0}/allowDelete`, operation: { type: "set", value: true } }], (rs) => { rs[R0].allowDelete = true; return rs; });
await attempt("set moduleRoles", [{ path: `${rulesPath}/${R2}/moduleRoles`, operation: { type: "set", value: [roleA] } }], (rs) => { rs[R2].moduleRoles = [roleA]; return rs; });
await attempt("set defaultMemberAccessRights", [{ path: `${rulesPath}/${R1}/defaultMemberAccessRights`, operation: { type: "set", value: "ReadOnly" } }], (rs) => { rs[R1].defaultMemberAccessRights = "ReadOnly"; return rs; });
{
  const cur = (await snapshot()).rules ?? [];
  const mi = cur[R0] ? memberIdx(cur, R0, amount) : -1;
  if (mi < 0) log.attempts.push({ name: "set one member's accessRights", outcome: "not-run", reason: `member ${amount} not found in R0` });
  else await attempt("set one member's accessRights", [{ path: `${rulesPath}/${R0}/memberAccesses/${mi}/accessRights`, operation: { type: "set", value: "ReadWrite" } }], (rs) => { rs[R0].members[mi].accessRights = "ReadWrite"; return rs; });
}
// The tool's own description says `set` never works on arrays or on element properties that already have a
// value, so also try the array route for the two that have one: moduleRoles (remove one role) and a member access
// (remove the entry and add it back at the same position with the new rights).
const dropAt = single ? 0 : 1, addTo = single ? R2 : R1;
await attempt("moduleRoles: remove one role (array op)", [{ path: `${rulesPath}/${R2}/moduleRoles`, operation: { type: "remove", index: dropAt } }], (rs) => { rs[R2].moduleRoles = rs[R2].moduleRoles.filter((_, i) => i !== dropAt); return rs; });
await attempt("moduleRoles: add one role (array op)", [{ path: `${rulesPath}/${addTo}/moduleRoles`, operation: { type: "add", value: roleA } }], (rs) => { rs[addTo].moduleRoles = [...rs[addTo].moduleRoles, roleA]; return rs; });
{
  const cur = (await snapshot()).rules ?? [];
  const mi = cur[R1] ? memberIdx(cur, R1, amount) : -1;
  if (mi < 0) log.attempts.push({ name: "member: remove + re-add entry", outcome: "not-run", reason: `member ${amount} not found in R1` });
  else await attempt("member: remove + re-add entry", [
    { path: `${rulesPath}/${R1}/memberAccesses`, operation: { type: "remove", index: mi } },
    { path: `${rulesPath}/${R1}/memberAccesses`, operation: { type: "add", index: mi, value: { $Type: "DomainModels$MemberAccess", attribute: amount, accessRights: "None" } } },
  ], (rs) => { rs[R1].members[mi].accessRights = "None"; return rs; });
}
{
  const cur = (await snapshot()).rules ?? [];
  const r3 = cur.findIndex((r) => r.documentation === "R3 added by probe");
  if (r3 < 0) log.attempts.push({ name: "remove rule", outcome: "not-run", reason: "R3 not present to remove" });
  else await attempt("remove rule", [{ path: rulesPath, operation: { type: "remove", index: r3 } }], (rs) => { rs.splice(r3, 1); return rs; });
}
log.final = await snapshot();
finish();

function finish() {
  log.ended = new Date().toISOString();
  console.log("\n--- summary");
  for (const a of log.attempts) console.log(`${a.name.padEnd(32)} ${a.outcome}`);
  if (log.blocked) console.log(`BLOCKED: ${log.blocked}`);
  if (out) fs.writeFileSync(out, JSON.stringify(log, null, 2));
  process.exit(log.blocked ? 1 : 0);
}
