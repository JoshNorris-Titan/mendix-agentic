// Puts back the action files Studio Pro rewrote by itself, so a ticket's commit holds the ticket's work and nothing else
// (SPB-299). The first start of an app in a newly opened Studio Pro writes its generated Java and JavaScript action files
// again where the committed ones are out of date (Marketplace modules, mostly): the hand-written code stays, the text
// around it changes. In a hands-off run nobody asked for that, and its commit takes the whole checkout.
// Nothing in such a file says who wrote it, so its text is never judged: start-record.mjs notes what each start changed.
// A file is put back only when all of this holds:
//   - it was as in the last commit when a start changed it, and it is still exactly what that start left
//   - that start left the hand-written code as it was
//   - the ticket didn't change its action in the model (against the commit the ticket started from)
// Every other changed action file is committed whole, and named with the reason: nobody recorded the start (or the record
// is damaged), it was changed before or after the start, its action was changed, or the model can't be read (MPR v1). Text
// outside the marks that a start dropped from a file committed whole is gone from the commit too, so it is named.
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
import { ACTION, changedFiles, committed, git, hash, keepCopy, readRecord, recordFile, writeWhole } from "./start-record.mjs";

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
// back: those an earlier try put back }
export async function rewritten({ checkout, record, base, copies }) {
  const { rec, why } = readRecord(record), known = rec?.files ?? {}, blobs = committed(checkout), now = new Map();
  const changed = [...changedFiles(checkout), ...Object.keys(known).filter((f) => known[f].from === null && !blobs.has(f) && hash(checkout, f) !== "gone")];
  for (const f of changed) now.set(f, hash(checkout, f));
  const made = changed.filter((f) => known[f]?.from && known[f].from === blobs.get(f) && known[f].left === now.get(f));
  const whole = [], add = (reason, files) => files.length && whole.push({ why: reason, files });
  add(rec ? "no start this run recorded wrote them: the ticket changed them, or the app was started some other way" : why, changed.filter((f) => !known[f]));
  add("a start wrote them, and the ticket changed them before or after it", changed.filter((f) => known[f] && !made.includes(f)));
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
  const lost = {}, COMMENT = /^(\/\/|\*|\/\*((?!\*\/).)*(\*\/)?$)/;
  for (const f of changed) if (known[f]?.lost?.length && now.get(f) !== "gone") {
    const text = fs.readFileSync(path.join(checkout, f), "latin1"), lines = new Set(text.split(/\r?\n/).map((l) => l.trim()));
    const exported = (l) => { const n = l.match(/^export \{ ?(\w+) ?\};?$/)?.[1]; return n && new RegExp(`^export (async )?function ${n}\\b`, "m").test(text); };
    const left = known[f].lost.filter((l) => !lines.has(l) && !exported(l) && !(files.includes(f) && COMMENT.test(l))); if (left.length) lost[f] = left;
  }
  // put back by an earlier try: as the record says, or, where it can't be read, what has a copy and is as committed now
  const back = (rec ? Object.keys(known).filter((f) => known[f].putBack && known[f].from === blobs.get(f)) : copiesIn(copies).filter((f) => blobs.has(f))).filter((f) => !changed.includes(f));
  return { files, aside, whole, lost, back };
}

// one line a folder: "  javasource/feedbackmodule/actions: ValidateEmail.java, XSS_Sanitizer.java"
export function named(files) {
  const by = new Map(); for (const f of files) { const d = path.posix.dirname(f); by.set(d, [...(by.get(d) ?? []), path.posix.basename(f)]); }
  return [...by].map(([d, n]) => `  ${d}: ${n.join(", ")}`).join("\n");
}
// the files committed whole, and the text starts dropped: first from the commit, then only from the app that was started
function rest({ files, whole, lost }) {
  const show = (l) => l.map((f) => `  ${f}: ${lost[f].map((x) => Buffer.from(x, "latin1").toString("utf8")).join(" | ")}`).join("\n"), all = Object.keys(lost), app = all.filter((f) => files.includes(f)), gone = all.filter((f) => !files.includes(f));
  return [...whole.map((w) => `note: ${w.files.length} changed action file(s) are committed whole: ${w.why}\n${named(w.files)}`),
    ...(gone.length ? [`LOST OUTSIDE THE MARKS in ${gone.length} file(s) committed whole: a start dropped this text, and the commit doesn't have it. What the action needs goes between the USER CODE or EXTRA CODE marks, where Studio Pro keeps it\n${show(gone)}`] : []),
    ...(app.length ? [`NOT IN THE STARTED APP, in ${app.length} file(s) left out: Studio Pro dropped this text; the commit still has it, the app was started without it\n${show(app)}`] : [])];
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
