// Puts back the action files Studio Pro rewrote by itself, so a ticket's commit holds the ticket's work and nothing else
// (SPB-299). The first start of an app in a newly opened Studio Pro writes its generated Java and JavaScript action files
// again where the committed ones are out of date (Marketplace modules, mostly): the hand-written code stays, the text
// around it changes. In a hands-off run nobody asked for that, and its commit takes the whole checkout.
// Nothing in such a file says who wrote it, so its text is never judged: start-record.mjs notes what each start changed.
// A file is put back only when all of this holds:
//   - it was as in the last commit when a start changed it, and it is still exactly what that start left
//   - that start left the hand-written code as it was, and the file there: one it removed may belong to an action that was
//     renamed, moved or deleted, and stays removed
//   - the ticket didn't change its action in the model (against the commit the ticket started from)
// Every other changed action file is committed whole, and named with the reason: nobody recorded the start (or the record
// is damaged), it was changed before or after the start, its action was changed, or the model can't be read (MPR v1). Text
// outside the marks that a start dropped from a file committed whole is gone from the commit too, so it is named, also when
// that start left the file just as the last commit has it and nothing of it shows as changed any more.
// Every file put back is copied first to <state>/tickets/<ticket>-set-aside/, by its own path (a second, different
// version beside it as <file>.2), and marked in the record, so that running commit.mjs again after a failure names all.
// Only commit.mjs puts them back, as its last step before the commit, never earlier: a Studio Pro that wrote them takes
// them for up to date and doesn't write them again, and the next start in that Studio Pro fails ("Compilation of Java
// actions failed", 11.12.6 and 11.17.0). A newly opened one writes them again. Until then gate-result.mjs leaves them out
// of a result, so a start between the review and QA doesn't make the review stale; any later change to one does.
// Usage: node set-aside.mjs     in a hands-off run: names the files its commit will leave out, and the rest; changes nothing
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { changeSet } from "../../pre-commit-check/scripts/change-set.mjs";
import { ACTION, changedFiles, committed, cutShort, git, hash, keepCopy, newFiles, readRecord, recordFile, writeWhole } from "./start-record.mjs";

const UNIT = { JavaActions$JavaAction: "javasource", JavaScriptActions$JavaScriptAction: "javascriptsource" };
export const copiesFor = (cfg, ticket) => path.join(path.dirname(cfg.currentTicketFile), "tickets", `${ticket}-set-aside`);
// what the functions below need: { checkout, record, copies, base } (base: the commit the ticket started from)
export function ticketOf(cfg, ticket) {
  let base = null; try { base = JSON.parse(fs.readFileSync(path.join(path.dirname(cfg.currentTicketFile), "tickets", `${ticket}.json`), "utf8")).restore ?? null; } catch {}
  return { checkout: cfg.checkout, record: recordFile(cfg, ticket), copies: copiesFor(cfg, ticket), base };
}

