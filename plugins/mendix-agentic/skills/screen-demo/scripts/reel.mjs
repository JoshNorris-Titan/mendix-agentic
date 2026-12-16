// Join several recordings into one video with a card before each (a release reel for a sprint review), or show a
// change before and after (SPB-164). Both write an H.264 MP4 with the suite's full ffmpeg (lib/ffmpeg.mjs), which
// is installed once when missing. The cards are drawn by the suite's Chromium, so they look like the title cards
// startDemo draws.
//   node reel.mjs <spec.json>                       a reel: its own spec, or a deployment-summary spec
//   node reel.mjs --before <a> --after <b> --out <x.mp4> [--side] [--title "..." (one after the other only)]
// Own spec: { "out": "...mp4", "title": "...", "subtitle": "...", "end": "...", "items": [{ "video": "...", "title": "...", "subtitle": "..." }] }
// A deployment-summary spec (folder, title, tickets[].videos[].file) makes <folder>\<output stem>-reel.mp4.
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, isAbsolute, basename } from "node:path";
import { pathToFileURL } from "node:url";
import { findWorkspace, loadChromium } from "./lib/env.mjs";
import { ensureFullFfmpeg, runFfmpeg } from "./lib/ffmpeg.mjs";
import { plainText } from "./lib/present.mjs";

export const REEL = { width: 1920, height: 1080, fps: 25, card: 3, background: "0x0f2747" };

/** The items of a reel from either spec shape: [{ video, title, subtitle }] plus out, title, subtitle, end. */
export function reelPlan(spec, specPath = "") {
  const here = dirname(specPath || ".");
  const abs = (dir, f) => (isAbsolute(f) ? f : join(dir, f));
  if (Array.isArray(spec.items)) {
    return {
      out: abs(here, spec.out || "reel.mp4"), title: spec.title || "", subtitle: spec.subtitle || "", end: spec.end || "",
      items: spec.items.map((i) => ({ video: abs(here, i.video), title: i.title || "", subtitle: i.subtitle || "" })),
    };
  }
  if (Array.isArray(spec.tickets)) {
    const dir = spec.folder || here;
    const stem = String(spec.output || "changes.html").replace(/\.html?$/i, "");
    const items = [];
    for (const t of spec.tickets) {
      (t.videos || []).forEach((v, i) => items.push({
        video: abs(dir, v.file),
        title: i === 0 ? t.title : v.label || t.title,
        subtitle: i === 0 ? [t.key, (t.who || []).join(", ")].filter(Boolean).join(" - ") : v.label ? t.title : "",
      }));
    }
    return { out: join(dir, `${stem}-reel.mp4`), title: spec.title || "", subtitle: spec.heading || "", end: "", items };
  }
  throw new Error("REEL: the spec needs items[] (its own shape) or tickets[] (a deployment-summary spec).");
}

/** The filter that scales every input to one size, then joins them in order. n inputs, each [i:v]. */
export function joinFilter(n, { width, height, fps, background } = REEL) {
  const parts = [];
  for (let i = 0; i < n; i++) {
    parts.push(`[${i}:v]scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=${background},setsar=1,fps=${fps},format=yuv420p[v${i}]`);
  }
  return `${parts.join(";")};${Array.from({ length: n }, (_, i) => `[v${i}]`).join("")}concat=n=${n}:v=1:a=0[out]`;
}

