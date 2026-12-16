// A copy of a recording in a format that plays anywhere (SPB-163): an H.264 MP4 (PowerPoint, Teams, email, every
// browser) or a GIF (a ticket, a doc). Uses the suite's full ffmpeg, installed once when missing (lib/ffmpeg.mjs).
// finish() makes the MP4 itself for a demo or a tutorial.
//   node export.mjs <video.webm> mp4|gif [out]
import { pathToFileURL } from "node:url";
import { ensureFullFfmpeg, runFfmpeg, mp4Args, gifArgs } from "./lib/ffmpeg.mjs";

/** Write the copy beside the video (or to out); returns its path. */
export function exportVideo(file, format, out) {
  if (!["mp4", "gif"].includes(format)) throw new Error(`format must be mp4 or gif, not ${format}`);
  const dest = out || file.replace(/\.[^.\\/]+$/, "") + "." + format;
  if (dest.toLowerCase() === String(file).toLowerCase()) throw new Error(`the copy would overwrite ${file}; give another out path`);
  const ff = ensureFullFfmpeg(process.env, { log: (m) => process.stderr.write(m + "\n") });
  runFfmpeg(ff, format === "mp4" ? mp4Args(file, dest) : gifArgs(file, dest));
  return dest;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [file, format, out] = process.argv.slice(2);
  if (!file || !format) {
    console.error("usage: node export.mjs <video.webm> mp4|gif [out]");
    process.exitCode = 2;
  } else {
    try { console.log(exportVideo(file, format, out)); } catch (e) { console.error(String(e.message || e)); process.exitCode = 1; }
  }
}
