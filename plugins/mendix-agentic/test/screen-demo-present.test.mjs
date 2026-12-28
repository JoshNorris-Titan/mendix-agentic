// screen-demo's presentation helpers (SPB-155..164): kinds and folders, size presets, caption timing and placement,
// subtitle and chapter files, the step list, masks, the test-data scan, the checks, the cut's quality, the full
// ffmpeg's arguments and the reel's plan. Pure: no browser. Run with:
//   node --test plugins/mendix-agentic/test/screen-demo-present.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  KINDS, chooseKind, BUDGET, PRESETS, DEVICES, frameFor, outputDir, plainText, holdFor, captionSide, vttTime, cuesFrom,
  toVtt, chaptersVtt, stepsMarkdown, parseMasks, applyMasks, testDataIn, analyseFrames, checkLines,
  teachingLines, uncaptioned, MAX_HOLD,
} from "../skills/screen-demo/scripts/lib/present.mjs";
import { framesBetween, concatList, encodeArgs, cardLagIn, cardLag, isCardColour, recorderDrift, DRIFT_LIMIT, flashLag, flashLagIn, startLagOf, RECORDER_LAG } from "../skills/screen-demo/scripts/lib/capture.mjs";
import { cutArgs } from "../skills/screen-demo/scripts/trim.mjs";
import { fullFfmpegPath, findFullFfmpeg, mp4Args, gifArgs, ffmpegInstallHint } from "../skills/screen-demo/scripts/lib/ffmpeg.mjs";
import { reelPlan, joinFilter, sideFilter } from "../skills/screen-demo/scripts/reel.mjs";
import { exactText, urlFor, olderLibrary, cardHold } from "../skills/screen-demo/scripts/demo-lib.mjs";
import { otherRunFiles, waitForOtherRuns, nodeProcesses } from "./other-runs-helpers.mjs";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

test("kinds: proof by default; demo and tutorial; anything else refused (SPB-160)", () => {
  assert.deepEqual(KINDS, ["proof", "demo", "tutorial"]);
  assert.equal(chooseKind(), "proof");
  assert.equal(chooseKind("tutorial"), "tutorial");
  assert.throws(() => chooseKind("video"), /REFUSED: kind/);
  assert.deepEqual(BUDGET, { proof: 90, demo: 120, tutorial: 60 });
});

test("folders: proof is private under recordings and needs a ticket; demo and tutorial are shareable and don't (SPB-160)", () => {
  const home = "C:\\Users\\Someone", env = {};
  const project = { name: "Titan Time" };
  assert.equal(outputDir({ kind: "proof", project, ticket: "tt-12", home, env }), path.join(home, "Desktop", "artifacts", "recordings", "titan-time", "tt-12") + "\\");
  assert.throws(() => outputDir({ kind: "proof", project, home, env }), /ticket is required/);
  assert.equal(outputDir({ kind: "tutorial", project, home, env }), path.join(home, "Desktop", "artifacts", "tutorials", "titan-time") + "\\");
  assert.equal(outputDir({ kind: "demo", project, folder: "release-4-2", home, env }), path.join(home, "Desktop", "artifacts", "demos", "titan-time", "release-4-2") + "\\");
  assert.equal(outputDir({ kind: "demo", project, ticket: "tt-12", home, env }), path.join(home, "Desktop", "artifacts", "demos", "titan-time", "tt-12") + "\\");
  assert.throws(() => outputDir({ kind: "demo", project, folder: "Release 4", home, env }), /kebab-case/);
  assert.equal(outputDir({ kind: "tutorial", project, home, env: { MENDIX_ARTIFACTS_DIR: "D:\\a" } }), path.join("D:\\a", "tutorials", "titan-time") + "\\");
});

test("sizes: each kind's preset, zoom draws the app larger in a larger video; devices are real narrow pages (SPB-163)", () => {
  assert.deepEqual(frameFor({ kind: "proof" }), { width: 1440, height: 900, zoom: 1, isMobile: false, hasTouch: false, video: { width: 1440, height: 900 } });
  assert.equal(frameFor({ kind: "tutorial" }).zoom, 1.5);
  assert.deepEqual(frameFor({ kind: "tutorial" }).video, { width: 1920, height: 1080 });
  assert.equal(frameFor({ kind: "demo" }).zoom, 1.25);
  assert.equal(frameFor({ kind: "proof", preset: "tutorial" }).zoom, 1.5);
  assert.deepEqual(frameFor({ width: 1281, height: 721 }).video, { width: 1282, height: 722 }, "even sizes");
  assert.deepEqual(frameFor({ device: "phone" }).video, { width: 390, height: 844 });
  assert.equal(frameFor({ device: "phone" }).isMobile, true);
  assert.throws(() => frameFor({ preset: "4k" }), /REFUSED: preset/);
  assert.throws(() => frameFor({ device: "watch" }), /REFUSED: device/);
  assert.ok(PRESETS.standard && DEVICES.tablet);
});

