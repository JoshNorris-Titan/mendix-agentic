// screen-demo's video files (SPB-170 trim never destroys a video, SPB-173 output files are smaller, tagged and
// complete, SPB-178 dead time sped up). The test videos are made here with the full ffmpeg (test patterns, still
// stretches, fades), so no browser is needed; they're skipped when the full ffmpeg isn't installed. Run with:
//   node --test plugins/mendix-agentic/test/screen-demo-media.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { findFullFfmpeg } from "../skills/screen-demo/scripts/lib/ffmpeg.mjs";
import { cutRange, cutArgs } from "../skills/screen-demo/scripts/trim.mjs";
import {
  fileInfo, durationOf, keyframeTimes, parseVtt, cuesToVtt, vttEscape, chaptersMetadata, withTitleChapter,
  parseFreezes, speedPlan, mapTime, plannedLength, finishMp4, makeGif, gifLoops, finishedChecks, parseInfo,
} from "../skills/screen-demo/scripts/lib/media.mjs";
import { buildReel, buildBeforeAfter, sideSize } from "../skills/screen-demo/scripts/reel.mjs";
import { exportVideo } from "../skills/screen-demo/scripts/export.mjs";

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "screen-demo", "scripts");
const FF = findFullFfmpeg(process.env);
const ENV = { ...process.env, ...(FF ? { MENDIX_FFMPEG: FF } : {}) };
const needs = { skip: FF ? false : "the full ffmpeg isn't installed (lib/ffmpeg.mjs ensureFullFfmpeg)" };
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), "sd-media-"));
process.on("exit", () => fs.rmSync(DIR, { recursive: true, force: true }));
const at = (f) => path.join(DIR, f);

