// Cut a recording to where the demo starts (rather than the sign-in page, SPB-151) and where it ends (before the
// sign-out, SPB-162). demo-lib's finish() calls cutRange() with the moment the first sign-in finished (or mark()) and
// the moment the steps ended; by hand:
//   node trim.mjs <video.webm|.mp4> <start seconds> [end seconds]
// A start or end past the video's length is refused (exit 1) and the video is left as it was (SPB-170).
// Uses the suite's full ffmpeg when it is installed (lib/ffmpeg.mjs), else the one Playwright installs beside its
// Chromium (VP8 on 1.61.1's build 1011, VP9 on later builds). It re-encodes: a stream copy can only cut on a key
// frame, seconds away, and would leave part of the sign-in in. The re-encode keeps the quality the recording has
// (SPB-163: it was 1 Mb/s, which blurred text a second time).
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, renameSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { playwrightDir } from "./lib/env.mjs";
import { findFullFfmpeg } from "./lib/ffmpeg.mjs";
import { durationOf, fileInfo, mp4Codec, TO_BT709, KEYFRAME_SECONDS } from "./lib/media.mjs";

/** Where Playwright keeps its browsers and ffmpeg: PLAYWRIGHT_BROWSERS_PATH, else %LOCALAPPDATA%\ms-playwright. */
export function browsersDir(env = process.env, home = homedir()) {
  // "0": Playwright keeps them inside playwright-core.
  if (env.PLAYWRIGHT_BROWSERS_PATH === "0") return join(playwrightDir(env), "node_modules", "playwright-core", ".local-browsers");
  if (env.PLAYWRIGHT_BROWSERS_PATH) return env.PLAYWRIGHT_BROWSERS_PATH;
  return join(env.LOCALAPPDATA || join(home, "AppData", "Local"), "ms-playwright");
}

/** The ffmpeg revision the suite's Playwright uses, from its browsers.json; null when it can't be read. */
export function ffmpegRevision(env = process.env) {
  try {
    const list = JSON.parse(readFileSync(join(playwrightDir(env), "node_modules", "playwright-core", "browsers.json"), "utf8"));
    return list.browsers.find((b) => b.name === "ffmpeg")?.revision ?? null;
  } catch { return null; }
}

/** The suite's Playwright ffmpeg, or null when it isn't installed. */
export function ffmpegPath(env = process.env) {
  const rev = ffmpegRevision(env);
  if (!rev) return null;
  const exe = process.platform === "win32" ? "ffmpeg-win64.exe" : process.platform === "darwin" ? "ffmpeg-mac" : "ffmpeg-linux";
  const file = join(browsersDir(env), `ffmpeg-${rev}`, exe);
  return existsSync(file) ? file : null;
}

/** WebM, unless the file is an .mp4 (SPB-170: trimming an MP4 gave WebM data under the .mp4 name). */
export const formatFor = (file) => (/\.mp4$/i.test(String(file)) ? "mp4" : "webm");

/**
 * The ffmpeg arguments that write input from `seconds` on (to `end`, when given) to output, in output's own format:
 * an .mp4 gets the suite's H.264 setting (lib/media.mjs), a .webm VP9 when the build has it (a third the size of VP8
 * at the same sharpness, SPB-173), else VP8. Key frames every 2 s, not on every faded frame.
 */
export function cutArgs(input, output, seconds, encoders, end = null) {
  const vp8 = /^\s*V\S*\s+libvpx\s/m.test(encoders);
  const vp9 = /^\s*V\S*\s+libvpx-vp9\s/m.test(encoders);
  const x264 = /^\s*V\S*\s+libx264\s/m.test(encoders);
  const length = end !== null && end > seconds ? (Number(end) - Number(seconds)) : null;
  let codec;
  if (formatFor(output) === "mp4") {
    if (!x264) throw new Error("NO-ENCODER: an .mp4 needs the full ffmpeg (libx264); this one hasn't got it.");
    codec = ["-vf", TO_BT709, ...mp4Codec(length ? { duration: length } : {})];
  } else {
    if (!vp8 && !vp9) throw new Error("NO-ENCODER: this ffmpeg has neither the VP8 nor the VP9 encoder.");
    const keys = ["-g", String(KEYFRAME_SECONDS * 25), "-keyint_min", String(KEYFRAME_SECONDS * 25)];
    codec = vp9
      ? ["-c:v", "libvpx-vp9", "-crf", "24", "-b:v", "0", "-deadline", "good", "-cpu-used", "4", "-row-mt", "1", ...keys]
      : ["-c:v", "libvpx", "-crf", "4", "-b:v", "6M", "-qmin", "0", "-qmax", "30", "-deadline", "good", "-cpu-used", "4", ...keys];
  }
  // -ss before -i: ffmpeg decodes from the key frame before and drops frames up to the exact second.
  return ["-hide_banner", "-loglevel", "error", "-y", "-ss", Number(seconds).toFixed(2), "-i", input,
    ...(length ? ["-t", length.toFixed(2)] : []), ...codec, "-an", "-f", formatFor(output), output];
}

