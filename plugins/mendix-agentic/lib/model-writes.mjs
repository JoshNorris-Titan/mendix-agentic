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
const read = (file) => { try { return fs.readFileSync(file, "utf8").split("\n").flatMap((l) => { try { return l.trim() ? [JSON.parse(l)] : []; } catch { return []; } }); } catch { return []; } };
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

// The time: the script ends about 10 s after -Seconds by itself. LIMIT is past that, so that it isn't stopped with a window open
const SECONDS = 80; export const CLEAR_LIMIT = 100_000;
const run = (mpr, file) => spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", SAVE_APP, "-Mpr", mpr, "-ForCommit", "-Changed", file, "-Seconds", String(SECONDS)], { encoding: "utf8", timeout: CLEAR_LIMIT, windowsHide: true });
// Before a commit over the connection: null when no change is noted, else { state, said }
//   "clear"   Studio Pro takes none of them for unsaved now; said: what was saved, "" when nothing had to be
//   "theirs"  it also has unsaved work that isn't the suite's: nothing was saved, and the commit must not be sent
//   "open"    a window may still be open in Studio Pro: the commit must not be sent
//   "unknown" it couldn't be looked at (locked screen, another window open): the commit goes ahead as if nothing were noted
// lockFree: runs it again while another agent has the mouse and keyboard (vc-connection.mjs whenLockFree)
export function clearBeforeCommit(mpr, { ask = run, lockFree = (f) => f() } = {}) {
  if (!modelWrites(mpr).length) return null;
  const at = Date.now(), r = lockFree(() => ask(mpr, writesFile(mpr)));
  const said = (r.status === null ? `it was stopped after ${CLEAR_LIMIT / 1000} s, so Studio Pro's Commit window may still be open there: close it with Cancel, never Commit` : `${r.stdout ?? ""}${r.stderr ?? ""}`).replace(/\s+/g, " ").replace(/ At [A-Z]:\\.*/, "").trim().slice(0, 700);
  if (r.status === 0) { clearModelWrites(mpr, at); return { state: "clear", said: /^saved: /.test(said) ? said.replace(/^saved: /, "") : "" }; }
  if (r.status === 3) return { state: "theirs", said };
  return { state: r.status === null || /LOOK AT STUDIO PRO:|Commit window may still be open/.test(said) ? "open" : "unknown", said };
}
// "theirs" in words for Claude; the command that saves everything, once Josh has said so
export const theirsText = (mpr, said) => `${said}. It may be Josh's own unfinished work, so nothing was saved: name it to him. When it should go into the commit, save it (skills/autonomous/scripts/save-app.ps1 -Mpr "${mpr}" -ForCommit, which saves every open document), then commit again`;
