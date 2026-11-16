// Pure logic for access-rules.mjs (SPB-016): match a rule by module roles plus XPath, a member by qualified name,
// build the ped_update_document calls for one change (one operation per call), and compare a snapshot with a later
// read keyed by roles + XPath. No I/O here, so it is unit-tested on fixtures (test/access-rules.test.mjs).
//
// A rule, normalised: { index, moduleRoles: [qualified], xPathConstraint, allowCreate, allowDelete,
//   defaultMemberAccessRights, documentation, members: [{ member, kind: "attribute"|"association", accessRights }] }
// Absent accessRights / defaultMemberAccessRights read as "None" (the element default; a None can read back absent).

export const RIGHTS = ["None", "ReadOnly", "ReadWrite"];
const rights = (v) => (v == null || v === "" ? "None" : String(v));
// XPath normalised for comparison: outside string literals, whitespace collapsed and dropped around operators
// and brackets; inside a '...' or "..." literal, kept exactly.
export function squash(s) {
  return String(s ?? "").split(/('(?:[^']|'')*'|"[^"]*")/).map((part, i) => i % 2 ? part
    : part.replace(/\s+/g, " ").replace(/\s*(!=|<=|>=|=|<|>|\[|\]|\(|\)|\/|,)\s*/g, "$1")).join("").trim();
}

// Studio Pro versions SPB-015 proved for remove rule, set defaultMemberAccessRights and set one member's
// accessRights: 11.12.6 and 11.15.0. 11.12.2 refuses all three. Any other version is untested, so it is treated
// like 11.12.2 (the conservative side: Josh gets Studio Pro steps rather than a call that may half-land).
export function versionCaps(version) {
  const v = String(version ?? "").trim();
  const m = v.match(/^(\d+)\.(\d+)\.(\d+)/);
  // only what SPB-015 ran: 11.12.6 and 11.15.0 (any build suffix); 11.15.1+ is untested
  const tested = m && +m[1] === 11 && ((+m[2] === 12 && +m[3] === 6) || (+m[2] === 15 && +m[3] === 0));
  const is11122 = m && +m[1] === 11 && +m[2] === 12 && +m[3] === 2;
  return {
    version: v || "unknown",
    tested: !!tested,
    removeRule: !!tested,
    setDefaultRights: !!tested,
    setMemberRights: !!tested,
    note: tested ? null : is11122
      ? "Studio Pro 11.12.2 refuses remove rule, set default rights and set member rights (SPB-015)"
      : `Studio Pro ${v || "(version unknown)"} is untested for access-rule writes; treated like 11.12.2 (SPB-015)`,
  };
}

export function normalizeRule(raw, rawMembers, index) {
  return {
    index,
    moduleRoles: [...(raw.moduleRoles ?? [])].map(String),
    xPathConstraint: raw.xPathConstraint ?? "",
    allowCreate: raw.allowCreate ?? false,
    allowDelete: raw.allowDelete ?? false,
    defaultMemberAccessRights: rights(raw.defaultMemberAccessRights),
    documentation: raw.documentation ?? "",
    members: (rawMembers ?? []).map((a) => ({
      member: a.attribute || a.association || "?",
      kind: a.attribute ? "attribute" : "association",
      accessRights: rights(a.accessRights),
    })),
  };
}

export const qualifyRole = (role, module) => (String(role).includes(".") ? String(role) : `${module}.${role}`);
export const ruleKey = (r) => `${[...r.moduleRoles].sort().join(",")} | ${squash(r.xPathConstraint) || "(no XPath)"}`;
export const describeRule = (r) => `rule ${r.index}: roles ${r.moduleRoles.join(", ") || "(none)"}; XPath ${r.xPathConstraint ? r.xPathConstraint : "(none)"}`;

