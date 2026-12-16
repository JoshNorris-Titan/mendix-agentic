// screen-demo: the pure parts of a recording's presentation (SPB-155). Kinds and their folders and length budgets,
// size presets, caption timing and placement, subtitle and chapter files, the step list, text masks, the on-screen
// test-data scan, and reading a decoded video's frames for the automatic checks. No browser, no files: tested
// directly in test/screen-demo.test.mjs.
import { join } from "node:path";
import { homedir } from "node:os";

// proof: shows Josh a ticket's change works (private). demo: shows stakeholders a new feature. tutorial: teaches
// the people who use the app one task.
export const KINDS = ["proof", "demo", "tutorial"];

/** The kind asked for; proof when none. */
export function chooseKind(kind) {
  const k = kind || "proof";
  if (!KINDS.includes(k)) throw new Error(`REFUSED: kind must be ${KINDS.map((x) => `"${x}"`).join(", ")}, not ${kind}.`);
  return k;
}

// Seconds a video of each kind should stay under. Past it, the checks say so (a warning, not a failure).
export const BUDGET = { proof: 90, demo: 120, tutorial: 60 };

// The video's size, and how much the app is zoomed in it. The video is the browser's own size (Playwright records
// at the page's CSS size), so a bigger, sharper app comes from a bigger video with the page zoomed: 1920x1080 at
// 1.5 lays the app out as 1280x720 and draws its text half as large again.
export const PRESETS = {
  standard: { width: 1440, height: 900, zoom: 1 },
  hd: { width: 1920, height: 1080, zoom: 1.25 },
  tutorial: { width: 1920, height: 1080, zoom: 1.5 },
};
export const DEFAULT_PRESET = { proof: "standard", demo: "hd", tutorial: "tutorial" };
// Phone and tablet sizes for startDemo({ device }): a real narrow page (its own layout), not a desktop page shrunk.
export const DEVICES = {
  phone: { width: 390, height: 844, zoom: 1, isMobile: true, hasTouch: true },
  tablet: { width: 820, height: 1180, zoom: 1, isMobile: true, hasTouch: true },
};

/** The viewport (= the video's size), the page zoom and the device flags: device, else width/height/zoom, else the preset, else the kind's preset. */
export function frameFor({ kind = "proof", preset, device, width, height, zoom } = {}) {
  if (device) {
    const d = DEVICES[device];
    if (!d) throw new Error(`REFUSED: device must be ${Object.keys(DEVICES).map((x) => `"${x}"`).join(" or ")}, not ${device}.`);
    return { ...d, video: { width: d.width, height: d.height } };
  }
  const name = preset || DEFAULT_PRESET[kind] || "standard";
  const p = PRESETS[name];
  if (!p) throw new Error(`REFUSED: preset must be ${Object.keys(PRESETS).map((x) => `"${x}"`).join(", ")}, not ${preset}.`);
  // even sizes: the encoders refuse odd ones
  const w = Math.round((width ?? p.width) / 2) * 2, h = Math.round((height ?? p.height) / 2) * 2;
  return { width: w, height: h, zoom: zoom ?? p.zoom, isMobile: false, hasTouch: false, video: { width: w, height: h } };
}

const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const slugOf = (name) => String(name || "app").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/**
 * Where a recording goes. proof: Desktop\artifacts\recordings\<project>\<ticket>\ (private; ticket required).
 * demo / tutorial: Desktop\artifacts\demos|tutorials\<project>\[<folder or ticket>\] (shareable once Josh approves).
 */
export function outputDir({ kind = "proof", project = {}, ticket, folder, home = homedir(), env = process.env }) {
  const slug = slugOf(project.name);
  // MENDIX_ARTIFACTS_DIR stands in for Desktop\artifacts (the suite's tests record into a temporary folder)
  const artifacts = env.MENDIX_ARTIFACTS_DIR || join(home, "Desktop", "artifacts");
  const check = (what, v) => { if (!KEBAB.test(String(v))) throw new Error(`${what} must be kebab-case: ${v}`); return v; };
  if (kind === "proof") {
    if (!ticket) throw new Error("ticket is required for a proof recording (kebab-case, e.g. \"orx-12\"); a demo or tutorial needs none.");
    return join(artifacts, "recordings", slug, check("ticket", ticket)) + "\\";
  }
  const sub = folder || ticket;
  const base = join(artifacts, kind === "demo" ? "demos" : "tutorials", slug);
  return (sub ? join(base, check(folder ? "folder" : "ticket", sub)) : base) + "\\";
}

