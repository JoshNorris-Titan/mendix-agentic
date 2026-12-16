// screen-demo: reading and finishing video files with ffmpeg (SPB-170, SPB-173, SPB-178). What a file is (its
// container, codec, colour tags, length, chapters and subtitle streams), the one H.264 setting every MP4 uses, the
// finished MP4 (poster, subtitles and chapters inside, keyframes every 2 s, bt709, dead time sped up), a GIF with a
// size cap, and the checks a reel gets. ffmpeg-static has no ffprobe, so files are read from `ffmpeg -i`.
// Nothing here makes a video longer: the finished MP4 is refused if it runs past its source.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, statSync, writeFileSync, readFileSync } from "node:fs";
import { devNull, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { holdFor, analyseFrames, checkLines } from "./present.mjs";

/** Seconds from "HH:MM:SS.xx"; NaN when it isn't one. */
export function hms(s) {
  const m = /^(\d+):(\d+):(\d+(?:\.\d+)?)$/.exec(String(s).trim());
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : NaN;
}

/**
 * What `ffmpeg -i` says about a file: { format, duration (NaN when the file doesn't say), start, video: { codec,
 * pixFmt, range, colorspace, primaries, trc, width, height, fps } | null, subtitles: [codec], chapters: [{ start,
 * end, title }] }.
 */
export function parseInfo(text) {
  const t = String(text).replace(/\r/g, "");
  const format = /^Input #0, ([^\n]+?), from /m.exec(t)?.[1] ?? "";
  const d = /Duration: ([^,]+), start: (-?[\d.]+)/.exec(t);
  const duration = d ? hms(d[1]) : NaN;
  const start = d ? Number(d[2]) : 0;
  let video = null;
  const v = /Stream #0:\d+[^:]*: Video: (\w+)[^,]*, (\w+)(?:\(([^)]*)\))?, (\d+)x(\d+)[^\n]*?(?:, ([\d.]+) fps)?/.exec(t);
  if (v) {
    // "(tv, bt709, progressive)" when all three are bt709, "(tv, bt470bg/unknown/unknown, progressive)" otherwise
    const parts = (v[3] || "").split(",").map((s) => s.trim());
    const range = ["tv", "pc"].includes(parts[0]) ? parts[0] : "";
    const desc = parts.find((p) => /^(bt|smpte|unknown|reserved|iec|gbr|fcc|ycgco|linear|log|arib|chroma|ictcp|jedec|film|ebu|bt2020)/.test(p) && p !== "progressive") || "";
    const [colorspace = "", primaries = colorspace, trc = colorspace] = desc.includes("/") ? desc.split("/") : [desc, desc, desc];
    const fps = /, ([\d.]+) fps/.exec(t.slice(v.index).split("\n")[0])?.[1];
    video = { codec: v[1], pixFmt: v[2], range, colorspace, primaries, trc, width: Number(v[4]), height: Number(v[5]), fps: fps ? Number(fps) : NaN };
  }
  const subtitles = [...t.matchAll(/Stream #0:\d+[^:]*: Subtitle: (\w+)/g)].map((m) => m[1]);
  const chapters = [];
  for (const m of t.matchAll(/Chapter #0:\d+: start (-?[\d.]+), end (-?[\d.]+)\n(?:\s+Metadata:\n\s+title\s+: ([^\n]*))?/g)) {
    chapters.push({ start: Number(m[1]), end: Number(m[2]), title: m[3] ?? "" });
  }
  return { format, duration, start, video, subtitles, chapters };
}

/** parseInfo for a file. ffmpeg exits 1 when it is given no output; its report is on stderr either way. */
export function fileInfo(ff, file) {
  if (!existsSync(file)) throw new Error(`NO-FILE: ${file}`);
  const r = spawnSync(ff, ["-hide_banner", "-i", file], { encoding: "utf8", timeout: 60000 });
  const info = parseInfo(r.stderr || "");
  if (!info.format) throw new Error(`NOT-A-VIDEO: ffmpeg can't read ${file} (${String(r.stderr || "").trim().split("\n").pop()})`);
  return info;
}

/** The last time= ffmpeg reported while copying the video out (for a file whose header has no length). */
function measuredLength(ff, file) {
  // Playwright's own ffmpeg has no null muxer, only webm; the full one has both
  for (const fmt of ["null", "webm"]) {
    const r = spawnSync(ff, ["-hide_banner", "-nostdin", "-i", file, "-map", "0:v:0", "-c", "copy", "-f", fmt, "-y", devNull], { encoding: "utf8", timeout: 300000 });
    const times = [...String(r.stderr || "").matchAll(/time=\s*(\d+:\d+:\d+(?:\.\d+)?)/g)].map((m) => hms(m[1]));
    if (r.status === 0 && times.length) return times.at(-1);
  }
  return NaN;
}

/** A video's running time in seconds: the header's, or measured when the header has none (a raw recording). */
export function durationOf(ff, file) {
  const info = fileInfo(ff, file);
  const d = Number.isFinite(info.duration) ? info.duration : measuredLength(ff, file);
  if (!Number.isFinite(d)) throw new Error(`NO-LENGTH: ffmpeg can't tell how long ${file} is.`);
  return d;
}

/** The times of the key frames (where a player can jump to). Full ffmpeg only; decodes every frame (VP9 can't skip). */
export function keyframeTimes(ff, file) {
  const r = spawnSync(ff, ["-hide_banner", "-nostdin", "-i", file, "-map", "0:v:0", "-vf", "showinfo", "-f", "null", "-"], { encoding: "utf8", timeout: 300000, maxBuffer: 1 << 28 });
  return [...String(r.stderr || "").matchAll(/pts_time:\s*(-?[\d.]+)[^\n]*iskey:1/g)].map((m) => Number(m[1]));
}

// ---- the one MP4 setting ------------------------------------------------------------------------------------

/** Every MP4 the suite makes (single, reel, side by side, trimmed) uses this quality. */
export const MP4_QUALITY = { preset: "slow", crf: 18 };
/** At most this many seconds between key frames, so a chapter or a seek starts at once. */
export const KEYFRAME_SECONDS = 2;
/** Convert to the BT.709 matrix (HD video) and limited range, in a filter chain. */
// accurate rounding: without it white comes out as Y 234, U/V 127 (a faint green) instead of 235/128/128
export const TO_BT709 = "scale=in_color_matrix=auto:in_range=auto:out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int+full_chroma_inp,format=yuv420p";
/** The output tags that say so, so browsers don't shift colours (Titan red). */
export const BT709_TAGS = ["-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv"];

/** Key frames every KEYFRAME_SECONDS and at each extra time (chapter starts), for a video `duration` long. */
export function keyframeList(duration, extra = []) {
  const at = new Set();
  for (let t = 0; t < duration; t += KEYFRAME_SECONDS) at.add(t.toFixed(3));
  for (const t of extra) if (t >= 0 && t < duration) at.add(Number(t).toFixed(3));
  return [...at].map(Number).sort((a, b) => a - b).map((t) => t.toFixed(3)).join(",");
}

/** The H.264 encoder arguments every MP4 uses: same quality, bt709 tags, key frames, web start. */
export function mp4Codec({ duration = null, keyframes = [] } = {}) {
  const kf = duration ? keyframeList(duration, keyframes) : `expr:gte(t,n_forced*${KEYFRAME_SECONDS})`;
  return ["-c:v", "libx264", "-preset", MP4_QUALITY.preset, "-crf", String(MP4_QUALITY.crf), "-pix_fmt", "yuv420p",
    "-force_key_frames", kf, ...BT709_TAGS, "-movflags", "+faststart"];
}

// ---- subtitles and chapters ----------------------------------------------------------------------------------

const ENTITIES = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&nbsp;": " ", "&lrm;": "‎", "&rlm;": "‏" };
/** Caption text made safe for a WebVTT cue: & < > escaped (once, even when they already were), no blank lines, no "-->". */
export function vttEscape(text) {
  const plain = String(text ?? "").replace(/&(amp|lt|gt|nbsp|lrm|rlm);/g, (m) => ENTITIES[m]);
  return plain.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/-->/g, "--&gt;")
    .replace(/\r/g, "").split("\n").map((l) => l.trim()).filter(Boolean).join("\n");
}

/** Plain text from an escaped cue. */
export function vttUnescape(text) {
  return String(text ?? "").replace(/&(amp|lt|gt|nbsp|lrm|rlm);/g, (m) => ENTITIES[m]);
}

const vttTime = (seconds) => {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const p = (n, w = 2) => String(n).padStart(w, "0");
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor((ms % 3600000) / 60000))}:${p(Math.floor((ms % 60000) / 1000))}.${p(ms % 1000, 3)}`;
};

/** Cues ({ start, end, text }) from a WebVTT file's text. Cue text comes back plain (unescaped). */
export function parseVtt(text) {
  const out = [];
  const blocks = String(text ?? "").replace(/^﻿/, "").replace(/\r/g, "").split(/\n{2,}/);
  for (const b of blocks) {
    const lines = b.split("\n");
    const i = lines.findIndex((l) => l.includes("-->"));
    if (i < 0) continue;
    const [a, z] = lines[i].split("-->").map((s) => s.trim().split(/\s+/)[0]);
    const time = (s) => (s.split(":").length === 2 ? hms(`00:${s}`) : hms(s));
    const start = time(a), end = time(z);
    if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
    out.push({ start, end, text: vttUnescape(lines.slice(i + 1).join("\n").trim()) });
  }
  return out;
}

/** A WebVTT file from cues, with the text escaped. */
export function cuesToVtt(cues) {
  return "WEBVTT\n\n" + cues.map((c, i) => `${i + 1}\n${vttTime(c.start)} --> ${vttTime(c.end)}\n${vttEscape(c.text) || " "}\n`).join("\n");
}

/** A chapter title on one line (players show one). */
export const oneLine = (s) => String(s ?? "").replace(/\s*\n\s*/g, " ").trim();

/** ffmpeg's metadata file for chapters [{ start, end, title }], seconds. */
export function chaptersMetadata(chapters, title = "") {
  const esc = (s) => oneLine(s).replace(/[=;#\\]/g, (c) => `\\${c}`);
  const lines = [";FFMETADATA1", ...(title ? [`title=${esc(title)}`] : [])];
  for (const c of chapters) {
    lines.push("[CHAPTER]", "TIMEBASE=1/1000", `START=${Math.round(c.start * 1000)}`, `END=${Math.round(c.end * 1000)}`, `title=${esc(c.title)}`);
  }
  return lines.join("\n") + "\n";
}

/**
 * The chapters an MP4 gets: the chapters file's, with one for the title card in front when the first chapter
 * starts after it (the title is the first caption when that starts at 0, else `title`, else "Introduction").
 * Each runs to the next; the last to `duration`.
 */
export function withTitleChapter(chapters, cues, duration, title = "") {
  const list = [...chapters].filter((c) => c.start < duration).sort((a, b) => a.start - b.start);
  if (!list.length && !title) return [];
  if (!list.length || list[0].start > 0.5) {
    const first = cues.find((c) => c.start < 0.5);
    list.unshift({ start: 0, end: list[0]?.start ?? duration, title: title || first?.text || "Introduction" });
  } else list[0] = { ...list[0], start: 0 };
  return list.map((c, i) => ({ ...c, end: i + 1 < list.length ? list[i + 1].start : duration }));
}

// ---- dead time -------------------------------------------------------------------------------------------------

/** Stretches with nothing moving, from ffmpeg's freezedetect report; one still at the end runs to `duration`. */
export function parseFreezes(text, duration) {
  const out = [];
  let open = null;
  for (const m of String(text).matchAll(/lavfi\.freezedetect\.freeze_(start|end): (-?[\d.]+)/g)) {
    if (m[1] === "start") open = Number(m[2]);
    else if (open !== null) { out.push({ start: open, end: Number(m[2]) }); open = null; }
  }
  if (open !== null && Number.isFinite(duration)) out.push({ start: open, end: duration });
  return out;
}

/** Where nothing moves for at least `min` seconds, between start and start+length of file (times from start). */
export function findStills(ff, file, { start = 0, length = null, min = 1.5, noise = 0.001 } = {}) {
  const span = [...(start > 0 ? ["-ss", start.toFixed(3)] : []), ...(length ? ["-t", length.toFixed(3)] : [])];
  const r = spawnSync(ff, ["-hide_banner", "-nostdin", ...span, "-i", file, "-map", "0:v:0", "-vf", `fps=25,scale=480:-2,freezedetect=n=${noise}:d=${min}`, "-f", "null", "-"], { encoding: "utf8", timeout: 600000, maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error(`ffmpeg failed: ${String(r.stderr || "").trim().split("\n").pop()}`);
  const ends = [...String(r.stderr).matchAll(/time=\s*(\d+:\d+:\d+(?:\.\d+)?)/g)].map((m) => hms(m[1]));
  return parseFreezes(r.stderr, length ?? ends.at(-1));
}

/**
 * The plan for speeding up dead time: segments [{ start, end, speed }] covering 0..duration. A still stretch longer
 * than `min` seconds is sped up `speed` times, except `margin` seconds at each end of it (so the screen is seen to
 * settle) and the reading time of a caption or chapter that appears in it (present.mjs holdFor). Pieces shorter than
 * `shortest` are left alone.
 */
export function speedPlan(stills, { duration, cues = [], chapters = [], min = 1.5, margin = 0.4, speed = 4, shortest = 0.4 } = {}) {
  const guard = [...cues.map((c) => ({ start: c.start, end: c.start + holdFor(c.text) / 1000 })),
    ...chapters.map((c) => ({ start: c.start, end: c.start + holdFor(c.title) / 1000 }))];
  const fast = [];
  for (const s of stills) {
    if (!(s.end - s.start > min)) continue;
    let pieces = [{ start: Math.max(0, s.start + margin), end: Math.min(duration, s.end - margin) }];
    for (const g of guard) {
      pieces = pieces.flatMap((p) => (g.end <= p.start || g.start >= p.end ? [p] : [
        ...(g.start > p.start ? [{ start: p.start, end: g.start }] : []),
        ...(g.end < p.end ? [{ start: g.end, end: p.end }] : []),
      ]));
    }
    fast.push(...pieces.filter((p) => p.end - p.start >= shortest));
  }
  fast.sort((a, b) => a.start - b.start);
  const out = [];
  let at = 0;
  for (const f of fast) {
    if (f.start < at) continue;
    if (f.start > at) out.push({ start: at, end: f.start, speed: 1 });
    out.push({ start: f.start, end: f.end, speed });
    at = f.end;
  }
  if (at < duration) out.push({ start: at, end: duration, speed: 1 });
  return out;
}

/** A time on the source's clock, moved to the sped-up clock. */
export function mapTime(segments, t) {
  let out = 0;
  for (const s of segments) {
    if (t <= s.start) break;
    out += (Math.min(t, s.end) - s.start) / s.speed;
  }
  return out;
}

/** The running time after the plan. */
export const plannedLength = (segments) => segments.reduce((n, s) => n + (s.end - s.start) / s.speed, 0);

/** The filter that turns input 0 into [out]: constant 25 fps, bt709, and each segment at its speed. */
export function speedFilter(segments, fps = 25) {
  const head = `[0:v]fps=${fps},${TO_BT709}`;
  if (!segments.some((s) => s.speed !== 1)) return `${head}[out]`;
  const n = segments.length;
  const parts = [`${head},split=${n}${segments.map((_, i) => `[s${i}]`).join("")}`];
  segments.forEach((s, i) => {
    const pts = s.speed === 1 ? "PTS-STARTPTS" : `(PTS-STARTPTS)/${s.speed}`;
    parts.push(`[s${i}]trim=start=${s.start.toFixed(3)}:end=${s.end.toFixed(3)},setpts=${pts}[p${i}]`);
  });
  parts.push(`${segments.map((_, i) => `[p${i}]`).join("")}concat=n=${n}:v=1:a=0,fps=${fps}[out]`);
  return parts.join(";");
}

// ---- the finished MP4 -----------------------------------------------------------------------------------------

/**
 * The MP4 for a recording, encoded once from `source` (the uncut recording, with the cut as start and end, or the
 * cut WebM with neither): bt709, the suite's quality, key frames every 2 s and at each chapter, the subtitles
 * (`vtt`) and chapters (`chapters`, plus one for the title card) inside it, a poster image beside it, and still
 * stretches sped up unless `speedUp` is false. The subtitles and chapters inside are re-timed to the sped-up clock;
 * the .vtt files beside the WebM are left as they are. Written beside `out` and moved over it only after it is
 * checked. Returns { out, poster, duration, sourceDuration, saved, segments, cues, chapters }.
 */
export function finishMp4({ ffmpeg, source, out, start = 0, end = null, vtt = null, chapters = null, title = "", speedUp = true, speed = 4, poster = undefined, posterAt = null }) {
  if (!ffmpeg) throw new Error("NO-FULL-FFMPEG: finishMp4 needs the full ffmpeg (lib/ffmpeg.mjs ensureFullFfmpeg).");
  const total = durationOf(ffmpeg, source);
  const from = Math.max(0, Number(start) || 0);
  const to = end === null || end === undefined ? total : Math.min(Number(end), total);
  if (!(to - from > 0.1)) throw new Error(`NOTHING-TO-ENCODE: ${from.toFixed(2)}..${to.toFixed(2)} s of a ${total.toFixed(2)} s video.`);
  const length = to - from;
  const read = (f) => (f && existsSync(f) ? readFileSync(f, "utf8") : "");
  const cues = parseVtt(read(vtt)).filter((c) => c.start < length).map((c) => ({ ...c, end: Math.min(c.end, length) }));
  const marks = parseVtt(read(chapters)).map((c) => ({ start: c.start, end: c.end, title: c.text }));
  const stills = speedUp ? findStills(ffmpeg, source, { start: from, length }) : [];
  const segments = speedUp ? speedPlan(stills, { duration: length, cues, chapters: marks, speed }) : [{ start: 0, end: length, speed: 1 }];
  const outLength = plannedLength(segments);
  const map = (t) => mapTime(segments, t);
  const cuesOut = cues.map((c) => ({ ...c, start: map(c.start), end: map(c.end) })).filter((c) => c.end - c.start >= 0.05);
  const chaptersOut = withTitleChapter(marks.map((c) => ({ ...c, start: map(c.start), end: map(c.end) })), cuesOut, outLength, title);

  const tmp = mkdtempSync(join(tmpdir(), "mp4-"));
  const part = out.replace(/\.mp4$/i, "") + ".part.mp4";
  try {
    const inputs = [...(from > 0 ? ["-ss", from.toFixed(3)] : []), "-t", length.toFixed(3), "-i", source];
    const maps = ["-map", "[out]"];
    let next = 1;
    if (cuesOut.length) {
      writeFileSync(join(tmp, "subs.vtt"), cuesToVtt(cuesOut));
      inputs.push("-i", join(tmp, "subs.vtt"));
      maps.push("-map", `${next}:s`, "-c:s", "mov_text", "-metadata:s:s:0", "language=eng", "-metadata:s:s:0", "handler_name=English");
      next++;
    }
    if (chaptersOut.length) {
      writeFileSync(join(tmp, "chapters.txt"), chaptersMetadata(chaptersOut));
      inputs.push("-i", join(tmp, "chapters.txt"));
      maps.push("-map_chapters", String(next), "-map_metadata", String(next));
      next++;
    } else maps.push("-map_chapters", "-1");
    run(ffmpeg, [...inputs, "-filter_complex", speedFilter(segments), ...maps,
      ...mp4Codec({ duration: outLength, keyframes: chaptersOut.map((c) => c.start) }), "-an", "-t", outLength.toFixed(3), part]);
    // checked before it replaces anything
    const info = fileInfo(ffmpeg, part);
    const problems = [];
    if (!/mp4/.test(info.format) || info.video?.codec !== "h264") problems.push(`not an H.264 MP4 (${info.format}, ${info.video?.codec})`);
    if (info.video?.colorspace !== "bt709" || info.video?.primaries !== "bt709" || info.video?.trc !== "bt709") problems.push("no bt709 tags");
    if (!(info.duration <= length + 0.1)) problems.push(`${info.duration} s is longer than its ${length.toFixed(2)} s source`);
    if (!(Math.abs(info.duration - outLength) < 0.5)) problems.push(`${info.duration} s, not the planned ${outLength.toFixed(2)} s`);
    if (cuesOut.length && !info.subtitles.includes("mov_text")) problems.push("the subtitles are not inside");
    if (chaptersOut.length && info.chapters.map((c) => c.title).join("\n") !== chaptersOut.map((c) => oneLine(c.title)).join("\n")) problems.push(`chapters ${JSON.stringify(info.chapters.map((c) => c.title))}, not ${JSON.stringify(chaptersOut.map((c) => c.title))}`);
    if (problems.length) throw new Error(`MP4 REFUSED: ${problems.join("; ")}`);
    renameSync(part, out);
  } finally {
    rmSync(part, { force: true });
    rmSync(tmp, { recursive: true, force: true });
  }
  const duration = durationOf(ffmpeg, out);
  let posterFile = null;
  if (poster !== null) {
    posterFile = poster || out.replace(/\.mp4$/i, "") + ".poster.jpg";
    const at = posterAt ?? Math.min(1, duration / 2);
    // a poster is a nicety: if it can't be made, the checked MP4 still stands (review of 2.34.0)
    try { run(ffmpeg, ["-ss", at.toFixed(3), "-i", out, "-frames:v", "1", "-q:v", "3", "-update", "1", posterFile]); }
    catch { rmSync(posterFile, { force: true }); posterFile = null; }
  }
  return { out, poster: posterFile, duration, sourceDuration: length, saved: Math.max(0, length - duration), segments, cues: cuesOut, chapters: chaptersOut };
}

function run(ff, args) {
  const r = spawnSync(ff, ["-hide_banner", "-loglevel", "error", "-nostdin", "-y", ...args], { encoding: "utf8", timeout: 900000, maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error(`ffmpeg failed: ${String(r.stderr || r.error?.message || "").trim().split("\n").pop()}`);
}

// ---- GIF -------------------------------------------------------------------------------------------------------

/** The sizes tried, best first, until the GIF fits under its cap. */
export const GIF_STEPS = [{ fps: 10, width: 960 }, { fps: 8, width: 800 }, { fps: 6, width: 640 }, { fps: 5, width: 480 }, { fps: 4, width: 360 }];
/** A GIF's cap: 8 MB, about what a ticket or a chat takes. */
export const GIF_MAX_BYTES = 8 * 1024 * 1024;

/** The ffmpeg arguments for one GIF try. loop: false plays once, true repeats forever. */
export function gifTryArgs(input, output, { fps = 10, width = 960, loop = false } = {}) {
  const f = `fps=${fps},scale='min(${width},iw)':-2:flags=lanczos`;
  return ["-i", input, "-filter_complex", `[0:v]${f},split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4`, "-loop", loop ? "0" : "-1", output];
}

/**
 * A GIF no bigger than maxBytes: smaller and fewer frames until it fits (the running time stays the same). Plays once
 * unless loop. Throws GIF-TOO-BIG (nothing written) when even the smallest try is over the cap.
 */
export function makeGif(ff, input, output, { maxBytes = GIF_MAX_BYTES, loop = false } = {}) {
  const part = output.replace(/\.gif$/i, "") + ".part.gif";
  try {
    let last = 0;
    for (const step of GIF_STEPS) {
      run(ff, gifTryArgs(input, part, { ...step, loop }));
      last = statSync(part).size;
      if (last <= maxBytes) { renameSync(part, output); return { out: output, bytes: last, ...step }; }
    }
    throw new Error(`GIF-TOO-BIG: ${(last / 1048576).toFixed(1)} MB at the smallest size, over the ${(maxBytes / 1048576).toFixed(1)} MB cap; trim the video or use the MP4.`);
  } finally { rmSync(part, { force: true }); }
}

/** Whether a GIF repeats: its NETSCAPE2.0 block is what makes it loop; without it, it plays once. */
export function gifLoops(file) {
  return readFileSync(file).includes(Buffer.from("NETSCAPE2.0"));
}

// ---- checks for a finished file (reels, side by sides) ----------------------------------------------------------

/** Grey frames (w x h, fps a second) of a video, decoded by ffmpeg: what present.mjs analyseFrames reads. */
export function greyFramesOf(ff, file, { fps = 2, w = 160, h = 90 } = {}) {
  const r = spawnSync(ff, ["-hide_banner", "-loglevel", "error", "-nostdin", "-i", file, "-map", "0:v:0", "-vf", `fps=${fps},scale=${w}:${h},format=gray`, "-f", "rawvideo", "-"], { timeout: 600000, maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error(`ffmpeg failed: ${String(r.stderr || "").trim().split("\n").pop()}`);
  const size = w * h, frames = [];
  for (let i = 0; i + size <= r.stdout.length; i += size) frames.push(new Uint8Array(r.stdout.subarray(i, i + size)));
  return frames;
}

/** A contact sheet of a finished video with ffmpeg alone (the suite's Chromium can't play H.264): 3 a row. */
export function contactSheetOf(ff, file, out, { count = 9, duration = null } = {}) {
  const d = duration ?? durationOf(ff, file);
  const rows = Math.ceil(count / 3);
  run(ff, ["-i", file, "-vf", `fps=${(count / d).toFixed(5)},scale=480:-2,tile=3x${rows}:padding=6:color=white`, "-frames:v", "1", "-update", "1", out]);
  return out;
}

/** The tag and format problems of a finished MP4, as CHECK lines (empty: fine). */
export function mp4Problems(info, { maxDuration = Infinity } = {}) {
  const out = [];
  if (!/mp4/.test(info.format) || info.video?.codec !== "h264") out.push(`CHECK FAILED: not an H.264 MP4 (${info.format}, ${info.video?.codec}).`);
  if (info.video && (info.video.colorspace !== "bt709" || info.video.primaries !== "bt709" || info.video.trc !== "bt709")) out.push("CHECK FAILED: no bt709 colour tags; colours shift in browsers.");
  if (info.duration > maxDuration + 0.1) out.push(`CHECK FAILED: ${info.duration.toFixed(1)} s is longer than its parts (${maxDuration.toFixed(1)} s).`);
  return out;
}

/**
 * The checks a finished MP4 that demo-lib didn't record gets (a reel, a side by side), the same as a single video's
 * (present.mjs analyseFrames and checkLines: blank first or last frame, nothing moving for 8 s) plus its tags and
 * that it runs no longer than its parts (`expected` seconds). Writes a contact sheet to `sheet` when given.
 * Returns the lines: CONTACT <sheet>, then CHECK lines or CHECKS OK.
 */
export function finishedChecks(ff, file, { expected = null, sheet = null, stillSeconds = 8 } = {}) {
  const lines = [];
  const info = fileInfo(ff, file);
  if (sheet) {
    try { mkdirSync(dirname(sheet), { recursive: true }); lines.push(`CONTACT ${contactSheetOf(ff, file, sheet, { duration: info.duration })}`); }
    catch (e) { lines.push(`NO CONTACT SHEET: ${String(e.message || e).split("\n")[0]}`); }
  }
  const out = mp4Problems(info, { maxDuration: expected ?? Infinity });
  if (expected !== null && info.duration < expected - 0.5) out.push(`CHECK: ${info.duration.toFixed(1)} s is shorter than its parts (${expected.toFixed(1)} s); a part was cut short.`);
  const analysis = analyseFrames(greyFramesOf(ff, file), { fps: 2, stillSeconds });
  // a reel has no time budget: it is as long as what it joins
  out.push(...checkLines({ analysis, kind: "demo", title: "reel" }).filter((l) => !/should take/.test(l)));
  return [...lines, ...(out.length ? out : ["CHECKS OK"])];
}