test("captions: plain quotes and dashes, held long enough to read, and out of the way (SPB-159)", () => {
  assert.equal(plainText("It\u2019s \u201Cdone\u201D \u2014 really\u2026"), "It's \"done\" - really...");
  assert.equal(holdFor("Short"), 2500);
  // capped (SPB-174): a hold never trips the 8 s nothing-moves check; a longer caption is flagged instead
  assert.equal(holdFor(Array(20).fill("word").join(" ")), 6000);
  assert.equal(holdFor(Array(12).fill("word").join(" ")), 5400);
  // the thing acted on is low on the screen: the caption goes up; high: down; unknown: stays
  assert.equal(captionSide({ y: 1000, height: 30 }, 1080), "top");
  assert.equal(captionSide({ y: 100, height: 30 }, 1080, "top"), "bottom");
  assert.equal(captionSide(null, 1080, "top"), "top");
});

test("subtitles: timed to the cut video, cleared captions end, and chapters run to the next (SPB-159)", () => {
  assert.equal(vttTime(3.25), "00:00:03.250");
  assert.equal(vttTime(3725.5), "01:02:05.500");
  const log = [{ at: 2, text: "Signed in" }, { at: 5, text: "Press New", step: 1 }, { at: 9, text: "" }, { at: 10, text: "Type a name", step: 2 }, { at: 30, text: "After the end" }];
  const cues = cuesFrom(log, 4, 20);
  assert.deepEqual(cues.map((c) => [c.start, c.end, c.text]), [[0, 1, "Signed in"], [1, 5, "Press New"], [6, 16, "Type a name"]]);
  const vtt = toVtt(cues);
  assert.match(vtt, /^WEBVTT\n\n1\n00:00:00\.000 --> 00:00:01\.000\nSigned in\n/);
  assert.match(chaptersVtt([{ at: 0, title: "Step 1: Open" }, { at: 6, title: "Step 2: Save" }], 16), /00:00:06\.000 --> 00:00:16\.000\nStep 2: Save/);
  const md = stepsMarkdown({ title: "How to add a week", steps: [{ text: "Press New", still: "x-steps/01.png" }, { text: "Save" }], video: "x.webm" });
  assert.match(md, /^# How to add a week\n\nVideo: x\.webm\n\n1\. Press New\n\n {3}!\[Step 1\]\(x-steps\/01\.png\)\n\n2\. Save\n$/);
});

test("masks and the test-data scan (SPB-161)", () => {
  const m = parseMasks({ manual_consultant: "Jordan Smith", "/E2E [A-Z0-9]+ \\d+/": "Northwind", "a@b.co": "someone@example.com" });
  assert.equal(applyMasks("Hi manual_consultant, see E2E TT729 1788 and a@b.co", m), "Hi Jordan Smith, see Northwind and someone@example.com");
  assert.equal(applyMasks("xmanual_consultantx", m), "xmanual_consultantx", "plain words match whole words only");
  assert.throws(() => parseMasks({ "/(/": "x" }), /Invalid regular expression/);
  // a replacement the mask matches again would grow every time the page redraws it
  assert.throws(() => parseMasks({ Example: "Example Ltd" }), /REFUSED: mask "Example".*matches it again/);
  assert.throws(() => parseMasks({ "/Test \\w+/": "Test User" }), /matches it again/);
  const seen = testDataIn("Timesheets\nWeek 12 - Renamed Consultant Two\nmanual_consultant\nApprover: jnorris+tt@titanconsulting.net\nHello there");
  assert.ok(seen.includes("Week 12 - Renamed Consultant Two"));
  assert.ok(seen.includes("manual_consultant"));
  assert.ok(seen.includes("jnorris+tt@titanconsulting.net"));
  assert.ok(!seen.includes("Hello there") && !seen.includes("Timesheets"));
});

test("checks: blank opening, frozen stretches (typing counts as a change), length, sign-in, title (SPB-162)", () => {
  const W = 160 * 90;
  const flat = (v) => new Uint8Array(W).fill(v);
  const busy = (seed) => Uint8Array.from({ length: W }, (_, i) => (i * 7 + seed * 13) % 200);
  const typed = (base, n) => { const f = Uint8Array.from(base); for (let i = 0; i < n; i++) f[1000 + i] = 255; return f; };
  const b = busy(1);
  // 2 fps: blank, then 10 s of one screen, then typing (a few pixels each frame) for 10 s, then a change
  const frames = [flat(255), ...Array(20).fill(b), ...Array.from({ length: 20 }, (_, i) => typed(b, 4 * (i + 1))), busy(2), busy(3)];
  const a = analyseFrames(frames, { fps: 2, stillSeconds: 8 });
  assert.equal(a.blankStart, true);
  assert.equal(a.blankEnd, false);
  assert.deepEqual(a.still, [{ from: 0.5, to: 10.5 }], "the typing stretch is not frozen");
  const lines = checkLines({ analysis: { ...a, duration: 75 }, kind: "tutorial", startUrl: "http://x/login.html", endUrl: "http://x/login.html", title: "" });
  assert.ok(lines.some((l) => /^CHECK FAILED: the video opens on the sign-in page/.test(l)));
  assert.ok(lines.some((l) => /^CHECK FAILED: the first frame is blank/.test(l)));
  assert.ok(lines.some((l) => /ends on a blank or sign-in screen/.test(l)));
  assert.ok(lines.some((l) => /75 s is over the 60 s a tutorial should take/.test(l)));
  assert.ok(lines.some((l) => /nothing moves from 1 s to 11 s/.test(l)));
  assert.ok(lines.some((l) => /a tutorial has no title card/.test(l)));
  // a sparse white page with a little text is not blank
  const sparse = new Uint8Array(W).fill(255); for (let i = 0; i < W * 0.02; i++) sparse[i * 50] = 40;
  assert.equal(analyseFrames([sparse, sparse], { fps: 2 }).blankStart, false);
  assert.deepEqual(checkLines({ analysis: { duration: 30, blankStart: false, blankEnd: false, still: [] }, kind: "proof", startUrl: "http://x/p/home", title: "x" }), []);
  assert.ok(checkLines({ analysis: null, cut: false, signInCut: true }).some((l) => /start was not cut/.test(l)));
});

test("the cut keeps the recording's quality and can trim the end (SPB-162, SPB-163)", () => {
  const vp8 = cutArgs("in.webm", "out.webm", 4, " V....D libvpx  VP8\n", 30);
  assert.deepEqual(vp8.slice(vp8.indexOf("-t"), vp8.indexOf("-t") + 2), ["-t", "26.00"]);
  assert.equal(vp8[vp8.indexOf("-b:v") + 1], "6M", "not the 1 Mb/s that blurred text again");
  assert.equal(vp8[vp8.indexOf("-crf") + 1], "4");
  const vp9 = cutArgs("in.webm", "out.webm", 4, " V....D libvpx-vp9  VP9\n");
  assert.ok(!vp9.includes("-t"), "no end: to the end");
  assert.equal(vp9[vp9.indexOf("-deadline") + 1], "good", "not realtime");
  assert.ok(cutArgs("a", "b", 0, " V....D libvpx  VP8\n", 12).includes("-t"), "an end alone");
});

test("the full ffmpeg: the suite's own folder, H.264 MP4 and a palette GIF (SPB-163)", () => {
  assert.equal(fullFfmpegPath({ MENDIX_PLAYWRIGHT_DIR: "D:\\pw" }, "win32"), path.join("D:\\pw", "node_modules", "ffmpeg-static", "ffmpeg.exe"));
  assert.equal(fullFfmpegPath({ MENDIX_FFMPEG: "E:\\ff.exe" }), "E:\\ff.exe");
  assert.match(ffmpegInstallHint({ MENDIX_PLAYWRIGHT_DIR: "D:\\pw" }), /Set-Location "D:\\pw"; npm install ffmpeg-static@5/);
  const mp4 = mp4Args("a.webm", "a.mp4");
  for (const x of ["libx264", "yuv420p", "+faststart"]) assert.ok(mp4.includes(x), x);
  assert.match(gifArgs("a.webm", "a.gif").join(" "), /palettegen.*paletteuse/);
});

test("reels: their own spec or a deployment-summary spec; one size for every part (SPB-164)", () => {
  const own = reelPlan({ out: "r.mp4", title: "Sprint 12", items: [{ video: "a.webm", title: "A" }] }, "C:\\specs\\reel.json");
  assert.equal(own.out, path.join("C:\\specs", "r.mp4"));
  assert.equal(own.items[0].video, path.join("C:\\specs", "a.webm"));
  const ds = reelPlan(JSON.parse(fs.readFileSync(path.join(PLUGIN, "skills", "deployment-summary", "examples", "spec.json"), "utf8")), "x.json");
  assert.equal(ds.items.length, 3);
  assert.equal(ds.items[0].title, "Quotes open on the most recent first");
  assert.equal(ds.items[0].subtitle, "EX-112 - Sales");
  assert.equal(ds.items[2].title, "Part 2: opening a quote");
  assert.match(ds.out, /example-app-november-changes-reel\.mp4$/);
  assert.throws(() => reelPlan({}), /REEL/);
  const f = joinFilter(3);
  assert.equal((f.match(/scale=1920:1080:force_original_aspect_ratio=decrease/g) || []).length, 3);
  assert.match(f, /\[v0\]\[v1\]\[v2\]concat=n=3:v=1:a=0\[out\]$/);
  assert.match(sideFilter(), /hstack=inputs=2:shortest=0.*vstack=inputs=2:shortest=1/, "the looped label bar ends with the videos");
});

test("helpers: exact text matching and paths with or without a slash (SPB-156)", () => {
  assert.ok(exactText("OK").test("  ok "));
  assert.ok(!exactText("OK").test("Book"));
  assert.ok(!exactText("OK").test("Lookup"));
  const re = /Alpha/;
  assert.equal(exactText(re), re);
  assert.equal(urlFor("http://localhost:8080", "p/home"), "http://localhost:8080/p/home");
  assert.equal(urlFor("http://localhost:8080/", "/p/home"), "http://localhost:8080/p/home");
});

test("an old copy of the library is named, a source checkout or the newest is not (SPB-160)", () => {
  const lib = (v) => path.join("C:\\cache", "mkt", "mendix-agentic", v, "skills", "screen-demo", "scripts", "demo-lib.mjs");
  const list = () => ["2.22.0", "2.33.0", "2.9.1", "README"];
  assert.deepEqual(olderLibrary(lib("2.22.0"), list), { mine: "2.22.0", newest: "2.33.0" });
  assert.equal(olderLibrary(lib("2.33.0"), list), null);
  // with the starter installed too, the folder has the release's commit on its name (SPB-311)
  const suffixed = () => ["3.4.0", "3.5.0-c8a6225ef04e", "3.6.0-beta.1", "3.10.0-01b9fe79e66d"];
  assert.deepEqual(olderLibrary(lib("3.5.0-c8a6225ef04e"), suffixed), { mine: "3.5.0-c8a6225ef04e", newest: "3.10.0-01b9fe79e66d" });
  assert.deepEqual(olderLibrary(lib("3.4.0"), suffixed), { mine: "3.4.0", newest: "3.10.0-01b9fe79e66d" });
  assert.equal(olderLibrary(lib("3.10.0-01b9fe79e66d"), suffixed), null);
  assert.equal(olderLibrary(lib("3.5.0"), () => ["3.5.0", "3.5.0-c8a6225ef04e", "3.6.0-beta.1"]), null, "the same release under both names, and a pre-release, aren't newer");
  assert.equal(olderLibrary(path.join("C:\\code", "plugins", "mendix-agentic", "skills", "screen-demo", "scripts", "demo-lib.mjs"), list), null);
  assert.equal(olderLibrary(), null, "this checkout");
});

test("the teaching checks: an uncaptioned stretch with actions fails, a long caption is flagged, nothing is held (SPB-174)", () => {
  const cues = [{ start: 0, end: 3, text: "Open the grid" }, { start: 11, end: 14, text: "Save" }];
  assert.deepEqual(uncaptioned(cues, 16), [{ from: 3, to: 11 }, { from: 14, to: 16 }]);
  // 8 s with two actions and no caption: fails
  const bad = teachingLines({ cues, actions: [4, 7], length: 16 });
  assert.equal(bad.length, 1);
  assert.match(bad[0], /^CHECK FAILED: 3 s to 11 s has 2 actions and no caption/);
  // the same stretch with no actions (a still screen) is the nothing-moves check's business, not this one
  assert.deepEqual(teachingLines({ cues, actions: [], length: 16 }), []);
  // 6 s or less is fine
  assert.deepEqual(teachingLines({ cues: [{ start: 0, end: 3, text: "a" }, { start: 9, end: 12, text: "b" }], actions: [5], length: 12 }), []);
  // a caption too long to read in MAX_HOLD is flagged; a short one is not
  const long = Array(16).fill("word").join(" ");
  assert.match(teachingLines({ texts: [long, "Short"] }).join("\n"), /too long to read in 6 s/);
  assert.equal(teachingLines({ texts: ["Short"] }).length, 0);
  assert.equal(MAX_HOLD, 6000);
});

test("the screencast's frames are cut on their own clock (SPB-177)", () => {
  const frames = [{ file: "a.jpg", at: 0.1 }, { file: "b.jpg", at: 2.0 }, { file: "c.jpg", at: 5.0 }];
  // the frame showing at the cut opens the video, held until the next frame; the last is held to the end
  assert.deepEqual(framesBetween(frames, 1, 6).map((f) => [f.file, +f.duration.toFixed(3)]), [["a.jpg", 1], ["b.jpg", 3], ["c.jpg", 1]]);
  // the total is exactly to - from: the cut video is no longer than the steps
  assert.equal(+framesBetween(frames, 1, 6).reduce((n, f) => n + f.duration, 0).toFixed(6), 5);
  assert.deepEqual(framesBetween(frames, 2.5, 4).map((f) => f.file), ["b.jpg"]);
  assert.deepEqual(framesBetween(frames, 4, 4), []);
  const list = concatList(framesBetween(frames, 1, 6));
  assert.match(list, /^ffconcat version 1.0\nfile 'a.jpg'\nduration 1.0000\n/);
  assert.match(list, /file 'c.jpg'\n$/);   // the last file twice, as the concat reader needs
  const args = encodeArgs("l.txt", "o.webm", { width: 1920, height: 1080, length: 5 });
  assert.ok(args.includes("libvpx-vp9") && args.includes("5.000"));
});

test("the title card is the same length in the cut however late the browser's answer reaches Node (SPB-211)", () => {
  // the 2.55 s hold after the draw: a late answer comes out of the sleep; one later than the whole hold moves the
  // video's start by the excess. Either way the card is 2.55 s in the cut (shift + hold that is left after the start)
  assert.deepEqual(cardHold(2550, 600), { sleepMs: 1950, shiftMs: 0 });
  assert.deepEqual(cardHold(2550, 3000), { sleepMs: 0, shiftMs: 450 });
  assert.deepEqual(cardHold(2550, -5), { sleepMs: 2550, shiftMs: 0 });
  // in the cut: from the start (draw + shift) to the card's end (draw + late + sleep) is always 2550
  for (const late of [0, 600, 2550, 3000, 6000]) {
    const { sleepMs, shiftMs } = cardHold(2550, late);
    assert.equal(late + sleepMs - shiftMs, 2550, `late ${late}`);
  }
});

test("Playwright's recorder: the lag is measured at the title card, where the card has settled (SPB-211)", () => {
  // 50 frames a second: a light page, a 0.4 s fade to the card's dark blue, the card for 2.55 s, the page again
  const page = [240, 242, 245], card = [30, 62, 120];
  const mix = (k) => page.map((v, c) => Math.round(v + (card[c] - v) * k));
  const video = (cardFrom, { n = 300, noise = 0 } = {}) => {
    const out = [];
    for (let i = 0; i < n; i++) {
      const t = i / 50, fadeFrom = cardFrom - 0.4;
      // the encoder's few levels of wobble on a new picture
      const wob = (px) => px.map((v) => v + (i % 2 ? noise : -noise));
      out.push(...(t < fadeFrom ? page : t < cardFrom ? mix((t - fadeFrom) / 0.4) : t < cardFrom + 2.55 ? wob(card) : page));
    }
    return Buffer.from(out);
  };
  assert.ok(isCardColour(card) && !isCardColour(page) && !isCardColour(mix(0.5)));
  const lagOf = (...a) => cardLagIn(...a)?.lag;
  // the card drawn at 3.0 s on the steps' clock and settled at 2.7 s in the video: the recorder is 0.3 s behind
  assert.ok(Math.abs(lagOf(video(2.7), 3.0) - 0.3) <= 0.021, String(lagOf(video(2.7), 3.0)));
  assert.ok(Math.abs(lagOf(video(2.7, { noise: 2 }), 3.0) - 0.3) <= 0.041, "a wobbling card is still the card");
  // a fade frame held 6 levels off the card (seen under load) is not the card yet
  const held = Buffer.from(video(2.7));
  for (let i = 135; i < 140; i++) held.set([36, 68, 120], i * 3);
  assert.ok(Math.abs(lagOf(held, 3.0) - 0.2) <= 0.021, String(lagOf(held, 3.0)));
  // no lag, a big one, and the card later in the video than on the steps' clock (seen on a busy machine)
  assert.ok(Math.abs(lagOf(video(3.0), 3.0)) <= 0.021);
  assert.ok(Math.abs(lagOf(video(3.34), 3.0) + 0.34) <= 0.021);
  assert.ok(Math.abs(lagOf(video(1.8), 3.0) - 1.2) <= 0.021);
  // timed at the fade's middle when the page says when it began (fadeAt): the fade ran 2.3 to 2.7 s in the video and
  // 2.6 to 3.0 s on the steps' clock; the settled card still says where the cut starts
  const f = cardLagIn(video(2.7), 3.0, { fadeAt: 2.6 });
  assert.equal(f.from, "fade");
  assert.ok(Math.abs(f.lag - 0.3) <= 0.021 && Math.abs(f.cardFrom - 2.7) <= 0.021, JSON.stringify(f));
  // a recorder that held a fade frame 0.1 s: half of that moves the lag, the settled card comes later
  const h = cardLagIn(held, 3.0, { fadeAt: 2.6 });
  assert.ok(Math.abs(h.lag - 0.25) <= 0.021 && Math.abs(h.cardFrom - 2.8) <= 0.021, JSON.stringify(h));
  // a page still darkening (a grid or images loading) in the 0.3 s before the fade: not counted as fade (that read
  // 0.39 to 0.48 s for a true 0.30); timed at the settled card instead
  for (const from of [100, 105, 110]) {
    const dark = Buffer.from(video(2.7));
    for (let i = from; i < 115; i++) dark.set(page.map((v) => v - 3 * (i - from + 1)), i * 3);
    const r = cardLagIn(dark, 3.0, { fadeAt: 2.6 });
    assert.equal(r.from, "settled", `darkening from frame ${from}: ${JSON.stringify(r)}`);
    assert.ok(Math.abs(r.lag - 0.3) <= 0.021, JSON.stringify(r));
  }
  // the page changing under the fade (something else drawn mid-fade): timed at the settled card instead
  const busy = Buffer.from(video(2.7));
  for (let i = 122; i < 125; i++) busy.set([250, 250, 250], i * 3);
  assert.equal(cardLagIn(busy, 3.0, { fadeAt: 2.6 }).from, "settled");
  // no card where it can be (a recorder stalled past it, or no card at all): no answer, so the flash's lag stands
  assert.equal(cardLagIn(video(4.2), 3.0), null);
  // the card already up before the window opens (the recorder more than 1.5 s behind): no answer, not about 1.5
  assert.equal(cardLagIn(video(1.2), 3.0), null);
  assert.equal(cardLagIn(Buffer.from(Array(300).fill(page).flat()), 3.0), null);
});

// SPB-236: the line-up test waits while other runs' test files run; not for this run's own, a runner, or a
// screen-demo-live waiting on the lock.
test("other runs' test files: a runner, this run's own files and another screen-demo-live are not counted (SPB-236)", () => {
  const child = (pid, ppid, file) => ({ pid, ppid, cmd: `"C:\\Program Files\\nodejs\\node.exe" --use-largepages=off --test-isolation=process --test-concurrency=0 --test-timeout=0 --inspect-port=127.0.0.1:9229 plugins\\mendix-agentic\\test\\${file}` });
  const runner = (pid, ppid) => ({ pid, ppid, cmd: '"C:\\Program Files\\nodejs\\node.exe" --test plugins/mendix-agentic/test/access-rules.test.mjs plugins/mendix-agentic/test/hooks.test.mjs' });
  const procs = [
    runner(100, 1), child(101, 100, "screen-demo-live.test.mjs"), child(102, 100, "hooks.test.mjs"),   // this run
    runner(200, 2), child(201, 200, "screen-demo-live.test.mjs"), child(202, 200, "uia-hung.test.mjs"), child(203, 200, "revive.test.mjs"),
    { pid: 300, ppid: 3, cmd: "node C:/x/plugins/mendix-agentic/skills/autonomous/scripts/role-screens.mjs" },
    { pid: 301, ppid: 3, cmd: null },
    { pid: 4, ppid: 1, cmd: "/usr/bin/node --test /home/x/test/side-repos.test.mjs" }, { pid: 400, ppid: 4, cmd: "/usr/bin/node /home/x/test/side-repos.test.mjs" },
    // a file left behind by a runner that has died (500 is not in the list): not counted
    { pid: 501, ppid: 500, cmd: "node C:/x/test/uia-find.test.mjs" },
  ];
  assert.deepEqual(otherRunFiles(procs, { self: 101, parent: 100 }), ["uia-hung.test.mjs", "revive.test.mjs", "side-repos.test.mjs"]);
  // the other run alone, its files done: nothing to wait for (its own screen-demo-live and runner are not counted)
  assert.deepEqual(otherRunFiles(procs.filter((p) => [100, 101, 200, 201].includes(p.pid)), { self: 101, parent: 100 }), []);
});

// SPB-236 review: a wait ends by its limit, a slow listing included (each listing gets the time left, at most 60 s,
// and each pause no more than the time left); a failed or throwing listing is tried again; the last good one decides.
test("waitForOtherRuns ends by its limit, retries a failed listing, and the last good listing decides (SPB-236)", async () => {
  const busy = [{ pid: 9000, ppid: 1, cmd: "node --test C:/x/test/hooks.test.mjs" }, { pid: 9001, ppid: 9000, cmd: "node C:/x/test/hooks.test.mjs" }];
  const lines = [];
  const log = (m) => lines.push(m);
  // on a clock of its own, which only a listing and a pause move on: what is measured is the wait's own sums, never how
  // busy this machine is (SPB-311)
  let clock = 1e12;
  const pass = async (ms) => { clock += ms; };
  const wait = (max, o) => waitForOtherRuns(max, { log, now: () => clock, sleep: pass, ...o });
  const timed = async (f) => { const t = clock; const r = await f(); return [r, clock - t]; };
  const got = {};
  // a listing that takes 1.5 s (or the time it is given, as the child's timeout does) and finds a busy run
  const slow = async (left) => { await pass(Math.min(1500, left)); return left >= 1500 ? busy : null; };
  let [r, took] = await timed(() => wait(2000, { list: slow, pause: 15000 }));
  got.slow = took;
  assert.equal(r, "load");
  assert.equal(took, 2000, "ended by its limit, and not before it");
  assert.match(lines.at(-1), /recording anyway, UNDER LOAD/);
  // the listing is given at most 60 s, however long the wait
  let asked = 0;
  await wait(45 * 60000, { list: (left) => { asked = left; return []; } });
  assert.equal(asked, 60000);
  // a listing that never answers in time, and none ever did: "unknown", not under load, and ended by the limit
  [r, took] = await timed(() => wait(1000, { list: async (left) => { await pass(left); return null; } }));
  got.neverAnswers = took;
  assert.equal(r, "unknown");
  assert.equal(took, 1000);
  assert.match(lines.at(-1), /could not be listed/);
  // busy, then a failure, a throw, then quiet: the failures are passing, the wait goes on to "quiet"
  const seq = [busy, null, "throw", []];
  [r] = await timed(() => wait(10000, { list: () => { const v = seq.shift(); if (v === "throw") throw new Error("WMI"); return v; }, pause: 10 }));
  assert.equal(r, "quiet");
  // busy, then failures to the end: the last good listing showed other runs, so "load"
  let n = 0;
  [r, took] = await timed(() => wait(500, { list: () => (n++ ? null : busy), pause: 50 }));
  assert.equal(r, "load");
  assert.equal(took, 500);
  // never a good listing: three failures in a row end it early ("unknown"); nothing else running: "quiet" at once
  [r, took] = await timed(() => wait(60000, { list: () => { throw new Error("no WMI"); }, pause: 10 }));
  got.threeFailures = took;
  assert.equal(r, "unknown");
  assert.equal(took, 20, "two pauses, not the whole wait");
  assert.equal(await wait(60000, { list: () => [] }), "quiet");
  process.stderr.write(`waitForOtherRuns: ${JSON.stringify(got)} ms; lines: ${JSON.stringify(lines)}\n`);
});

// SPB-236 review: the listing is asynchronous, so a timer (the screen-demo-live lock's heartbeat) keeps running while
// the machine answers. A real listing, with a 100 ms interval counting beside it.
test("nodeProcesses: a real listing leaves the event loop free; a timer keeps firing during it (SPB-236)", async () => {
  let ticks = 0, last = Date.now(), longest = 0;
  const seen = () => { const now = Date.now(); longest = Math.max(longest, now - last); last = now; };
  const iv = setInterval(() => { ticks++; seen(); }, 100);
  const t = Date.now();
  const procs = await nodeProcesses(60000);
  const took = Date.now() - t;
  clearInterval(iv); seen();
  assert.ok(Array.isArray(procs) && procs.some((p) => p.pid === process.pid), "this process is in the listing");
  process.stderr.write(`nodeProcesses: ${procs.length} node processes in ${took} ms; the 100 ms timer fired ${ticks} times meanwhile, at most ${longest} ms apart\n`);
  // How many ticks there are is the machine's doing (SPB-245, SPB-311). A listing that holds the loop, from its start or after a
  // while, shows as one gap about as long as itself; a busy machine's gaps are short and many
  assert.ok(longest < Math.max(1000, took / 2), `nothing else ran for ${longest} of the listing's ${took} ms (${ticks} ticks)`);
});

test("Playwright's recorder: a recording that drifted between the title card and the end card is said to, a clean one isn't (SPB-240)", () => {
  assert.equal(DRIFT_LIMIT, 0.1);
  // clean: the same lag at both ends, or within 0.1 s either way (quiet runs on the fixture gave 0.03 to 0.075 s)
  for (const [start, end] of [[0.1, 0.1], [0.12, 0.08], [0.08, 0.12], [-0.03, 0.01], [0.114, 0.015], [0.14, 0.0401]]) {
    assert.equal(recorderDrift(start, end), "", `${start} / ${end}`);
  }
  // drifted: SPB-236's under load (the lag used for the cut, then the end card's), and this ticket's busy runs
  for (const [start, end, by] of [[-0.026, -0.433, "0.407"], [0.001, -0.578, "0.579"], [-0.454, -0.925, "0.471"], [0.024, -0.155, "0.179"], [-0.001, -0.114, "0.113"]]) {
    const line = recorderDrift(start, end);
    assert.match(line, /^DRIFT: Playwright's recorder drifted/, `${start} / ${end}`);
    assert.ok(line.includes(`the end card is about ${by} s later in the video than the start's timing predicts`), line);
    assert.match(line, /The video is as recorded; the screencast capture doesn't drift: record again without startDemo\(\{ capture: "playwright" \}\)/);
  }
  // just over the limit reads as over it (rounded up), not as 0.100
  assert.match(recorderDrift(0.2004, 0.1), /about 0\.101 s later/);
  // the other way (the video ahead by the end)
  assert.match(recorderDrift(0.1, 0.3), /the end card is about 0\.200 s earlier in the video/);
  // the advice names where capture "playwright" came from
  assert.match(recorderDrift(0, -0.5, { from: "project" }), /this project's mendix-project\.json sets screenDemo\.capture to "playwright"; set it to "screencast" \(or remove it\)/);
  assert.match(recorderDrift(0, -0.5, { from: "both" }), /both the script's startDemo\(\{ capture: "playwright" \}\) and this project's mendix-project\.json screenDemo\.capture ask for Playwright's recorder/);
  assert.match(recorderDrift(0, -0.5, { from: "fallback" }), /the screencast capture, which doesn't drift, didn't start on this run \(see CAPTURE\)/);
  // the end card not found, or a start lag that wasn't measured: nothing said
  assert.equal(recorderDrift(0.1, null), "");
  assert.equal(recorderDrift(null, -0.8), "");
});

test("Playwright's recorder: the drift check runs only against a start lag that was measured, never the RECORDER_LAG guess (SPB-240)", () => {
  const magenta = [230, 20, 230], page = [240, 242, 245];
  const video = (at, n = 200) => Buffer.from(Array.from({ length: n }, (_, i) => (at !== null && i / 50 >= at && i / 50 < at + 0.2 ? magenta : page)).flat());
  // the flash found: measured
  const found = flashLagIn(video(1.9), 2.0);
  assert.ok(found.found && Math.abs(found.lag - 0.1) <= 0.021, JSON.stringify(found));
  // no flash, or one more than 1 s off: the guess, not measured
  assert.deepEqual(flashLagIn(video(null), 2.0), { lag: RECORDER_LAG, found: false });
  assert.deepEqual(flashLagIn(video(0.5), 2.0), { lag: RECORDER_LAG, found: false });
  assert.deepEqual(flashLagIn(video(2.5), 2.0), { lag: RECORDER_LAG, found: false });
  // no ffmpeg or no marker (cutSignIn: false, or mark() before the sign-in): the guess
  assert.deepEqual(flashLag(null, "x.webm", 2.0), { lag: RECORDER_LAG, found: false });
  assert.deepEqual(flashLag("ffmpeg", "x.webm", null), { lag: RECORDER_LAG, found: false });
  // the card's lag wins and is measured; else the flash's, measured only when found
  assert.deepEqual(startLagOf({ lag: 0.05, from: "fade" }, { lag: RECORDER_LAG, found: false }), { lag: 0.05, at: "card fade", measured: true });
  assert.deepEqual(startLagOf(null, { lag: 0.08, found: true }), { lag: 0.08, at: "flash", measured: true });
  assert.deepEqual(startLagOf(null, { lag: RECORDER_LAG, found: false }), { lag: RECORDER_LAG, at: "guess", measured: false });
  // as demo-lib passes it: a cutSignIn: false story on a quiet machine (guess 0.14, end card measured 0.02) says nothing
  const start = startLagOf(null, flashLag("ffmpeg", "x.webm", null));
  assert.equal(recorderDrift(start.measured ? start.lag : null, 0.02), "");
  assert.notEqual(recorderDrift(0.14, 0.02), "", "the same numbers, measured, would be said");
});

test("Playwright's recorder: the end card (no fade) is found up to 2 s late with the end card's window (SPB-240)", () => {
  // a light page, then the end card at once (no fade) to the end of the video, 50 frames a second
  const page = [240, 242, 245], card = [30, 62, 120];
  const video = (cardFrom, n = 400) => Buffer.from(Array.from({ length: n }, (_, i) => (i / 50 < cardFrom ? page : card)).flat());
  const end = { before: 1.0, after: 2.0 };
  // drawn at 4.0 s on the steps' clock: on time, 0.1 s early (the recorder's usual lag), 0.9 s early (the top of the
  // flash's 0 to 1 s range), 0.9 s late (drifted)
  for (const [from, lag] of [[4.0, 0], [3.9, 0.1], [3.1, 0.9], [4.9, -0.9], [5.8, -1.8]]) {
    const r = cardLagIn(video(from), 4.0, end);
    assert.ok(r && Math.abs(r.lag - lag) <= 0.021, `${from}: ${JSON.stringify(r)}`);
    assert.equal(r.from, "settled");
  }
  // the opening card's window stops 1 s after: a 1.5 s drift would not be found there
  assert.equal(cardLagIn(video(5.5), 4.0), null);
  assert.ok(Math.abs(cardLagIn(video(5.5), 4.0, end).lag + 1.5) <= 0.021);
  // the window reaches 1 s before the card (it was 0.5 s): a card 0.9 s early in the video is missed with 0.5
  assert.equal(cardLagIn(video(3.1), 4.0, { before: 0.5, after: 2.0 }), null);
  // the card up before the window opens: no answer, not a made-up lag
  assert.equal(cardLagIn(video(2.5), 4.0, end), null);
});

test("Playwright's recorder: the end card's lag read from its window alone matches the whole video's read (SPB-240)", { skip: findFullFfmpeg(process.env) ? false : "the full ffmpeg isn't installed" }, () => {
  const ff = findFullFfmpeg(process.env);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sd240-"));
  try {
    // 8 s of a light page, then the end card's blue for 4 s, at 25 fps (as the recorder writes)
    const file = path.join(dir, "end.webm");
    const r = spawnSync(ff, ["-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-f", "lavfi", "-i", "color=c=0xf0f2f5:s=320x180:r=25:d=8", "-f", "lavfi", "-i", "color=c=0x1e3e78:s=320x180:r=25:d=4",
      "-filter_complex", "[0][1]concat=n=2:v=1[v]", "-map", "[v]", "-c:v", "libvpx", "-b:v", "500k", file], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    const end = { before: 1.0, after: 2.0 };
    // drawn at cardAt on the steps' clock, in the video at 8.0: the window's read matches the whole video's to 5 ms,
    // also where its start (cardAt - 2 s) doesn't fall on a frame (from there ffmpeg starts at the next frame: the
    // first cut read 0.01 to 0.03 s early)
    for (const cardAt of [7.5, 7.51, 7.53, 7.59]) {
      const whole = cardLag(ff, file, cardAt, end), seek = cardLag(ff, file, cardAt, { ...end, seek: true });
      assert.ok(whole && seek, JSON.stringify({ cardAt, whole, seek }));
      assert.ok(Math.abs(seek.lag - (cardAt - 8.0)) <= 0.041, JSON.stringify({ cardAt, seek }));
      assert.ok(Math.abs(seek.lag - whole.lag) <= 0.005 && Math.abs(seek.cardFrom - whole.cardFrom) <= 0.005, JSON.stringify({ cardAt, whole, seek }));
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
