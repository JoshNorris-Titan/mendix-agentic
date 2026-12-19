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
export function recorderLag(ff, file, markerAt, opts = {}) {
  return flashLag(ff, file, markerAt, opts).lag;
}

/**
 * recorderLag, saying whether the flash was found: { lag, found }. found is false when RECORDER_LAG stands in (no
 * marker, no ffmpeg, no flash in the video, or a lag outside 0 to 1 s); SPB-240's drift check needs a measured lag.
 */
export function flashLag(ff, file, markerAt, { fps = 50, within = 120 } = {}) {
  const guess = { lag: RECORDER_LAG, found: false };
  if (!ff || !(markerAt >= 0)) return guess;
  const r = spawnSync(ff, ["-hide_banner", "-loglevel", "error", "-nostdin", "-t", String(Math.min(within, markerAt + 5)), "-i", file, "-vf", `fps=${fps},scale=1:1:flags=area,format=rgb24`, "-f", "rawvideo", "-"], { maxBuffer: 1 << 24, timeout: 120000 });
  if (r.status !== 0 || !r.stdout?.length) return guess;
  return flashLagIn(r.stdout, markerAt, { fps });
}

/** flashLag's search over rgb24 1x1 frames (pure, for the tests): the first magenta frame. */
export function flashLagIn(rgb, markerAt, { fps = 50 } = {}) {
  for (let i = 0; i * 3 + 2 < rgb.length; i++) {
    const [red, green, blue] = rgb.subarray(i * 3, i * 3 + 3);
    if (red > 200 && blue > 200 && green < 80) {
      const lag = markerAt - i / fps;
      return lag >= 0 && lag <= 1 ? { lag, found: true } : { lag: RECORDER_LAG, found: false };
    }
  }
  return { lag: RECORDER_LAG, found: false };
}

/**
 * How far Playwright's recorder runs behind the steps' clock where the title card opens the video (SPB-211): cardAt
 * is when the browser had the card fully drawn, and fadeAt when its fade had just begun (seconds on the steps' clock).
 * The video's mean colour is read at 50 frames a second up to just past the card. Returns { lag, cardFrom, from }
 * (cardFrom: where the settled card starts in the video; from: "fade" or "settled", where the lag was timed), or null
 * when the card isn't found where it can be (the caller keeps the flash's lag).
 */
export function cardLag(ff, file, cardAt, { fps = 50, fadeAt = null, before = 1.5, after = 1.0, seek = false } = {}) {
  if (!ff || !(cardAt > 0)) return null;
  // seek (the end card, SPB-240): decode only the window (from a second or more before it), not the video from its
  // start; times in the window are counted from s0 and put back after. s0 is a whole second, which is on a frame at
  // the recorder's 25 fps: from anywhere else, ffmpeg starts at the next frame and every time read 0.01 to 0.03 s
  // early. The title card keeps the whole-video read it had.
  const s0 = seek ? Math.max(0, Math.floor(cardAt - before - 1)) : 0;
  const r = spawnSync(ff, ["-hide_banner", "-loglevel", "error", "-nostdin", ...(s0 > 0 ? ["-ss", s0.toFixed(3)] : []), "-t", String(cardAt - s0 + after + 1.5), "-i", file, "-vf", `fps=${fps},scale=1:1:flags=area,format=rgb24`, "-f", "rawvideo", "-"], { maxBuffer: 1 << 24, timeout: 120000 });
  if (r.status !== 0 || !r.stdout?.length) return null;
  const got = cardLagIn(r.stdout, cardAt - s0, { fps, fadeAt: fadeAt !== null ? fadeAt - s0 : null, before, after });
  return got && { ...got, cardFrom: got.cardFrom + s0 };
}

/**
 * The title card's mean colour, scaled to one pixel: demo-lib's #__demo_card, #0f2747 to #1f4f96 with white words.
 * A known limit: a page that is itself mostly dark blue reads as the card too; the settled-colour step then finds no
 * fade, or the window's edge, and cardLagIn answers null, so the flash's lag is used.
 */
export const isCardColour = ([red, green, blue]) => blue - red > 40 && blue - green > 20 && red < 90;