/** Side by side, each half as wide, with a label bar above (input 2, a picture of the labels). */
export function sideFilter({ width, height, fps, background } = REEL, bar = 90) {
  const w = width / 2, h = height - bar;
  const fit = (i) => `[${i}:v]scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:color=${background},setsar=1,fps=${fps}[s${i}]`;
  return `${fit(0)};${fit(1)};[s0][s1]hstack=inputs=2:shortest=0[pair];[2:v]scale=${width}:${bar},setsar=1[bar];[bar][pair]vstack=inputs=2:shortest=1,format=yuv420p[out]`;
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const CARD_CSS = `body{margin:0;width:100vw;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;
  background:linear-gradient(135deg,#0f2747,#1f4f96);color:#fff;font-family:"Segoe UI",system-ui,sans-serif;text-align:center}
  h1{font-weight:700;font-size:66px;line-height:1.2;margin:0;max-width:80vw}p{font-weight:400;font-size:34px;line-height:1.4;margin:0;opacity:.85;max-width:70vw}
  small{font-weight:600;font-size:20px;letter-spacing:.14em;text-transform:uppercase;opacity:.7}`;

async function drawCards(cards, dir, { width, height }) {
  const b = await loadChromium(findWorkspace()).launch();
  try {
    const p = await b.newPage({ viewport: { width, height } });
    const files = [];
    for (let i = 0; i < cards.length; i++) {
      const c = cards[i];
      const html = c.bar
        ? `<body style="margin:0;display:grid;grid-template-columns:1fr 1fr;background:#0f2747;color:#fff;font:700 40px 'Segoe UI',sans-serif">${c.bar.map((t) => `<div style="display:flex;align-items:center;justify-content:center;height:${height}px">${esc(plainText(t))}</div>`).join("")}</body>`
        : `<style>${CARD_CSS}</style><body>${c.tag ? `<small>${esc(c.tag)}</small>` : ""}<h1>${esc(plainText(c.title))}</h1>${c.subtitle ? `<p>${esc(plainText(c.subtitle))}</p>` : ""}</body>`;
      await p.setContent(html);
      const f = join(dir, `card${i}.png`);
      await p.screenshot({ path: f });
      files.push(f);
    }
    return files;
  } finally { await b.close(); }
}

/** Build a reel: a title card (when titled), then a card and the video for each item, then an end card. Returns the path. */
export async function buildReel(plan, opts = REEL) {
  const ff = ensureFullFfmpeg(process.env, { log: (m) => process.stderr.write(m + "\n") });
  const tmp = mkdtempSync(join(tmpdir(), "reel-"));
  try {
    const seq = [];
    if (plan.title) seq.push({ card: { title: plan.title, subtitle: plan.subtitle, tag: "What's new" } });
    for (const it of plan.items) {
      if (it.title) seq.push({ card: { title: it.title, subtitle: it.subtitle } });
      seq.push({ video: it.video });
    }
    if (plan.end) seq.push({ card: { title: plan.end } });
    const cards = seq.filter((s) => s.card).map((s) => s.card);
    const files = await drawCards(cards, tmp, opts);
    let ci = 0;
    const inputs = [];
    for (const s of seq) {
      if (s.card) inputs.push("-loop", "1", "-framerate", String(opts.fps), "-t", String(opts.card), "-i", files[ci++]);
      else inputs.push("-i", s.video);
    }
    runFfmpeg(ff, [...inputs, "-filter_complex", joinFilter(seq.length, opts), "-map", "[out]", "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-movflags", "+faststart", "-an", plan.out]);
    return plan.out;
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

/** Before and after: one after the other with a card before each, or (side) next to each other under a label bar. */
export async function buildBeforeAfter({ before, after, out, side = false, title = "", labels = ["Before", "After"] }, opts = REEL) {
  if (!side) return buildReel({ out, title, subtitle: "", end: "", items: [{ video: before, title: labels[0] }, { video: after, title: labels[1] }] }, opts);
  const ff = ensureFullFfmpeg(process.env, { log: (m) => process.stderr.write(m + "\n") });
  const tmp = mkdtempSync(join(tmpdir(), "ba-"));
  try {
    const [bar] = await drawCards([{ bar: labels }], tmp, { width: opts.width, height: 90 });
    runFfmpeg(ff, ["-i", before, "-i", after, "-loop", "1", "-i", bar, "-filter_complex", sideFilter(opts, 90), "-map", "[out]", "-shortest",
      "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-movflags", "+faststart", "-an", out]);
    return out;
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const a = process.argv.slice(2);
  const val = (k) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : undefined; };
  try {
    if (a.includes("--before")) {
      const before = val("--before"), after = val("--after"), out = val("--out");
      if (!before || !after || !out) throw new Error("usage: node reel.mjs --before <a> --after <b> --out <x.mp4> [--side] [--title \"...\" (one after the other only)]");
      console.log(await buildBeforeAfter({ before, after, out, side: a.includes("--side"), title: val("--title") || "" }));
    } else {
      if (!a[0]) throw new Error("usage: node reel.mjs <spec.json>");
      const plan = reelPlan(JSON.parse(readFileSync(a[0], "utf8").replace(/^﻿/, "")), a[0]);
      if (!plan.items.length) throw new Error("REEL: no videos in the spec.");
      console.log(await buildReel(plan));
      console.log(`${plan.items.length} video(s): ${plan.items.map((i) => basename(i.video)).join(", ")}`);
    }
  } catch (e) { console.error(String(e.message || e)); process.exitCode = 1; }
}