const copiesIn = (copies) => { try { return [...new Set(fs.readdirSync(copies, { recursive: true }).map((f) => f.replaceAll("\\", "/").replace(/(\.(java|js))\.\d+$/i, "$1")).filter((f) => ACTION.test(f)))]; } catch { return []; } };
// The changed action files -> { files: those the commit leaves out, aside: those a review or QA result leaves out (the
// same, or, where the model can't be read, all a start alone wrote), whole: [{ why, files }], lost: { file: [text] },
// kept: { file: where it is as it was before the start }, back: those an earlier try put back }
export async function rewritten({ checkout, record, base, copies }) {
  const { rec, why } = readRecord(record), known = rec?.files ?? {}, blobs = committed(checkout), now = new Map();
  const changed = [...changedFiles(checkout), ...newFiles(checkout)];
  for (const f of changed) now.set(f, hash(checkout, f));
  const made = changed.filter((f) => known[f]?.from && known[f].from === blobs.get(f) && known[f].left === now.get(f) && now.get(f) !== "gone"), removed = changed.filter((f) => known[f] && known[f].left === "gone" && now.get(f) === "gone");
  const whole = [], add = (reason, files) => files.length && whole.push({ why: reason, files });
  add(rec ? "no start this run recorded wrote them: the ticket made or changed them, or the app was started some other way" : why, changed.filter((f) => !known[f]));
  add("a start wrote them, and the ticket changed them before or after it", changed.filter((f) => known[f] && !made.includes(f) && !removed.includes(f)));
  add("a start removed them (their action was renamed, moved or deleted, say)", removed);
  let files = made, aside = made;
  if (made.length) try {
    const { units } = await changeSet({ checkoutDir: checkout, ...(base ? { base } : {}) }), unread = units.find((u) => !u.type); if (unread) throw new Error(unread.details.join("; "));
    // by name alone where an action's module isn't known
    const actions = units.filter((u) => UNIT[u.type]).map((u) => [UNIT[u.type], u.module?.toLowerCase(), u.name.toLowerCase()]);
    files = aside = made.filter((f) => { const [, dir, mod, name] = f.toLowerCase().match(ACTION); return !actions.some(([d, m, n]) => d === dir && n === name && (!m || m === mod)); });
    add("a start wrote them for an action the ticket changed in the model", made.filter((f) => !files.includes(f)));
  } catch (e) { files = []; add(`a start wrote them by itself, but whether the ticket changed their actions can't be told (${String(e.message).split("\n")[0]})`, made); }
  // what is still missing from each. `export { Name };` isn't when the function is exported where it is written, as Studio Pro
  // does; and of a file that is left out only program text counts, since the commit keeps the rest anyway
  // `seen`: the record, and for what no start on record left, what one that was killed may have dropped
  const seen = { ...known }; for (const [f, c] of Object.entries(rec ? cutShort(checkout, rec) : {})) if (!made.includes(f)) seen[f] = { ...c, kept: c.kept ?? known[f]?.kept, lost: [...new Set([...(known[f]?.lost ?? []), ...c.lost])] };
  const lost = {}, COMMENT = /^(\/\/|\*|\/\*((?!\*\/).)*(\*\/)?$)/;
  for (const f of changed) if (seen[f]?.lost?.length && now.get(f) !== "gone") {
    const text = fs.readFileSync(path.join(checkout, f), "latin1"), lines = new Set(text.split(/\r?\n/).map((l) => l.trim()));
    const exported = (l) => { const n = l.match(/^export \{ ?(\w+) ?\};?$/)?.[1]; return n && new RegExp(`^export (async )?function ${n}\\b`, "m").test(text); };
    const left = seen[f].lost.filter((l) => !lines.has(l) && !exported(l) && !(files.includes(f) && COMMENT.test(l))); if (left.length) lost[f] = left;
  }
  // The ticket's own version of a file, as it was before a start, that nothing shows any more: the start wrote it back to just
  // what is committed, or removed it. Putting back a line the ticket had taken out drops no text, so that is told by itself.
  const gone = Object.keys(seen).filter((f) => seen[f].from === null && seen[f].kept && !lost[f] && seen[f].left === hash(checkout, f) && (!changed.includes(f) || seen[f].left === "gone"));
  if (gone.length) {
    let start = blobs; if (base) try { start = committed(checkout, base); } catch {}
    for (const f of gone) if (seen[f].left === "gone") lost[f] = ["the whole file, which that start removed"];
      else if (blobs.has(f)) { // as committed; a commit the ticket made of the file since isn't the start's doing
        const lines = new Set(fs.readFileSync(path.join(checkout, f), "latin1").split(/\r?\n/).map((l) => l.trim())), left = seen[f].lost.filter((l) => !lines.has(l));
        if (left.length) lost[f] = left; else if (start.get(f) === blobs.get(f)) lost[f] = ["the ticket's whole change: the file is as the last commit has it"];
      }
  }
  const kept = Object.fromEntries(Object.keys(lost).filter((f) => seen[f].kept).map((f) => [f, seen[f].kept]));
  // put back by an earlier try: as the record says, or, where it can't be read, what has a copy and is as committed now
  const back = (rec ? Object.keys(known).filter((f) => known[f].putBack && known[f].from === blobs.get(f)) : copiesIn(copies).filter((f) => blobs.has(f))).filter((f) => !changed.includes(f));
  // a damaged record, now or before a later start: what is in the folder of kept files is all there is
  const keptIn = record.replace(/\.json$/, ""), damaged = (rec === null && fs.existsSync(record)) || (() => { try { return fs.readdirSync(path.dirname(record)).some((f) => f.startsWith(`${path.basename(record)}.damaged-`) && /-\d+$/.test(f) && !f.includes(".earlier-")); } catch { return false; } })();
  return { files, aside, whole, lost, kept, back, unsure: damaged && copiesIn(keptIn).length ? keptIn : null };
}

