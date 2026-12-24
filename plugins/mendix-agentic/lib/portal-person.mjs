// Finding someone's Mendix number by name (SPB-288). Mendix lets only its Admins look a number up, but the members of the projects Josh is
// on carry theirs. This is the one read that goes to other projects than this one's app, so it is narrow:
//   * Only for a person who was named. The answer holds the people who match, never a project's team and never which project they were on.
//   * It only looks. Adding the person is member-add, planned and shown like any change to people's access.
//   * A hands-off run can't do it (lib/portal.mjs, read).
//   * At most PROJECTS projects, AT_ONCE at a time; it stops when Mendix says it is too much.
// Mendix's documentation gives a member no e-mail address (Projects API v2, get_project_members). One in the answer is used and shown;
// without any, looking for an address stops after the first projects and says why.
import { UUID, is, no } from "./portal-deploy.mjs";
import { EMAIL, one, teamOf, whoAmI } from "./portal-project.mjs";
export const PROJECTS = 100, AT_ONCE = 4, SHOWN = 10;
const OTHERWISE = "Other ways to the number: the person or someone else who shares a project with them has it from the same list, or a Mendix Admin of their company looks it up. Or Josh invites them by e-mail in the Portal, under Access Management, which needs no number";

const words = (s) => String(s).normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const mailOf = (m) => [m.email, m.emailAddress].find((x) => typeof x === "string" && EMAIL.test(x)) ?? null;

// The numbers of the projects Josh is on; when which member he is can't be told, of the apps Mendix hosts that he may see
async function projectsOf(t, me) {
  const ids = new Set();
  if (me.id) {
    for (let offset = 0; ids.size <= PROJECTS;) {
      const j = await t.read("person-projects", { user: me.id, offset: String(offset) }), items = j?.items ?? [], had = ids.size;
      for (const x of items) if (x.projectId) ids.add(x.projectId);
      offset += items.length;
      if (ids.size === had || offset >= j.page?.totalElements) break;
    }
    return { ids, whole: true };
  }
  const j = await t.part("my-apps", {});
  for (const x of j.apps ?? []) if (x.id) ids.add(x.id);
  return { ids, whole: false };
}

export async function findPerson(t, v) {
  const mail = EMAIL.test(v.person.trim()) ? v.person.trim() : null, asked = words(v.person);
  if (UUID.test(v.person.trim())) no("that is a Mendix number already; this looks for one by name.");
  if (!mail && asked.join("").length < 2) no("give the person's name.");
  const team = await teamOf(t), me = await whoAmI(t, team), { ids, whole } = await projectsOf(t, me);
  const others = [...ids].filter((x) => !is(x, team.id)), all = [team.id, ...others.slice(0, PROJECTS - 1)];
  const found = new Map(); let read = 0, failed = 0, cut = false, rows = 0, mails = 0, stopped = null;
  const look = async (project) => {
    let j;
    try { j = await t.part("person-members", { project }); } catch (e) {
      if (e.code === "NO-TOKEN") throw e;
      if (e.status === 429) stopped = "Mendix said it was asked too much";
      failed++; return;   // which project it was isn't said
    }
    if (!Array.isArray(j?.items)) { failed++; return; }
    read++; cut ||= !!j.more;
    for (const m of j.items) {
      const name = one(m.displayName ?? m.fullName), email = mailOf(m), has = words(name);
      rows++; if (email) mails++;
      if (!m.userId || !(mail ? is(email, mail) : asked.every((w) => has.includes(w)))) continue;
      const key = m.userId.toLowerCase(), had = found.get(key);
      found.set(key, { name: name || had?.name || "(no name)", ...(email ?? had?.email ? { email: email ?? had.email } : {}), number: m.userId, ...(team.members.some((x) => is(x.id, m.userId)) ? { here: "on this project's team already" } : {}),
        ...(m.isActive === false ? { inactive: "not active at Mendix, so they can't be added" } : {}) });
    }
  };
  for (let i = 0; i < all.length && !stopped; i += AT_ONCE) {
    await Promise.all(all.slice(i, i + AT_ONCE).map(look));
    if (mail && rows && !mails) stopped = "Mendix gives no e-mail addresses with a project's members, so an address can't be looked for. Give the person's name instead";
  }
  const people = [...found.values()].sort((a, b) => a.name.localeCompare(b.name)), many = people.length > SHOWN;
  const part = [...(stopped ? [`Not everything was looked at: ${stopped}`] : []), ...(failed ? [`${failed} of the projects couldn't be read`] : []), ...(cut ? ["A team was too long to read whole"] : []),
    ...(others.length > PROJECTS - 1 ? [`There are more projects than the ${PROJECTS} that were looked at`] : []), ...(!whole ? ["Claude couldn't tell which member Josh is, so it looked at the apps in Mendix's cloud that he may see, not at every project he is on"] : [])];
  return { found: many ? [] : people, lookedAt: `${read} project${read === 1 ? "" : "s"}`, say: [
    !read ? "No team could be read, so this says nothing about whether the person is there"
      : many ? `${people.length} people match, too many to show. Give their full name`
      : !people.length ? `Nobody found. A name has to be spelled as Mendix has it. ${OTHERWISE}`
      : people.length > 1 ? "More than one person matches. Josh picks; never choose for him" : "One person matches. Josh says whether it is the right one before anything is planned",
    ...part] };
}