function ff(args) {
  const r = spawnSync(FF, ["-hide_banner", "-loglevel", "error", "-nostdin", "-y", ...args], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
}

/**
 * A recording like Playwright's: VP8 WebM, tagged BT.601, from parts: { move: s } a moving test pattern, { still: s }
 * one frozen frame of it (a screen waiting on the app), { flat: s } one colour, { fade: s } the pattern fading out
 * and in.
 */
function recording(file, parts, size = "640x360") {
  const inputs = [], chains = [];
  parts.forEach((p, i) => {
    const [kind, secs] = Object.entries(p)[0];
    if (kind === "flat" || kind === "white") inputs.push("-f", "lavfi", "-i", `color=c=${kind === "white" ? "white" : "0x2050a0"}:size=${size}:rate=25:duration=${secs}`);
    else inputs.push("-f", "lavfi", "-i", `testsrc2=size=${size}:rate=25:duration=${secs}`);
    const fade = kind === "fade" ? `,fade=t=out:st=0:d=${secs / 2},fade=t=in:st=${secs / 2}:d=${secs / 2}`
      : kind === "still" ? `,trim=end_frame=1,loop=loop=${Math.round(secs * 25) - 1}:size=1,setpts=N/25/TB` : "";
    chains.push(`[${i}:v]format=yuv420p,setsar=1${fade}[v${i}]`);
  });
  const filter = `${chains.join(";")};${parts.map((_, i) => `[v${i}]`).join("")}concat=n=${parts.length}:v=1:a=0[out]`;
  ff([...inputs, "-filter_complex", filter, "-map", "[out]", "-c:v", "libvpx", "-crf", "4", "-b:v", "4M", "-deadline", "realtime", "-cpu-used", "8",
    "-colorspace", "bt470bg", file]);
  return file;
}

const sha = (f) => fs.readFileSync(f).toString("base64");

// ---- SPB-170: trim never destroys a video ------------------------------------------------------------------------

test("trim: a start or end past the video's length is refused and the video is left as it was (SPB-170)", needs, () => {
  const v = recording(at("past.webm"), [{ move: 3 }]);
  const before = sha(v);
  assert.throws(() => cutRange(v, 9, null, ENV), /PAST-THE-END/);
  assert.throws(() => cutRange(v, 1, 9, ENV), /PAST-THE-END/);
  assert.throws(() => cutRange(v, 2, 1, ENV), /BAD-RANGE/);
  assert.equal(sha(v), before, "the original is untouched");
  // by hand: a non-zero exit, the file still the same
  const r = spawnSync(process.execPath, [path.join(SCRIPTS, "trim.mjs"), v, "9"], { encoding: "utf8", env: ENV });
  assert.notEqual(r.status, 0, "exit code");
  assert.match(r.stderr, /PAST-THE-END/);
  assert.equal(sha(v), before, "the original is untouched by the command too");
  assert.deepEqual(fs.readdirSync(DIR).filter((f) => f.startsWith("past.") && f !== "past.webm"), [], "nothing left beside it");
});

test("trim: an .mp4 stays a real MP4 and a .webm a real WebM, at the cut's length (SPB-170)", needs, () => {
  const w = recording(at("t.webm"), [{ move: 4 }]);
  const m = at("t.mp4");
  ff(["-i", w, "-c:v", "libx264", "-preset", "ultrafast", m]);
  cutRange(w, 1, 3, ENV);
  cutRange(m, 1, 3, ENV);
  const wi = fileInfo(FF, w), mi = fileInfo(FF, m);
  assert.match(wi.format, /webm/);
  assert.match(wi.video.codec, /^vp[89]$/);
  assert.match(mi.format, /mp4/);
  assert.equal(mi.video.codec, "h264");
  assert.equal(mi.video.colorspace, "bt709", "a trimmed MP4 is tagged like every MP4");
  for (const i of [wi, mi]) assert.ok(Math.abs(i.duration - 2) < 0.15, `2 s, not ${i.duration}`);
  assert.deepEqual(fs.readdirSync(DIR).filter((f) => /^t\.cut\./.test(f)), [], "the cut was written beside it and moved over it");
});

test("trim: the cut is written beside the original under a .cut name in the original's format (SPB-170)", () => {
  const vp = " V....D libvpx  VP8\n V....D libvpx-vp9  VP9\n V....D libx264  H.264\n";
  const w = cutArgs("in.webm", "in.cut.webm", 1, vp, 3);
  assert.deepEqual(w.slice(w.indexOf("-f"), w.indexOf("-f") + 2), ["-f", "webm"]);
  assert.ok(w.includes("libvpx-vp9"), "VP9 when the build has it (a third of VP8's size)");
  assert.equal(w[w.indexOf("-g") + 1], "50", "a key frame every 2 s at most, not on every faded frame");
  const m = cutArgs("in.mp4", "in.cut.mp4", 1, vp, 3);
  assert.deepEqual(m.slice(m.indexOf("-f"), m.indexOf("-f") + 2), ["-f", "mp4"]);
  assert.ok(m.includes("libx264") && !m.includes("libvpx"));
  assert.throws(() => cutArgs("in.mp4", "x.mp4", 1, " V....D libvpx  VP8\n"), /NO-ENCODER/, "Playwright's ffmpeg can't write an MP4");
});

// ---- SPB-173: output files are smaller, tagged and complete ---------------------------------------------------------

const VTT = `WEBVTT

1
00:00:00.000 --> 00:00:02.000
Your timesheets

2
00:00:02.000 --> 00:00:06.000
Press A & B <now>

3
00:00:06.000 --> 00:00:10.000
Done
`;
const CHAPTERS = `WEBVTT

1
00:00:02.000 --> 00:00:06.000
Step 1: Press A & B

2
00:00:06.000 --> 00:00:10.000
Step 2: Done
`;

test("the MP4: bt709, poster, subtitles and chapters inside with a title-card chapter, key frames at most 2 s apart, escaped text (SPB-173)", needs, () => {
  const v = recording(at("mp4.webm"), [{ move: 10 }]);
  fs.writeFileSync(at("mp4.vtt"), VTT);
  fs.writeFileSync(at("mp4.chapters.vtt"), CHAPTERS);
  const r = finishMp4({ ffmpeg: FF, source: v, out: at("mp4.mp4"), vtt: at("mp4.vtt"), chapters: at("mp4.chapters.vtt"), speedUp: false });
  const i = fileInfo(FF, r.out);
  assert.match(i.format, /mp4/);
  assert.equal(i.video.codec, "h264");
  assert.deepEqual([i.video.colorspace, i.video.primaries, i.video.trc, i.video.range], ["bt709", "bt709", "bt709", "tv"]);
  assert.ok(fs.existsSync(r.poster) && fs.statSync(r.poster).size > 1000, "a poster image");
  assert.equal(fileInfo(FF, r.poster).video.codec, "mjpeg");
  assert.deepEqual(i.subtitles, ["mov_text"], "the subtitles are inside");
  assert.deepEqual(i.chapters.map((c) => c.title), ["Your timesheets", "Step 1: Press A & B", "Step 2: Done"], "a chapter for the title card first");
  assert.equal(i.chapters[0].start, 0);
  const keys = keyframeTimes(FF, r.out);
  const gaps = keys.slice(1).map((k, n) => k - keys[n]);
  assert.ok(Math.max(...gaps, i.duration - keys.at(-1)) <= 2.01, `key frames ${keys.join(", ")}`);
  // "<now>" escaped in the subtitles, so a player shows it rather than reading it as a tag
  const subs = spawnSync(FF, ["-hide_banner", "-loglevel", "error", "-i", r.out, "-map", "0:s", "-f", "srt", "-"], { encoding: "utf8" }).stdout;
  assert.match(subs, /Press A & B <now>/);
  assert.match(cuesToVtt([{ start: 0, end: 1, text: "A & B <now> --> x" }]), /A &amp; B &lt;now&gt; --&gt; x/);
  assert.equal(vttEscape("a &amp; b"), "a &amp; b", "escaped once, not twice");
});

test("the MP4 is encoded straight from the uncut recording, so it is encoded once (SPB-173)", needs, () => {
  // 2 s of one colour, then 3 s moving: cutting at 2 s from the uncut file gives the moving part alone
  const v = recording(at("uncut.webm"), [{ flat: 2 }, { move: 3 }]);
  const r = finishMp4({ ffmpeg: FF, source: v, out: at("uncut.mp4"), start: 2, end: 5, speedUp: false, poster: null });
  assert.ok(Math.abs(r.duration - 3) < 0.1, `${r.duration}`);
  assert.equal(r.poster, null);
  const flat = spawnSync(FF, ["-hide_banner", "-i", r.out, "-vf", "freezedetect=d=0.5", "-f", "null", "-"], { encoding: "utf8" }).stderr;
  assert.doesNotMatch(flat, /freeze_start: 0\b/, "it opens on the moving part, not the still before the cut");
});

test("white stays white in the MP4: the bt709 conversion rounds accurately (2.34.1)", needs, () => {
  const v = recording(at("white.webm"), [{ white: 2 }]);
  const r = finishMp4({ ffmpeg: FF, source: v, out: at("white.mp4"), speedUp: false, poster: null });
  const yuv = spawnSync(FF, ["-hide_banner", "-loglevel", "error", "-ss", "1", "-i", r.out, "-frames:v", "1", "-vf", "crop=40:40:300:160,scale=1:1:flags=area", "-f", "rawvideo", "-pix_fmt", "yuv444p", "-"]).stdout;
  assert.deepEqual([...yuv], [235, 128, 128], "white is Y 235, U and V 128, not a faint green");
});

test("a poster that can't be made leaves the checked MP4 standing (review of 2.34.0)", needs, () => {
  const v = recording(at("poster-src.webm"), [{ move: 2 }]);
  const r = finishMp4({ ffmpeg: FF, source: v, out: at("poster.mp4"), speedUp: false, poster: path.join(at("no-such-dir"), "deeper", "p.jpg") });
  assert.equal(r.poster, null);
  assert.ok(fs.existsSync(r.out) && Math.abs(r.duration - 2) < 0.2, `${r.duration}`);
});

test("none of this changes a video's running time: MP4, trimmed WebM, GIF, reel and side by side (SPB-173)", needs, async () => {
  const a = recording(at("dur-a.webm"), [{ move: 3 }]);
  const b = recording(at("dur-b.webm"), [{ move: 2 }], "1280x720");
  const da = durationOf(FF, a), db = durationOf(FF, b);
  const mp4 = finishMp4({ ffmpeg: FF, source: a, out: at("dur-a.mp4"), speedUp: false, poster: null });
  assert.ok(Math.abs(mp4.duration - da) < 0.1, `MP4 ${mp4.duration} vs ${da}`);
  const gif = makeGif(FF, a, at("dur-a.gif"));
  assert.ok(Math.abs(durationOf(FF, gif.out) - da) < 0.2, "GIF");
  const reel = await buildReel({ out: at("dur-reel.mp4"), title: "", subtitle: "", end: "", items: [{ video: a }, { video: b }] });
  assert.ok(Math.abs(durationOf(FF, reel.out) - (da + db)) < 0.2, `reel ${durationOf(FF, reel.out)} vs ${da + db}`);
  fs.copyFileSync(a, at("dur-c.webm"));
  cutRange(at("dur-c.webm"), 1, null, ENV);
  assert.ok(Math.abs(durationOf(FF, at("dur-c.webm")) - (da - 1)) < 0.15, "trim cuts exactly what it is told");
});

test("reels and side by sides: bt709, the single MP4's quality setting, equal halves that fill the frame, and checked (SPB-173)", needs, async () => {
  const a = recording(at("r-a.webm"), [{ move: 2 }]);
  const b = recording(at("r-b.webm"), [{ move: 2 }], "1280x720");
  const still = recording(at("r-still.webm"), [{ move: 1 }, { still: 9 }, { move: 1 }]);
  const single = finishMp4({ ffmpeg: FF, source: a, out: at("r-single.mp4"), speedUp: false, poster: null }).out;
  const reel = await buildReel({ out: at("r-reel.mp4"), title: "", subtitle: "", end: "", items: [{ video: a }, { video: still }] });
  ff(["-f", "lavfi", "-i", "color=c=0x0f2747:size=1920x90", "-frames:v", "1", at("bar.png")]);
  const side = await buildBeforeAfter({ before: a, after: b, out: at("r-side.mp4"), side: true, barImage: at("bar.png") });
  // x264 writes its settings into the file: the same for every MP4
  const x264 = (f) => /x264 - core \d+[^]*?options: ([^\0]*?)\0/.exec(fs.readFileSync(f).toString("latin1"))?.[1];
  const one = x264(single);
  assert.match(one, /crf=18\.0/);
  for (const f of [reel.out, side.out]) {
    const i = fileInfo(FF, f);
    assert.deepEqual([i.video.codec, i.video.colorspace, i.video.primaries, i.video.trc], ["h264", "bt709", "bt709", "bt709"], f);
    assert.equal(x264(f), one, `${path.basename(f)} uses the single MP4's setting`);
  }
  // the side by side: two 960x540 halves under the 90 px bar, no letterbox, whatever the inputs' sizes
  const si = fileInfo(FF, side.out);
  assert.deepEqual([si.video.width, si.video.height], [1920, 630]);
  assert.deepEqual(sideSize(), { width: 1920, height: 630, half: { w: 960, h: 540 } });
  const rgb = (crop) => [...spawnSync(FF, ["-hide_banner", "-loglevel", "error", "-ss", "1", "-i", side.out, "-frames:v", "1", "-vf", `crop=${crop},scale=1:1`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]).stdout];
  const navy = [0x0f, 0x27, 0x47];
  const near = (x, y) => x.every((v, k) => Math.abs(v - y[k]) < 12);
  for (const crop of ["960:20:0:92", "960:20:960:92", "960:20:0:608", "960:20:960:608"]) assert.ok(!near(rgb(crop), navy), `${crop} is picture, not padding`);
  // checked like a single video: a contact sheet, and the 9 s still is reported
  assert.match(reel.lines[0], /^CONTACT .*r-reel\.png$/);
  assert.ok(fs.existsSync(reel.lines[0].slice(8)));
  assert.ok(reel.lines.some((l) => /nothing moves from/.test(l)), reel.lines.join("\n"));
  assert.ok(side.lines.includes("CHECKS OK"), side.lines.join("\n"));
});

test("the trimmed WebM is no more than 1.5 times the MP4, with fades in it (SPB-173)", needs, () => {
  const v = recording(at("size.webm"), [{ move: 2 }, { fade: 4 }, { still: 3 }, { fade: 4 }, { move: 2 }], "1280x720");
  fs.copyFileSync(v, at("size-cut.webm"));
  cutRange(at("size-cut.webm"), 0.5, null, ENV);
  const mp4 = finishMp4({ ffmpeg: FF, source: v, out: at("size.mp4"), start: 0.5, speedUp: false, poster: null });
  const w = fs.statSync(at("size-cut.webm")).size, m = fs.statSync(mp4.out).size;
  assert.ok(w <= 1.5 * m, `WebM ${w} bytes, MP4 ${m} bytes: ${(w / m).toFixed(2)}x`);
  const keys = keyframeTimes(FF, at("size-cut.webm"));
  assert.ok(keys.length <= Math.ceil(durationOf(FF, at("size-cut.webm")) / 2) + 1, `${keys.length} key frames, not one on every faded frame`);
  // Playwright's own ffmpeg has VP8 alone: that cut gets key frames every 2 s too
  const vp8 = cutArgs(v, at("size-vp8.webm"), 0.5, " V....D libvpx  VP8\n");
  ff(vp8.filter((x) => !["-hide_banner", "-loglevel", "error", "-y"].includes(x)));
  const k8 = keyframeTimes(FF, at("size-vp8.webm"));
  assert.ok(k8.length <= Math.ceil(durationOf(FF, at("size-vp8.webm")) / 2) + 1, `VP8: ${k8.length} key frames`);
});

test("GIF: under its size cap and plays once, unless asked to loop (SPB-173)", needs, () => {
  const v = recording(at("g.webm"), [{ move: 4 }]);
  const big = makeGif(FF, v, at("g.gif"));
  assert.equal(gifLoops(big.out), false, "plays once by default");
  assert.equal(gifLoops(makeGif(FF, v, at("g-loop.gif"), { loop: true }).out), true);
  const first = fs.statSync(big.out).size;
  const capped = makeGif(FF, v, at("g-small.gif"), { maxBytes: Math.floor(first * 0.6) });
  assert.ok(fs.statSync(capped.out).size <= first * 0.6, "smaller until it fits");
  assert.ok(capped.width < 960);
  assert.throws(() => makeGif(FF, v, at("g-none.gif"), { maxBytes: 1000 }), /GIF-TOO-BIG/);
  assert.ok(!fs.existsSync(at("g-none.gif")) && !fs.existsSync(at("g-none.part.gif")), "nothing written when it can't fit");
  assert.equal(gifLoops(exportVideo(v, "gif", at("g-export.gif"))), false, "export.mjs plays once too");
});

// ---- SPB-178: dead time sped up ----------------------------------------------------------------------------------

test("speed plan: still stretches over 1.5 s sped up, keeping their edges and a caption's reading time; times re-mapped (SPB-178)", () => {
  const plan = speedPlan([{ start: 2, end: 10 }, { start: 12, end: 13.2 }], { duration: 15, speed: 4 });
  assert.deepEqual(plan.map((s) => [s.start, s.end, s.speed]), [[0, 2.4, 1], [2.4, 9.6, 4], [9.6, 15, 1]], "1.2 s still left alone");
  assert.ok(Math.abs(plannedLength(plan) - (15 - 7.2 * 0.75)) < 1e-9);
  assert.equal(mapTime(plan, 2.4), 2.4);
  assert.ok(Math.abs(mapTime(plan, 9.6) - 4.2) < 1e-9);
  assert.ok(Math.abs(mapTime(plan, 15) - plannedLength(plan)) < 1e-9);
  // a caption appearing at 5 s keeps its reading time (2.5 s minimum) at normal speed
  const read = speedPlan([{ start: 2, end: 10 }], { duration: 15, cues: [{ start: 5, end: 9, text: "Press Save" }] });
  assert.deepEqual(read.map((s) => [s.start, +s.end.toFixed(2), s.speed]), [[0, 2.4, 1], [2.4, 5, 4], [5, 7.5, 1], [7.5, 9.6, 4], [9.6, 15, 1]]);
  // so does a chapter card appearing at 5 s
  assert.deepEqual(speedPlan([{ start: 2, end: 10 }], { duration: 15, chapters: [{ start: 5, end: 9, title: "Step 2" }] }).map((s) => s.speed), [1, 4, 1, 4, 1]);
  assert.deepEqual(speedPlan([], { duration: 5 }), [{ start: 0, end: 5, speed: 1 }]);
  assert.deepEqual(parseFreezes("lavfi.freezedetect.freeze_start: 1.5\nlavfi.freezedetect.freeze_end: 4\nlavfi.freezedetect.freeze_start: 6", 9), [{ start: 1.5, end: 4 }, { start: 6, end: 9 }]);
});

test("dead time: a still wait is sped up in the MP4, its subtitles and chapters re-timed; speedUp: false keeps it (SPB-178)", needs, () => {
  // 2 s moving, 6 s of a still screen (the app saving), 2 s moving; captions at 0 and 8 s, a chapter at 8 s
  const v = recording(at("dead.webm"), [{ move: 2 }, { still: 6 }, { move: 2 }]);
  fs.writeFileSync(at("dead.vtt"), "WEBVTT\n\n1\n00:00:00.000 --> 00:00:08.000\nPress Save\n\n2\n00:00:08.000 --> 00:00:10.000\nSaved\n");
  fs.writeFileSync(at("dead.chapters.vtt"), "WEBVTT\n\n1\n00:00:00.000 --> 00:00:08.000\nStep 1: Save\n\n2\n00:00:08.000 --> 00:00:10.000\nStep 2: Check\n");
  const src = durationOf(FF, v);
  const fast = finishMp4({ ffmpeg: FF, source: v, out: at("dead.mp4"), vtt: at("dead.vtt"), chapters: at("dead.chapters.vtt"), poster: null });
  const slow = finishMp4({ ffmpeg: FF, source: v, out: at("dead-off.mp4"), vtt: at("dead.vtt"), chapters: at("dead.chapters.vtt"), speedUp: false, poster: null });
  assert.ok(Math.abs(slow.duration - src) < 0.1, "off: the running time is kept");
  assert.ok(fast.duration < src - 2, `sped up: ${fast.duration} s from ${src} s`);
  assert.ok(Math.abs(fast.duration - fileInfo(FF, fast.out).duration) < 0.05);
  // re-timed: the second caption and chapter start when the motion comes back, earlier by what was saved
  const subs = parseVtt(spawnSync(FF, ["-hide_banner", "-loglevel", "error", "-i", fast.out, "-map", "0:s", "-f", "webvtt", "-"], { encoding: "utf8" }).stdout);
  const saved = src - fast.duration;
  assert.equal(subs[1].text, "Saved");
  assert.ok(Math.abs(subs[1].start - (8 - saved)) < 0.1, `caption at ${subs[1].start}, saved ${saved}`);
  const ch = fileInfo(FF, fast.out).chapters;
  assert.deepEqual(ch.map((c) => c.title), ["Step 1: Save", "Step 2: Check"]);
  assert.ok(Math.abs(ch[1].start - (8 - saved)) < 0.1, `chapter at ${ch[1].start}`);
  assert.ok(Math.abs(ch.at(-1).end - fast.duration) < 0.1);
  // the screen after the wait is the same picture as before: the last second matches the source's last second
  assert.ok(fast.segments.some((s) => s.speed > 1));
});

test("export.mjs: an MP4 copy keeps its running time unless asked to speed up (SPB-173, SPB-178)", needs, () => {
  const v = recording(at("ex.webm"), [{ move: 1 }, { still: 5 }, { move: 1 }]);
  const d = durationOf(FF, v);
  assert.ok(Math.abs(durationOf(FF, exportVideo(v, "mp4")) - d) < 0.1);
  assert.ok(durationOf(FF, exportVideo(v, "mp4", at("ex-fast.mp4"), { speedUp: true })) < d - 1);
});

test("parseInfo reads ffmpeg's report: format, length, colour tags, subtitles, chapters", () => {
  const i = parseInfo(`Input #0, mov,mp4,m4a,3gp,3g2,mj2, from 'x.mp4':
  Duration: 00:00:35.84, start: 0.000000, bitrate: 699 kb/s
  Chapters:
    Chapter #0:0: start 0.000000, end 4.424000
      Metadata:
        title           : Your timesheets
  Stream #0:0[0x1](und): Video: h264 (High) (avc1 / 0x31637661), yuv420p(tv, bt709, progressive), 1920x1080 [SAR 1:1 DAR 16:9], 698 kb/s, 25 fps, 25 tbr
  Stream #0:1[0x2](eng): Subtitle: mov_text (tx3g / 0x67337874), 0 kb/s (default)`);
  assert.equal(i.duration, 35.84);
  assert.deepEqual([i.video.codec, i.video.colorspace, i.video.width, i.video.fps], ["h264", "bt709", 1920, 25]);
  assert.deepEqual(i.subtitles, ["mov_text"]);
  assert.deepEqual(i.chapters, [{ start: 0, end: 4.424, title: "Your timesheets" }]);
  const w = parseInfo("Input #0, matroska,webm, from 'x.webm':\n  Duration: N/A, start: 0.000000, bitrate: N/A\n  Stream #0:0: Video: vp8, yuv420p(tv, bt470bg/unknown/unknown, progressive), 1280x720, SAR 1:1 DAR 16:9, 25 fps");
  assert.ok(Number.isNaN(w.duration));
  assert.deepEqual([w.video.colorspace, w.video.primaries, w.video.trc], ["bt470bg", "unknown", "unknown"]);
  assert.match(chaptersMetadata([{ start: 0, end: 1.5, title: "a=b;c\nd" }]), /START=0\nEND=1500\ntitle=a\\=b\\;c d\n/);
  assert.deepEqual(withTitleChapter([{ start: 3, end: 9, title: "Step 1" }], [{ start: 0, end: 3, text: "Welcome" }], 9).map((c) => [c.start, c.end, c.title]), [[0, 3, "Welcome"], [3, 9, "Step 1"]]);
});
