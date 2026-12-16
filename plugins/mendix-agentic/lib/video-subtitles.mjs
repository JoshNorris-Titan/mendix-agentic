// The subtitles beside a recording, for the pages that show one (SPB-175): the hands-off run's summary page
// (skills/autonomous/scripts/page.mjs) and deployment-summary's management page (build-page.mjs). screen-demo
// writes <stem>.vtt beside <stem>.webm and <stem>.mp4; <stem>.chapters.vtt is the chapters, not subtitles.
import fs from "node:fs";

/** <stem>.vtt beside a video, when it is there; else null. */
export function subtitlesBeside(video) {
  const f = String(video ?? "").replace(/\.[^.\\/]+$/, "") + ".vtt";
  return video && fs.existsSync(f) ? f : null;
}

const attr = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The <track> for a video's subtitles, shown by default. */
export const trackTag = (src) => `<track kind="subtitles" src="${attr(src)}" srclang="en" label="Captions" default>`;

/** A subtitle file as a data: URL, for a page that carries everything inside itself. */
export const vttDataUrl = (file) => `data:text/vtt;base64,${fs.readFileSync(file).toString("base64")}`;
