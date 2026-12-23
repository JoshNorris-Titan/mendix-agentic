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

// Which change is a call (Claude) and which is Studio Pro steps (Josh), per version, from SPB-015. 11.12.6 and
// 11.15.0 (any build suffix) did everything; 11.12.2 refused remove rule, set default rights and set member rights,
// so there those three go by retiring the rule instead (SPB-032): set its XPath to RETIRED_XPATH, which matches no
// object, set allowCreate/allowDelete false where they are true (an XPath doesn't limit create), then, for a rights
// change, add a corrected copy at the end of the list. The retired rule keeps its roles (a rule with no roles is a
// Studio Pro error, "No module role(s) selected") and grants nothing; Josh deletes it in Studio Pro when he likes.
// Retire only on an entity known to be persistent (a non-persistent rule takes no XPath); otherwise, and when a retired
// rule with the same roles already exists (two would share roles + XPath), it is Josh's Studio Pro step.
// Every other version is untested, so every change there is Josh's Studio Pro step (no call that may half-land).
// security.md's per-version table says the same; test/access-rules.test.mjs compares the two.
export const RETIRED_XPATH = "[false()]";
// Persistent? From a read of the entity's own generalization: NoGeneralization holds `persistable`. A read that shows
// none of its fields says nothing: null (the /entities list on 11.12.6 gives only its $Type, for stored and never-stored
// entities alike, SPB-275), so access-rules.mjs reads /entities/N/generalization. Other fields there without
// `persistable`: the default, true. A specialization inherits it from its parent, which this read doesn't show: null.
export function persistableOf(entity) {
  const g = entity?.generalization;
  if (g && typeof g === "object" && /NoGeneralization$/.test(String(g.$Type ?? ""))) return typeof g.persistable === "boolean" ? g.persistable : Object.keys(g).some((k) => !k.startsWith("$")) ? true : null;
  if (!g || g === "") return entity?.persistable === false ? false : entity?.persistable === true ? true : null;
  return null;
}
export const isRetired = (r) => squash(r.xPathConstraint) === squash(RETIRED_XPATH);
export const CHANGES = ["new-rule", "remove-rule", "xpath", "create", "delete", "add-role", "remove-role", "default-rights", "member-rights"];
const PARTIAL_11122 = new Set(["new-rule", "xpath", "create", "delete", "add-role", "remove-role"]);
export function versionCaps(version) {
  const v = String(version ?? "").trim();
  const m = v.match(/^(\d+)\.(\d+)\.(\d+)/);
  const tested = !!(m && +m[1] === 11 && ((+m[2] === 12 && +m[3] === 6) || (+m[2] === 15 && +m[3] === 0)));
  const is11122 = !!(m && +m[1] === 11 && +m[2] === 12 && +m[3] === 2);
  // 11.17.0 (SPB-071): every change over the connection as a script (scriptFor), except taking a role off a rule: a
  // role list holds names, which a script can't remove one of (remove needs an element id; a list can't be set)
  const is1117 = !!(m && +m[1] === 11 && +m[2] === 17 && +m[3] === 0);
  if (is1117) {
    const call = Object.fromEntries(CHANGES.map((c) => [c, c !== "remove-role"]));
    return {
      version: v, tested: true, level: "11.17", script: true, call,
      removeRule: true, setDefaultRights: true, setMemberRights: true, retire: false,
      note: "Studio Pro 11.17 can't take a module role off a rule over the connection (a role list has no handle to remove by), so that change is a Studio Pro step for Josh (SPB-071)",
    };
  }
  const call = Object.fromEntries(CHANGES.map((c) => [c, tested || (is11122 && PARTIAL_11122.has(c))]));
  return {
    version: v || "unknown",
    tested,
    level: tested ? "full" : is11122 ? "11.12.2" : "untested",
    call,
    removeRule: call["remove-rule"],
    setDefaultRights: call["default-rights"],
    setMemberRights: call["member-rights"],
    retire: is11122,
    note: tested ? null : is11122
      ? `Studio Pro 11.12.2 refuses remove rule, set default rights and set member rights (SPB-015); those go by retiring the rule: its XPath set to ${RETIRED_XPATH} (no rows), a corrected copy added (SPB-032)`
      : `Studio Pro ${v || "(version unknown)"} is untested for access-rule writes: every change is a Studio Pro step for Josh (SPB-015)`,
  };
}