// The rule holding every one of `roles`, narrowed by an XPath fragment (or noXPath: only rules without one).
// Returns { rule } or { error, candidates }.
export function findRule(rules, { roles, xpathHas, xpathIs, noXPath }) {
  let c = rules.filter((r) => roles.every((x) => r.moduleRoles.includes(x)));
  const byRole = c;
  if (noXPath) c = c.filter((r) => !squash(r.xPathConstraint));
  else if (typeof xpathIs === "string") c = c.filter((r) => squash(r.xPathConstraint) === squash(xpathIs));
  else if (xpathHas != null && xpathHas !== true) c = c.filter((r) => squash(r.xPathConstraint).includes(squash(xpathHas)));
  if (c.length === 1) return { rule: c[0] };
  if (!c.length) return { error: `NO MATCH: no rule holds ${roles.join(" + ")}${xpathHas || xpathIs || noXPath ? " with that XPath" : ""}`, candidates: byRole.length ? byRole : rules };
  return { error: `AMBIGUOUS: ${c.length} rules hold ${roles.join(" + ")}; pass --xpath-is <exact XPath>, --xpath-has <text> or --no-xpath to choose`, candidates: c };
}

// Members by qualified name ("Main.Assignment.PreApprovedHoursPM", "Main.Assignment_Account") or by the short
// name after the entity ("PreApprovedHoursPM"). Returns { found: [{ name, index }] } or { error, candidates }.
export function findMembers(rule, names, entityQName) {
  const found = [];
  for (const n of names) {
    const hits = rule.members.map((m, i) => ({ m, i })).filter(({ m }) =>
      m.member === n || (m.kind === "attribute" && m.member === `${entityQName}.${n}`) ||
      (m.kind === "association" && m.member.split(".").pop() === n));
    if (hits.length !== 1) {
      return { error: `${hits.length ? "AMBIGUOUS" : "UNKNOWN"} MEMBER: ${n} ${hits.length ? `matches ${hits.length} entries` : "is not in"} ${describeRule(rule)}`, candidates: rule.members.map((m) => m.member) };
    }
    found.push({ name: hits[0].m.member, index: hits[0].i });
  }
  return { found };
}

// The rule object for an `add` on /entities/N/accessRules.
export function ruleValue(r) {
  return {
    $Type: "DomainModels$AccessRule",
    moduleRoles: r.moduleRoles,
    allowCreate: r.allowCreate,
    allowDelete: r.allowDelete,
    defaultMemberAccessRights: r.defaultMemberAccessRights,
    xPathConstraint: r.xPathConstraint,
    documentation: r.documentation,
    memberAccesses: r.members.map((m) => ({ $Type: "DomainModels$MemberAccess", [m.kind]: m.member, accessRights: m.accessRights })),
  };
}

// Apply the intent to a copy of the rules: the state the entity should have afterwards.
export function applyIntent(rules, intent) {
  const rs = structuredClone(rules);
  if (intent.type === "none") return rs;
  if (intent.type === "new-rule") return [...rs, { ...structuredClone(intent.rule), index: rs.length }];
  const at = rs.findIndex((r) => ruleKey(r) === intent.ruleKey);
  if (at < 0) throw new Error(`intent's rule ${intent.ruleKey} is not in the snapshot`);
  const r = rs[at];
  switch (intent.type) {
    case "member-rights": for (const n of intent.members) r.members.find((m) => m.member === n).accessRights = intent.rights; break;
    case "default-rights": r.defaultMemberAccessRights = intent.rights; break;
    case "xpath": r.xPathConstraint = intent.xpath; break;
    case "create": r.allowCreate = intent.value; break;
    case "delete": r.allowDelete = intent.value; break;
    case "add-role": r.moduleRoles = [...r.moduleRoles, intent.role]; break;
    case "remove-role": r.moduleRoles = r.moduleRoles.filter((x) => x !== intent.role); break;
    default: throw new Error(`unknown intent ${intent.type}`);
  }
  return rs;
}

