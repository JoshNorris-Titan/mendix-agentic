// What Josh approved before the plan, read from the files under <workspace>/work/. The one reader of them: the gate
// every model write checks (approvals.mjs), the setup checks that must see ticket work start (approvals.mjs ticketWork,
// setup-begin.mjs) and the page builder all come here, so none of them can miss a folder.
//   work/project-manager/<ticket>.json   the Project Manager's record: summary, criteria, questions, screenChanges
//   work/ui-ux-designer/<ticket>.json    the UI/UX Designer's: the designs, and projectManagerRound, the round of the
//                                        Project Manager's record they were drawn for
//   work/gate-1/<ticket>.json            the old single record (suite 2.x, "Gate 1"), read only; nothing writes it now
//   node role-records.mjs <ticket> [workspace]   prints ok or NOT APPROVED with the reason (exit 1); for a session to
//                                                check before its first write. Reads only; doesn't look at the plan.
//        ... --designer                          the same for whether the Designer may start: the Project Manager's
//                                                record approved, and a screen changes
// Each carries "round" and, once Josh approves, "approval": { answer, round, at }, which counts only for the latest round.
// The design's approval also holds projectManagerRound: the summary's round it was given for.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const PM = "project-manager";
export const DESIGNER = "ui-ux-designer";
export const OLD = "gate-1";
export const RECORD_DIRS = [PM, DESIGNER, OLD];
export const recordDir = (ws, dir) => path.join(ws, "work", dir);
export const recordFile = (ws, dir, ticket) => path.join(recordDir(ws, dir), `${ticket}.json`);
const LABEL = { [PM]: "the Project Manager's summary", [DESIGNER]: "the design", [OLD]: "the old Gate 1 page" };
// auto-approve is retired: an old record approved with it counts as approved, and the plan still stops for Josh
const ANSWERS = { [PM]: ["approved"], [DESIGNER]: ["approved"], [OLD]: ["approved", "approved-auto-approve"] };

export const roundOf = (page) => (Number.isInteger(page?.round) && page.round > 0 ? page.round : 1);

// { page }, { missing: true } or { unreadable: "<why>" }
export function readRecord(ws, dir, ticket) {
  try {
    const page = JSON.parse(fs.readFileSync(recordFile(ws, dir, ticket), "utf8").replace(/^\uFEFF/, ""));
    return page && typeof page === "object" && !Array.isArray(page) ? { page } : { unreadable: "not one record" };
  } catch (e) { return e.code === "ENOENT" ? { missing: true } : { unreadable: e.message }; }
}

// one record's own approval: { ok, at, page } or { ok: false, reason, missing? }
function ownApproval(ws, dir, ticket) {
  const name = `work/${dir}/${ticket}.json`, what = LABEL[dir];
  const read = readRecord(ws, dir, ticket);
  if (read.missing) return { ok: false, missing: true, reason: `no record of ${what} for ${ticket} (${name})` };
  if (read.unreadable) return { ok: false, reason: `${name} doesn't read (${read.unreadable})` };
  const { page } = read, round = roundOf(page), ap = page.approval;
  if (!ap) return { ok: false, page, reason: `${what} for ${ticket} isn't approved yet` };
  if (!ANSWERS[dir].includes(ap.answer) || !Number.isInteger(ap.round) || typeof ap.at !== "string" || !ap.at) return { ok: false, page, reason: `${name}'s approval isn't in its own shape` };
  if (ap.round !== round) return { ok: false, page, reason: `${what} for ${ticket} was approved in round ${ap.round} but is now on round ${round}` };
  return { ok: true, at: ap.at, page };
}
export const projectManagerStatus = (ws, ticket) => ownApproval(ws, PM, ticket);

