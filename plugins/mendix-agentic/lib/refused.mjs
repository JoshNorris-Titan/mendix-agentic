// Tool calls a suite hook refused (every hook that answers through hooks/lib.mjs, and require-approval.mjs), by tool_use_id, one
// per line in .claude/state/refused.log, appended so parallel hooks can't lose each other's lines. A "-<id>" line, written up to
// 3.4.0 for a call Josh was asked about and allowed, takes one back.
import fs from "node:fs";
import path from "node:path";

const refusedFile = (dir) => path.join(dir, ".claude", "state", "refused.log");

// Only calls the ledger holds are asked about, so the hooks leave the others out (a read refused in a loop would push a
// refused write out of the last 2,000). Kept bounded: two hooks cutting it at the same moment can lose a line, and a
// refused write then owes a check it doesn't need.
export function recordRefused(dir, toolUseId) {
  if (toolUseId) try { fs.mkdirSync(path.dirname(refusedFile(dir)), { recursive: true }); appendLine(refusedFile(dir), toolUseId, 200000, 2000); } catch {}
}
export function appendLine(file, line, maxBytes, keep) {
  let size = 0; try { size = fs.statSync(file).size; } catch {}
  if (size > maxBytes) fs.writeFileSync(file, fs.readFileSync(file, "utf8").split("\n").filter(Boolean).slice(-keep).join("\n") + "\n");
  fs.appendFileSync(file, `${line}\n`);
}
export function loadRefused(dir) {
  const set = new Set();
  try {
    for (const line of fs.readFileSync(refusedFile(dir), "utf8").split(/\r?\n/).slice(-2000)) {
      if (!line) continue;
      if (line.startsWith("-")) set.delete(line.slice(1));
      else set.add(line);
    }
  } catch {}
  return set;
}