// Curly quotes and long dashes came out garbled in some recordings; captions use the plain forms.
export function plainText(s) {
  return String(s ?? "")
    .replace(/[‘’‚′]/g, "'")
    .replace(/[“”„″]/g, '"')
    .replace(/[–—−]/g, "-")
    .replace(/…/g, "...")
    .replace(/ /g, " ");
}

// The longest a caption is held (SPB-174): under the checks' 8 s nothing-moves limit, so a hold never trips it. A
// caption that needs longer to read is flagged as too long, not held longer (no video gets longer).
export const MAX_HOLD = 6000;

/** How long to hold a caption so it can be read: about 2.5 words a second, never under 2.5 s, never over MAX_HOLD. */
export function holdFor(text, { min = 2500, wordsPerSecond = 2.5, max = MAX_HOLD } = {}) {
  const words = String(text || "").trim().split(/\s+/).filter(Boolean).length;
  return Math.min(max, Math.max(min, Math.round((words / wordsPerSecond) * 1000) + 600));
}

// The longest stretch with things happening and no caption before the checker fails it (SPB-174).
export const NO_CAPTION_SECONDS = 6;

/** The stretches of 0..length with no cue showing: [{ from, to }]. */
export function uncaptioned(cues, length) {
  const out = [];
  let at = 0;
  for (const c of [...cues].sort((a, b) => a.start - b.start)) {
    if (c.start > at) out.push({ from: at, to: Math.min(c.start, length) });
    at = Math.max(at, c.end);
  }
  if (length > at) out.push({ from: at, to: length });
  return out.filter((g) => g.to - g.from > 0);
}

/**
 * The teaching checks (SPB-174), from what was recorded, adding no time: a stretch of more than
 * NO_CAPTION_SECONDS with actions (seconds on the video's clock) but no caption fails; a caption held for reading
 * time that needs longer than MAX_HOLD to read is flagged.
 */
export function teachingLines({ cues = [], actions = [], length = 0, texts = [] }) {
  const out = [];
  for (const g of uncaptioned(cues, length)) {
    const n = actions.filter((a) => a >= g.from && a <= g.to).length;
    if (g.to - g.from > NO_CAPTION_SECONDS && n) {
      out.push(`CHECK FAILED: ${g.from.toFixed(0)} s to ${g.to.toFixed(0)} s has ${n} action${n > 1 ? "s" : ""} and no caption; say what is happening (a caption, not a longer hold).`);
    }
  }
  for (const t of new Set(texts.filter(Boolean))) {
    if (holdFor(t, { max: Infinity }) > MAX_HOLD) out.push(`CHECK: ${JSON.stringify(t.length > 60 ? t.slice(0, 57) + "..." : t)} is too long to read in ${MAX_HOLD / 1000} s; shorten the caption (it is not held longer).`);
  }
  return out;
}

/** Top or bottom: away from the thing being acted on. box is { y, height } in CSS pixels; null keeps the current spot. */
export function captionSide(box, viewportHeight, current = "bottom") {
  if (!box || !(viewportHeight > 0)) return current;
  const centre = box.y + box.height / 2;
  // the caption bar covers about the bottom (or top) fifth; anything whose middle is in the lower 55% sends it up
  return centre > viewportHeight * 0.55 ? "top" : "bottom";
}

/** WebVTT time: 00:00:03.250 */
export function vttTime(seconds) {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000), s = Math.floor((ms % 60000) / 1000);
  const pad = (n, w = 2) => String(n).padStart(w, "0");
  return `${pad(h)}:${pad(m)}:${pad(s)}.${pad(ms % 1000, 3)}`;
}

/**
 * Timed captions on the finished video's clock. log: [{ at, text }] in seconds since the recording began; a ""
 * text ends the one before. start and end: the cut. Captions before the start that are still showing at it begin
 * at 0; anything after the end is dropped.
 */
