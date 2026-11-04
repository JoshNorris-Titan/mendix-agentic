// node contact.mjs <video.webm> <out.png> [N=6] — one image with N evenly spaced stills (3 per row).
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire("C:/Users/Josh/Mendix/WebCoQuote/ui/package.json");
const { chromium } = require("playwright");
const [file, out, count = "6"] = process.argv.slice(2);
const n = Number(count);
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
await p.setContent(`<video id=v muted style="width:1440px;height:900px" src="data:video/webm;base64,${readFileSync(file).toString("base64")}"></video><canvas id=c></canvas>`);
const dur = await p.evaluate(() => new Promise((r) => { const v = document.getElementById("v"); const go = () => { v.currentTime = 1e9; setTimeout(() => r(v.duration), 500); }; if (v.readyState >= 1) go(); else v.onloadedmetadata = go; }));
const shots = [];
for (let i = 0; i < n; i++) {
  const t = (dur * (i + 0.5)) / n;
  shots.push(await p.evaluate((t) => new Promise((r) => { const v = document.getElementById("v"); v.onseeked = () => { const c = document.createElement("canvas"); c.width = 720; c.height = 450; c.getContext("2d").drawImage(v, 0, 0, 720, 450); r(c.toDataURL("image/jpeg", 0.8)); }; v.currentTime = t; }), t));
}
const cols = 3, rows = Math.ceil(n / cols);
await p.setViewportSize({ width: 720 * cols, height: 450 * rows });
await p.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(${cols},720px);gap:0">${shots.map((s) => `<img src="${s}" width=720 height=450>`).join("")}</body>`);
await p.screenshot({ path: out });
console.log(`${dur.toFixed(1)}s ${out}`);
await b.close();
