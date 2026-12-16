// deployment-summary: build the management page from a spec, with every video embedded once.
//   node build-page.mjs <spec.json>
// The spec's folder holds the videos; the page is written beside them as spec.output (default
// changes.html) and zipped to the same name with .zip. See ../SKILL.md for the spec shape.
import { readFileSync, writeFileSync, statSync, existsSync } from "node:fs";
import { dirname, join, basename } from "node:path";
import { execFileSync } from "node:child_process";
import { subtitlesBeside, trackTag, vttDataUrl } from "../../../lib/video-subtitles.mjs";

const specPath = process.argv[2];
if (!specPath) { console.error("usage: node build-page.mjs <spec.json>"); process.exit(2); }
const spec = JSON.parse(readFileSync(specPath, "utf8"));
const dir = spec.folder || dirname(specPath);
const out = join(dir, spec.output || "changes.html");

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Each video is embedded once, as its <video> src; the download link copies it at load time. Its subtitles go in
// with it (SPB-175): the video's `subtitles` file, else the .vtt beside it with the same name.
const missing = [];
const video = (v) => {
  const p = join(dir, v.file);
  if (!existsSync(p)) { missing.push(v.file); return ""; }
  const type = /\.mp4$/i.test(v.file) ? "video/mp4" : "video/webm";
  const data = `data:${type};base64,` + readFileSync(p).toString("base64");
  const subs = v.subtitles ? join(dir, v.subtitles) : subtitlesBeside(p);
  if (v.subtitles && !existsSync(subs)) { missing.push(v.subtitles); return ""; }
  return `
        <figure>
          <video controls preload="metadata" src="${data}">${subs ? trackTag(vttDataUrl(subs)) : ""}</video>
          <figcaption><span>${v.label ? esc(v.label) + " · " : ""}<span class="dur"></span></span><a class="dl" href="#" download="${esc(v.download || basename(v.file))}">Download video</a></figcaption>
        </figure>`;
};

const tickets = spec.tickets.map((t) => `
    <article id="${esc(t.key.toLowerCase())}">
      <div class="text">
        <div class="meta"><span class="key">${esc(t.key)}</span>${(t.who || []).map((w) => `<span class="who">${esc(w)}</span>`).join("")}</div>
        <h2>${esc(t.title)}</h2>
        ${(Array.isArray(t.body) ? t.body : [t.body]).map((p) => `<p>${esc(p)}</p>`).join("\n        ")}
        ${t.note ? `<p class="note">${esc(t.note)}</p>` : ""}
      </div>
      <div class="media">${(t.videos || []).map(video).join("")}
      </div>
    </article>`).join("\n");

const also = spec.alsoIn?.length ? `
  <section class="also" aria-labelledby="also-h">
    <h2 id="also-h">Also in this release (no video)</h2>
    <ul>
${spec.alsoIn.map((a) => `      <li><span class="key">${esc(a.key)}</span><span>${esc(a.text)}</span></li>`).join("\n")}
    </ul>
  </section>` : "";