// Whether Josh has approved what the ticket needs before its plan: { ok, at } or { ok: false, reason }.
// A new record always wins over an old one. With a Project Manager record: it, and the design too unless the record says
// no screen changes (screenChanges exactly false: a record that doesn't say waits for the design). The design counts
// only for the Project Manager's round it was drawn for, so reopening the summary voids it.
// With only an old Gate 1 record: its approval covers both, as it did when Josh gave it.
export function approvedWork(ws, ticket) {
  const pm = ownApproval(ws, PM, ticket), design = ownApproval(ws, DESIGNER, ticket);
  if (pm.missing && design.missing) {
    const old = ownApproval(ws, OLD, ticket);
    if (old.ok) return { ok: true, at: old.at, old: true };
    if (old.missing) return { ok: false, missing: true, reason: pm.reason };
    return { ok: false, old: true, reason: `${old.reason}. Gate 1 is now two roles: carry on with mendix-agentic:project-manager, which writes work/${PM}/${ticket}.json from it, then mendix-agentic:ui-ux-designer when a screen changes` };
  }
  if (!pm.ok) return { ok: false, reason: pm.reason };
  if (pm.page.screenChanges === false) return { ok: true, at: pm.at };
  const why = pm.page.screenChanges === true ? "this work changes a screen" : `work/${PM}/${ticket}.json doesn't say whether a screen changes ("screenChanges")`;
  if (design.missing) return { ok: false, reason: `${why}, and there's no design for ${ticket} yet (work/${DESIGNER}/${ticket}.json)` };
  const round = roundOf(pm.page);
  if (design.page && design.page.projectManagerRound !== round) return { ok: false, reason: `the design for ${ticket} was drawn for round ${design.page.projectManagerRound ?? "(none given)"} of the Project Manager's summary, which is now on round ${round}, so its approval no longer counts` };
  if (!design.ok) return { ok: false, reason: `${why}, and ${design.reason}` };
  if (Array.isArray(design.page.designs) && design.page.designs.length > 1) return { ok: false, reason: `work/${DESIGNER}/${ticket}.json is approved but still holds ${design.page.designs.length} designs, so it doesn't say which one: keep only the one Josh picked and rebuild the page` };
  // the approval names the summary it was given for, so moving only the page's projectManagerRound can't carry it over
  const given = design.page.approval.projectManagerRound;
  if (given !== round) return { ok: false, reason: `the design for ${ticket} was approved for round ${given ?? "(none given)"} of the Project Manager's summary, which is now on round ${round}, so it needs Josh's approval again` };
  return { ok: true, at: design.at > pm.at ? design.at : pm.at };
}

// Whether the Designer may start: { ok, at } or { ok: false, reason }. The same as its page builder asks for.
export function designerMayStart(ws, ticket) {
  const pm = projectManagerStatus(ws, ticket);
  if (!pm.ok) return { ok: false, reason: pm.reason };
  if (pm.page.screenChanges === false) return { ok: false, reason: `the Project Manager's record for ${ticket} says no screen changes, so there is no design step` };
  return { ok: true, at: pm.at };
}

// Every ticket record there is, approved or not: [{ ticket, mtimeMs }]. Only a ticket's own record: not
// <ticket>.build-notes.json or another file kept beside it.
export function ticketRecords(ws) {
  const found = [];
  for (const dir of RECORD_DIRS) {
    let names = [];
    try { names = fs.readdirSync(recordDir(ws, dir)); } catch { continue; }
    for (const n of names) {
      if (!n.endsWith(".json") || n.slice(0, -5).includes(".")) continue;
      try { found.push({ ticket: n.slice(0, -5), mtimeMs: fs.statSync(path.join(recordDir(ws, dir), n)).mtimeMs }); } catch {}
    }
  }
  return found;
}

// The records that show ticket work has started, as reasons (empty: none). Any .json counts, whatever is in it.
export function recordsStarted(ws) {
  const found = [];
  for (const dir of RECORD_DIRS) {
    let names = [];
    try { names = fs.readdirSync(recordDir(ws, dir)).filter((n) => n.toLowerCase().endsWith(".json")); } catch { continue; }
    if (names.length) found.push(`a ${dir === PM ? "Project Manager" : dir === DESIGNER ? "UI/UX Designer" : "Gate 1"} record (work/${dir}/${names[0]})`);
  }
  return found;
}

if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  const args = process.argv.slice(2), forDesigner = args.includes("--designer");
  const [ticket, ws = process.env.CLAUDE_PROJECT_DIR || process.cwd()] = args.filter((a) => a !== "--designer");
  if (!ticket || !/^[\w.-]+$/.test(ticket)) { console.error("usage: node role-records.mjs <ticket> [workspace] [--designer]"); process.exit(2); }
  const r = forDesigner ? designerMayStart(ws, ticket) : approvedWork(ws, ticket);
  if (forDesigner) console.log(r.ok ? `ok: the Designer may start on ${ticket}; Josh approved the summary (${r.at})` : `NOT YET: ${r.reason}`);
  else console.log(r.ok ? `ok: Josh approved the work on ${ticket} (${r.at})${r.old ? ", on its old Gate 1 page" : ""}` : `NOT APPROVED: ${r.reason}`);
  process.exit(r.ok ? 0 : 1);
}
