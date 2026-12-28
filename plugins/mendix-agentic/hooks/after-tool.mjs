// PostToolUse / PostToolUseFailure on Studio Pro write tools and on ped_check_errors.
//
// After a write: a one-line ledger (what is still unchecked, what is unsaved) replaces
// Titan Time's four-line reminder, which repeated itself on every write.
// After an error check that came back clean: clears exactly the documents it checked, except while
// Studio Pro, just opened, can still answer for a model it hasn't looked at (lib/error-check.mjs).
import path from "node:path";
import { readEvent } from "./lib.mjs";

const event = readEvent();
if (!event) process.exit(0);
const { projectDir, saveCommand, handlerWrites, errorCheckShape, loadProject, loadLedger, saveLedger, livePending, agentsOf, docKey, summary, reply, recordReturned, askedFor, MCP_PREFIX } = await import("./lib.mjs");
const { failuresIn } = await import("../lib/failures.mjs"), { endedCalls, transcriptsOf } = await import("../lib/call-end.mjs");
const dir = projectDir(event);
const tool = String(event.tool_name || "").replace(MCP_PREFIX, "");
const eventName = event.hook_event_name || "PostToolUse";
// one that timed out can still land
recordReturned(dir, event.tool_use_id, Date.now(), failuresIn(event).some((f) => f.kind === "timeout"));

const say = (text) =>
  reply({ hookSpecificOutput: { hookEventName: eventName, additionalContext: text } });

