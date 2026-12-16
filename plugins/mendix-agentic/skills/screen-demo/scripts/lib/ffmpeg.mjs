// screen-demo: the full ffmpeg (SPB-163). Playwright's own ffmpeg only writes VP8/VP9 WebM, so an MP4 (plays in
// PowerPoint, Teams, email), a GIF, a joined release video and a before/after need a full build. The suite installs
// one once, into its own Playwright folder (npm's ffmpeg-static), the first time one is needed; MENDIX_FFMPEG
// names another. Nothing goes on the PATH or anywhere else on the machine.
import { execFileSync, execSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { playwrightDir } from "./env.mjs";
import { TO_BT709, mp4Codec, gifTryArgs } from "./media.mjs";

export const FFMPEG_STATIC = "ffmpeg-static@5";

/** Where the suite's full ffmpeg is (or will be): MENDIX_FFMPEG, else <playwright folder>\node_modules\ffmpeg-static\ffmpeg(.exe). */
export function fullFfmpegPath(env = process.env, platform = process.platform) {
  if (env.MENDIX_FFMPEG) return env.MENDIX_FFMPEG;
  return join(playwrightDir(env), "node_modules", "ffmpeg-static", platform === "win32" ? "ffmpeg.exe" : "ffmpeg");
}

/** The one-time install, for a message when it can't be done here. */
export function ffmpegInstallHint(env = process.env) {
  return `Install it once, in PowerShell: Set-Location "${playwrightDir(env)}"; npm install ${FFMPEG_STATIC}`;
}

/** The full ffmpeg's path, or null. */
export function findFullFfmpeg(env = process.env) {
  const p = fullFfmpegPath(env);
  return existsSync(p) ? p : null;
}

/**
 * The full ffmpeg, installing it into the suite's Playwright folder when missing (once; about 80 MB). Throws
 * NO-FULL-FFMPEG with the install command when it can't (no npm, no network). MENDIX_FFMPEG is never installed over.
 */
export function ensureFullFfmpeg(env = process.env, { install = true, log = () => {} } = {}) {
  const found = findFullFfmpeg(env);
  if (found) return found;
  if (env.MENDIX_FFMPEG) throw new Error(`NO-FULL-FFMPEG: MENDIX_FFMPEG names ${env.MENDIX_FFMPEG}, which isn't there.`);
  if (!install) throw new Error(`NO-FULL-FFMPEG: ${ffmpegInstallHint(env)}`);
  const dir = playwrightDir(env);
  try {
    mkdirSync(dir, { recursive: true });
    if (!existsSync(join(dir, "package.json"))) writeFileSync(join(dir, "package.json"), '{ "name": "mendix-agentic-playwright", "private": true }\n');
    log(`Installing a full ffmpeg once, into ${dir} (npm ${FFMPEG_STATIC})...`);
    // npm is a .cmd on Windows, which only runs through a shell; the command is fixed text, nothing from outside
    execSync(`npm install ${FFMPEG_STATIC} --no-audit --no-fund --loglevel error`, { cwd: dir, stdio: ["ignore", "ignore", "pipe"], timeout: 600000 });
    // npm may hold back the package's own install script (which downloads the binary): run it directly
    const script = join(dir, "node_modules", "ffmpeg-static", "install.js");
    if (!findFullFfmpeg(env) && existsSync(script)) execFileSync(process.execPath, [script], { cwd: join(dir, "node_modules", "ffmpeg-static"), stdio: ["ignore", "ignore", "pipe"], timeout: 600000 });
  } catch (e) {
    throw new Error(`NO-FULL-FFMPEG: the install failed (${String(e.stderr || e.message).trim().split("\n").pop()}). ${ffmpegInstallHint(env)}`);
  }
  const p = findFullFfmpeg(env);
  if (!p) throw new Error(`NO-FULL-FFMPEG: installed, but ${fullFfmpegPath(env)} isn't there. ${ffmpegInstallHint(env)}`);
  return p;
}

/** Run ffmpeg quietly; throws with ffmpeg's own last line. */
export function runFfmpeg(ffmpeg, args, { timeout = 900000 } = {}) {
  try {
    return execFileSync(ffmpeg, ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: ["ignore", "pipe", "pipe"], timeout, maxBuffer: 1 << 28 });
  } catch (e) {
    const why = String(e.stderr || "").trim().split("\n").pop() || String(e.message).split("\n")[0];
    throw new Error(`ffmpeg failed: ${why}`);
  }
}

/**
 * An H.264 MP4 that plays in PowerPoint, Teams, email and every browser: the suite's one MP4 setting (lib/media.mjs:
 * bt709, key frames every 2 s). The finished recording's MP4 is media.mjs finishMp4, which adds subtitles, chapters
 * and a poster.
 */
export function mp4Args(input, output) {
  return ["-i", input, "-vf", TO_BT709, ...mp4Codec(), "-an", output];
}

/** A GIF for a ticket or a doc: 10 frames a second, at most 960 wide, its own palette; plays once unless loop. */
export function gifArgs(input, output, { fps = 10, width = 960, loop = false } = {}) {
  return gifTryArgs(input, output, { fps, width, loop });
}