if (missing.length) { console.error("MISSING VIDEOS: " + missing.join(", ")); process.exit(1); }

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(spec.title)}</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Schibsted+Grotesk:wght@600;700&family=Public+Sans:wght@400;500;600&display=swap">
<style>
/* Layout: one reading column of ticket entries; each entry pairs a short plain-language note with its video. */
:root {
  --bg: #fbfafa; --surface: #ffffff; --fg: #1f1b1c; --muted: #5f5658; --line: #e7e1e2;
  --accent: #a8242b; --accent-soft: #f7e9ea; --chip: #f1eeee;
  --display: "Schibsted Grotesk", "Segoe UI", system-ui, sans-serif;
  --body: "Public Sans", "Segoe UI", system-ui, sans-serif;
  color-scheme: light;
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    --bg: #171415; --surface: #201c1d; --fg: #f1ecec; --muted: #b3a9ab; --line: #3a3334;
    --accent: #e0646a; --accent-soft: #3a2224; --chip: #2c2627; color-scheme: dark;
  }
}
:root[data-theme="dark"] {
  --bg: #171415; --surface: #201c1d; --fg: #f1ecec; --muted: #b3a9ab; --line: #3a3334;
  --accent: #e0646a; --accent-soft: #3a2224; --chip: #2c2627; color-scheme: dark;
}
* { box-sizing: border-box; }
html { padding-top: env(safe-area-inset-top, 0px); padding-bottom: env(safe-area-inset-bottom, 0px); }
body {
  margin: 0; background: var(--bg); color: var(--fg); font: 400 16px/1.6 var(--body);
  padding-left: max(16px, env(safe-area-inset-left, 0px));
  padding-right: max(16px, env(safe-area-inset-right, 0px));
  padding-block: 48px 72px;
}
.wrap { max-width: 980px; margin: 0 auto; display: grid; gap: 40px; }
header { display: grid; gap: 12px; max-width: 68ch; }
.eyebrow { font: 600 12px/1 var(--body); letter-spacing: .12em; text-transform: uppercase; color: var(--accent); }
h1 { font: 700 clamp(30px, 5vw, 44px)/1.1 var(--display); margin: 0; text-wrap: balance; }
header p { margin: 0; color: var(--muted); }
.build { display: flex; flex-wrap: wrap; gap: 8px 20px; font-size: 14px; color: var(--muted); }
.build b { color: var(--fg); font-weight: 600; font-variant-numeric: tabular-nums; }
nav ol { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 8px; }
nav a { display: inline-block; padding: 6px 12px; border-radius: 999px; background: var(--chip); color: var(--fg); text-decoration: none; font-size: 14px; font-weight: 500; }
nav a:hover, nav a:focus-visible { background: var(--accent-soft); color: var(--accent); }
.list { display: grid; border-top: 1px solid var(--line); }
article { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 6fr); gap: 28px; padding-block: 32px; border-bottom: 1px solid var(--line); scroll-margin-top: 16px; }
.text { display: grid; gap: 12px; align-content: start; min-width: 0; }
.meta { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.key { font: 700 13px/1.6 var(--display); letter-spacing: .04em; color: var(--accent); }
.who { font-size: 12px; font-weight: 600; padding: 4px 9px; border-radius: 999px; background: var(--chip); color: var(--muted); }
h2 { font: 700 22px/1.25 var(--display); margin: 0; text-wrap: balance; }
.text p { margin: 0; }
.note { font-size: 14px; color: var(--muted); }
.media { display: grid; gap: 14px; min-width: 0; }
figure { margin: 0; display: grid; gap: 8px; }
figcaption { font-size: 13px; color: var(--muted); display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
video { width: 100%; max-width: 100%; aspect-ratio: 16 / 10; background: #000; border-radius: 8px; border: 1px solid var(--line); display: block; }
a.dl { color: var(--accent); font-weight: 600; text-decoration: none; }
a.dl:hover, a.dl:focus-visible { text-decoration: underline; }
a:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.also { display: grid; gap: 12px; max-width: 68ch; }
.also h2 { font-size: 18px; }
.also ul { margin: 0; padding: 0; list-style: none; display: grid; gap: 8px; }
.also li { display: grid; grid-template-columns: 64px minmax(0, 1fr); gap: 12px; }
footer { font-size: 13px; color: var(--muted); max-width: 68ch; }
@media (max-width: 760px) {
  article { grid-template-columns: minmax(0, 1fr); gap: 18px; }
  body { padding-block: 28px 48px; }
}
</style>
</head>
<body>
<div class="wrap">
  <header>
    <span class="eyebrow">${esc(spec.appName || "")}${spec.appName ? " · " : ""}What's new</span>
    <h1>${esc(spec.heading || "Changes ready for the next release")}</h1>
    <p>${esc(spec.intro)}</p>
    <div class="build">${(spec.facts || []).map((f) => f.value ? `<span>${esc(f.label)} <b>${esc(f.value)}</b></span>` : `<span>${esc(f.label)}</span>`).join("")}</div>
  </header>

  <nav aria-label="Tickets">
    <ol>
${spec.tickets.map((t) => `      <li><a href="#${esc(t.key.toLowerCase())}">${esc(t.key)}</a></li>`).join("\n")}
    </ol>
  </nav>

  <div class="list">
${tickets}
  </div>
${also}

  <footer>${esc(spec.footer || "Videos were recorded on a test copy of the app, using test accounts and test data. The videos are built into this page, so it can be sent on its own as a single file.")}</footer>
</div>
<script>
document.querySelectorAll("figure").forEach(function (fig) {
  var v = fig.querySelector("video"), a = fig.querySelector("a.dl"), d = fig.querySelector(".dur");
  if (v && a) a.href = v.src;
  function len() {
    if (!d || !isFinite(v.duration)) return;
    var s = Math.round(v.duration);
    d.textContent = s < 90 ? s + " seconds" : "about " + Math.round(s / 60) + " minutes";
  }
  if (v) { v.addEventListener("loadedmetadata", len); len(); }
});
</script>
</body>
</html>
`;

writeFileSync(out, html);
const zip = out.replace(/\.html$/, ".zip");
execFileSync("powershell.exe", ["-NoProfile", "-Command",
  `Compress-Archive -Path '${out.replace(/'/g, "''")}' -DestinationPath '${zip.replace(/'/g, "''")}' -CompressionLevel Optimal -Force`]);
const mb = (p) => (statSync(p).size / 1048576).toFixed(1) + " MB";
console.log(`PAGE ${out} (${mb(out)})\nZIP  ${zip} (${mb(zip)})`);
if (statSync(zip).size > 25 * 1048576) console.log("NOTE zip is over 25 MB: too big for most email; send by shared drive or Teams.");