// A clean answer clears a document only when it can be believed (lib/error-check.mjs): held has the ones it can't be yet.
const { studioProNow, believed, oneLook, looksEndBy, known, sawNumber, tooSoon, sentSince, CALL_MS, some, findOutInBackground, whyNot } = await import("../lib/error-check.mjs");
const { connectionPort } = await import("./lib.mjs"), { waitsEndBy } = await import("../lib/shared-file.mjs");
// Every wait below comes off one time limit, counted from this process's start and 10 s under the hook's 30 s in hooks.json:
// a script with several checks, or a slow Studio Pro, could add up to more, and then none of this was heard (SPB-309).
// MENDIX_AFTER_TOOL_TEST_MS: a shorter one, only under node's test runner.
const END = Date.now() - Math.round(process.uptime() * 1000) + (process.env.NODE_TEST_CONTEXT ? Number(process.env.MENDIX_AFTER_TOOL_TEST_MS) || 20000 : 20000);
// And what can come after all of them, up to 4 s more: the waits for the list and the like, and a look through the app's files or the
// session's records. What isn't known by then clears nothing. All else here is quick, however many documents there are.
const LAST = END + 4000; waitsEndBy(LAST); looksEndBy(LAST);
const timeLeft = () => END - Date.now();
const within = (p, ms) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error("no time left")), Math.max(0, ms)); })]).finally(() => clearTimeout(t)); };
const project = loadProject(dir), state = path.join(dir, ".claude", "state"), port = connectionPort(dir) || project?.mcpPort;
const studioPro = studioProNow(project, port), held = [], asked = [], pause = (ms) => new Promise((r) => setTimeout(r, ms));
let rpc = null, unasked = false; // unasked: it came too soon after a write, and couldn't be asked again
// When the answer judged here was asked for; not noted, as long ago as a call can take. Kept when it is asked again below: a write
// that goes out in that wait only costs one more check.
const askedAt = askedFor(dir, event.tool_use_id) ?? Date.now() - CALL_MS;
const unsent = new Set(); // documents with a write that can be from after that (sentSince, SPB-323)
let after, writers = []; // the calls of those writes; the subagents that wrote what the list holds
let look; // one for all documents judged at the same moment
const judge = (p) => (project ? believed(state, studioPro, project, [p], undefined, (look ??= oneLook(state, studioPro, project))) : { ok: true });
const writersOf = (l) => [...new Set([...Object.values(l.pending), ...Object.values(l.parked || {})].flatMap(agentsOf))];
function believe(p) {
  if (after === undefined) after = sentSince(state, askedAt, event.tool_use_id, (ids) => endedCalls(transcriptsOf(event.transcript_path, writers), ids, LAST)); // once: with many documents and a list that is held, each look waits
  if (!after || p.toolUseIds?.some((id) => after.has(id))) { unsent.add(p.name); return false; }
  const ok = !unasked && !!judge(p).ok;
  if (!ok && !held.includes(p)) held.push(p); // a script can check it more than once
  return ok;
}
// A clean answer from so soon after a write that it can be from before it: waits, and asks the same check again here.
async function inTime(text, name, args) {
  if (timeLeft() <= 0) { unasked = true; return text; }
  const ledger = loadLedger(dir), left = project && Object.keys({ ...ledger.pending, ...ledger.parked }).length ? tooSoon(state, studioPro, project) : 0;
  if (!left) return text;
  // no time to ask again: not known, so it clears nothing
  if (left + 1000 > timeLeft()) { unasked = true; return text; }
  await pause(left);
  try {
    const { connect, resultText } = await within(import("../lib/mcp-rpc.mjs"), timeLeft());
    rpc ??= (await within(connect(port, { timeoutMs: 10000, client: "mendix-agentic-hook" }), timeLeft())).rpc;
    const now = resultText(await within(rpc("tools/call", { name, arguments: args }), Math.min(10000, timeLeft())));
    if (!/No (errors|problems) found/.test(now)) asked.push(`Asked again ${Math.ceil(left / 1000)} s later, once its checker had seen the last write, Studio Pro answers: ${now.slice(0, 1500)}`);
    return now;
  } catch { unasked = true; return text; }
}
const unsentNote = () => (unsent.size ? `The last write to ${[...unsent].join(", ")} was still held by the checks before it, or on its way, when this check was asked for, so its clean answer doesn't clear that. Check again once that write has returned (or, if it never does, a minute later).` : null);
// Finds out about the held ones (mx check, in a process of its own) and says what to do, in the time that is left.
async function heldNote(kind) {
  if (!held.length) return null;
  const judged = () => { look = undefined; return held.map((p) => ({ n: p.name, b: judge(p) })); };
  if (!studioPro.startsWith("unknown") && judged().some(({ b }) => !b.errors && !b.ok)) {
    const was = known(state, studioPro);
    findOutInBackground(dir, port, kind);
    for (const end = Date.now() + Math.min(20000, timeLeft()); Date.now() < end;) { await pause(500); const k = known(state, studioPro); if ((k.steady && !was.steady) || (k.mx && k.mx.from !== was.mx?.from)) break; }
  }
  const now = judged(), bad = now.filter(({ b }) => b.errors), rest = now.filter(({ b }) => !b.errors && !b.ok).map(({ b }) => b), says = [];
  if (bad.length) says.push(`Studio Pro answered clean, but its command-line check (mx check) finds errors in the saved app, so nothing is cleared for ${bad.map(({ n }) => n).join(", ")}: ${some([...new Set(bad.flatMap(({ b }) => b.errors))])}. Fix them, then check again.`);
  if (now.some(({ b }) => b.ok)) says.push("This clean answer can be from before Studio Pro's checker looked at the last change, so it clears nothing. Studio Pro has had the time now: run the same error check again, and that answer counts.");
  const why = rest.find((b) => b.why) ?? (studioPro.startsWith("unknown") ? {} : null);
  if (rest.length) says.push(why ? `This clean answer can't be believed yet, so it clears nothing: ${whyNot({ studioPro, project }, why)}.`
    : "This clean answer can be from before Studio Pro's checker looked at the last change, so it clears nothing. Its command-line check (mx check) is still running on the saved app: run the same error check again in half a minute.");
  const elsewhere = [...new Set(now.flatMap(({ b }) => b.elsewhere ?? []))];
  if (elsewhere.length) says.push(`mx check also lists errors elsewhere in the app: ${some(elsewhere, 3)}.`);
  return says.join(" ");
}
const STALE = (id) => `This error check repeated check ID ${id} although the model was written since it was last seen: Studio Pro's checker may not have looked again, so these errors may be old. Check once more; what it lists then counts, unless a re-read shows the document no longer has it: then park the document (skills/studio-pro-authoring/scripts/park.mjs <name> --reason "checker stale, check ID ${id}") and carry on.`;

