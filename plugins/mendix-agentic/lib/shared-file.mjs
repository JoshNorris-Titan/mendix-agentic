// A small file several hooks read and write at once (.claude/state/ledger.json, last-check.json). Windows refuses the
// rename, and now and then the read, while another process has the file open: tried again for five seconds.
// Two written at the same moment: the later one stands.
import fs from "node:fs";

function again(fn) {
  // for 5 s, at uneven moments: on a busy machine half a second at even ones wasn't enough for four writers at once (SPB-311)
  for (const until = Date.now() + 5000; ;) try { return fn(); } catch (e) { if (Date.now() >= until || !/^(EPERM|EBUSY|EACCES)$/.test(e.code)) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10 + Math.random() * 30); }
}
export const readShared = (file) => again(() => fs.readFileSync(file, "utf8")).replace(/^\uFEFF/, "");
export function writeShared(file, text) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text);
  try { again(() => fs.renameSync(tmp, file)); } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
}