/**
 * cardLag's search over rgb24 1x1 frames (pure, for the tests). The card is looked for from 1.5 s before cardAt to
 * 1 s after it in the video: the recorder usually runs behind, but its video starts before the steps' clock does and
 * its frames are stamped as they reach it, so on a busy machine the card has landed 0.34 s after cardAt. The first
 * frame there that is the card's colour and stays so for half a second starts the search; the card's settled colour
 * is its mean over the next half second (the encoder sharpens a new picture over a few frames, so single frames
 * vary by two or three levels), and the card starts at the first frame within `tol` of it on every channel. Under
 * load the recorder held a fade frame 6 levels off the card for a tenth of a second (2026-12-18): 4 keeps that out.
 */
export function cardLagIn(rgb, cardAt, { fps = 50, tol = 4, fadeAt = null, before = 1.5, after = 1.0 } = {}) {
  const n = Math.floor(rgb.length / 3);
  const px = (i) => rgb.subarray(i * 3, i * 3 + 3);
  // before / after: the window (seconds either side of cardAt); the end card's is wider after it (recorderDrift)
  const from = Math.max(1, Math.floor((cardAt - before) * fps)), to = Math.min(n - 1, Math.ceil((cardAt + after) * fps));
  const hold = Math.round(0.5 * fps);
  let start = -1;
  for (let i = from; i <= to && start < 0; i++) {
    if (i + 2 * hold >= n) break;
    let ok = true;
    for (let j = i; j <= i + hold && ok; j++) ok = isCardColour(px(j));
    if (ok) start = i;
  }
  if (start < 0) return null;
  // the card already up where the window opens (the recorder more than 1.5 s behind, or a dark-blue page): nothing
  // here says where it came up
  if (start === from && isCardColour(px(from - 1))) return null;
  const settled = [0, 1, 2].map((c) => { let t = 0; for (let j = start + hold; j < start + 2 * hold; j++) t += px(j)[c]; return t / hold; });
  let first = start;
  while (first < start + hold && ![0, 1, 2].every((c) => Math.abs(px(first)[c] - settled[c]) <= tol)) first++;
  if (first === start + hold) return null;
  const cardFrom = first / fps;
  // Timed at either end of the fade alone, the lag was off by 0.06 to 0.07 s (2026-12-18, the line-up test): at the
  // settled card about 0.07 too big (the last of an ease-out fade is within a few levels of the card before the
  // browser reports its end), at its first visible change about 0.06 too small (the first frames of the fade barely
  // show). So with fadeAt the lag is timed at the fade's middle on both clocks: from fadeAt to cardAt on the steps'
  // clock, and in the video from the first frame that differs from the page as it was 0.3 s before the fade (placed
  // by the fade's length on the steps' clock), going back from the card-coloured run, to the settled card. The page
  // must be steady before that, every frame within tol of it for at least 0.1 s (a page still painting, a grid or
  // images loading, would otherwise be counted as fade and the lag overstated); through a fade every frame is as close
  // to the card as the one before it or closer, and it lasts under 0.8 s. When any of that doesn't hold the page was
  // changing anyway, and the settled card alone is used.
  // Known limits: the middle rests on the fade's length on the steps' clock (cardAt - fadeAt). A transitionend or
  // animation frame that comes late under load overstates the lag by about half the lateness; the cut still opens at
  // or after the settled card (demo-lib moves it there). A recorder stall over the fade's start understates the lag
  // by about half the stall.
  if (fadeAt !== null && fadeAt > 0 && cardAt > fadeAt) {
    const before = Math.round((cardFrom - (cardAt - fadeAt) - 0.3) * fps);
    if (before > 0) {
      const page = px(before);
      const gap = (a, b) => Math.max(...[0, 1, 2].map((c) => Math.abs(a[c] - b[c])));
      const toCard = (j) => gap(px(j), px(first));
      let k = start;
      while (k > before && gap(px(k - 1), page) > tol) k--;
      let steady = k - before >= 0.1 * fps;
      for (let j = before; steady && j < k; j++) steady = gap(px(j), page) <= tol;
      let fading = steady && start - k <= 0.8 * fps;
      for (let j = k; fading && j < start; j++) fading = toCard(j + 1) <= toCard(j) + tol;
      if (fading) return { lag: (fadeAt + cardAt) / 2 - (k / fps + cardFrom) / 2, cardFrom, from: "fade" };
    }
  }
  return { lag: cardAt - cardFrom, cardFrom, from: "settled" };
}

