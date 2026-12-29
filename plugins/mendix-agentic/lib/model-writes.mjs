// Which documents the suite's scripts changed through Studio Pro's model service since Studio Pro opened or last saved them (SPB-328).
// Such a change is on disk at once, but when the document is open in a tab Studio Pro goes on taking it for unsaved, and its next
// commit asks about it first: over the connection vc_commit then waits its full 30 s and fails. So model.mjs notes each change
// here, and before a commit clearBeforeCommit() has save-app.ps1 -ForCommit -Changed answer that question, for these documents only.
// Nothing noted: nothing is run, so a commit with nothing unsaved is no slower.
// One file per app, %LOCALAPPDATA%\mendix-agentic\<hash of the .mpr's path>.model-writes, a line of JSON for each change. A line
// counts only while the Studio Pro that had the app open then still has it: opened again, it takes nothing for unsaved.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { lockOwner } from "../skills/studio-pro-authoring/scripts/lib/app-identity.mjs";
import { isFullPath } from "./model-token.mjs";

const SAVE_APP = fileURLToPath(new URL("../skills/autonomous/scripts/save-app.ps1", import.meta.url));
export function writesFile(mpr, localAppData = process.env.LOCALAPPDATA) {
  if (!mpr || !isFullPath(localAppData)) return null;
  return path.join(localAppData, "mendix-agentic", `${createHash("sha256").update(path.resolve(mpr).toLowerCase()).digest("hex").slice(0, 16)}.model-writes`);
}
const read = (file) => { try { return fs.readFileSync(file, "utf8").split("\n").flatMap((l) => { try { const w = l.trim() ? JSON.parse(l) : null; return w && typeof w === "object" ? [w] : []; } catch { return []; } }); } catch { return []; } };
const holder = (mpr) => { try { return lockOwner(path.dirname(mpr), path.basename(mpr)) || null; } catch { return null; } };

// unit: { $Type, $QualifiedName, $ModuleName, name } as the model service gives it. Never throws: a change that isn't noted only
// means that the commit waits behind the question, as it did before
export function noteModelWrite(mpr, unit) {
  try {
    const file = writesFile(mpr), pid = holder(mpr); if (!file || !pid) return;
    const module = unit?.$ModuleName ?? null, name = unit?.name ?? null;
    const line = JSON.stringify({ at: Date.now(), pid, type: String(unit?.$Type ?? "").split("$").pop(), module, qname: unit?.$QualifiedName ?? (module && name ? `${module}.${name}` : null) });
    fs.mkdirSync(path.dirname(file), { recursive: true });
    // the ones from before Studio Pro was opened again are done with
    const old = read(file); if (old.length && old.at(-1).pid !== pid) fs.rmSync(file, { force: true });
    fs.appendFileSync(file, `${line}\n`);
  } catch { /* see above */ }
}
export function modelWrites(mpr) {
  const file = writesFile(mpr), all = file ? read(file) : []; if (!all.length) return [];
  const pid = holder(mpr); return pid ? all.filter((w) => w.pid === pid) : [];
}
// before: only changes noted up to then; one made while Studio Pro was saving stays
export function clearModelWrites(mpr, before = Date.now()) {
  try {
    const file = writesFile(mpr); if (!file) return;
    const left = read(file).filter((w) => w.at > before);
    if (left.length) fs.writeFileSync(file, left.map((w) => `${JSON.stringify(w)}\n`).join("")); else fs.rmSync(file, { force: true });
  } catch { /* one left over only costs a look before the next commit */ }
}