// one line a folder: "  javasource/feedbackmodule/actions: ValidateEmail.java, XSS_Sanitizer.java"
export function named(files) {
  const by = new Map(); for (const f of files) { const d = path.posix.dirname(f); by.set(d, [...(by.get(d) ?? []), path.posix.basename(f)]); }
  return [...by].map(([d, n]) => `  ${d}: ${n.join(", ")}`).join("\n");
}
const show = ({ lost, kept }, l) => l.map((f) => `  ${f}: ${lost[f].map((x) => Buffer.from(x, "latin1").toString("utf8")).join(" | ")}${kept[f] ? `\n    as it was before that start: ${kept[f]}` : ""}`).join("\n");
// what starts took out of the ticket's files, and the commit won't have: [] or one line
export function lostText(r) {
  const gone = Object.keys(r.lost).filter((f) => !r.files.includes(f));
  return gone.length ? [`LOST OUTSIDE THE MARKS in ${gone.length} file(s): a start dropped this, and the commit doesn't have it. What the action needs goes between the USER CODE or EXTRA CODE marks, where Studio Pro keeps it\n${show(r, gone)}`] : [];
}
// the files committed whole, and the text starts dropped: first from the commit, then only from the app that was started
function rest(r) {
  const { files, whole, lost } = r, app = Object.keys(lost).filter((f) => files.includes(f));
  return [...whole.map((w) => `note: ${w.files.length} changed action file(s) are committed whole: ${w.why}\n${named(w.files)}`),
    ...lostText(r), ...(r.unsure ? [`note: a record of the starts was damaged, so text those starts dropped may not be named here; the ticket's action files as they were before them are in ${r.unsure}`] : []),
    ...(app.length ? [`NOT IN THE STARTED APP, in ${app.length} file(s) left out: Studio Pro dropped this text; the commit still has it, the app was started without it\n${show(r, app)}`] : [])];
}
// Copies, puts back, checks. -> { files, lines }: files is every one left out of the coming commit, those an earlier,
// failed try put back included; lines is what to print ([] when there was nothing). A failure's putBack: those that did go back
export async function setAside(at) {
  const { checkout, record, copies } = at, r = await rewritten(at), files = [...new Set([...r.back, ...r.files])].sort();
  if (r.files.length) {
    for (const f of r.files) if (fs.existsSync(path.join(checkout, f))) keepCopy(path.join(checkout, f), path.join(copies, f));
    const { rec } = readRecord(record); for (const f of r.files) rec.files[f].putBack = true;
    writeWhole(record, rec);
    let failed = null;
    try { git(checkout, ["restore", "--source=HEAD", "--staged", "--worktree", "--pathspec-from-file=-", "--pathspec-file-nul"], { input: r.files.join("\0") }); } catch (e) { failed = `${e.stderr || e.message}`.trim(); }
    const still = new Set(changedFiles(checkout)), left = r.files.filter((f) => still.has(f));
    if (failed || left.length) throw Object.assign(new Error(`${left.length} of ${files.length} generated file(s) Studio Pro rewrote couldn't be put back${left.length ? `: ${left.join(", ")}` : ""}${failed ? ` (${failed})` : ""}`), { putBack: files.filter((f) => !left.includes(f)) });
  }
  return { files, lines: [...(files.length ? [`SET ASIDE ${files.length} generated file(s) Studio Pro rewrote by itself as the app started; the ticket's commit leaves them out. Nobody changed them since, and their hand-written code is as in the last commit; the rewritten files are kept in ${copies}\n${named(files)}`] : []), ...rest(r)] };
}

if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  try {
    // only a run's commit leaves them out; anyone else's (vc.mjs, Studio Pro) takes every changed file
    if (!process.env.MENDIX_AUTONOMOUS_RUN) console.log("not a hands-off run: a commit here takes every changed file, so none is left out");
    else {
      const { cfg, currentTicket } = await import("./approvals.mjs"), r = await rewritten(ticketOf(cfg, currentTicket()));
      const lines = [...(r.files.length ? [`NOT THE TICKET'S ${r.files.length} generated file(s) Studio Pro rewrote by itself as the app started; commit.mjs leaves them out\n${named(r.files)}`] : []), ...rest(r)];
      console.log(lines.join("\n") || "no action file changed");
    }
  } catch (e) { console.error(`FAILED: ${e.message}`); process.exit(1); }
}
