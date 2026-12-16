// screen-demo: capture from the browser's own frames (SPB-177). Chromium's screencast sends a JPEG each time the
// page changes, stamped with when it was drawn; the suite keeps them and encodes the video itself (VP9 at a quality
// that keeps small table text legible) instead of Playwright's recorder (about 1 Mbit/s VP8). The stamps are on the
// same clock as demo-lib's, so the video is cut exactly where the steps started and ended: there is no recorder
// delay to correct for, and no frames are lost at the end. Playwright's recorder stays as the fallback.
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

/**
 * Start the screencast of `page`. Frames go to `dir` as JPEGs; each is { file, at } with `at` in seconds on the
 * clock that started at `t0` (a Date.now() value). Returns { frames, restart(), stop() }; stop() resolves with the
 * frames once every file is written. Throws when the browser has no screencast (the caller falls back).
 */
export async function startScreencast(ctx, page, { dir, width, height, t0, quality = 92 }) {
  mkdirSync(dir, { recursive: true });
  const session = await ctx.newCDPSession(page);
  const frames = [];
  const writes = [];
  let n = 0, stopped = false;
  session.on("Page.screencastFrame", (f) => {
    session.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
    if (stopped) return;
    const ms = f.metadata?.timestamp ? f.metadata.timestamp * 1000 : Date.now();
    const file = join(dir, `${String(++n).padStart(6, "0")}.jpg`);
    frames.push({ file, at: (ms - t0) / 1000 });
    writes.push(writeFile(file, Buffer.from(f.data, "base64")).catch(() => {}));
  });
  const start = () => session.send("Page.startScreencast", { format: "jpeg", quality, maxWidth: width, maxHeight: height, everyNthFrame: 1 });
  await start();
  return {
    frames,
    /** Start again (after the page moved to another process, which can end a screencast). */
    restart: () => session.send("Page.stopScreencast").catch(() => {}).then(start).catch(() => {}),
    async stop() {
      stopped = true;
      await session.send("Page.stopScreencast").catch(() => {});
      await Promise.all(writes);
      await session.detach().catch(() => {});
      return frames;
    },
  };
}

/**
 * The frames that cover from..to (seconds), each held until the next one or `to`: [{ file, duration }]. A screen
 * that didn't change has no new frame, so the last frame before `from` opens the video. Pure.
 */
export function framesBetween(frames, from, to) {
  const list = [...frames].sort((a, b) => a.at - b.at);
  if (!list.length || !(to > from)) return [];
  let i = 0;
  while (i + 1 < list.length && list[i + 1].at <= from) i++;
  const out = [];
  for (; i < list.length; i++) {
    const start = Math.max(list[i].at, from);
    const end = Math.min(i + 1 < list.length ? list[i + 1].at : to, to);
    if (end > start) out.push({ file: list[i].file, duration: end - start });
    if (end >= to) break;
  }
  return out;
}

/** An ffconcat list for framesBetween's result (the last file is named twice, as the concat reader needs). */
export function concatList(parts) {
  const q = (f) => `'${String(f).replace(/\\/g, "/").replace(/'/g, "'\\''")}'`;
  const lines = ["ffconcat version 1.0"];
  for (const p of parts) lines.push(`file ${q(p.file)}`, `duration ${p.duration.toFixed(4)}`);
  if (parts.length) lines.push(`file ${q(parts.at(-1).file)}`);
  return lines.join("\n") + "\n";
}

/** The ffmpeg arguments that encode a concat list to a WebM at a constant frame rate, VP9 at text-sharp quality. */
export function encodeArgs(list, out, { width, height, fps = 25, length = null }) {
  return [
    "-f", "concat", "-safe", "0", "-i", list,
    "-vf", `fps=${fps},scale=${width}:${height}:flags=lanczos,format=yuv420p`,
    "-c:v", "libvpx-vp9", "-crf", "20", "-b:v", "0", "-deadline", "good", "-cpu-used", "4", "-row-mt", "1",
    ...(length ? ["-t", Number(length).toFixed(3)] : []), "-an", out,
  ];
}

/**
 * Encode the frames between from and to (seconds on the steps' clock) to `out`: the cut video, made once, exactly
 * to-from long. Throws with ffmpeg's last line.
 */
export function encodeFrames(ff, frames, out, { from, to, width, height, fps = 25 }) {
  const parts = framesBetween(frames, from, to);
  if (!parts.length) throw new Error(`NO-FRAMES: the screencast has no frames between ${from.toFixed(2)} s and ${to.toFixed(2)} s.`);
  const list = join(dirname(parts[0].file), "frames.ffconcat");
  writeFileSync(list, concatList(parts));
  const r = spawnSync(ff, ["-hide_banner", "-loglevel", "error", "-nostdin", "-y", ...encodeArgs(list, out, { width, height, fps, length: to - from })], { encoding: "utf8", timeout: 900000, maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error(`ffmpeg failed: ${String(r.stderr || r.error?.message || "").trim().split("\n").pop()}`);
  return out;
}

// What the recorder's lag was on the fixture (2026-12-15: 0.12 to 0.16 s), used when it can't be measured.
export const RECORDER_LAG = 0.14;

/**
 * How far Playwright's recorder runs behind the steps' clock (SPB-172): demo-lib flashes the sign-in page magenta
 * for a moment (it is cut off with the sign-in) at markerAt, seconds on the steps' clock; the first magenta frame of
 * the video says where that landed. Returns seconds (0 to 1), or RECORDER_LAG when there is no flash to find.
 */
export function recorderLag(ff, file, markerAt, { fps = 50, within = 120 } = {}) {
  if (!ff || !(markerAt >= 0)) return RECORDER_LAG;
  const r = spawnSync(ff, ["-hide_banner", "-loglevel", "error", "-nostdin", "-t", String(Math.min(within, markerAt + 5)), "-i", file, "-vf", `fps=${fps},scale=1:1:flags=area,format=rgb24`, "-f", "rawvideo", "-"], { maxBuffer: 1 << 24, timeout: 120000 });
  if (r.status !== 0 || !r.stdout?.length) return RECORDER_LAG;
  for (let i = 0; i * 3 + 2 < r.stdout.length; i++) {
    const [red, green, blue] = r.stdout.subarray(i * 3, i * 3 + 3);
    if (red > 200 && blue > 200 && green < 80) {
      const lag = markerAt - i / fps;
      return lag >= 0 && lag <= 1 ? lag : RECORDER_LAG;
    }
  }
  return RECORDER_LAG;
}