export function cuesFrom(log, start = 0, end = Infinity) {
  const cues = [];
  const sorted = [...log].sort((a, b) => a.at - b.at);
  for (let i = 0; i < sorted.length; i++) {
    const { at, text } = sorted[i];
    if (!text) continue;
    const until = i + 1 < sorted.length ? sorted[i + 1].at : end;
    const s = Math.max(at, start), e = Math.min(until, end);
    if (e - s >= 0.2) cues.push({ start: s - start, end: e - start, text, step: sorted[i].step });
  }
  return cues;
}

/** A WebVTT file from cues. */
export function toVtt(cues) {
  return "WEBVTT\n\n" + cues.map((c, i) => `${i + 1}\n${vttTime(c.start)} --> ${vttTime(c.end)}\n${c.text}\n`).join("\n");
}

/** Chapters (steps, chapter cards) as WebVTT: each runs to the next, the last to the end. */
export function chaptersVtt(marks, duration) {
  const m = [...marks].sort((a, b) => a.at - b.at);
  return "WEBVTT\n\n" + m.map((c, i) => `${i + 1}\n${vttTime(c.at)} --> ${vttTime(i + 1 < m.length ? m[i + 1].at : duration)}\n${c.title}\n`).join("\n");
}

/** A step list for a help page: the title, then each step with its still. stills: file names relative to the .md. */
export function stepsMarkdown({ title, steps, video }) {
  const lines = [`# ${title || "Steps"}`, ""];
  if (video) lines.push(`Video: ${video}`, "");
  steps.forEach((s, i) => {
    lines.push(`${i + 1}. ${s.text}`);
    if (s.still) lines.push("", `   ![Step ${i + 1}](${s.still})`, "");
  });
  return lines.join("\n").replace(/\n{3,}/g, "\n\n") + "\n";
}

/**
 * Text masks: { "manual_consultant": "Jordan Smith", "/E2E[^ ]*\/i": "Northwind" } -> [{ source, flags, to }].
 * A key written /like this/flags is a regular expression; anything else is matched as plain text, whole words only
 * when it starts and ends with a letter or digit.
 */
export function parseMasks(map = {}) {
  const out = [];
  for (const [from, to] of Object.entries(map || {})) {
    const re = /^\/(.+)\/([a-z]*)$/.exec(from);
    if (re) {
      new RegExp(re[1], re[2]); // throws on a bad pattern
      out.push({ source: re[1], flags: re[2].includes("g") ? re[2] : re[2] + "g", to: String(to) });
    } else if (from) {
      const esc = from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const word = /^\w/.test(from) && /\w$/.test(from);
      out.push({ source: word ? `\\b${esc}\\b` : esc, flags: "gi", to: String(to) });
    }
    // a replacement the mask would change again grows each time the page redraws it
    const m = out[out.length - 1];
    if (m && new RegExp(m.source, m.flags.replace("g", "")).test(m.to)) throw new Error(`REFUSED: mask ${JSON.stringify(from)}: its replacement ${JSON.stringify(m.to)} matches it again; pick one that doesn't`);
  }
  return out;
}

/** Apply masks to a text (the same rules the page uses). */
export function applyMasks(text, masks) {
  let t = String(text);
  for (const m of masks) t = t.replace(new RegExp(m.source, m.flags), m.to);
  return t;
}

/**
 * The project's screenDemo.mustNotAppear list (SPB-171): names and details that must never be in a production
 * recording. Each entry is plain text (any case; whole words when it starts and ends with a letter or digit) or
 * /pattern/flags. Returns [{ label, re }].
 */
export function parseMustNotAppear(list = []) {
  return [].concat(list || []).filter((x) => typeof x === "string" && x.trim()).map((x) => {
    const m = /^\/(.+)\/([a-z]*)$/.exec(x);
    if (m) return { label: x, re: new RegExp(m[1], m[2].replace("g", "")) };
    const esc = x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const word = /^\w/.test(x) && /\w$/.test(x);
    return { label: x, re: new RegExp(word ? `\\b${esc}\\b` : esc, "i") };
  });
}