const STEPS_OPEN = (module, entity) => `In Studio Pro, open the ${module} domain model, double-click ${entity}, Access rules tab`;
// Build the plan for one change. ctx: { module, entity, entityIndex, rules, caps, change }.
// Returns { error?, candidates?, notes: [], calls: [], fallback: [], studioProSteps: [], intent }.
export function buildPlan(ctx) {
  const { module, entity, entityIndex, rules, caps, change } = ctx;
  const entityQ = `${module}.${entity}`;
  const dm = { documentType: "DomainModels$DomainModel", documentName: module };
  const base = `/entities/${entityIndex}/accessRules`;
  const call = (path, operation) => ({ tool: "ped_update_document", args: { ...dm, operations: [{ path, operation }] } });
  const notes = [], calls = [], fallback = [], studioProSteps = [];
  const roles = (change.roles ?? []).map((x) => qualifyRole(x, module));
  const foreign = roles.filter((x) => !x.startsWith(`${module}.`));
  const out = (o) => ({ notes, calls, fallback, studioProSteps, ...o });
  if (foreign.length) return out({ error: `FOREIGN ROLE: ${foreign.join(", ")} is not a ${module} role; an entity's rules only accept its own module's roles (SPB-015)` });

  if (change.type === "new-rule") {
    if (!roles.length) return out({ error: "--new-rule needs --role A[,B]" });
    if (change.xpath == null || change.xpath === true || !squash(change.xpath)) return out({ error: "--new-rule needs --xpath \"[...]\" (house style: every rule has a row constraint)" });
    const template = rules[0];
    if (!template) return out({ error: `NO TEMPLATE: ${entityQ} has no rule to copy the member list from; add the first rule by hand or with a full value` });
    const set = new Set(change.members ?? []);
    const named = findMembers(template, [...set], entityQ);
    if (named.error) return out(named);
    const names = new Set(named.found.map((f) => f.name));
    if (names.size && !RIGHTS.includes(change.rights)) return out({ error: "--member needs --rights None|ReadOnly|ReadWrite" });
    const rule = {
      moduleRoles: roles, xPathConstraint: change.xpath, allowCreate: false, allowDelete: false,
      defaultMemberAccessRights: "None", documentation: change.documentation ?? "",
      members: template.members.map((m) => ({ member: m.member, kind: m.kind, accessRights: names.has(m.member) ? change.rights : "None" })),
    };
    if (rules.some((r) => ruleKey(r) === ruleKey(rule))) return out({ error: `DUPLICATE: a rule with roles + XPath ${ruleKey(rule)} already exists`, candidates: rules.filter((r) => ruleKey(r) === ruleKey(rule)) });
    if (template.members.some((m, i) => template.members.findIndex((x) => x.member === m.member) !== i)) notes.push(`NOTE: rule 0's member list has a duplicate entry; check the new rule's members after the write`);
    notes.push(`New rule: no create, no delete, default rights for new members None, ${rule.members.length} members (${names.size ? [...names].map((n) => `${n} ${change.rights}`).join(", ") + ", the rest None" : "all None"}).`);
    calls.push(call(base, { type: "add", value: ruleValue(rule) }));
    return out({ intent: { type: "new-rule", rule } });
  }

  if (!roles.length) return out({ error: "--role is required" });
  const m = findRule(rules, { roles, xpathHas: change.xpathHas, xpathIs: change.xpathIs, noXPath: change.noXPath });
  if (m.error) return out(m);
  const r = m.rule;
  const others = r.moduleRoles.filter((x) => !roles.includes(x));
  notes.push(`MATCHED ${describeRule(r)}`);
  if (others.length) notes.push(`ALSO AFFECTS: this rule also holds ${others.join(", ")}; the change applies to them too`);
  const rp = `${base}/${r.index}`;
  const key = ruleKey(r);
  const steps = (what) => [`${STEPS_OPEN(module, entity)}, select the rule with roles ${r.moduleRoles.join(", ")} and XPath ${r.xPathConstraint || "(none)"}, Edit`, what, "OK, then save (Ctrl+S)"];
  // whole-rule remove and re-add with the change, offered only where remove rule works
  const reAdd = (intent) => {
    if (!caps.removeRule) return;
    const after = applyIntent(rules, intent).find((x) => x.index === r.index);
    fallback.push(call(base, { type: "remove", index: r.index }), call(base, { type: "add", value: ruleValue(after) }));
  };

  // a change to the XPath or roles must not give the rule the same roles + XPath as another rule
  const keyClash = (intent) => {
    const after = applyIntent(rules, intent).find((x) => x.index === r.index);
    const clash = rules.filter((x) => x.index !== r.index && ruleKey(x) === ruleKey(after));
    return clash.length ? out({ error: `DUPLICATE: after the change this rule would have roles + XPath ${ruleKey(after)}, the same as another rule`, candidates: clash }) : null;
  };
  switch (change.type) {
    case "member-rights": {
      if (!RIGHTS.includes(change.rights)) return out({ error: "--rights must be None, ReadOnly or ReadWrite" });
      const f = findMembers(r, change.members ?? [], entityQ);
      if (f.error) return out(f);
      const intent = { type: "member-rights", ruleKey: key, members: f.found.map((x) => x.name), rights: change.rights };
      const already = f.found.filter((x) => r.members[x.index].accessRights === change.rights);
      if (already.length) notes.push(`ALREADY: ${already.map((x) => x.name).join(", ")} already ${change.rights}`);
      if (caps.setMemberRights) {
        for (const x of f.found) calls.push(call(`${rp}/memberAccesses/${x.index}/accessRights`, { type: "set", value: change.rights }));
        reAdd(intent);
      } else studioProSteps.push(...steps(`In the member grid set ${f.found.map((x) => x.name.split(".").pop()).join(", ")} to ${change.rights === "None" ? "None" : change.rights === "ReadOnly" ? "Read" : "Read, Write"}`));
      return out({ intent });
    }
    case "default-rights": {
      if (!RIGHTS.includes(change.rights)) return out({ error: "--default-rights must be None, ReadOnly or ReadWrite" });
      const intent = { type: "default-rights", ruleKey: key, rights: change.rights };
      if (caps.setDefaultRights) { calls.push(call(`${rp}/defaultMemberAccessRights`, { type: "set", value: change.rights })); reAdd(intent); }
      else studioProSteps.push(...steps(`Set "Default rights for new members" to ${change.rights}`));
      return out({ intent });
    }
    case "xpath": {
      if (change.xpath == null || change.xpath === true) return out({ error: "--xpath needs a value" });
      const intent = { type: "xpath", ruleKey: key, xpath: change.xpath };
      const dup = keyClash(intent); if (dup) return dup;
      calls.push(call(`${rp}/xPathConstraint`, { type: "set", value: change.xpath }));
      return out({ intent });
    }
    case "create": case "delete": {
      const field = change.type === "create" ? "allowCreate" : "allowDelete";
      calls.push(call(`${rp}/${field}`, { type: "set", value: change.value }));
      return out({ intent: { type: change.type, ruleKey: key, value: change.value } });
    }
    case "add-role": {
      const role = qualifyRole(change.role, module);
      if (!role.startsWith(`${module}.`)) return out({ error: `FOREIGN ROLE: ${role} is not a ${module} role` });
      if (r.moduleRoles.includes(role)) return out({ error: `ALREADY: ${describeRule(r)} already holds ${role}` });
      const intentA = { type: "add-role", ruleKey: key, role };
      const dupA = keyClash(intentA); if (dupA) return dupA;
      notes.push(`ACCESS GROWS: ${role} gains what this rule grants`);
      calls.push(call(`${rp}/moduleRoles`, { type: "add", value: role }));
      return out({ intent: { type: "add-role", ruleKey: key, role } });
    }
    case "remove-role": {
      const role = qualifyRole(change.role, module);
      const i = r.moduleRoles.indexOf(role);
      if (i < 0) return out({ error: `NOT IN RULE: ${role} is not in ${describeRule(r)}`, candidates: [r] });
      const dupR = keyClash({ type: "remove-role", ruleKey: key, role }); if (dupR) return dupR;
      if (r.moduleRoles.length === 1) notes.push("LAST ROLE: removing it leaves a rule that applies to no one");
      calls.push(call(`${rp}/moduleRoles`, { type: "remove", index: i }));
      return out({ intent: { type: "remove-role", ruleKey: key, role } });
    }
    default: return out({ error: `unknown change ${change.type}` });
  }
}