// The time: with -Changed the script is over within 105 s of its start by itself, and PowerShell itself took up to 15 s to start on a
// loaded machine. LIMIT is past both, so that it isn't stopped with a window open
const SECONDS = 80; export const SCRIPT_MS = 105_000, CLEAR_LIMIT = 125_000;
const run = (mpr, file) => spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", SAVE_APP, "-Mpr", mpr, "-ForCommit", "-Changed", file, "-Seconds", String(SECONDS)], { encoding: "utf8", timeout: CLEAR_LIMIT, windowsHide: true });
// Before a commit over the connection: null when no change is noted, else { state, said }
//   "clear"   Studio Pro takes none of them for unsaved now; said: what was saved, "" when nothing had to be
//   "theirs"  it also has unsaved work that isn't the suite's: nothing was saved, and the commit must not be sent
//   "busy"    the computer was too slow to open Commit in time: nothing was done, and the commit must not be sent, since it would wait
//   "failed"  Studio Pro's commit showed an Error, or Save and continue was pressed and it isn't known that it saved: it must not be sent
//   "open"    a window may still be open in Studio Pro: the commit must not be sent
//   "unknown" it couldn't be looked at (locked screen, another window open), and nothing was pressed: the commit goes ahead as if nothing were noted
// lockFree: runs it again while another agent has the mouse and keyboard (vc-connection.mjs whenLockFree)
export function clearBeforeCommit(mpr, { ask = run, lockFree = (f) => f() } = {}) {
  if (!modelWrites(mpr).length) return null;
  const at = Date.now(), r = lockFree(() => ask(mpr, writesFile(mpr)));
  // Decided on all of what it said, and every document stays named in it.
  // SAVING: said as Save and continue is pressed, all that is known of a run that was stopped
  const all = `${r.stdout ?? ""}${String(r.stderr ?? "").replace(/\s+At [A-Z]:\\[\s\S]*/, "")}`, saving = all.match(/^SAVING: (.*?)\r?$/m)?.[1], text = all.replace(/^SAVING: .*\r?\n?/gm, "");
  const said = (r.status === null ? `it was stopped after ${CLEAR_LIMIT / 1000} s, so Studio Pro's Commit window may still be open there: close it with Cancel, never Commit${saving ? `. Before that Save and continue was pressed for ${saving}, so that was probably saved, any edit of Josh's in it too: tell him` : ""}` : text).replace(/\s+/g, " ").trim();
  // none open in a tab, so Commit wasn't asked: the notes stay, and the next commit only looks again
  if (r.status === 0 && /Studio Pro's commit (then )?showed /.test(said)) return { state: "failed", said };
  if (r.status === 0) { if (!/open in a tab/.test(said)) clearModelWrites(mpr, at); return { state: "clear", said: /^saved: /.test(said) ? said.replace(/^saved: /, "") : "" }; }
  if (r.status === 3) return { state: "theirs", said };
  if (r.status === 4) return { state: "busy", said };
  if (r.status === null || /LOOK AT STUDIO PRO:|Commit window may still be open/.test(said)) return { state: "open", said };
  return { state: r.status === 5 || saving ? "failed" : "unknown", said };
}
// The command that saves every open document before a commit
export const saveCommand = (mpr) => `powershell -NoProfile -File "${SAVE_APP}" -Mpr "${mpr}" -ForCommit`;
// said before that command where Studio Pro's question named documents and it isn't known who changed them
export const ASK_FIRST = "It saves every open document: when one that was named isn't the suite's change, it can be Josh's unfinished work, so ask him first";
// Why the commit must not be sent, for Claude, or "" when it can be
export function clearRefusal(mpr, c) {
  if (c?.state === "theirs") return `${c.said}. It may be Josh's own unfinished work, so nothing was saved: name it to him and ask. Only once he says it goes into the commit, save every open document (${saveCommand(mpr)}), then commit again`;
  if (c?.state === "busy") return `${c.said}. Studio Pro would hold the commit over a document a suite script changed, which has to be saved first: run the commit again when the computer is less busy`;
  if (c?.state === "failed") return `${c.said.replace(/\.$/, "")}. So a document a suite script changed may not be saved, or the commit would fail the same way: put right what Studio Pro says there, then commit again, which looks first`;
  if (c?.state === "open") return `a window may still be open in Studio Pro from the look for unsaved documents before the commit: ${c.said}`;
  return "";
}
// What to tell of one that can be sent, or ""
export const clearNote = (c) => (!c?.said ? "" : c.state === "clear" ? `saved first, any edit of Josh's in it too, so tell him: ${c.said}` : `couldn't see whether Studio Pro counts a document as unsaved (${c.said}), so the commit may wait behind its question`);