// An entity read's generalization, interpreted conservatively. No generalization-ish field, or one that is empty or a
// NoGeneralization, is none. A Generalization naming its parent is a specialization. Anything else is unknown, and
// the first-rule path refuses it (the read shape is proven only for an entity without one: SPB-017 live run).
export function generalizationOf(entity) {
  const keys = Object.keys(entity ?? {}).filter((k) => /generali[sz]/i.test(k));
  if (!keys.length) return { none: true };
  let found = null;
  for (const k of keys) {
    const g = entity[k];
    if (g == null || g === "") continue;
    if (typeof g === "object" && /NoGeneralization/.test(String(g.$Type ?? ""))) continue;
    if (typeof g === "string" && /NoGeneralization/.test(g)) continue;
    if (typeof g === "object" && /\$Generalization$/.test(String(g.$Type ?? "")) && typeof g.generalization === "string" && g.generalization) { found = g.generalization; continue; }
    return { unknown: `${k}: ${JSON.stringify(g).slice(0, 120)}` };
  }
  return found ? { parent: found } : { none: true };
}

// After a first rule (snapshot had no rules): the landed rule's members against the entity's own members now.
// Returns UNEXPECTED texts for members Studio Pro added that the plan didn't send, or a count that differs.
export function firstRuleMemberCheck(intentRule, liveRules, entityMembersNow) {
  const out = [];
  const live = liveRules.find((r) => ruleKey(r) === ruleKey(intentRule));
  if (!live) return out;
  const sent = new Set(intentRule.members.map((m) => m.member));
  for (const m of live.members) if (!sent.has(m.member)) out.push(`${ruleKey(live)}: member ${m.member} landed but the plan didn't send it`);
  if (live.members.length !== entityMembersNow.length) out.push(`${ruleKey(live)}: ${live.members.length} members landed; the entity has ${entityMembersNow.length} attributes and owned associations`);
  return out;
}

