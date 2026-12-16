// screen-demo: read a finished video in a headless page (SPB-162). Playwright's own ffmpeg can't write images or
// raw frames, so the checks, stills and contact sheets play the file in Chromium and draw it to a canvas. The file is
// opened by its file:// URL (not copied into the page), every seek has a time limit, and the video's own size is used.
import { pathToFileURL } from "node:url";
import { writeFileSync } from "node:fs";

/** Open a video file in a new page of `browser`. Returns { page, duration, width, height }. */
export async function openVideo(browser, file, { timeout = 15000 } = {}) {
  const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
  page.setDefaultTimeout(timeout);
  await page.goto(pathToFileURL(file).href);
  const meta = await page.evaluate((timeout) => new Promise((resolve, reject) => {
    const v = document.querySelector("video");
    if (!v) return reject(new Error("no video element: not a video file?"));
    v.muted = true; v.pause();
    const t0 = Date.now();
    // A recorded webm reports Infinity until it has been seeked to the end once; poll until the length is known.
    const poll = () => {
      if (v.readyState >= 1 && Number.isFinite(v.duration) && v.duration > 0) return resolve({ duration: v.duration, width: v.videoWidth, height: v.videoHeight });
      // a very short recording can keep reporting Infinity: once seeked to its end, where it stopped is its length
      if (v.readyState >= 1 && v.currentTime > 0 && v.currentTime < 1e8 && Date.now() - t0 > 2000) return resolve({ duration: v.currentTime, width: v.videoWidth, height: v.videoHeight });
      if (v.readyState >= 1 && v.currentTime < 1e8) { try { v.currentTime = 1e9; } catch {} }
      if (Date.now() - t0 > timeout) return reject(new Error(`the video's length could not be read within ${timeout / 1000} s`));
      setTimeout(poll, 100);
    };
    v.addEventListener("error", () => reject(new Error(`the browser can't play this file (${v.error?.message || v.error?.code})`)));
    poll();
  }), timeout);
  return { page, ...meta };
}

// Seek and wait, with a time limit, inside the page.
const SEEK = `(t, limit) => new Promise((resolve, reject) => {
  const v = document.querySelector("video");
  const timer = setTimeout(() => reject(new Error("seek to " + t + " s timed out")), limit);
  v.addEventListener("seeked", () => { clearTimeout(timer); resolve(); }, { once: true });
  v.currentTime = Math.max(0, Math.min(t, v.duration - 0.05));
})`;

/** Small grey frames, `fps` a second, for the checks: [Uint8Array(w*h)]. */
export async function greyFrames(opened, { fps = 2, w = 96, h = 54, limit = 4000 } = {}) {
  const { page, duration } = opened;
  const n = Math.max(1, Math.floor(duration * fps));
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = Math.min(duration - 0.05, (i + 0.5) / fps);
    const data = await page.evaluate(async ({ t, w, h, limit, SEEK }) => {
      await eval(SEEK)(t, limit);
      const v = document.querySelector("video");
      const c = (window.__c ||= Object.assign(document.createElement("canvas"), { width: w, height: h }));
      const g = c.getContext("2d", { willReadFrequently: true });
      g.drawImage(v, 0, 0, w, h);
      const px = g.getImageData(0, 0, w, h).data;
      const grey = new Array(w * h);
      for (let j = 0; j < w * h; j++) grey[j] = (px[j * 4] * 3 + px[j * 4 + 1] * 6 + px[j * 4 + 2]) / 10 | 0;
      return grey;
    }, { t, w, h, limit, SEEK });
    out.push(Uint8Array.from(data));
  }
  return out;
}

/** A JPEG data URL of the frame at t seconds, `width` wide. */
export async function stillAt(opened, t, { width = 720, limit = 4000 } = {}) {
  const { page, width: vw, height: vh } = opened;
  const height = Math.round((width * vh) / vw);
  return page.evaluate(async ({ t, width, height, limit, SEEK }) => {
    await eval(SEEK)(t, limit);
    const v = document.querySelector("video");
    const c = Object.assign(document.createElement("canvas"), { width, height });
    c.getContext("2d").drawImage(v, 0, 0, width, height);
    return c.toDataURL("image/jpeg", 0.85);
  }, { t, width, height, limit, SEEK });
}

/** Evenly spaced times across a video. */
export const evenTimes = (duration, n) => Array.from({ length: n }, (_, i) => (duration * (i + 0.5)) / n);

/**
 * A contact sheet: one still per time, 3 a row, each with its label (a caption, or the time) under it. Writes a PNG.
 * Returns the times used.
 */
export async function contactSheet(browser, file, out, { times, labels = [], count = 9, cols = 3, cell = 640 } = {}) {
  const opened = await openVideo(browser, file);
  try {
    const ts = times?.length ? times : evenTimes(opened.duration, count);
    const shots = [];
    for (const t of ts) shots.push(await stillAt(opened, t, { width: cell }));
    const cellH = Math.round((cell * opened.height) / opened.width);
    const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
    const sheet = await browser.newPage({ viewport: { width: cell * cols, height: 400 } });
    try {
      await sheet.setContent(`<body style="margin:0;background:#222;font:14px Segoe UI,sans-serif;color:#eee;display:grid;grid-template-columns:repeat(${cols},${cell}px)">${shots
        .map((s, i) => `<figure style="margin:0;border:1px solid #111"><img src="${s}" width=${cell} height=${cellH} style="display:block"><figcaption style="padding:4px 8px;height:36px;overflow:hidden">${ts[i].toFixed(1)} s${labels[i] ? " - " + esc(labels[i]) : ""}</figcaption></figure>`)
        .join("")}</body>`);
      await sheet.screenshot({ path: out, fullPage: true });
    } finally { await sheet.close(); }
    return ts;
  } finally { await opened.page.close(); }
}

/** Write each still as its own JPEG file (frames.mjs). */
export async function writeStills(browser, file, outFiles, times, { width } = {}) {
  const opened = await openVideo(browser, file);
  try {
    for (let i = 0; i < times.length; i++) {
      const url = await stillAt(opened, times[i], { width: width || opened.width });
      writeFileSync(outFiles[i], Buffer.from(url.split(",")[1], "base64"));
    }
    return opened.duration;
  } finally { await opened.page.close(); }
}

// file:// pages are each their own origin, so a canvas that draws the video is "tainted" without this.
export const INSPECT_LAUNCH = { args: ["--allow-file-access-from-files"] };