// Differences between two rule lists, keyed by roles + XPath (a key seen twice is key#2, by position), members by
// name (a duplicate entry is name#2). Each: { id, text }; id compares content, text is for people.
export function diffRules(before, after) {
  const keyed = (rs) => { const n = {}; const m = new Map(); for (const r of rs) { const k = ruleKey(r); n[k] = (n[k] ?? 0) + 1; m.set(n[k] > 1 ? `${k}#${n[k]}` : k, r); } return m; };
  const content = (r) => JSON.stringify({ c: r.allowCreate, d: r.allowDelete, dr: r.defaultMemberAccessRights, doc: r.documentation, m: r.members.map((x) => [x.member, x.accessRights]) });
  const a = keyed(before), b = keyed(after), out = [];
  for (const [k, r] of a) if (!b.has(k)) out.push({ id: `removed ${k} ${content(r)}`, text: `rule removed: ${k}` });
  for (const [k, r] of b) if (!a.has(k)) out.push({ id: `added ${k} ${content(r)}`, text: `rule added: ${k}` });
  for (const [k, ra] of a) {
    const rb = b.get(k); if (!rb) continue;
    for (const f of ["allowCreate", "allowDelete", "defaultMemberAccessRights", "documentation"]) {
      if (ra[f] !== rb[f]) out.push({ id: `${k} ${f} ${JSON.stringify(ra[f])}>${JSON.stringify(rb[f])}`, text: `${k}: ${f} ${JSON.stringify(ra[f])} -> ${JSON.stringify(rb[f])}` });
    }
    const mem = (r) => { const n = {}; const m = new Map(); for (const x of r.members) { n[x.member] = (n[x.member] ?? 0) + 1; m.set(n[x.member] > 1 ? `${x.member}#${n[x.member]}` : x.member, x.accessRights); } return m; };
    const ma = mem(ra), mb = mem(rb);
    for (const n of new Set([...ma.keys(), ...mb.keys()])) {
      const x = ma.get(n) ?? "(absent)", y = mb.get(n) ?? "(absent)";
      if (x !== y) out.push({ id: `${k} member ${n} ${x}>${y}`, text: `${k}: member ${n} ${x} -> ${y}` });
    }
  }
  return out;
}

