// Pull N still frames out of a video (evenly spaced, or at given times) so the recording can be checked before
// handing it over. Playwright's bundled ffmpeg can't write images, so this plays the video in a headless page.
//   node frames.mjs <video.webm> <outDir> [N=8] [--at 3.5,10,22]
import { findWorkspace, loadChromium } from "./lib/env.mjs";
import { INSPECT_LAUNCH, openVideo, evenTimes, writeStills } from "./lib/inspect.mjs";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const args = process.argv.slice(2);
const atIdx = args.indexOf("--at");
const at = atIdx >= 0 ? String(args[atIdx + 1] || "").split(",").map(Number).filter((n) => n >= 0) : null;
const [file, outDir, count = "8"] = atIdx >= 0 ? args.filter((_, i) => i !== atIdx && i !== atIdx + 1) : args;
if (!file || !outDir || !(Number(count) > 0)) {
  console.error("usage: node frames.mjs <video.webm> <outDir> [N=8] [--at t1,t2,...]");
  process.exit(2);
}
mkdirSync(outDir, { recursive: true });
const b = await loadChromium(findWorkspace()).launch(INSPECT_LAUNCH);
try {
  const o = await openVideo(b, file);
  const times = at?.length ? at : evenTimes(o.duration, Number(count));
  await o.page.close();
  console.log(`duration ${o.duration.toFixed(1)}s ${o.width}x${o.height}`);
  const files = times.map((_, i) => join(outDir, `f${String(i).padStart(2, "0")}.jpg`));
  await writeStills(b, file, files, times);
  times.forEach((t, i) => console.log(`${t.toFixed(1)}s ${files[i]}`));
} finally { await b.close(); }
