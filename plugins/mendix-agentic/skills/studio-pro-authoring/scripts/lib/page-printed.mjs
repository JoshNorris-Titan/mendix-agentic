// The calls page-guard.mjs revert printed for a page, so the pre-write check (hooks/model-preflight.mjs) lets the suite's own
// put-back through where it takes a language out of a title, and nothing else that looks like one: the very same call, within
// an hour. Kept in .claude/state/page-put-backs.json.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { stable } from "./page-revert.mjs";

const HOUR = 3600000, fileIn = (stateDir) => path.join(stateDir, "page-put-backs.json");
// the parts of a call that say what it changes
const mark = ({ moduleName, pageName, patches, documentType, documentName, operations, script }) => crypto.createHash("sha256").update(stable({ moduleName, pageName, patches, documentType, documentName, operations, script })).digest("hex");
const kept = (stateDir) => { try { const l = JSON.parse(fs.readFileSync(fileIn(stateDir), "utf8")); return Array.isArray(l) ? l.filter((e) => Date.now() - e.at >= 0 && Date.now() - e.at < HOUR) : []; } catch { return []; } };

export function notePrinted(stateDir, calls) {
  if (!calls.length) return;
  const file = fileIn(stateDir), at = Date.now(), marks = calls.map(mark);
  fs.mkdirSync(stateDir, { recursive: true });
  fs.writeFileSync(`${file}.${process.pid}`, JSON.stringify([...kept(stateDir).filter((e) => !marks.includes(e.mark)), ...marks.map((m) => ({ mark: m, at }))]));
  fs.renameSync(`${file}.${process.pid}`, file);
}
export const wasPrinted = (stateDir, call) => { const m = mark(call); return kept(stateDir).some((e) => e.mark === m); };