// Every member an entity's first rule must list, from the entity itself (no rule to copy from): its attributes and
// the associations it owns (parent), plus owner-Both associations where it is the child. Names as the rules hold
// them (SPB-015 evidence): attribute "Mod.Entity.Attr", association "Mod.Assoc". An association's parent/child may
// read as a name, a qualified name, "$id(/entities/N)" or the entity's id, so all of those count.
export function entityMembers({ module, entity, entityIndex, entityId, attributes = [], associations = [] }) {
  const me = new Set([entity, `${module}.${entity}`, `$id(/entities/${entityIndex})`, entityId].filter(Boolean).map(String));
  const ref = (x) => (x && typeof x === "object" ? [x.name, x.qualifiedName, x.$ID, x.id].filter(Boolean).map(String) : [String(x ?? "")]);
  const is = (x) => ref(x).some((s) => me.has(s));
  const members = attributes.map((a) => ({ member: `${module}.${entity}.${a.name}`, kind: "attribute", accessRights: "None" }));
  for (const a of associations) {
    const parent = a.parent ?? a.parentEntity, child = a.child ?? a.childEntity;
    if (is(parent) || (is(child) && String(a.owner) === "Both")) {
      const name = String(a.name).includes(".") ? String(a.name) : `${module}.${a.name}`;
      if (!members.some((m) => m.member === name)) members.push({ member: name, kind: "association", accessRights: "None" });
    }
  }
  return members;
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
// A retired rule (XPath RETIRED_XPATH, SPB-032) is passed over when another rule also matches; alone, or named with
// --xpath-is "[false()]", it is matched like any other.
export function findRule(rules, { roles, xpathHas, xpathIs, noXPath }) {
  let c = rules.filter((r) => roles.every((x) => r.moduleRoles.includes(x)));
  const byRole = c;
  if (noXPath) c = c.filter((r) => !squash(r.xPathConstraint));
  else if (typeof xpathIs === "string") c = c.filter((r) => squash(r.xPathConstraint) === squash(xpathIs));
  else if (xpathHas != null && xpathHas !== true) c = c.filter((r) => squash(r.xPathConstraint).includes(squash(xpathHas)));
  if (c.length > 1 && c.some((r) => !isRetired(r))) c = c.filter((r) => !isRetired(r));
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
  if (intent.type === "remove-rule") return rs.filter((_, i) => i !== at).map((x, i) => ({ ...x, index: i }));
  // 11.12.2 (SPB-032): the rule's XPath becomes RETIRED_XPATH; a rights change adds the corrected copy at the end
  if (intent.type === "retire") {
    const copy = intent.replace ? applyIntent(rs, intent.replace)[at] : null;
    r.xPathConstraint = RETIRED_XPATH;
    r.allowCreate = false;
    r.allowDelete = false;
    return copy ? [...rs, { ...copy, index: rs.length }] : rs;
  }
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

const rightsWord = (x) => (x === "None" ? "None" : x === "ReadOnly" ? "Read" : "Read, Write");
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

  // an entity that is never stored (non-persistable): Mendix takes no row constraint (CE0006) and no member without
  // access (CE0073) in its rules. Checked only once project security is on (seen on 11.12.6), so refused here (SPB-275)
  const neverStored = ctx.persistable === false;
  const NO_ROW_CONSTRAINT = `NEVER STORED: ${entityQ} isn't stored, so its rules take no row constraint (Mendix refuses one, CE0006)`;

  const inherits = ctx.persistable == null && ctx.generalization
    ? `${entityQ} inherits from ${ctx.generalization}, and this doesn't read whether that is stored. If it is never stored, Mendix refuses a row constraint (CE0006) and a member with None (CE0073) here, reported only once project security is on: check the parent first, and write such a rule by hand (security.md)` : "";
  if (inherits && (change.type === "new-rule" || (change.type === "xpath" && squash(change.xpath)) || (change.type === "member-rights" && change.rights === "None")))
    notes.push(`NOTE: ${inherits}`);

  if (change.type === "new-rule") {
    if (!roles.length) return out({ error: "--new-rule needs --role A[,B]" });
    const noXPath = change.xpath == null || !squash(change.xpath);
    if (neverStored && !noXPath) return out({ error: `${NO_ROW_CONSTRAINT}; leave --xpath out` });
    if (!neverStored && (change.xpath === true || noXPath)) return out({ error: "--new-rule needs --xpath \"[...]\" (house style: every rule on stored data has a row constraint)" + (ctx.persistable === true ? "" : `; ${entityQ} isn't known to be stored or never stored (a specialization, or the read didn't say), so it is treated as stored`) + (inherits ? `. ${inherits}` : "") });
    let template = rules[0];
    if (!template) {
      if (ctx.generalizationUnknown) return out({ error: `UNKNOWN GENERALIZATION: ${entityQ} has no rule yet and its generalization field can't be read (${ctx.generalizationUnknown}); write the first rule by hand (security.md, rule 4)` });
      if (ctx.generalization) return out({ error: `SPECIALIZATION: ${entityQ} has no rule yet and inherits from ${ctx.generalization}; its inherited members can't be listed from this entity. Write the first rule by hand (security.md, rule 4)` + (inherits ? `. ${inherits}` : "") });
      if (!ctx.entityMembers?.length) return out({ error: `NO MEMBERS: ${entityQ} has no rule and no attributes or associations were read` });
      template = { index: "(none yet)", moduleRoles: roles, xPathConstraint: "", members: ctx.entityMembers };
      notes.push(`FIRST RULE: member list built from ${entityQ}'s own attributes and owned associations (${ctx.entityMembers.length})`);
    }
    // never stored: every member has to be named, so the entity's own list counts too, not only what rule 0 happens to list
    if (neverStored && rules.length) {
      const own = ctx.entityMembers ?? [];
      if (!own.length) return out({ error: `NO MEMBERS: ${entityQ} isn't stored, so its rule must name every member, and its own attributes or associations weren't read` });
      template = { ...template, members: [...template.members, ...own].filter((m, i, all) => all.findIndex((x) => x.member === m.member) === i) };
    }
    const set = new Set(change.members ?? []);
    const named = findMembers(template, [...set], entityQ);
    if (named.error) return out(named);
    const names = new Set(named.found.map((f) => f.name));
    if (names.size && !RIGHTS.includes(change.rights)) return out({ error: "--member needs --rights None|ReadOnly|ReadWrite" });
    if (neverStored) {
      const left = change.rights === "None" ? template.members.map((m) => m.member) : template.members.map((m) => m.member).filter((n) => !names.has(n));
      if (left.length) return out({ error: `NEVER STORED: ${entityQ} isn't stored, and Mendix refuses a member with no access there (CE0073), so every member needs --rights ReadOnly or ReadWrite: missing ${left.join(", ")}. Name them all; when they differ, add the rule with ReadOnly, then widen one with --member <name> --rights ReadWrite${caps.call["member-rights"] ? "" : " (on this Studio Pro version that second step is a Studio Pro step for Josh: put it in the plan)"}. A member the role mustn't see belongs on another entity`, candidates: template.members.map((m) => m.member) });
    }
    const rest = names.size < template.members.length;
    const rule = {
      moduleRoles: roles, xPathConstraint: neverStored ? "" : change.xpath, allowCreate: false, allowDelete: false,
      defaultMemberAccessRights: "None", documentation: change.documentation ?? "",
      members: template.members.map((m) => ({ member: m.member, kind: m.kind, accessRights: names.has(m.member) ? change.rights : "None" })),
    };
    if (rules.some((r) => ruleKey(r) === ruleKey(rule))) return out({ error: `DUPLICATE: a rule with roles + XPath ${ruleKey(rule)} already exists`, candidates: rules.filter((r) => ruleKey(r) === ruleKey(rule)) });
    if (template.members.some((m, i) => template.members.findIndex((x) => x.member === m.member) !== i)) notes.push(`NOTE: rule 0's member list has a duplicate entry; check the new rule's members after the write`);
    notes.push(`New rule: no create, no delete, default rights for new members None, ${rule.members.length} members (${names.size ? [...names].map((n) => `${n} ${change.rights}`).join(", ") + (rest ? ", the rest None" : "") : "all None"}).`);
    if (caps.call["new-rule"]) calls.push(call(base, { type: "add", value: ruleValue(rule) }));
    else studioProSteps.push(`${STEPS_OPEN(module, entity)}, New`, `Module roles: ${roles.join(", ")}; XPath: ${neverStored ? "none (the entity isn't stored)" : change.xpath}; Allow creating new objects and Allow deleting existing objects off; Default rights for new members: None`,
      `Member grid: ${names.size ? [...names].map((n) => `${n.split(".").pop()} ${rightsWord(change.rights)}`).join(", ") + (rest ? ", every other member None" : "") : "every member None"}`, "OK, then save (Ctrl+S)");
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
  // 11.12.2: set the rule's XPath to RETIRED_XPATH (it then grants nothing), then add the corrected copy
  // Returns the intent, or null when retiring isn't safe here (then the caller gives Josh Studio Pro steps).
  const retire = (replace) => {
    if (ctx.persistable !== true) { notes.push(`NO RETIRE: ${entityQ} is ${ctx.persistable === false ? "non-persistent (its rules take no XPath)" : "not known to be persistent (a specialization, or the read didn't say)"}; Studio Pro steps for Josh instead`); return null; }
    if (isRetired(r)) { notes.push(`NO RETIRE: ${describeRule(r)} is already retired; Studio Pro steps for Josh instead`); return null; }
    const twin = rules.filter((x) => x.index !== r.index && isRetired(x) && [...x.moduleRoles].sort().join() === [...r.moduleRoles].sort().join());
    if (twin.length) { notes.push(`NO RETIRE: a retired rule with roles ${r.moduleRoles.join(", ")} already exists (${twin.map(describeRule).join("; ")}); two would share roles + XPath. Josh deletes it first, or does this change in Studio Pro`); return null; }
    notes.push(`RETIRE (Studio Pro ${caps.version} can't change or remove a rule in place): the rule's XPath becomes ${RETIRED_XPATH}${r.allowCreate || r.allowDelete ? " and create/delete are switched off" : ""}, so it keeps its roles and grants nothing${replace ? "; then a copy with the change is added at the end of the rule list" : ""}. Tell Josh: the retired rule (roles ${r.moduleRoles.join(", ")}, XPath ${RETIRED_XPATH}) can be deleted in Studio Pro whenever he likes; nothing depends on it`);
    calls.push(call(`${rp}/xPathConstraint`, { type: "set", value: RETIRED_XPATH }));
    if (r.allowCreate) calls.push(call(`${rp}/allowCreate`, { type: "set", value: false }));
    if (r.allowDelete) calls.push(call(`${rp}/allowDelete`, { type: "set", value: false }));
    if (replace) calls.push(call(base, { type: "add", value: ruleValue(applyIntent(rules, replace).find((x) => x.index === r.index)) }));
    return { type: "retire", ruleKey: key, ...(replace ? { replace } : {}) };
  };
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
  // a house-rule exception (create/delete true, no row constraint, default rights above None) needs a stated reason
  const needException = (what) => {
    const why = typeof change.exception === "string" ? change.exception.trim() : "";
    if (!why) return out({ error: `HOUSE RULE: ${what} breaks the house rules; it needs --exception "<reason>" (named in the approved plan)` });
    notes.push(`EXCEPTION: ${what}: ${why}`);
    return null;
  };
  let ri = null;
  switch (change.type) {
    case "member-rights": {
      if (!RIGHTS.includes(change.rights)) return out({ error: "--rights must be None, ReadOnly or ReadWrite" });
      if (neverStored && change.rights === "None") return out({ error: `NEVER STORED: ${entityQ} isn't stored, and Mendix refuses a member with no access there (CE0073); use ReadOnly or ReadWrite, or move the member to another entity` });
      const f = findMembers(r, change.members ?? [], entityQ);
      if (f.error) return out(f);
      const intent = { type: "member-rights", ruleKey: key, members: f.found.map((x) => x.name), rights: change.rights };
      const already = f.found.filter((x) => r.members[x.index].accessRights === change.rights);
      if (already.length) notes.push(`ALREADY: ${already.map((x) => x.name).join(", ")} already ${change.rights}`);
      if (already.length === f.found.length && !caps.setMemberRights) return out({ error: `NOTHING TO CHANGE: every named member is already ${change.rights} in ${describeRule(r)}` });
      if (caps.setMemberRights) {
        for (const x of f.found) calls.push(call(`${rp}/memberAccesses/${x.index}/accessRights`, { type: "set", value: change.rights }));
        reAdd(intent);
      } else if (caps.retire && (ri = retire(intent))) return out({ intent: ri });
      else studioProSteps.push(...steps(`In the member grid set ${f.found.map((x) => x.name.split(".").pop()).join(", ")} to ${rightsWord(change.rights)}`));
      return out({ intent });
    }
    case "default-rights": {
      if (!RIGHTS.includes(change.rights)) return out({ error: "--default-rights must be None, ReadOnly or ReadWrite" });
      if (change.rights !== "None") { const e = needException(`default rights ${change.rights}`); if (e) return e; }
      const intent = { type: "default-rights", ruleKey: key, rights: change.rights };
      if (r.defaultMemberAccessRights === change.rights && !caps.setDefaultRights) return out({ error: `NOTHING TO CHANGE: ${describeRule(r)} already has default rights ${change.rights}` });
      if (caps.setDefaultRights) { calls.push(call(`${rp}/defaultMemberAccessRights`, { type: "set", value: change.rights })); reAdd(intent); }
      else if (caps.retire && (ri = retire(intent))) return out({ intent: ri });
      else studioProSteps.push(...steps(`Set "Default rights for new members" to ${change.rights}`));
      return out({ intent });
    }
    case "xpath": {
      if (change.xpath == null || change.xpath === true) return out({ error: "--xpath needs a value" });
      if (neverStored && squash(change.xpath)) return out({ error: `${NO_ROW_CONSTRAINT}; there is nothing to set (--xpath "" clears one that is there)` });
      if (!squash(change.xpath) && !neverStored) { const e = needException("an empty XPath (no row constraint)"); if (e) return e; }
      if (squash(change.xpath) === squash(RETIRED_XPATH)) return out({ error: `RESERVED XPATH: ${RETIRED_XPATH} marks a retired rule (SPB-032); to switch a rule off use --remove-rule` });
      const intent = { type: "xpath", ruleKey: key, xpath: change.xpath };
      const dup = keyClash(intent); if (dup) return dup;
      if (caps.call.xpath) calls.push(call(`${rp}/xPathConstraint`, { type: "set", value: change.xpath }));
      else studioProSteps.push(...steps(`XPath tab: replace the constraint with ${change.xpath || "(empty)"}`));
      return out({ intent });
    }
    case "create": case "delete": {
      const field = change.type === "create" ? "allowCreate" : "allowDelete";
      if (change.value === true) { const e = needException(`${field} true`); if (e) return e; }
      if (caps.call[change.type]) calls.push(call(`${rp}/${field}`, { type: "set", value: change.value }));
      else studioProSteps.push(...steps(`${change.type === "create" ? "Allow creating new objects" : "Allow deleting existing objects"}: ${change.value ? "on" : "off"}`));
      return out({ intent: { type: change.type, ruleKey: key, value: change.value } });
    }
    case "add-role": {
      const role = qualifyRole(change.role, module);
      if (!role.startsWith(`${module}.`)) return out({ error: `FOREIGN ROLE: ${role} is not a ${module} role` });
      if (r.moduleRoles.includes(role)) return out({ error: `ALREADY: ${describeRule(r)} already holds ${role}` });
      const intentA = { type: "add-role", ruleKey: key, role };
      const dupA = keyClash(intentA); if (dupA) return dupA;
      notes.push(`ACCESS GROWS: ${role} gains what this rule grants`);
      if (caps.call["add-role"]) calls.push(call(`${rp}/moduleRoles`, { type: "add", value: role }));
      else studioProSteps.push(...steps(`Module roles: tick ${role}`));
      return out({ intent: { type: "add-role", ruleKey: key, role } });
    }
    case "remove-role": {
      const role = qualifyRole(change.role, module);
      const i = r.moduleRoles.indexOf(role);
      if (i < 0) return out({ error: `NOT IN RULE: ${role} is not in ${describeRule(r)}`, candidates: [r] });
      const dupR = keyClash({ type: "remove-role", ruleKey: key, role }); if (dupR) return dupR;
      if (r.moduleRoles.length === 1) notes.push("LAST ROLE: removing it leaves a rule that applies to no one");
      if (caps.call["remove-role"]) calls.push(call(`${rp}/moduleRoles`, { type: "remove", index: i }));
      else studioProSteps.push(...steps(`Module roles: untick ${role}`));
      return out({ intent: { type: "remove-role", ruleKey: key, role } });
    }
    case "remove-rule": {
      notes.push(`REMOVE: the rule with roles ${r.moduleRoles.join(", ")} and XPath ${r.xPathConstraint || "(none)"} goes; what it granted those roles goes with it unless another rule grants it`);
      if (caps.call["remove-rule"]) calls.push(call(base, { type: "remove", index: r.index }));
      else if (caps.retire && (ri = retire(null))) return out({ intent: ri });
      else studioProSteps.push(`${STEPS_OPEN(module, entity)}, select the rule with roles ${r.moduleRoles.join(", ")} and XPath ${r.xPathConstraint || "(none)"}`, "Delete", "Save (Ctrl+S)");
      return out({ intent: { type: "remove-rule", ruleKey: key } });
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

// ---------- Studio Pro 11.17: the plan's calls as one script (SPB-071) ----------
// 11.17 has no ped_* tools: every write is a Lisp script (lisp_run_script), addressed by element id from a read, not by
// index. buildPlan still speaks in 11.15's ped_update_document calls (paths into the domain model); scriptFor turns
// them into one update of the module's domain model, in order (an update saves only when all of it succeeds), then the
// error check. ids: { entity, rules: [ruleId by index], members: [[memberId by index] by rule index] }.
const lstr = (s) => `"${String(s ?? "").replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
export function ruleLisp(v) {
  const members = (v.memberAccesses || []).map((m) => `(${m.attribute ? `:attribute ${lstr(m.attribute)}` : `:association ${lstr(m.association)}`} :accessRights ${lstr(m.accessRights)})`).join(" ");
  // every field sent: the constructor's default rights for new members is ReadWrite (11.17.0, as on 11.15)
  return `(AccessRule (${(v.moduleRoles || []).map(lstr).join(" ")}) ${v.allowCreate ? "true" : "false"} ${v.allowDelete ? "true" : "false"} ${lstr(v.defaultMemberAccessRights)} (${members}) ${lstr(v.xPathConstraint)} ${lstr(v.documentation)})`;
}
export function scriptFor(calls, { module, ids }) {
  const ops = calls.map(({ args }) => {
    const [{ path: p, operation: o }] = args.operations;
    const m = /^\/entities\/\d+\/accessRules(?:\/(\d+)(?:\/(.+))?)?$/.exec(p);
    if (!m) throw new Error(`no 11.17 form for ${p}`);
    const [, ri, rest] = m;
    if (ri == null) {
      if (o.type === "add") return `(insert (into (id "${ids.entity}") accessRules) ${ruleLisp(o.value)})`;
      if (o.type === "remove") return `(remove (id "${ids.rules[o.index]}"))`;
    } else {
      const rule = ids.rules[Number(ri)];
      const mm = /^memberAccesses\/(\d+)\/accessRights$/.exec(rest ?? "");
      if (mm && o.type === "set") return `(set (id "${ids.members[Number(ri)][Number(mm[1])]}") :accessRights ${lstr(o.value)})`;
      if (rest === "moduleRoles" && o.type === "add") return `(insert (into (id "${rule}") moduleRoles) ${lstr(o.value)})`;
      if (["xPathConstraint", "defaultMemberAccessRights"].includes(rest) && o.type === "set") return `(set (id "${rule}") :${rest} ${lstr(o.value)})`;
      if (["allowCreate", "allowDelete"].includes(rest) && o.type === "set") return `(set (id "${rule}") :${rest} ${o.value ? "true" : "false"})`;
    }
    throw new Error(`no 11.17 form for ${o.type} on ${p}`);
  });
  return `(update DomainModels$DomainModel ${module}\n${ops.map((x) => ` ${x}`).join("\n")})\n(check-errors :type DomainModels$DomainModel :document ${module})\n`;
}
