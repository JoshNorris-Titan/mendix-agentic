// A small file several hooks read and write at once (.claude/state/ledger.json, last-check.json). Windows refuses the
// rename, and now and then the read, while another process has the file open: tried again for a while.
// Two written at the same moment: the later one stands.
import fs from "node:fs";
import path from "node:path";

// Each wait ends after 2 s, and all of a process's waits together after 4 s (then each after 0.5 s): the hooks have a time limit of
// their own, and after-tool.mjs keeps 5 s of it free. Uneven moments, since at even ones four writers kept meeting (SPB-311).
let waited = 0;
function again(fn) {
  const from = Date.now(), limit = Math.max(500, Math.min(2000, 4000 - waited));
  try {
    for (;;) try { return fn(); } catch (e) { if (Date.now() - from >= limit || !/^(EPERM|EBUSY|EACCES)$/.test(e.code)) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10 + Math.random() * 30); }
  } finally { waited += Date.now() - from; }
}
export const readShared = (file) => again(() => fs.readFileSync(file, "utf8")).replace(/^\uFEFF/, "");
// what a process that was stopped in the middle of a write left beside the file
function sweep(file) {
  const dir = path.dirname(file), name = `${path.basename(file)}.`; let all; try { all = fs.readdirSync(dir); } catch { return; }
  for (const f of all) {
    const pid = f.startsWith(name) && f.slice(name.length).match(/^(\d+)\.tmp$/)?.[1]; if (!pid || Number(pid) === process.pid) continue;
    try { process.kill(Number(pid), 0); } catch (e) { if (e.code === "ESRCH") try { fs.rmSync(path.join(dir, f), { force: true }); } catch { /* the next write's */ } }
  }
}
export function writeShared(file, text) {
  sweep(file);
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text);
  try { again(() => fs.renameSync(tmp, file)); } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
}
