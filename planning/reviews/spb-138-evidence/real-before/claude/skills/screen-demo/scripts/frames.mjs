// Pull N still frames out of a .webm (evenly spaced) so the recording can be checked before handing it over.
// Playwright's bundled ffmpeg can't write PNGs, so this plays the video in a headless page and screenshots it.
//   node frames.mjs <video.webm> <outDir> [N=8]
import { createRequire } from "node:module";
import { mkdirSync, readFileSync } from "node:fs";

const require = createRequire("C:/Users/Josh/Mendix/WebCoQuote/ui/package.json");
const { chromium } = require("playwright");

const [file, outDir, count = "8"] = process.argv.slice(2);
if (!file || !outDir) throw new Error("usage: node frames.mjs <video.webm> <outDir> [N]");
mkdirSync(outDir, { recursive: true });
const n = Number(count);

const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
await p.setContent(`<video id=v muted style="width:1440px;height:900px" src="data:video/webm;base64,${readFileSync(file).toString("base64")}"></video>`);
// A recorded webm reports Infinity until it has been seeked to the end once.
const dur = await p.evaluate(() => new Promise((r) => {
  const v = document.getElementById("v");
  const go = () => { v.currentTime = 1e9; setTimeout(() => r(v.duration), 500); };
  if (v.readyState >= 1) go(); else v.onloadedmetadata = go;
}));
console.log(`duration ${dur.toFixed(1)}s`);
for (let i = 0; i < n; i++) {
  const t = (dur * (i + 0.5)) / n;
  await p.evaluate((t) => new Promise((r) => { const v = document.getElementById("v"); v.onseeked = () => r(); v.currentTime = t; }), t);
  const path = `${outDir}/f${String(i).padStart(2, "0")}.png`;
  await p.screenshot({ path });
  console.log(`${t.toFixed(1)}s ${path}`);
}
await b.close();
