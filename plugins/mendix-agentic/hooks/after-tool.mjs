// PostToolUse / PostToolUseFailure on Studio Pro write tools and on ped_check_errors.
//
// After a write: a one-line ledger (what is still unchecked, what is unsaved) replaces
// Titan Time's four-line reminder, which repeated itself on every write.
// After an error check that came back clean: clears exactly the documents it checked, except on the first clean answer
// since Studio Pro opened, which has to be asked again (lib/error-check.mjs).
import path from "node:path";
import { readEvent } from "./lib.mjs";

const event = readEvent();
if (!event) process.exit(0);
const { projectDir, saveCommand, loadProject, loadLedger, saveLedger, livePending, docKey, summary, reply, MCP_PREFIX } = await import("./lib.mjs");
const dir = projectDir(event);
const tool = String(event.tool_name || "").replace(MCP_PREFIX, "");
const eventName = event.hook_event_name || "PostToolUse";

const say = (text) =>
  reply({ hookSpecificOutput: { hookEventName: eventName, additionalContext: text } });

// An error check's answer: what an earlier Studio Pro's checks said is forgotten first (it numbers them from 1 again).
const { studioProNow, sameStudioPro, firstClean, settleLeft, checkerReady, saveLastCheck } = await import("../lib/error-check.mjs");
let firstCleanFrom = null; // the Studio Pro whose first clean answer this call is, when it doesn't count yet
function thisStudioPro(ledger) {
  const studioPro = studioProNow(loadProject(dir));
  if (!sameStudioPro(ledger, studioPro)) Object.assign(ledger, { studioPro, lastCheckId: null, lastCheckAt: null });
  ledger.seenAt = Date.now();
}
// does a clean answer count? Not this Studio Pro's first one. With nothing waiting for a check there is nothing to hold
// back, so a look at an untouched app costs nothing.
const state = path.join(dir, ".claude", "state");
function cleanCounts(ledger) {
  if (!Object.keys(ledger.pending).length && !Object.keys(ledger.parked || {}).length) return true;
  const at = firstClean(state, ledger.studioPro);
  if (at && !settleLeft(at)) return true;
  firstCleanFrom = ledger.studioPro;
  return false;
}
// For a first clean answer: sees whether the checker has run (PROBE_MS at most: this hook has 30 s in all), spends the
// wait here, so the check Claude runs next is late enough to count, and says what to do. null when there was none.
const PROBE_MS = 14000;
async function firstCleanNote(kind) {
  if (!firstCleanFrom) return null;
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  if (!firstClean(state, firstCleanFrom)) {
    const { connect, resultText } = await import("../lib/mcp-rpc.mjs");
    const { connectionPort } = await import("./lib.mjs");
    const port = connectionPort(dir) || loadProject(dir)?.mcpPort, end = Date.now() + PROBE_MS;
    let ran = "no";
    for (let rpc = null; ran === "no" && Date.now() < end; ran === "no" && await pause(2000)) {
      const timeoutMs = Math.max(500, end - Date.now());
      const stop = AbortSignal.timeout(timeoutMs), late = new Promise((_, no) => stop.addEventListener("abort", () => no(new Error("timed out"))));
      late.catch(() => {});
      try {
        rpc ??= kind === "documents" || !port ? null : (await Promise.race([connect(port, { timeoutMs, client: "mendix-agentic-hook" }), late])).rpc;
        ran = await checkerReady(state, firstCleanFrom, rpc ? kind : "documents", async (name, args) => resultText(await Promise.race([rpc("tools/call", { name, arguments: args }), late])));
      } catch { /* no connection yet: it hasn't been seen to have run */ }
    }
    if (ran === "no") return "Studio Pro was opened not long ago and its checker isn't seen to have looked at the last change yet; until then it answers clean whatever is wrong, so this clears nothing. Run the same error check again in a moment.";
    saveLastCheck(state, firstCleanFrom, { firstCleanAt: Date.now() });
  }
  await pause(settleLeft(firstClean(state, firstCleanFrom) ?? Date.now()));
  return "This was the first clean answer since Studio Pro opened, which can be from before the last change, so it clears nothing. Run the same error check again now; that answer counts.";
}

