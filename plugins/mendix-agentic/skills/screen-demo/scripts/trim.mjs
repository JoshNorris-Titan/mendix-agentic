// Cut the start off a recording, so it opens where the demo starts rather than on the sign-in page (SPB-151).
// demo-lib's finish() calls cutStart() with the moment the first sign-in finished; by hand:
//   node trim.mjs <video.webm> <seconds>
// Uses the ffmpeg Playwright installs beside its Chromium (VP8 on 1.61.1's build 1011, VP9 on later builds). It
// re-encodes: a stream copy can only cut on a key frame, seconds away, and would leave part of the sign-in in.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, renameSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { playwrightDir } from "./lib/env.mjs";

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

/** The ffmpeg arguments that write input from `seconds` on to output, with the VP8 or VP9 encoder the build has. */
export function cutArgs(input, output, seconds, encoders) {
  const vp8 = /^\s*V\S*\s+libvpx\s/m.test(encoders);
  const vp9 = /^\s*V\S*\s+libvpx-vp9\s/m.test(encoders);
  if (!vp8 && !vp9) throw new Error("NO-ENCODER: this ffmpeg has neither the VP8 nor the VP9 encoder.");
  const codec = vp8
    ? ["-c:v", "libvpx", "-crf", "8", "-b:v", "1M", "-deadline", "good", "-cpu-used", "4"]
    : ["-c:v", "libvpx-vp9", "-crf", "32", "-b:v", "0", "-deadline", "realtime", "-cpu-used", "8", "-row-mt", "1"];
  // -ss before -i: ffmpeg decodes from the key frame before and drops frames up to the exact second.
  return ["-hide_banner", "-loglevel", "error", "-y", "-ss", Number(seconds).toFixed(2), "-i", input, ...codec, "-an", output];
}

/** Replace file with itself from `seconds` on. Throws (file untouched) when ffmpeg is missing or fails. */
export function cutStart(file, seconds, env = process.env) {
  if (!(seconds > 0)) throw new Error(`nothing to cut: ${seconds}`);
  const ffmpeg = ffmpegPath(env);
  if (!ffmpeg) throw new Error(`NO-FFMPEG: Playwright's ffmpeg isn't in ${browsersDir(env)}; run "npx playwright install ffmpeg" in ${playwrightDir(env)}.`);
  const encoders = execFileSync(ffmpeg, ["-hide_banner", "-encoders"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const tmp = file.replace(/\.webm$/i, "") + ".cut.webm";
  try {
    execFileSync(ffmpeg, cutArgs(file, tmp, seconds, encoders), { encoding: "utf8", stdio: ["ignore", "ignore", "pipe"], timeout: 600000 });
    renameSync(tmp, file);
  } finally {
    rmSync(tmp, { force: true });
  }
  return file;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [file, seconds] = process.argv.slice(2);
  if (!file || !(Number(seconds) > 0)) {
    console.error("usage: node trim.mjs <video.webm> <seconds>");
    process.exitCode = 2;
  } else {
    console.log(cutStart(file, Number(seconds)));
  }
}