/** Replace file with itself from `seconds` on. Throws (file untouched) when ffmpeg is missing or fails. */
export function cutStart(file, seconds, env = process.env) {
  if (!(seconds > 0)) throw new Error(`nothing to cut: ${seconds}`);
  return cutRange(file, seconds, null, env);
}

/**
 * How far past the video's end an end may be and still mean "to the end". The recorder's clock starts a little
 * before the video's, so its end mark runs about 0.4-0.5 s past the last frame; a second covers that, and a
 * larger overshoot is still refused as a wrong number.
 */
export const END_SLACK = 1;

/**
 * Replace file with itself from `start` to `end` (null: to the end). Refuses (file untouched) a start or end past
 * the video's length; throws (file untouched) when ffmpeg is missing or fails. The cut is written beside the file
 * and only moved over it once its format, codec and length are checked (SPB-170).
 */
export function cutRange(file, start, end = null, env = process.env) {
  const seconds = Math.max(0, Number(start) || 0);
  if (!(seconds > 0) && !(end > 0)) throw new Error(`nothing to cut: ${start}..${end}`);
  const ffmpeg = findFullFfmpeg(env) || ffmpegPath(env);
  if (!ffmpeg) throw new Error(`NO-FFMPEG: Playwright's ffmpeg isn't in ${browsersDir(env)}; run "npx playwright install ffmpeg" in ${playwrightDir(env)}.`);
  const length = durationOf(ffmpeg, file);
  if (seconds >= length) throw new Error(`PAST-THE-END: the start (${seconds.toFixed(2)} s) is not before the end of the ${length.toFixed(2)} s video; nothing was changed.`);
  if (end !== null && end !== undefined) {
    if (!(Number(end) > seconds)) throw new Error(`BAD-RANGE: the end (${Number(end).toFixed(2)} s) is not after the start (${seconds.toFixed(2)} s); nothing was changed.`);
    if (Number(end) > length + END_SLACK) throw new Error(`PAST-THE-END: the end (${Number(end).toFixed(2)} s) is past the end of the ${length.toFixed(2)} s video; nothing was changed.`);
  }
  const stop = end === null || end === undefined ? length : Math.min(Number(end), length);
  const encoders = execFileSync(ffmpeg, ["-hide_banner", "-encoders"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const ext = formatFor(file);
  const tmp = file.replace(/\.[^.\\/]+$/, "") + `.cut.${ext}`;
  try {
    execFileSync(ffmpeg, cutArgs(file, tmp, seconds, encoders, stop < length ? stop : null), { encoding: "utf8", stdio: ["ignore", "ignore", "pipe"], timeout: 600000 });
    const info = fileInfo(ffmpeg, tmp);
    const got = Number.isFinite(info.duration) ? info.duration : durationOf(ffmpeg, tmp);
    const want = stop - seconds;
    const okFormat = ext === "mp4" ? /mp4/.test(info.format) && info.video?.codec === "h264" : /webm/.test(info.format) && /^vp[89]$/.test(info.video?.codec || "");
    if (!okFormat) throw new Error(`CUT REFUSED: the cut is ${info.format} ${info.video?.codec || "with no video"}, not a ${ext}; nothing was changed.`);
    if (!(Math.abs(got - want) <= 0.5)) throw new Error(`CUT REFUSED: the cut runs ${got.toFixed(2)} s, not ${want.toFixed(2)} s; nothing was changed.`);
    renameSync(tmp, file);
  } finally {
    rmSync(tmp, { force: true });
  }
  return file;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [file, seconds, end] = process.argv.slice(2);
  if (!file || !(Number(seconds) >= 0) || (!(Number(seconds) > 0) && !(Number(end) > 0))) {
    console.error("usage: node trim.mjs <video.webm|.mp4> <start seconds> [end seconds]");
    process.exitCode = 2;
  } else {
    try { console.log(cutRange(file, Number(seconds), end ? Number(end) : null)); } catch (e) { console.error(String(e.message || e)); process.exitCode = 1; }
  }
}