// Studio Pro 11.17: one script, many commands, one answer per command (lib/lisp.mjs). A clean check-errors clears what
// it covered, unless a write later in the same script touched it; a create the script named by a binding gets its real
// name from "Created Module.Doc"; a create Studio Pro skipped (an earlier command failed) never ran and owes nothing.
const scriptNotes = [];
if (tool === "lisp_run_script") {
  const { readScript, results, isClean, checkId, createdNames, WHOLE_APP } = await import("../lib/lisp.mjs");
  const script = readScript(event.tool_input && event.tool_input.script);
  if (eventName === "PostToolUse" && script.ok) {
    const answers = results(event.tool_response);
    const ledger = loadLedger(dir);
    if (script.forms.some((f) => f.check)) thisStudioPro(ledger);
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
      if (isClean(answer) && !cleanCounts(ledger)) {
        return;
      }
      if (isClean(answer)) {
        // written later in this script: by name, and a create named by a binding by the name Studio Pro answered
        const later = new Set(script.forms.slice(i + 1).filter((g) => g.write).flatMap((g) => g.docs.map((d) => docKey(d.name))));
        script.forms.forEach((g, j) => { if (j > i && g.write) for (const n of createdNames(answers[j])) later.add(docKey(n)); });
        // :document is a prefix, and case-sensitive (a lower-case name answers "No problems found" for a document that
        // has errors, probe 2026-12-09): it covers the names that start with it exactly as written
        const doc = f.check.document || null;
        for (const bucket of [ledger.pending, ledger.parked || {}]) {
          for (const [k, p] of Object.entries(bucket)) {
            if (later.has(k)) continue;
            const covered = !doc && !f.check.type ? true
              : k === docKey(WHOLE_APP) ? false
              : (!doc || String(p.name).startsWith(doc)) && (!f.check.type || p.type === f.check.type || (p.type === "Projects$Module" && f.check.type === "DomainModels$DomainModel"));
            if (covered) delete bucket[k];
          }
        }
        ledger.lastBlock = null;
        ledger.lastParkedNotice = null;
      } else {
        // a stale checker: the same check id again although the model was written since the last check
        const id = checkId(answer);
        if (id != null) {
          const wroteSince = ledger.lastCheckAt != null && ledger.writes.some((w) => w.at > ledger.lastCheckAt && !w.failed);
          if (id === ledger.lastCheckId && wroteSince) {
            scriptNotes.push(`This check-errors repeated check ${id} although the model was written since the last one: the checker is probably stale and these problems may be old. Re-read the document and check once more; if the id repeats again, park the document (skills/studio-pro-authoring/scripts/park.mjs <name> --reason "checker stale, check ${id}") and carry on.`);
          }
          ledger.lastCheckId = id;
          ledger.lastCheckAt = Date.now();
        }
      }
    });
    saveLedger(dir, ledger);
    const note = await firstCleanNote("script");
    if (note) scriptNotes.push(note);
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
  const result = JSON.stringify(event.tool_response ?? "");
  const clean = /No errors found\./.test(result);
  const ledger = loadLedger(dir);
  const input = event.tool_input || {};
  const notes = [];
  thisStudioPro(ledger);
  // 11.12's empty list checks nothing, so it isn't this Studio Pro's first clean answer either
  const checksNothing = Array.isArray(input.documents) && !input.documents.length;
  if (clean && !checksNothing && !cleanCounts(ledger)) {
    // clears nothing; firstCleanNote says why
  } else if (clean) {
    // A clean check clears what it covers, parked documents included.
    for (const bucket of [ledger.pending, ledger.parked || {}]) {
      if (Array.isArray(input.documents)) {
        // Studio Pro 11.12: an explicit list of documents. An empty list checks nothing (11.12.6 answers
        // "No errors found." to it), so it clears nothing.
        for (const d of input.documents) delete bucket[docKey(d.documentName)];
      } else {
        // Studio Pro 11.15: optional filters. A name prefix covers every document whose
        // qualified name starts with it (a module name covers the module's domain model and
        // documents); a type covers documents of that type; no filter covers everything.
        const f = input.filters || {};
        const prefix = f.documentNamePrefix ? docKey(f.documentNamePrefix) : null;
        const type = f.documentType || null;
        for (const [k, p] of Object.entries(bucket)) {
          if ((!prefix || k.startsWith(prefix)) && (!type || p.type === type)) delete bucket[k];
        }
      }
    }
    ledger.lastBlock = null;
    ledger.lastParkedNotice = null;
  } else if (!input.pagination) {
    // A stale checker (11.15.0): an error listing repeats the previous Check ID although the
    // model was written in between, so its errors (and any clean result) may be old.
    const m = result.match(/Check ID:\s*(\d+)/);
    if (m) {
      const id = Number(m[1]);
      const wroteSince = ledger.lastCheckAt != null && ledger.writes.some((w) => w.at > ledger.lastCheckAt && !w.failed);
      if (id === ledger.lastCheckId && wroteSince) {
        notes.push(`This error check repeated Check ID ${id} although the model was written since the last one: the checker is probably stale and these errors may be old. Re-read the document and check once more; if the ID repeats again, park the document (skills/studio-pro-authoring/scripts/park.mjs <name> --reason "checker stale, Check ID ${id}") and carry on.`);
      }
      ledger.lastCheckId = id;
      ledger.lastCheckAt = Date.now();
    }
  }
  saveLedger(dir, ledger);
  const note = await firstCleanNote(Array.isArray(input.documents) ? "documents" : "filters");
  if (note) notes.push(note);
  const left = Object.values(livePending(dir, ledger)).map((p) => p.name);
  if (left.length) notes.push(`Still unchecked after this error check: ${left.join(", ")}.`);
  if (notes.length) say(notes.join(" "));
  process.exit(0);
}

// A write tool.
if (tool === "execute_handler" && String((event.tool_input && event.tool_input.name) || "").toLowerCase() !== "install_marketplace_module") process.exit(0);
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
const project = loadProject(dir);
const { pending, unsavedNames } = summary(dir, project);
const checkTool = tool === "lisp_run_script" ? "check-errors" : "ped_check_errors";
if (pending.length) parts.push(`Unchecked until ${checkTool} runs clean on them: ${pending.join(", ")}.`);
if (unsavedNames && unsavedNames.length) parts.push(`Not yet saved (live in Studio Pro, not on disk): ${unsavedNames.length} document(s). Save now, yourself, without asking Josh: ${saveCommand(project, dir)}`);
if (parts.length) say(parts.join(" "));
process.exit(0);