/** The entries of a parsed mustNotAppear list found in text (labels, in list order). */
export function mustNotAppearIn(text, rules) {
  const t = String(text || "");
  return rules.filter((r) => r.re.test(t)).map((r) => r.label);
}

// Words that give away test data, and email addresses. A demo or tutorial on production lists what it saw so it can
// be masked; on any other target nothing is checked (SPB-171: dev and test hold test data).
export const TEST_WORDS = /\b(e2e|test(?:ing)?|tester|demo|dummy|manual|seed(?:ed)?|renamed|lorem|ipsum|blah|asdf|qwerty|qa|regression|load test)\b/i;
export const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

/** The test-looking names and email addresses in a screen's text (lines, de-duplicated, at most `limit`). */
export function testDataIn(text, { limit = 12 } = {}) {
  const found = new Set();
  for (const raw of String(text || "").split(/\n+/)) {
    const line = raw.trim();
    if (!line || line.length > 160) continue;
    for (const e of line.match(EMAIL) || []) found.add(e);
    if (TEST_WORDS.test(line.replace(/_/g, " "))) found.add(line.length > 60 ? line.slice(0, 57) + "..." : line);
    if (found.size >= limit) break;
  }
  return [...found].slice(0, limit);
}

/**
 * Read a decoded video for the checks. frames: Uint8Array grey images (w*h each), fps: how many a second.
 * Returns { duration, blankStart, blankEnd, still: [{ from, to }] } where still lists stretches of at least
 * stillSeconds with no visible change.
 */
export function analyseFrames(frames, { fps = 2, stillSeconds = 8, level = 14, pixels = 3 } = {}) {
  const n = frames.length;
  // changed: at least `pixels` pixels moved by more than `level` grey levels (typing a few letters counts)
  const changed = (a, b) => { let c = 0; for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > level && ++c >= pixels) return true; return false; };
  const blank = (f) => {
    if (!f || !f.length) return true;
    let min = 255, max = 0, sum = 0;
    for (const v of f) { if (v < min) min = v; if (v > max) max = v; sum += v; }
    // a nearly flat frame: all white, all grey (loading) or all dark
    // (a sparse white page with a little text has a wide range: not blank)
    return max - min < 24;
  };
  const still = [];
  let runStart = 0;
  for (let i = 1; i <= n; i++) {
    if (i === n || changed(frames[i], frames[i - 1])) {
      const secs = (i - runStart) / fps;
      if (secs >= stillSeconds) still.push({ from: runStart / fps, to: i / fps });
      runStart = i;
    }
  }
  return { duration: n / fps, blankStart: blank(frames[0]), blankEnd: blank(frames[n - 1]), still };
}

/** The checks' verdict lines from the analysis and what the recorder knows. */
export function checkLines({ analysis, kind = "proof", startUrl = "", endUrl = "", cut = true, signInCut = true, title }) {
  const out = [];
  const budget = BUDGET[kind] ?? 90;
  if (/\/login\.html|\/sso\/|\/signin/i.test(startUrl)) out.push("CHECK FAILED: the video opens on the sign-in page; mark() after signing in, or check the cut.");
  if (!cut && signInCut) out.push("CHECK FAILED: the start was not cut, so the sign-in is in the video (see NOT CUT).");
  if (analysis?.blankStart) out.push("CHECK FAILED: the first frame is blank; settle or wait for the first screen before the video starts.");
  if (analysis?.blankEnd || /\/login\.html/i.test(endUrl)) out.push("CHECK: the video ends on a blank or sign-in screen; end on the result.");
  if (analysis && analysis.duration > budget) out.push(`CHECK: ${analysis.duration.toFixed(0)} s is over the ${budget} s a ${kind} should take; cut steps or split it.`);
  for (const s of analysis?.still || []) out.push(`CHECK: nothing moves from ${s.from.toFixed(0)} s to ${s.to.toFixed(0)} s; shorten the hold or show the next step.`);
  if (kind !== "proof" && !title) out.push(`CHECK: a ${kind} has no title card; pass startDemo({ title }).`);
  return out;
}
