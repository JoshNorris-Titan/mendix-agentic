// The project itself (SPB-269): who is on the team and what they may do, the technical contact, making a project and deleting one.
// lib/portal.mjs plans, shows and runs these like any other change; `t` is described at the top of lib/portal-deploy.mjs.
//
//   * Every change is sent once. When its answer is lost, only looking follows, and what isn't seen is said to be unknown.
//   * The plan names the person, what they may do now and what they may do then. It says plainly when it is Josh himself, or the last
//     one with full rights. Mendix has no "who am I": it lists somebody's projects only to that person (or a Mendix Admin), so
//     that is asked for each member. When that gives nothing, the plan says Claude can't tell.
//   * Mendix knows a team member by a number and an environment's rights by an e-mail address, and links the two nowhere.
//   * Making a project has no app to be locked to. Its connection has none either (lib/portal.mjs, creating), so it can't reach one.
//   * Deleting one needs its exact name typed (lib/portal-yes.mjs), and is refused for an app on a licensed node.
import { UUID, errorCode, day, final, is, no, unsure, until } from "./portal-deploy.mjs";
import { bare } from "./portal-hide.mjs";
import { flat } from "./portal-yes.mjs";
export const PERSON = /^[^\r\n]{1,200}$/;
export const EMAIL = /^[^\s@]{1,100}@[^\s@]{1,100}$/;
export const ROLE = /^[^\r\n]{1,200}$/;
export const YES_NO = /^(?:yes|no)$/i;
// what Mendix takes: letters, digits, _, - and spaces in a name, no punctuation in a description
export const NAME = /^\w[\w -]{0,98}\w$|^\w$/;
export const ABOUT = /^[^\r\n&<>"'/=@:()[\]{}+!#$%^*|~`,;?\\]{1,400}$/;

// ---- who is there ----
export const one = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
export async function teamOf(t) {
  const p = await t.read("project");
  const members = (p.members ?? []).map((m) => ({ id: m.userId, name: one(m.fullName) || "someone without a name", company: m.account?.accountName ?? null, active: m.isActive !== false,
    roleId: m.role?.roleId ?? null, role: m.role?.roleName ?? null, viaTeam: is(m.assignmentSource, "team") }));
  if (!members.length) no("Mendix didn't show who is on this project's team.");
  return { id: p.projectId, name: p.name, company: p.account?.accountName ?? "the project's own company", account: p.account?.accountId ?? null, contact: p.technicalContact ?? null, members };
}
async function rolesOf(t, account) {
  if (!account) no("Mendix didn't say which company this project is of, so its roles can't be listed.");
  const j = await t.read("roles", { account });
  if (!Array.isArray(j?.items)) { const e = new Error("Mendix didn't give a list of roles."); e.refuse = e.noList = true; throw e; }
  return Object.assign([...j.items], j.more ? { more: j.more } : {});   // `more`: these may not be all
}
// Whether Mendix lists this project among someone's: true, false once the whole list was seen, null when it couldn't all be seen.
async function listed(t, user, project) {
  for (let offset = 0; offset < 1000;) {
    const j = await t.read("person-projects", { user, offset: String(offset) }), items = j?.items, total = j?.page?.totalElements;
    if (!Array.isArray(items)) return null;
    if (items.some((x) => is(x.projectId, project))) return true;
    offset += items.length;
    if (!items.length || (total !== undefined && offset >= total)) return false;
  }
  return null;
}
// { id, admin }: which member Josh is and whether he is a Mendix Admin; null for what can't be told. An Admin sees everyone's list, so
// the one member whose list opens is Josh only when another member's was refused. `opens`: a member whose list the token may see.
export async function whoAmI(t, team) {
  const seen = [], active = team.members.filter((m) => m.active), people = active.slice(0, 60);
  let failed = people.length < active.length;
  const ask = async (m) => { try { const x = await listed(t, m.id, team.id); if (x) seen.push(m.id); else if (x === null) failed = true; } catch (e) { if (e.code === "NO-TOKEN") throw e; if (unsure(e)) failed = true; } };   // a plain no: it isn't him
  for (let i = 0; i < people.length; i += 5) await Promise.all(people.slice(i, i + 5).map(ask));
  const opens = people.find((m) => seen.includes(m.id))?.id ?? null;
  if (seen.length > 1) return { id: null, admin: true, opens };
  return seen.length === 1 && !failed && people.length > 1 ? { id: seen[0], admin: false, opens } : { id: null, admin: null, opens };
}
// The project can't be read any more. 404 says it is gone (or out of his sight). A 401 or 403 may as well be the token: then the list
// of a member the token could see before has to open still, without this project in it.
async function outOfSight(t, e, opens, project) {
  if (e.status === 404) return true;
  if (![401, 403].includes(e.status) || !opens) throw e;
  return (await listed(t, opens, project)) === false ? true : undefined;
}
const named = (m) => `${m.name} (number ${m.id})`;
function pick(team, who) {
  const hits = team.members.filter((m) => is(UUID.test(who) ? m.id : m.name, who));
  if (hits.length === 1) return hits[0];
  return no(hits.length ? `more than one person on the team is called ${who}; name them by number: ${hits.map((m) => `${m.id} (${m.role ?? "no role"}, ${m.company ?? "no company"})`).join(", ")}.` : `nobody on the team is called "${who}". On it: ${team.members.map((m) => m.name).join(", ")}.`);
}
function pickRole(roles, want) {
  const hits = roles.filter((r) => is(UUID.test(want) ? r.roleId : r.roleName, want));
  if (hits.length === 1) return hits[0];
  return no(hits.length ? `more than one role is called ${want}; name it by its number: ${hits.map((r) => r.roleId).join(", ")}.` : `there is no role "${want}". There are: ${roles.map((r) => r.roleName).join(", ")}.${roles.more ? ` That may not be all: ${roles.more}.` : ""}`);
}

// ---- what a role lets someone do ----
const yes = (x) => x === true || String(x).toLowerCase() === "true";
const list = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}` : xs[0]);
const ENV_FLAGS = { hasTransportRights: "deploy", hasBackupAccess: "handle backups", hasMonitoringAccess: "see logs and alerts", hasApiRights: "use a token", hasManageRights: "change permissions" };
function onEnvironments(role, type) {
  const x = (role.environmentPermissions ?? []).find((e) => is(e.environmentType, type));
  if (!x) return "not said";
  if (is(x.accessType, "no_access")) return "nothing";
  const can = Object.entries(ENV_FLAGS).filter(([k]) => yes(x[k])).map(([, w]) => w);
  return can.length ? list(can) : is(x.accessType, "access") ? "access" : "nothing";
}
export function rightsOf(role) {
  if (!role) return "Mendix didn't say what this role may do";
  const can = [[role.hasRepositoryAccess, "change the app"], [role.hasCloudAccess, "open the environments"], [role.hasStoryAccess, "work with stories and feedback"], [role.hasInvitationRights, "invite people"]].filter(([x]) => yes(x)).map(([, w]) => w);
  return `${yes(role.isAdministrator) ? "FULL RIGHTS over the project. " : ""}May ${can.length ? list(can) : "only look"}. On test environments: ${onEnvironments(role, "non_production")}. On Production: ${onEnvironments(role, "production")}`;
}
const roleOf = (roles, m) => roles?.find((r) => is(r.roleId, m.roleId)) ?? null;
const full = (roles, m) => { const r = roleOf(roles, m); return r ? yes(r.isAdministrator) : null; };
// whether this person is the only one left with full rights: true, false, or null when a role can't be seen
function lastFull(team, roles, m) {
  if (full(roles, m) === false) return false;
  const others = team.members.filter((x) => x.active && x.id !== m.id).map((x) => full(roles, x));
  return others.includes(true) ? false : full(roles, m) === null || others.includes(null) ? null : true;
}
const names = (team, roles) => team.members.filter((m) => m.active && full(roles, m)).map((m) => m.name);
const whoCan = (xs) => list([...xs, "a Mendix Admin of the company"]);
// what is said about Josh himself and the last one with full rights
const warnings = (f, what) => [
  ...(f.self ? [`THIS IS YOU, Josh: ${what}`] : f.self === null ? [`Claude can't tell which member you are. If ${f.person.name} is you: ${what}`] : []),
  ...(f.rolesMore ? [`The list of roles may not be whole: ${f.rolesMore}. So what a role lets someone do, and who has full rights, may be missing here`] : []),
  ...(f.last ? [`${f.person.name} is the LAST person with full rights over this project; after this nobody on the team has them`] : f.last === null ? ["Claude couldn't see whether anyone else has full rights over this project"] : []),
];
const isMe = (me, m) => (me.id ? is(me.id, m.id) : null);
async function look(t, person, needRoles = true) {
  const team = await teamOf(t);
  let roles = null;
  try { roles = await rolesOf(t, team.account); } catch (e) {
    // a company shows its roles to its own people only
    if (e.code === "NO-TOKEN" || (!e.refuse && unsure(e)) || (e.noList && needRoles)) throw e;
    if (needRoles) no(`Mendix doesn't show you the roles of ${team.company}, the company this project is of (${e.message}), so Claude can't say what a role would let someone do. Who can do this: someone from ${team.company} with full rights over the project, or a Mendix Admin there, in the Portal under Access Management.`);
  }
  const me = await whoAmI(t, team);
  const mine = me.id && team.members.find((m) => m.id === me.id);
  return { team, roles, me, m: person && pick(team, person), my: mine && roleOf(roles, mine) };
}
const byTeam = (m) => m.viaTeam && no(`${m.name} is on this project through a Mendix team, not by themselves. Only a Mendix Admin changes that, in Control Center.`);

