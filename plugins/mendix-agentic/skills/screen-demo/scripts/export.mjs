// A copy of a recording in a format that plays anywhere (SPB-163): an H.264 MP4 (PowerPoint, Teams, email, every
// browser) or a GIF (a ticket, a doc). Uses the suite's full ffmpeg, installed once when missing (lib/ffmpeg.mjs).
// finish() makes the MP4 itself for a demo or a tutorial.
//   node export.mjs <video.webm> mp4|gif [out] [--speed-up] [--loop] [--max-mb 8]
// The MP4 gets the subtitles and chapters beside the video (<stem>.vtt, <stem>.chapters.vtt) inside it, and a poster;
// --speed-up also speeds up still stretches (off by default here: a copy keeps the running time). The GIF is capped
// at 8 MB (smaller and fewer frames until it fits, same running time) and plays once unless --loop (SPB-173).
import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { ensureFullFfmpeg } from "./lib/ffmpeg.mjs";
import { finishMp4, makeGif, GIF_MAX_BYTES } from "./lib/media.mjs";

/** Write the copy beside the video (or to out); returns its path. */
export function exportVideo(file, format, out, { speedUp = false, loop = false, maxBytes = GIF_MAX_BYTES } = {}) {
  if (!["mp4", "gif"].includes(format)) throw new Error(`format must be mp4 or gif, not ${format}`);
  const stem = String(file).replace(/\.[^.\\/]+$/, "");
  const dest = out || stem + "." + format;
  if (dest.toLowerCase() === String(file).toLowerCase()) throw new Error(`the copy would overwrite ${file}; give another out path`);
  const ff = ensureFullFfmpeg(process.env, { log: (m) => process.stderr.write(m + "\n") });
  if (format === "gif") return makeGif(ff, file, dest, { maxBytes, loop }).out;
  const side = (s) => (existsSync(`${stem}${s}`) ? `${stem}${s}` : null);
  return finishMp4({ ffmpeg: ff, source: file, out: dest, vtt: side(".vtt"), chapters: side(".chapters.vtt"), speedUp }).out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const a = process.argv.slice(2);
  const mb = a.indexOf("--max-mb");
  const maxBytes = mb >= 0 ? Number(a[mb + 1]) * 1048576 : GIF_MAX_BYTES;
  const [file, format, out] = a.filter((x, i) => !x.startsWith("--") && !(mb >= 0 && i === mb + 1));
  if (!file || !format || !(maxBytes > 0)) {
    console.error("usage: node export.mjs <video.webm> mp4|gif [out] [--speed-up] [--loop] [--max-mb 8]");
    process.exitCode = 2;
  } else {
    try { console.log(exportVideo(file, format, out, { speedUp: a.includes("--speed-up"), loop: a.includes("--loop"), maxBytes })); } catch (e) { console.error(String(e.message || e)); process.exitCode = 1; }
  }
}