// Studio Pro 11.17: one script, many commands, one answer per command (lib/lisp.mjs). A clean check-errors clears what
// it covered, unless a write later in the same script touched it; a create the script named by a binding gets its real
// name from "Created Module.Doc"; a create Studio Pro skipped (an earlier command failed) never ran and owes nothing.
const scriptNotes = [];
if (tool === "lisp_run_script") {
  const { readScript, results, isClean, checkId, createdNames, WHOLE_APP } = await import("../lib/lisp.mjs");
  const script = readScript(event.tool_input && event.tool_input.script);
  if (eventName === "PostToolUse" && script.ok) {
    const answers = results(event.tool_response);
    for (const [i, { check: c }] of script.forms.entries()) if (c && !c.page && !c.severities && isClean(answers[i])) {
      const text = await inTime(answers[i], "lisp_run_script", { script: `(check-errors${c.type ? ` :type ${c.type}` : ""}${c.document ? ` :document ${c.document}` : ""})` });
      if (text !== answers[i]) answers[i] = results(text)[0];
    }
    scriptNotes.push(...asked);
    const ledger = loadLedger(dir);
    const created = createdNames(event.tool_response);
    // a create named by a binding: its stand-in entry takes Studio Pro's name (in order, per module). Only this call's
    // stand-ins: one left by a call that failed or timed out (its create may still have landed) stays pending until a
    // check of its module clears it
    for (const [k, p] of Object.entries(ledger.pending)) {
      if (!/\.\(new [^)]*\)$/.test(p.name)) continue;
      if (!event.tool_use_id || !(Array.isArray(p.toolUseIds) && p.toolUseIds.includes(event.tool_use_id))) continue;
      const mod = p.name.split(".")[0].toLowerCase();
      const i = created.findIndex((n) => n.split(".")[0].toLowerCase() === mod && !ledger.pending[docKey(n)]);
      delete ledger.pending[k];
      if (i >= 0) { const n = created.splice(i, 1)[0]; ledger.pending[docKey(n)] = { ...p, name: n }; }
    }
    // a write Studio Pro refused or skipped changed nothing (an update saves only when all of it succeeds)
    const notRun = (a) => /^\s*\(?(skipped\)?\s*$|error\b)/i.test(String(a ?? ""));
    const writeForms = script.forms.map((f, i) => ({ f, i })).filter(({ f }) => f.write);
    // none of this call's writes ran: they don't count as the model written since the last check
    if (writeForms.length && writeForms.every(({ i }) => notRun(answers[i]))) {
      for (const w of ledger.writes) if (w.toolUseId && w.toolUseId === event.tool_use_id) w.failed = true;
    }
    script.forms.forEach((f, i) => {
      const answer = answers[i];
      if (f.write && f.command === "create" && /^\s*\(?skipped\)?\s*$/.test(String(answer ?? "")) && f.docs[0] && f.docs[0].name) {
        const k = docKey(f.docs[0].name);
        const p = ledger.pending[k];
        // only when this call was its sole write, and no earlier command in it that ran wrote the same name: those
        // still owe their check
        const ranEarlier = script.forms.slice(0, i).some((g, j) => g.write && !notRun(answers[j]) && g.docs.some((d) => docKey(d.name) === k || d.name === WHOLE_APP));
        if (p && !ranEarlier && Array.isArray(p.toolUseIds) && p.toolUseIds.every((id) => id === event.tool_use_id)) delete ledger.pending[k];
      }
      if (!f.check || f.check.page) return;
      // after a method call (a mapping's selectAllElements / mapAutomatically) or a delete earlier in the same script,
      // the check can answer for the model as it was (2026-12-09: errors that a check in the next call no longer had,
      // and a deleted document still listed). A clean answer there clears nothing; the next call's check does.
      const settling = script.forms.slice(0, i).some((g) => g.write && (g.command === "delete-document" || /\(call-method\b/.test(String(event.tool_input.script))));
      if (isClean(answer) && settling) {
        scriptNotes.push("This check ran in the same script as a method call or delete, where Studio Pro 11.17 can answer for the model as it was before them, so it clears nothing. Run check-errors again in a call of its own.");
        return;
      }
      // narrowed to some severities, a clean answer says nothing about errors
      if (isClean(answer) && f.check.severities) {
        scriptNotes.push("A check-errors narrowed with :severities clears nothing: check without :severities.");
        return;
      }
      if (isClean(answer)) {
        // written later in this script: by name, and a create named by a binding by the name Studio Pro answered
        const later = new Set(script.forms.slice(i + 1).filter((g) => g.write).flatMap((g) => g.docs.map((d) => docKey(d.name))));
        script.forms.forEach((g, j) => { if (j > i && g.write) for (const n of createdNames(answers[j])) later.add(docKey(n)); });
        // :document is a prefix, and case-sensitive (a lower-case name answers "No problems found" for a document that
        // has errors, probe 2026-12-09): it covers the names that start with it exactly as written
        const doc = f.check.document || null;
        writers = writersOf(ledger);
        for (const bucket of [ledger.pending, ledger.parked || {}]) {
          for (const [k, p] of Object.entries(bucket)) {
            if (later.has(k)) continue;
            const covered = !doc && !f.check.type ? true
              : k === docKey(WHOLE_APP) ? false
              : (!doc || String(p.name).startsWith(doc)) && (!f.check.type || p.type === f.check.type || (p.type === "Projects$Module" && f.check.type === "DomainModels$DomainModel"));
            if (covered && believe(p)) delete bucket[k];
          }
        }
        if (!held.length && !unsent.size) ledger.lastBlock = null;
        ledger.lastParkedNotice = null;
      } else {
        // a stale checker: the same check id again although the model was written since the last check
        const id = checkId(answer);
        if (id != null) {
          if (sawNumber(state, studioPro, id)) scriptNotes.push(STALE(id));
        }
      }
    });
    if (!saveLedger(dir, ledger) && script.forms.some((f) => f.check)) scriptNotes.push("Nothing was cleared: .claude/state/ledger.json, the list of what owes a check, couldn't be read or changed just now. Run the same error check again.");
    const note = await heldNote("script");
    for (const n of [note, unsentNote()]) if (n) scriptNotes.push(n);
  }
  if (!script.writes) {
    const left = Object.values(livePending(dir, loadLedger(dir))).map((p) => p.name);
    if (left.length && script.forms.some((f) => f.check)) scriptNotes.push(`Still unchecked: ${left.join(", ")}.`);
    if (scriptNotes.length) say(scriptNotes.join(" "));
    process.exit(0);
  }
}

