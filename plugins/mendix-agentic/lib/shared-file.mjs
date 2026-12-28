// A small file several hooks read and write at once (.claude/state/ledger.json, last-check.json). Windows refuses the
// rename, and now and then the read, while another process has the file open: tried again for a while.
// Two written at the same moment: the later one stands, so one that is read, changed and written back takes withLock.
import fs from "node:fs";
import path from "node:path";

// Each wait ends after 2 s, and all of a process's waits together after 4 s (then each after 0.5 s): the hooks have a time limit of
// their own, and after-tool.mjs keeps 10 s of it free. Uneven moments, since at even ones four writers kept meeting (SPB-311).
// waitsEndBy: no wait goes on past then, for a hook that has used most of its time already.
let waited = 0, endBy = Infinity;
export const waitsEndBy = (at) => { endBy = at; };
function again(fn) {
  const from = Date.now(), limit = Math.min(Math.max(500, Math.min(2000, 4000 - waited)), endBy - from);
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
// Runs `change(still)` while no other process that asks for the same lock does: <file>.lock, naming its process. One that can't
// be had within the wait above throws EBUSY. A process stopped while it held one leaves it there: it is taken over at once
// when that process is gone, and at STALE_LOCK_MS when its number has gone to another (a holder is done well before: all its
// waits end). `still()` throws when the lock was taken over all the same: asked right before the file is written.
export const STALE_LOCK_MS = 15000, EMPTY_LOCK_MS = 1000; // empty: stopped between making it and writing its number in it
const busy = (what) => Object.assign(new Error(what), { code: "EBUSY" });
const gone = (pid) => { try { process.kill(pid, 0); return false; } catch (e) { return e.code === "ESRCH"; } };
const ageOf = (file) => { try { return Math.abs(Date.now() - fs.statSync(file).mtimeMs); } catch { return 0; } };
// Removes a lock that was left. One process at a time, and only if it is still the one that was found: else, of two that
// found it, the second would remove the lock the first has made since.
function takeAway(lock, stillIt) {
  const turn = `${lock}.take`;
  try { fs.writeFileSync(turn, "", { flag: "wx" }); } catch (e) { if (e.code === "EEXIST" && ageOf(turn) > STALE_LOCK_MS) fs.rmSync(turn, { force: true }); return; }
  try { if (stillIt()) fs.rmSync(lock, { force: true }); } finally { fs.rmSync(turn, { force: true }); }
}
export function withLock(file, change) {
  const lock = `${file}.lock`, mine = `${process.pid} ${Date.now()} ${Math.random().toString(36).slice(2)}`;
  const holder = () => { try { return fs.readFileSync(lock, "utf8"); } catch (e) { if (e.code === "ENOENT") return null; throw e; } };
  again(() => {
    try { fs.writeFileSync(lock, mine, { flag: "wx" }); return; } catch (e) { if (e.code !== "EEXIST") throw e; }
    const by = holder(), age = ageOf(lock);
    if (by !== null && (by ? gone(Number(by.split(" ")[0])) || age > STALE_LOCK_MS : age > EMPTY_LOCK_MS)) takeAway(lock, () => holder() === by);
    throw busy(`${lock} is held by another process`);
  });
  try { return change(() => { if (again(holder) !== mine) throw busy(`${lock} was taken over`); }); }
  finally { try { again(() => { if (holder() === mine) fs.rmSync(lock, { force: true }); }); } catch { /* taken over once this process is gone */ } }
}
export function writeShared(file, text) {
  sweep(file);
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text);
  try { again(() => fs.renameSync(tmp, file)); } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
}
