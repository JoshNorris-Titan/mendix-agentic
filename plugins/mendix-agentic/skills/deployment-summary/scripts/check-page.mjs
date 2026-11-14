// deployment-summary: one check of the built page -- every video loads, every download link is
// wired, nothing throws, and the page does not scroll sideways at phone width.
//   node check-page.mjs <page.html>      (from the workspace root; uses the suite's Playwright, screen-demo/scripts/lib/env.mjs)
import { pathToFileURL } from "node:url";
import { findWorkspace, loadChromium } from "../../screen-demo/scripts/lib/env.mjs";

const page = process.argv[2];
if (!page) { console.error("usage: node check-page.mjs <page.html>"); process.exit(2); }
const chromium = loadChromium(findWorkspace());
const url = pathToFileURL(page).href;
const b = await chromium.launch();
const errors = [];
let bad = 0;
for (const width of [1280, 400]) {
  const p = await b.newPage({ viewport: { width, height: 900 } });
  p.on("pageerror", (e) => errors.push(String(e).split("\n")[0]));
  await p.goto(url);
  await p.waitForTimeout(4000);
  const r = await p.evaluate(() => ({
    videos: [...document.querySelectorAll("figure")].map((f) => {
      const v = f.querySelector("video"), a = f.querySelector("a.dl");
      return { key: f.closest("article")?.id, ok: v.readyState >= 1 && isFinite(v.duration), dur: f.querySelector(".dur")?.textContent, link: a?.href.startsWith("data:video/") };
    }),
    overflow: document.documentElement.scrollWidth - window.innerWidth,
  }));
  if (width === 1280) for (const v of r.videos) {
    if (!v.ok || !v.link) bad++;
    console.log(`${v.ok && v.link ? "OK  " : "FAIL"} ${v.key} ${v.dur || "(no length)"}${v.link ? "" : " download link not wired"}`);
  }
  if (r.overflow > 0) { bad++; console.log(`FAIL scrolls sideways by ${r.overflow}px at ${width}px`); }
  await p.close();
}
await b.close();
if (errors.length) { bad++; console.log("PAGE ERRORS: " + errors.join(" / ")); }
console.log(bad ? `${bad} problem(s)` : "ALL GOOD");
process.exit(bad ? 1 : 0);