if (tool === "ped_check_errors") {
  if (eventName !== "PostToolUse") process.exit(0);
  let result = JSON.stringify(event.tool_response ?? "");
  if (/No errors found\./.test(result)) result = await inTime(result, tool, event.tool_input || {});
  const clean = /No errors found\./.test(result);
  const ledger = loadLedger(dir);
  const input = event.tool_input || {};
  const notes = [...asked];
  if (clean) {
    // A clean check clears what it covers, parked documents included.
    writers = writersOf(ledger);
    for (const bucket of [ledger.pending, ledger.parked || {}]) {
      if (Array.isArray(input.documents)) {
        // Studio Pro 11.12: an explicit list of documents. An empty list checks nothing (11.12.6 answers
        // "No errors found." to it), so it clears nothing.
        for (const d of input.documents) { const k = docKey(d.documentName); if (bucket[k] && believe(bucket[k])) delete bucket[k]; }
      } else {
        // Studio Pro 11.15: optional filters. A name prefix covers every document whose
        // qualified name starts with it (a module name covers the module's domain model and
        // documents); a type covers documents of that type; no filter covers everything.
        const f = input.filters || {};
        const prefix = f.documentNamePrefix ? docKey(f.documentNamePrefix) : null;
        const type = f.documentType || null;
        for (const [k, p] of Object.entries(bucket)) {
          if ((!prefix || k.startsWith(prefix)) && (!type || p.type === type) && believe(p)) delete bucket[k];
        }
      }
    }
    if (!held.length && !unsent.size) ledger.lastBlock = null;
    ledger.lastParkedNotice = null;
  } else if (!input.pagination) {
    // A stale checker (11.15.0): an error listing repeats the previous Check ID although the
    // model was written in between, so its errors (and any clean result) may be old.
    const m = result.match(/Check ID:\s*(\d+)/);
    if (m) {
      const id = Number(m[1]);
      if (sawNumber(state, studioPro, id)) notes.push(STALE(id));
    }
  }
  saveLedger(dir, ledger);
  const note = await heldNote(Array.isArray(input.documents) ? "documents" : "filters");
  for (const n of [note, unsentNote()]) if (n) notes.push(n);
  const left = Object.values(livePending(dir, ledger)).map((p) => p.name);
  if (left.length) notes.push(`Still unchecked after this error check: ${left.join(", ")}.`);
  if (notes.length) say(notes.join(" "));
  process.exit(0);
}