/**
 * The lag the cut is moved by, and whether it was measured (SPB-240): the title card's when it was found (atCard,
 * cardLag's answer), else the flash's ({ lag, found }, flashLag's answer). measured is false when the flash's
 * RECORDER_LAG guess stands in, and the drift check then says nothing (a guess against a measurement is not drift).
 */
export function startLagOf(atCard, flash) {
  if (atCard) return { lag: atCard.lag, at: `card ${atCard.from}`, measured: true };
  return { lag: flash.lag, at: flash.found ? "flash" : "guess", measured: Boolean(flash.found) };
}

/**
 * Playwright's recorder drifts later through a recording on a busy machine (SPB-236, SPB-240): Playwright 1.61.1's
 * FfmpegVideoRecorder drops a frame stamped earlier than the one before but still makes it the last frame, and the next
 * frame repeats it over slots already written, so everything after lands later in the video (0.4 to 0.9 s by the end
 * card under load). startLag: the lag the cut was moved by (seconds the recorder runs behind the steps' clock), null
 * when it wasn't measured (startLagOf); endLag: the same, measured at the end card, null when the card wasn't found.
 * A line saying the subtitles may drift when the two differ by more than `limit`, else "". On the stand-in app
 * (2026-12-18, the final code, 25 recordings): quiet runs 0.00 to 0.03 s; with other Playwright recordings going,
 * 0.04 to 0.06 s where a viewer would see the end card within 0.03 s of its place, and 0.106 to 0.598 s where it was
 * 0.054 s or more late; SPB-236's were 0.4 to 0.9 s. So 0.1 s keeps quiet runs quiet; one run under CPU load alone
 * read 0.094 s with 0.074 s visible, and was not said. Nothing about the video
 * changes: the screencast capture (the default) places frames by their own stamps and doesn't drift. from: where
 * capture "playwright" came from ("option": startDemo's, "project": mendix-project.json's screenDemo.capture, "both":
 * the two, "fallback": the screencast didn't start), for the advice.
 * Known limits: the two ends are timed differently. The start is usually the title card's fade middle (else the
 * settled card, or the flash), the end the instant end card's first frame. Against what a viewer sees (the end card
 * against its subtitle, less the screencast's 0.04 s), the figure read 0.02 to 0.06 s high with a fade-timed start and
 * 0.01 to 0.03 s high with a settled one on those runs, so the line can come at about 0.05 s of visible drift. It is
 * not corrected for: an offset fitted to 25 recordings would be a guess, and the line only advises. A drift that is
 * already there at the title card (the start's timing then includes it) is not seen.
 */
export const DRIFT_LIMIT = 0.1;
export function recorderDrift(startLag, endLag, { limit = DRIFT_LIMIT, from = "option" } = {}) {
  if (!Number.isFinite(startLag) || !Number.isFinite(endLag)) return "";
  const d = startLag - endLag;
  if (!(Math.abs(d) > limit)) return "";
  // rounded up, so a value over the limit never reads as the limit
  const how = `${(Math.ceil(Math.abs(d) * 1000 - 1e-6) / 1000).toFixed(3)} s ${d > 0 ? "later" : "earlier"}`;
  const fix = {
    fallback: "the screencast capture, which doesn't drift, didn't start on this run (see CAPTURE); record again when it does",
    project: "the screencast capture doesn't drift: this project's mendix-project.json sets screenDemo.capture to \"playwright\"; set it to \"screencast\" (or remove it) and record again",
    both: "the screencast capture doesn't drift: both the script's startDemo({ capture: \"playwright\" }) and this project's mendix-project.json screenDemo.capture ask for Playwright's recorder; remove the option and set screenDemo.capture to \"screencast\" (or remove it), and record again",
  }[from] ?? "the screencast capture doesn't drift: record again without startDemo({ capture: \"playwright\" })";
  return `DRIFT: Playwright's recorder drifted during this recording: the end card is about ${how} in the video than the start's timing predicts, so the subtitles may be off by up to that much towards the end (SPB-240). The video is as recorded; ${fix}.`;
}