// check: what moved live versus what the intent should have moved.
// Returns { changed, unexpected, missing, ok }.
export function checkRules(snapshotRules, intent, liveRules) {
  const expected = diffRules(snapshotRules, applyIntent(snapshotRules, intent));
  const actual = diffRules(snapshotRules, liveRules);
  const ids = new Set(actual.map((d) => d.id)), want = new Set(expected.map((d) => d.id));
  const changed = actual.filter((d) => want.has(d.id));
  const unexpected = actual.filter((d) => !want.has(d.id));
  const missing = expected.filter((d) => !ids.has(d.id));
  // rule order: the rules present on both sides, in their order; a change is information, not a failure
  const order = (rs, other) => { const o = new Set(other.map(ruleKey)); return rs.map(ruleKey).filter((k) => o.has(k)); };
  const ob = order(snapshotRules, liveRules), oa = order(liveRules, snapshotRules);
  const moved = JSON.stringify(ob) === JSON.stringify(oa) ? [] : [{ text: `rule order changed: ${oa.map((k) => ob.indexOf(k)).join(", ")} (snapshot positions, in live order)` }];
  return { changed, unexpected, missing, moved, ok: !unexpected.length && !missing.length };
}

// The error check's answer: clean only on "No errors found." (anything else, including a failed call, is not clean).
export const errorCheckClean = (text) => /No errors found\./.test(String(text ?? ""));
// ped_check_errors arguments for one domain model: filters on 11.15, documents on 11.12 (as check-all.mjs).
export function errorCheckArgs(shape, module) {
  return shape === "documents"
    ? { documents: [{ documentType: "DomainModels$DomainModel", documentName: module }] }
    : { filters: { documentType: "DomainModels$DomainModel", documentNamePrefix: module } };
}