// A write tool.
if (tool === "execute_handler" && !handlerWrites(event.tool_input && event.tool_input.name)) process.exit(0);
const parts = [...scriptNotes];
// A create Studio Pro refused made nothing (SPB-058): 11.12 answers it with a success-shaped reply,
// "Creating documents failed (1 of 1):\nERROR: 'Module.Doc': Document type 'Queues$Queue' cannot be created.", and a
// check of that name only ever answers "Could not find". Creates only: an update Studio Pro refuses can still have
// changed the document ("remove, overwrite, or rename operations can have persisted side effects", tested-limits.md),
// and pages and modules keep their check too. A document is cleared only when the reply is Studio Pro's create-failure
// reply ("Creating documents failed (n of m)" or "... partially succeeded (n of m)") with an ERROR line naming it, and
// this call asked for that name exactly once (twice, and one of them may have been made). A bare "ERROR: ..." reply
// (a timeout, a backend 500) clears nothing: the create may still land. Such a document leaves the pending list and the
// unsaved list, unless another write (an earlier call, or one with no id) also wrote it. Only on PostToolUse: a
// failure may be a timeout, and a timed-out write can still land. On 11.15 a refused create may arrive as a failure,
// so it stays tracked there (safe).
if (eventName === "PostToolUse" && tool === "ped_create_document" && event.tool_use_id) {
  const { responseText } = await import("../lib/lisp.mjs");
  const { documentsWritten } = await import("./lib.mjs");
  let resp = event.tool_response;
  // a content list sent as a JSON string: read it as the list (left as it is when it doesn't parse)
  if (typeof resp === "string" && /^\s*[[{]/.test(resp)) { try { resp = JSON.parse(resp); } catch {} }
  const text = responseText(resp).trim();
  const named = /^Creating documents (failed|partially succeeded) \(\d+ of \d+\)/.test(text)
    ? new Set([...text.matchAll(/^ERROR:\s*'([^']+)'/gm)].map((m) => docKey(m[1])))
    : new Set();
  const asked = new Map();
  for (const d of documentsWritten(event.tool_name, event.tool_input)) asked.set(docKey(d.name), (asked.get(docKey(d.name)) || 0) + 1);
  const notMade = new Set([...asked].filter(([k, n]) => n === 1 && named.has(k)).map(([k]) => k));
  if (notMade.size) {
    const ledger = loadLedger(dir);
    const id = event.tool_use_id;
    const dropped = [];
    const droppedKeys = new Set();
    for (const k of notMade) {
      const p = ledger.pending[k];
      const mine = ledger.writes.filter((w) => docKey(w.name) === k && w.toolUseId === id);
      // another write of this name (an earlier call, or one with no id) still owes its check
      const others = ledger.writes.some((w) => docKey(w.name) === k && w.toolUseId !== id);
      // and the entry must have started with this call (an older write trimmed from the log still shows in firstAt)
      const startedHere = mine.length > 0 && p && p.firstAt === Math.min(...mine.map((w) => w.at));
      if (p && startedHere && !others && Array.isArray(p.toolUseIds) && p.toolUseIds.every((t) => t === id)) { dropped.push(p.name); droppedKeys.add(k); delete ledger.pending[k]; }
    }
    // only what left the pending list leaves the write log: a name still pending still owes its save
    ledger.writes = ledger.writes.filter((w) => !(w.toolUseId === id && droppedKeys.has(docKey(w.name))));
    saveLedger(dir, ledger);
    if (dropped.length) parts.push(`Studio Pro refused this create, so nothing was made: ${dropped.join(", ")} owe${dropped.length === 1 ? "s" : ""} no error check and no save.`);
  }
}
if (eventName === "PostToolUseFailure") {
  parts.push("This write reported a failure, but a timed-out write can still land: re-read the document before retrying, never re-send blindly.");
}
const { pending, unsavedNames } = summary(dir, project);
const checkTool = tool === "lisp_run_script" || errorCheckShape(project?.studioProVersion) === "script" ? "check-errors" : "ped_check_errors";
if (pending.length) parts.push(`Unchecked until ${checkTool} runs clean on them: ${pending.join(", ")}.`);
if (unsavedNames && unsavedNames.length) parts.push(`Not yet saved (live in Studio Pro, not on disk): ${unsavedNames.length} document(s). Save now, yourself, without asking Josh: ${saveCommand(project, dir)}`);
if (parts.length) say(parts.join(" "));
process.exit(0);
