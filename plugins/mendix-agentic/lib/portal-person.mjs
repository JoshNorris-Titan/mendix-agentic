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

// letters that Unicode doesn't take apart into a letter and a mark
const LETTERS = { ø: "o", æ: "ae", œ: "oe", ł: "l", đ: "d", ð: "d", þ: "th", ß: "ss", ı: "i", ħ: "h", ŋ: "n", ŧ: "t", ĸ: "k" };
const words = (s) => String(s).normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[øæœłđðþßıħŋŧĸ]/g, (c) => LETTERS[c]).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const mailOf = (m) => [m.email, m.emailAddress].find((x) => typeof x === "string" && EMAIL.test(x)) ?? null;

const usable = (x) => (typeof x === "string" && x.trim() !== "") || typeof x === "number";   // a number at Mendix; anything else can't be read
// Mendix's own words about a failure could name another project, so only the status is passed on
const quietly = async (f) => { try { return await f(); } catch (e) {
  if (e.code === "NO-TOKEN" || e.refuse) throw e;
  const x = new Error(`The projects Josh is on couldn't be listed: ${e.odd ? "Mendix answered, but not with data" : e.status ? `Mendix answered ${e.status}` : "no answer from Mendix"}`); x.status = e.status; throw x;
} };
// The numbers of the projects Josh is on, and in `why` what may be missing. When which member he is can't be told: of the apps Mendix hosts that he may see.
// The only member's list opens for that member and for a Mendix Admin; either way it holds only projects Josh's token may see.
async function projectsOf(t, me, team) {
  const alone = !me.id && team.members.length === 1 && me.opens ? me.opens : null, user = me.id ?? alone, why = [];
  if (alone) why.push("The only person on this project was taken to be Josh, because his token opens their list of projects; only a Mendix Admin's opens someone else's too");
  if (!user) why.push("Claude couldn't tell which member Josh is, so it looked at the apps in Mendix's cloud that he may see, not at every project he is on");
  const j = await quietly(() => (user ? t.read("person-projects", { user }) : t.part("my-apps", {}))), list = user ? j?.items : j?.apps;
  if (!Array.isArray(list)) why.push("Mendix didn't give a list of projects, so only this project was looked at");
  else if (j.more) why.push(`The list of projects may not be whole: ${j.more}`);
  const all = (Array.isArray(list) ? list : []).map((x) => (user ? x.projectId : x.id)), ids = all.filter(usable).map(String), lost = all.length - ids.length;
  if (lost) why.push(`${lost} of the projects came without a number, so ${lost === 1 ? "it wasn't" : "they weren't"} looked at`);
  return { ids: new Set(ids), why };
}

export async function findPerson(t, v) {
  const mail = EMAIL.test(v.person.trim()) ? v.person.trim() : null, asked = words(v.person);
  if (UUID.test(v.person.trim())) no("that is a Mendix number already; this looks for one by name.");
  if (!mail && asked.join("").length < 2) no("give the person's name.");
  const team = await teamOf(t), me = await whoAmI(t, team), { ids, why } = await projectsOf(t, me, team);
  const others = [...ids].filter((x) => !is(x, team.id)), all = [team.id, ...others.slice(0, PROJECTS - 1)];
  const found = new Map(); let read = 0, failed = 0, cut = false, rows = 0, mails = 0, lost = 0, stopped = null;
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
      if (!usable(m.userId)) { lost++; continue; }
      if (!(mail ? is(email, mail) : asked.every((w) => has.includes(w)))) continue;
      const number = String(m.userId), key = number.toLowerCase(), had = found.get(key);
      found.set(key, { name: name || had?.name || "(no name)", ...(email ?? had?.email ? { email: email ?? had.email } : {}), number, ...(team.members.some((x) => is(x.id, number)) ? { here: "on this project's team already" } : {}),
        ...(m.isActive === false ? { inactive: "not active at Mendix, so they can't be added" } : {}) });
    }
  };
  for (let i = 0; i < all.length && !stopped; i += AT_ONCE) {
    await Promise.all(all.slice(i, i + AT_ONCE).map(look));
    if (mail && rows && !mails) stopped = "Mendix gives no e-mail addresses with a project's members, so an address can't be looked for. Give the person's name instead";
  }
  const people = [...found.values()].sort((a, b) => a.name.localeCompare(b.name)), many = people.length > SHOWN;
  const part = [...(stopped ? [`Not everything was looked at: ${stopped}`] : []), ...(failed ? [`${failed} of the projects couldn't be read`] : []), ...(cut ? ["A team may not have been read whole"] : []),
    ...(lost ? [`${lost} of the people on the teams came without a number that can be read and ${lost === 1 ? "was" : "were"} left out`] : []),
    ...(others.length > PROJECTS - 1 ? [`There are more projects than the ${PROJECTS} that were looked at`] : []), ...why];
  return { found: many ? [] : people, lookedAt: `${read} project${read === 1 ? "" : "s"}`, say: [
    !read ? "No team could be read, so this says nothing about whether the person is there"
      : many ? `${people.length} people match, too many to show. Give their full name`
      : !people.length ? `Nobody found. A name has to be spelled as Mendix has it. ${OTHERWISE}`
      : people.length > 1 ? "More than one person matches. Josh picks; never choose for him" : "One person matches. Josh says whether it is the right one before anything is planned",
    ...part] };
}
