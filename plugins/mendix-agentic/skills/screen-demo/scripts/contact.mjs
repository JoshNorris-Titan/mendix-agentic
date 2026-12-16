// One image with stills from a video, 3 a row, each labelled with its time, so a recording can be checked before
// it is handed over. finish() makes one itself (one still per caption); this is for a video by hand.
//   node contact.mjs <video.webm> <out.png> [N=9] [--at 3.5,10,22]
import { findWorkspace, loadChromium } from "./lib/env.mjs";
import { INSPECT_LAUNCH, contactSheet } from "./lib/inspect.mjs";

const args = process.argv.slice(2);
const atIdx = args.indexOf("--at");
const times = atIdx >= 0 ? String(args[atIdx + 1] || "").split(",").map(Number).filter((n) => n >= 0) : null;
const [file, out, count = "9"] = atIdx >= 0 ? args.filter((_, i) => i !== atIdx && i !== atIdx + 1) : args;
if (!file || !out || !(Number(count) > 0)) {
  console.error("usage: node contact.mjs <video.webm> <out.png> [N=9] [--at t1,t2,...]");
  process.exit(2);
}
const b = await loadChromium(findWorkspace()).launch(INSPECT_LAUNCH);
try {
  const ts = await contactSheet(b, file, out, { times, count: Number(count) });
  console.log(`${ts.length} stills ${out}`);
} finally { await b.close(); }