// ---- sending it once ----
async function once(t, doing, send, seen, { done, can, minutes = 2 }) {
  let answer = null, lost = null;
  try { answer = await t.step(doing, send); } catch (e) {
    if (!unsure(e)) return { ok: false, line: `${e.message}. Nothing was changed.${[401, 403].includes(e.status) && can ? ` Who can do this: ${typeof can === "function" ? can(e) : can}.` : ""}` };
    lost = e.message;
  }
  try {
    const now = await t.step("Check", () => until(t, minutes, "Seeing the change", () => seen(answer)));
    return { ok: true, ...done(answer, now) };
  } catch (e) {
    return { ok: false, line: `${e.message}.${lost ? ` An answer from Mendix was lost on the way: ${lost}. It isn't known whether the change was made, and nothing was sent twice` : " Mendix took the change, but it wasn't seen"}. Look at the team and its permissions before trying again.` };
  }
}

// ---- add ----
export async function prepareAdd(t, v) {
  const { team, roles, me, my } = await look(t), role = pickRole(roles, v.role), there = team.members.find((m) => is(m.id, v.person));
  if (there) no(`${there.name} is on the team already, as ${there.role ?? "a member without a role"}. To change that, use member-role.`);
  if (my && !me.admin && !yes(my.hasInvitationRights)) no(`your role here (${my.roleName}) may not invite people. Who can: ${whoCan(team.members.filter((m) => m.active && yes(roleOf(roles, m)?.hasInvitationRights)).map((m) => m.name))}.`);
  return { args: { ...v, role: role.roleId }, name: team.name, company: team.company, person: { id: v.person, name: one(v.name) }, role: { name: role.roleName, rights: rightsOf(role) },
    can: whoCan(names(team, roles)), before: t.journal().findLast((l) => is(l.invited, v.person))?.at ?? null };
}
export const addSays = (v, f) => [
  `Add ${named(f.person)} to the team, as ${f.role.name}`,
  "They may do now: nothing in this project",
  `They may do then: ${f.role.rights}`,
  "The name is the one given here. Mendix shows whose number it is only once they are on the team",
  `If ${f.person.name} isn't from ${f.company}, Mendix sends them an INVITATION by e-mail, and they are on the team once they accept it (within 14 days). Someone from ${f.company} is on it at once`,
  ...(f.before ? [`An invitation went to them from here on ${day(f.before)}; this may send another`] : []),
];
export async function runAdd(t, v, env, f) {
  const onIt = async () => (await teamOf(t)).members.find((m) => is(m.id, v.person));
  let invited = false;
  const r = await once(t, "Add to the team", async () => {
    const a = await t.part("member-new", { person: v.person, role: v.role });
    if (a.status === 202) { invited = true; t.note({ step: "Add to the team", result: "invitation sent", invited: v.person }); }
    return a;
  }, async () => (await onIt()) ?? (invited ? null : undefined), { can: f.can, done: (a, m) => ({ line: m ? `${named(m)} is on the team, as ${m.role ?? f.role.name}.` : `Mendix sent ${f.person.name} an invitation. They aren't on the team until they accept it; it can be taken back in the Portal, under Access Management.`, m }) });
  const { m, ...said } = r;
  if (m && !is(m.name, f.person.name)) return { ok: false, line: `THE NAMES DIFFER: that number is ${m.name}, not ${f.person.name}. ${m.name} is on the team now, as ${m.role ?? f.role.name}. If that is the wrong person, remove them.` };
  if (m && !is(m.roleId, v.role)) return { ok: false, line: `${m.name} is on the team, but as ${m.role ?? "a member without a role"}, not ${f.role.name}.` };
  return said;
}

// ---- remove ----
export async function prepareRemove(t, v) {
  const { team, roles, me, m } = await look(t, v.person, false); byTeam(m);
  if (team.members.length === 1) no(`${m.name} is the only person on this project. Mendix keeps the last one; a project nobody needs is deleted instead.`);
  return { args: { person: m.id }, id: team.id, name: team.name, person: { id: m.id, name: m.name, company: m.company }, role: m.role ?? "no role", rights: rightsOf(roleOf(roles, m)), self: isMe(me, m), last: lastFull(team, roles, m), ...(roles?.more ? { rolesMore: roles.more } : {}),
    contact: is(team.contact?.userId, m.id), can: whoCan(names(team, roles)) };
}
export const removeSays = (v, f) => [
  `Remove ${named(f.person)}${f.person.company ? ` of ${f.person.company}` : ""} from the team`,
  `They may do now, as ${f.role}: ${f.rights}`,
  "They may do then: nothing in this project",
  ...warnings(f, "you lose this project, Claude can't do anything in it for you any more, and only someone else can let you back in"),
  ...(f.last ? ["Mendix's documentation says it refuses that. Give someone else full rights first"] : []),
  ...(f.contact ? ["They are the technical contact. For a licensed app Mendix refuses this until someone else is"] : []),
];
export const runRemove = (t, v, env, f) => once(t, "Remove from the team", () => t.part("member-gone", { person: v.person }), async () => {
  let team;
  try { team = await teamOf(t); } catch (e) { if (f.self) return outOfSight(t, e, v.person, f.id); throw e; }   // he isn't on it, so he can't see it
  return team.members.some((m) => is(m.id, v.person)) ? undefined : true;
}, { can: f.can, done: () => ({ line: `${f.person.name} isn't on the team any more.` }) });

// ---- another role ----
export async function prepareRole(t, v) {
  const { team, roles, me, m, my } = await look(t, v.person), role = pickRole(roles, v.role); byTeam(m);
  if (is(m.roleId, role.roleId)) no(`${m.name} is ${role.roleName} already.`);
  if (my && !me.admin && !yes(my.isAdministrator)) no(`your role here (${my.roleName}) may not change someone's role. Who can: ${whoCan(names(team, roles))}.`);
  return { args: { person: m.id, role: role.roleId }, name: team.name, person: { id: m.id, name: m.name }, old: { name: m.role ?? "no role", rights: rightsOf(roleOf(roles, m)) }, role: { name: role.roleName, rights: rightsOf(role) },
    self: isMe(me, m), last: yes(role.isAdministrator) ? false : lastFull(team, roles, m), ...(roles.more ? { rolesMore: roles.more } : {}), can: whoCan(names(team, roles)) };
}
export const roleSays = (v, f) => [
  `Change the role of ${named(f.person)} from ${f.old.name} to ${f.role.name}`,
  `They may do now: ${f.old.rights}`,
  `They may do then: ${f.role.rights}`,
  "What was set for them on an environment by hand may change with the role; Mendix doesn't document it, so it is looked at afterwards",
  ...warnings(f, "what you, and so Claude, may do here changes too, and you may not be able to change it back yourself"),
];
export const runRole = (t, v, env, f) => once(t, "Change the role", () => t.part("member-change", { person: v.person, role: v.role }),
  async () => (is((await teamOf(t)).members.find((m) => is(m.id, v.person))?.roleId, v.role) ? true : undefined),
  { can: f.can, done: () => ({ line: `${f.person.name} is ${f.role.name} now; it was ${f.old.name}.` }) });

// ---- what someone may do on an environment ----
export const RIGHTS = { deploy: ["canDeployApp", "deploy"], backups: ["canManageBackups", "handle backups"], alerts: ["canViewAlerts", "see alerts"], api: ["canAccessAPI", "use a token"], logs: ["canViewLogs", "read logs"], manage: ["canManagePrivileges", "change permissions"] };
const known = (x) => (x === undefined || x === null || x === "" ? null : yes(x));
async function rightsOn(t, envName) {
  const rows = new Map(), j = await t.read("permissions", {}, envName), contact = typeof j.technicalContact === "string" ? j.technicalContact : j.technicalContact?.userId ?? null;
  for (const p of j.permissions ?? []) if (p?.member?.userId) rows.set(String(p.member.userId).toLowerCase(), { email: String(p.member.userId), can: Object.fromEntries(Object.entries(RIGHTS).map(([k, [f]]) => [k, known(p[f])])) });
  return { rows, contact, more: j.more ?? null };
}
export const canSay = (can) => {
  const l = (x) => Object.entries(RIGHTS).filter(([k]) => can[k] === x).map(([, [, w]]) => w);
  return `${l(true).length ? list(l(true)) : "nothing"}${l(null).length ? ` (Mendix didn't say: ${l(null).join(", ")})` : ""}`;
};
export async function prepareRights(t, v, env) {
  const asked = Object.keys(RIGHTS).filter((k) => v[k]);
  if (!asked.length) no(`name what changes: ${Object.keys(RIGHTS).map((k) => `--${k} yes|no`).join(", ")}.`);
  const { rows, contact, more } = await rightsOn(t, env.name), row = rows.get(v.person.toLowerCase());
  if (!row && more) no(`${v.person} isn't among the people Mendix listed for ${env.name}, but ${more}. Look in the Portal.`);
  if (!row) no(`${env.name} has no permissions for ${v.person}. It has them for: ${[...rows.values()].map((r) => r.email).join(", ") || "nobody"}. Someone is listed once their role may open the environments.`);
  const next = { ...row.can, ...Object.fromEntries(asked.map((k) => [k, is(v[k], "yes")])) };
  // these are sent together, so none is left to a guess; who may change permissions goes along only when it changes (a 403 otherwise)
  const manage = next.manage !== row.can.manage, open = Object.keys(next).filter((k) => next[k] === null && k !== "manage");
  if (open.length) no(`Mendix didn't say whether ${v.person} has: ${open.join(", ")}. Say what those should be too.`);
  if (Object.keys(next).every((k) => next[k] === row.can[k])) no(`${row.email} has exactly those permissions on ${env.name} already.`);
  const me = t.email(), mine = me && rows.get(me.toLowerCase()), boss = me && contact ? is(me, contact) : null;
  const can = whoCan(manage ? [contact ?? "the technical contact"] : [...new Set([contact ?? "the technical contact", ...[...rows.values()].filter((r) => r.can.manage).map((r) => r.email)])]);
  const barred = !!mine && boss === false && (manage || mine.can.manage === false), admin = barred ? (await whoAmI(t, await teamOf(t))).admin : null;
  if (barred && admin === false) no(`you (${mine.email}) may not change ${manage ? "who may change permissions" : "permissions"} on ${env.name}. Who can: ${can}.`);
  return { args: { person: row.email, ...Object.fromEntries(asked.map((k) => [k, v[k].toLowerCase()])) }, name: (await t.app())?.name ?? null, email: row.email, now: row.can, next, more, self: me && (mine || boss) ? is(me, row.email) : null, contact: is(contact, row.email), manage, unclear: barred && admin === null, only: whoCan([contact ?? "the technical contact"]), can };
}
export const rightsSays = (v, f) => [
  `Change what ${f.email} may do on ${v.env}`,
  `They may do now: ${canSay(f.now)}`,
  `They may do then: ${canSay(f.next)}`,
  ...(f.self ? ["THIS IS YOU, Josh: what Claude may do there with your token changes with it"] : f.self === null ? ["Claude can't tell whether this is your own account"] : []),
  ...(f.unclear ? [`Your own permissions there don't let you change this, and Claude can't tell whether you are a Mendix Admin, who may. Who can: ${f.can}`] : []),
  ...(f.contact ? ["They are the technical contact, who may do everything on the environments whatever is set here"] : []),
  ...(f.more ? [`The list of who has access there may not be whole: ${f.more}. Whether someone else's permissions changed too is only checked for those`] : []),
  ...(f.next.manage && !f.now.manage ? ["They can then change everyone's permissions there, except who else may"] : []),
];
const same = (a, b) => Object.keys(RIGHTS).every((k) => a?.[k] === b?.[k]);
export async function runRights(t, v, env, f) {
  const before = (await rightsOn(t, env.name)).rows, key = f.email.toLowerCase(), send = Object.keys(RIGHTS).filter((k) => k !== "manage" || f.manage);
  const r = await once(t, "Change the permissions", () => t.part("rights-change", { person: f.email, ...Object.fromEntries(send.map((k) => [k, String(f.next[k])])) }), async () => {
    const { rows } = await rightsOn(t, env.name);
    return same(rows.get(key)?.can, f.next) ? rows : undefined;
  }, { can: (e) => (/only technical contact/i.test(e.body ?? "") ? f.only : f.can), done: (a, rows) => ({ rows }) });
  if (!r.ok) {
    let now = null;
    try { now = (await rightsOn(t, env.name)).rows.get(key); } catch { /* said above: look first */ }
    return { ...r, line: `${r.line}${now ? ` ${f.email} may do this there now: ${canSay(now.can)}.` : ""}` };
  }
  // only this person was sent; Mendix's documentation doesn't say that the others stay as they were
  const moved = [...before].filter(([k, x]) => k !== key && !same(r.rows.get(k)?.can, x.can));
  if (moved.length) return { ok: false, line: `${f.email} on ${env.name}: ${canSay(f.next)}. BUT OTHERS CHANGED TOO. They had: ${moved.map(([, x]) => `${x.email}: ${canSay(x.can)}`).join("; ")}. Put those back.` };
  return { ok: true, line: `${f.email} may now do this on ${env.name}: ${canSay(f.next)}. It was: ${canSay(f.now)}.` };
}

// ---- the technical contact ----
export async function prepareContact(t, v) {
  const app = await t.app(), old = app?.technicalContact;
  if (is(app?.licenseType, "free")) no("this is a free app: Mendix lets nobody change its technical contact.");
  if (!old?.userId) no("Mendix didn't say who the technical contact is now.");
  if (is(old.userId, v.person)) no(`${v.person} is the technical contact already.`);
  const first = (await t.environments())[0], { rows, more } = first ? await rightsOn(t, first.name) : { rows: new Map() }, row = rows.get(v.person.toLowerCase());
  if (rows.size && !row && more) no(`${v.person} isn't among the people Mendix listed for ${first.name}, but ${more}. Look in the Portal.`);
  if (rows.size && !row) no(`${v.person} isn't in the list of people with access to the environments, and Mendix takes only a team member. In it: ${[...rows.values()].map((r) => r.email).join(", ")}.`);
  const team = await teamOf(t), me = await whoAmI(t, team), email = t.email();
  const holds = is(email, old.userId) || (me.id && team.contact?.userId ? is(me.id, team.contact.userId) : null), can = whoCan([`${old.name ?? old.userId} (${old.userId}, who holds it now)`]);
  if (!me.admin && holds === false) no(`you can't change the technical contact. Who can: ${can}.`);
  return { args: { person: row?.email ?? v.person }, name: app.name, old: { email: old.userId, name: old.name ?? old.userId }, was: row ? canSay(row.can) : "unknown", first: first?.name ?? null, holds, admin: me.admin === true, can };
}
export const contactSays = (v, f) => [
  `Make ${v.person} the technical contact, instead of ${f.old.name} (${f.old.email})`,
  `${v.person} may do now${f.first ? `, on ${f.first}` : ""}: ${f.was}`,
  `${v.person} may do then: everything on every environment, decide who else may change permissions, and handle the licence; Mendix sends them the alerts`,
  `${f.old.name} may do now: all of that. Then: only what is set for them on each environment`,
  ...(f.holds ? ["THAT IS YOU, Josh: after this only the new one, or a Mendix Admin, can give it back"] : !f.admin ? [`Claude can't tell whether you may do this. Who can: ${f.can}`] : []),
];
export const runContact = (t, v, env, f) => once(t, "Change the technical contact", () => t.part("contact-change", { person: v.person }),
  async () => (is((await t.read("cloud-app"))?.technicalContact?.userId, v.person) ? true : undefined),
  { can: f.can, done: () => ({ line: `${v.person} is the technical contact now; it was ${f.old.name} (${f.old.email}).` }) });

// ---- make a project ----
// Every project of the company, or, when Mendix doesn't give that list, the apps it hosts for Josh. `sure`: a project just made is in it.
async function projects(t, pages = 30) {
  let account = null, first = null;
  try { first = (await t.part("company", {}))?.items ?? null; } catch (e) {
    // Mendix answers with the address of the list, which has the company's number in it. Only that number is used.
    if (e.status !== 308) { if (e.code === "NO-TOKEN" || unsure(e)) throw e; } else account = String(e.location ?? "").match(/\/accounts\/([\w-]{1,100})\/projects(?:[?#]|$)/)?.[1] ?? null;
  }
  const all = new Map(), walk = async (get) => {
    for (let i = 0, offset = 0; i < pages; i++) { const items = await get(String(offset)), had = all.size; for (const x of items) all.set(x.id, x); offset += items.length; if (all.size === had) return true; }
    return false;   // there are more than were looked at
  };
  const mine = (x) => ({ id: x.projectId, name: x.name, by: x.createdBy?.fullName ?? null });
  if (account) try { const whole = await walk(async (offset) => ((await t.part("company-projects", { account, offset })).items ?? []).map(mine)); return { sure: true, whole, all: [...all.values()] }; } catch (e) { if (unsure(e)) throw e; all.clear(); }
  if (first?.length) return { sure: true, whole: false, all: first.map(mine) };
  const whole = await walk(async (offset) => ((await t.part("my-apps", { offset })).apps ?? []).map((x) => ({ id: x.id, name: x.name, by: null })));
  return { sure: false, whole, all: [...all.values()] };
}
const called = (l, name) => l.all.filter((x) => is(one(x.name), one(name)));
const jobState = (j) => { const s = String(j?.status ?? j?.state ?? "").toLowerCase(), id = j?.projectId ?? j?.project_id ?? null; return { done: (s === "completed" || !s) && UUID.test(id ?? "") ? id : null, failed: s === "failed", why: bare(one(j?.errorMessage ?? j?.error_message)).slice(0, 300) }; };
const HOUR = 3600000;
// every project made from here under this name, the newest first, each with what was noted of it last
const madeOf = (log, name) => [...new Map(log.filter((l) => l.create?.state === "made" && is(one(l.create.name), one(name))).map((l) => [l.create.id, l.create])).values()].reverse();
const lastOf = (log, name) => log.findLast((l) => l.create && is(one(l.create.name), one(name)))?.create ?? null;
const hosting = async (t, id) => { try { const x = await t.part("new-hosting", { project: id }); return x?.subdomain ? x : null; } catch (e) { if ([400, 404].includes(e.status)) return null; throw e; } };
// The project made from this folder: { here } with its name now, { gone: true }, or neither when that can't be told. The list of projects may
// not be readable, so the journal counts until Mendix shows it is gone: a 404, or, when the answer is only a no, the company's whole list
// without it (Josh's own list only shows that he isn't on it). Soon after making it either may only mean "not yet".
async function madeHere(t, last, list) {
  try { return { here: one((await t.part("new-project", { project: last.id }))?.name) || last.as || true }; } catch (e) {
    if (e.code === "NO-TOKEN") throw e;
    if (!last.seen && Date.now() - Date.parse(last.at) <= HOUR) return {};
    if (e.status === 404) return { gone: true };
    return { gone: [401, 403].includes(e.status) && list.sure && list.whole && !list.all.some((x) => is(x.id, last.id)) };
  }
}
// Made already, and only its free environment is missing: that alone is planned. Mendix gives a project one at most.
async function finish(t, v, id, at, now) {
  if (await hosting(t, id)) no(`${v.name} was made from here already, on ${day(at)}: it is project ${id}${now ? `, called "${now}" now` : ""}, and it has its environment. Use that one, or another name.`);
  return { title: "Make the free environment", name: now ?? v.name, finish: id, at, now };
}
export async function prepareCreate(t, v) {
  const bad = [...new Set([v.name, v.description ?? ""].flatMap((s) => t.forbidden(s)))];
  if (bad.length) no(`the name or description has ${bad.map((w) => `"${w}"`).join(", ")} in it, which this project doesn't allow in the Portal. Word it differently.`);
  const list = await projects(t), free = is(v.free, "yes"), log = t.journal(), last = lastOf(log, v.name), past = [];
  // A project made from here. When it is there nothing else is made: this stops, or gives the plan for its environment alone. When it was
  // renamed (its name was seen before, and is another now) or is gone, the name is free again, and the plan says so (`past`).
  const known = async (x, was) => {
    const m = await madeHere(t, x, list), now = typeof m.here === "string" && !is(m.here, one(v.name)) ? m.here : null;
    if (m.here && (!x.as || is(m.here, one(x.as)))) { if (free) return finish(t, v, x.id, x.at, now); no(`${was}${now ? `, called "${now}" now` : ""}. Use that one, or another name. If only its free environment is missing: the same with --free yes asks for that alone.`); }
    if (!m.here && !m.gone) no(`${was}, and Mendix doesn't show whether it is still there. Josh looks in the Portal. If it is there, or that isn't clear: use that one, and try again later if something is missing. Only if he saw that it is gone: make this one from another empty folder.`);
    past.push({ id: x.id, renamed: m.here ?? null });
    return null;
  };
  for (const made of madeOf(log, v.name)) { const only = await known(made, `${v.name} was made from here already, on ${day(made.at)}: it is project ${made.id}`); if (only) return only; }
  // an earlier try from this folder that never said how it ended: did Mendix make it after all?
  const open = last?.state === "sent" ? last : null;
  let ended = false;
  if (open?.job) {
    let j = null;
    try { j = jobState(await t.part("create-job", { job: open.job })); } catch (e) { if (unsure(e)) throw e; }
    if (j?.done) { const only = await known({ id: j.done, at: open.at }, `an earlier try did make ${v.name}: it is project ${j.done}`); if (only) return only; }
    if (j && !j.done && !j.failed) no(`Mendix is still making ${v.name} from an earlier try. Wait, then look at the projects in the Portal.`);
    ended = !!j;
  }
  const there = called(list, v.name);
  if (there.length) no(`there is already a project called ${v.name} (${there.map((x) => `${x.id}${x.by ? `, made by ${x.by}` : ""}`).join("; ")}). Use that one, or another name.`);
  if (open && !ended && Date.now() - Date.parse(open.at) < HOUR) no(`an earlier try to make ${v.name}, at ${day(open.at)}, was never seen to end, and it isn't in the list yet. Look in the Portal; it isn't tried again within an hour.`);
  return { name: "a new project", sure: list.sure, whole: list.whole, earlier: ended ? null : open?.at ?? null, past, over: ["sent", "made"].includes(last?.state) ? last.at : null };
}
export const createSays = (v, f) => (f.finish ? [
  `Make the free app environment of "${v.name}" (${f.finish}), the project made from this folder on ${day(f.at)}${f.now ? `. It is called "${f.now}" now` : ""}`,
  "The project itself isn't made again and doesn't change",
  "The environment stays empty until the first build",
] : [
  `Make a new Mendix project called "${v.name}"${v.description ? `, described as "${v.description}"` : ""}`,
  "It starts as Mendix's blank web app, on the newest version Mendix makes it with, in your company, with you as its only member with full rights",
  is(v.free, "yes") ? "It also gets a free app environment. That one stays empty until the first build" : "It gets no environment",
  "No existing project is touched",
  ...(f.earlier ? [`An earlier try at ${day(f.earlier)} never said how it ended, and no project of that name was found. LOOK IN THE PORTAL FIRST: this could make a second one`] : []),
  ...f.past.map((x) => (x.renamed ? `The project made from here before under this name (${x.id}) is called "${x.renamed}" now. It stays as it is` : `Mendix doesn't show the project made from here before under this name (${x.id}) any more, so it is taken as deleted. If it is still there, this makes a second one`)),
  ...(f.sure && f.whole ? [] : ["Claude couldn't see the whole list of projects, so one with this name may exist already"]),
]);
const again = "It can be asked for by itself: plan the same create with --free yes from this folder. Or Josh presses Publish for this project in Studio Pro, which makes it too";
// Asked for once. `out` is what is said about the project first.
async function freeEnvironment(t, v, id, out) {
  let said = null, gone = null;
  try { said = await t.step("Make the free environment", () => t.part("free-app", { project: id })); }
  catch (e) { if (!unsure(e) && errorCode(e) !== "APPLICATION_ALREADY_EXISTS") return { ok: false, line: `${out.join(" ")} It has NO environment: ${e.message}. ${again}.` }; gone = e.message; }
  try { const a = await t.step("Check the environment", () => until(t, 5, "Seeing the environment", async () => (await hosting(t, id)) ?? undefined)); out.push(`Its free app environment is there${said?.Url ? `: ${said.Url}` : ` (${a.subdomain})`}, empty until the first build.`); }
  catch (e) { return { ok: false, line: `${out.join(" ")} Whether it has its free environment isn't known${gone ? ` (${gone})` : ""}: ${e.message}. It wasn't asked for twice. ${again}; planning it looks first.` }; }
  return { ok: true, line: out.join("\n") };
}
export async function runCreate(t, v, env, f) {
  if (f.finish) return freeEnvironment(t, v, f.finish, [`${f.now ?? v.name} is project ${f.finish}.`]);
  const mark = (result, state, more = {}) => t.note({ step: "Make the project", result, create: { name: v.name, state, at: new Date().toISOString(), ...more } });
  const stop = (line) => ({ ok: false, line });
  let before, id = null, job = null, lost = null;
  try { before = await projects(t); } catch (e) { return stop(`${e.message}. Nothing was sent, so nothing was made.`); }
  if (called(before, v.name).length) return stop(`There is a project called ${v.name} by now. Nothing was sent, so nothing was made.`);
  // Two runs at the same moment: one at a time gets past here, and the second finds the first one's note.
  const clash = await t.alone(() => {
    const l = lastOf(t.journal(), v.name);
    if (l && ["sent", "made"].includes(l.state) && l.at !== f.over) return `${v.name} is being made, or was made, by another run from this folder`;
    mark("about to be sent", "sent"); return null;
  });
  if (clash !== null) return stop(`${clash ?? "Another run in this folder is about to make a project"}. Nothing was sent, so this one made nothing.`);
  try { job = (await t.step("Ask for the project", () => t.part("create-start", { name: v.name, ...(v.description ? { description: v.description } : {}) })))?.jobId ?? null; } catch (e) {
    if (!unsure(e)) { mark("refused by Mendix", "refused"); return stop(`${e.message}. Nothing was made.`); }
    lost = e.message;
  }
  if (job) {
    mark("taken by Mendix", "sent", { job });
    try {
      id = await t.step("Wait for Mendix", () => until(t, 15, "Making the project", async () => {
        const j = jobState(await t.part("create-job", { job }));
        if (j.failed) throw final(`Mendix couldn't make the project${j.why ? `: ${j.why}` : ""}`);
        return j.done ?? undefined;
      }));
    } catch (e) {
      if (e.final) { mark("failed", "failed"); return stop(`${e.message}. Nothing was made, as far as Mendix says.`); }
      lost = e.message;
    }
  } else lost ??= "Mendix took it but gave no number for it";
  if (!id) {
    // how it ended isn't known: look for it before anything else, and never ask again
    const had = new Set(before.all.map((x) => x.id));
    try { id = await t.step("Look for the project", () => until(t, 5, "Finding the project", async () => { const x = called(await projects(t, 2), v.name).filter((p) => !had.has(p.id)); return x.length === 1 ? x[0].id : undefined; })); }
    catch (e) { return stop(`${lost}. ${e.message}. It isn't known whether ${v.name} was made, and it wasn't asked for twice. Look at the projects in the Portal before anything else.`); }
  }
  mark("made", "made", { id });
  const out = [`${v.name} is project ${id}. Its repository: https://git.api.mendix.com/${id}.git`];
  try {
    const p = await t.step("Check", () => until(t, 3, "Seeing the project", () => t.part("new-project", { project: id })));
    mark("seen", "made", { id, seen: true, ...(p.name ? { as: p.name } : {}) }); if (!is(p.name, v.name)) out.push(`Mendix calls it "${p.name}".`);
  }
  catch (e) { return stop(`${out[0]}. Mendix says it was made, but it couldn't be looked at: ${e.message}.${is(v.free, "yes") ? ` Its free environment wasn't asked for. ${again}. That works once Mendix shows the project; until then it is refused.` : ""}`); }
  return is(v.free, "yes") ? freeEnvironment(t, v, id, out) : { ok: true, line: out.join("\n") };
}

// ---- delete the project ----
export async function prepareGone(t) {
  const team = await teamOf(t);
  if (!team.name || team.name !== flat(team.name) || team.name.includes("\\")) no("this project's name can't be typed exactly, so it is deleted in the Portal.");
  let app = null;
  try { app = await t.app(); } catch (e) { if (![400, 404].includes(e.status)) throw e; }   // not hosted
  if (app && !is(app.licenseType, "free")) no(is(app.licenseType, "licensed") ? "this app is on a licensed node, and Mendix doesn't let such a project be deleted this way. Its licence has to come off it first." : "Mendix didn't say whether this app is on a licensed node, so it isn't deleted from here.");
  const envs = app ? await t.environments() : [];
  return { name: team.name, id: team.id, opens: (await whoAmI(t, team)).opens, people: team.members.length, envs: envs.map((e) => e.name) };
}
export const goneSays = (v, f) => [
  `DELETE the whole project ${f.name} (${f.id})`,
  "Its code repository goes too, with every commit and branch on Mendix's server",
  f.envs.length ? `So does its app in the cloud (${f.envs.join(", ")}), with all its data, files and backups` : "It has no app in the cloud that Claude can see",
  `So do its stories and feedback. ${f.people === 1 ? "The one person on the team loses" : `All ${f.people} people on the team lose`} it`,
  "It CAN'T BE UNDONE",
  "An app on a licensed node can't be deleted this way; Mendix refuses it",
  "The copy on this machine stays, but it has nowhere to be pushed to",
];
export async function runGone(t, v, env, f) {
  let lost = null;
  try { await t.step("Delete the project", () => t.part("project-gone", {})); } catch (e) {
    if (!unsure(e)) return { ok: false, line: `${e.message}. Mendix refused it, so nothing was deleted.${e.status === 409 ? " It does that for an app on a licensed node." : ""}` };
    lost = e.message;
  }
  try {
    await t.step("Check", () => until(t, 10, "Deleting", async () => { try { await t.read("project"); return undefined; } catch (e) { return outOfSight(t, e, f.opens, f.id); } }));
    return { ok: true, line: `${f.name} is gone, and its repository with it. The copy on this machine is still there.` };
  } catch (e) { return { ok: false, line: `${e.message}. ${lost ? `An answer from Mendix was lost on the way: ${lost}. It isn't known whether it was deleted` : "Mendix took the delete, but it wasn't seen to be gone"}, and it wasn't sent twice. Look in the Portal.` }; }
}

// ---- the list ----
const isFree = async (t) => { try { return is((await t.read("cloud-app"))?.licenseType, "free"); } catch { return false; } };
/** The team with its roles, and what each may do on each environment. `t` is an open connection. */
export async function people(t) {
  const team = await teamOf(t), me = await whoAmI(t, team);
  let roles = null, envs = [], hosted = true;
  try { roles = await rolesOf(t, team.account); } catch (e) { if (e.code === "NO-TOKEN") throw e; }
  try { envs = await t.environments(); } catch (e) { if (e.code === "NO-TOKEN") throw e; hosted = false; }
  const on = [];
  for (const e of envs) try { const { rows, contact, more } = await rightsOn(t, e.name); on.push({ env: e.name, production: e.production, contact, people: [...rows.values()], ...(more ? { more } : {}) }); } catch (x) { if (x.code === "NO-TOKEN") throw x; on.push({ env: e.name, production: e.production, why: x.status === 404 && (await isFree(t)) ? "a free app has no permissions per environment" : `couldn't be read: ${x.message}` }); }
  return { project: team.name, company: team.company, contact: team.contact?.fullName ?? null, hosted, me: t.email(),
    team: team.members.map((m) => ({ ...m, you: isMe(me, m), rights: roles ? rightsOf(roleOf(roles, m)) : null })), roles: roles?.map((r) => ({ id: r.roleId, name: r.roleName, rights: rightsOf(r) })) ?? null, ...(roles?.more ? { rolesMore: roles.more } : {}), environments: on };
}
export const peopleSay = (r) => [
  `The team of ${r.project} (${r.company}): ${r.team.length}`,
  ...r.team.map((m) => `  - ${m.name}${m.you ? " (you)" : ""}, ${m.role ?? "no role"}${m.company && m.company !== r.company ? `, from ${m.company}` : ""}${m.viaTeam ? ", through a Mendix team" : ""}${m.active ? "" : ", NOT ACTIVE"}: number ${m.id}`),
  ...(r.team.some((m) => m.you) ? [] : ["  Which of them you are couldn't be told."]),
  `Technical contact: ${r.contact ?? "none shown"}`,
  "", "The roles:", ...(r.roles ? r.roles.map((x) => `  - ${x.name}: ${x.rights}`) : ["  Mendix didn't show them."]), ...(r.rolesMore ? [`  NOT ALL: ${r.rolesMore}.`] : []),
  "", "What each may do per environment (Mendix lists these by e-mail address, and doesn't link them to the team):",
  ...(!r.environments.length ? [r.hosted ? "  There is no environment." : "  Mendix showed no environments."] : r.environments.flatMap((e) => [`  ${e.env}${e.production ? " (Production)" : ""}:`, ...(e.why ? [`    ${e.why}`] : e.people.map((p) => `    - ${p.email}${is(p.email, r.me) ? " (you)" : ""}${is(p.email, e.contact) ? " (technical contact)" : ""}: ${canSay(p.can)}`)), ...(e.more ? [`    NOT ALL: ${e.more}.`] : [])])),
];
