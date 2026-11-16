// Waits until a Mendix app's .mpr has not changed for `stillMs` (8 s by default): a model write made through Studio
// Pro reaches the file a few seconds after the call returns. With `maxMs`, stops waiting after that long.
// Shared by autonomous/scripts/commit.mjs and merge.mjs and version-control/scripts/vc.mjs.
import fs from "node:fs";

export async function settleMpr(mprPath, { stillMs = 8000, maxMs = Infinity } = {}) {
  const mtime = () => fs.statSync(mprPath).mtimeMs;
  const by = Date.now() + maxMs;
  let last = mtime(), still = Date.now();
  while (Date.now() - still < stillMs && Date.now() < by) {
    await new Promise((r) => setTimeout(r, 1000));
    const m = mtime();
    if (m !== last) { last = m; still = Date.now(); }
  }
}
