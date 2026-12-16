// The pages that show a recording carry its subtitles beside it (SPB-175): the hands-off run's summary page
// (skills/autonomous/scripts/page.mjs, served by serve.mjs) and deployment-summary's management page
// (build-page.mjs, one self-contained file). Both find <stem>.vtt beside the video (never <stem>.chapters.vtt).
// Run with: node --test plugins/mendix-agentic/test/video-subtitles.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { subtitlesBeside, trackTag, vttDataUrl } from "../lib/video-subtitles.mjs";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const VTT = "WEBVTT\n\n00:00:00.000 --> 00:00:02.500\nYour timesheets\n";
const win = process.platform === "win32";
const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));

test("subtitles: the .vtt beside a video, not the chapters; a track tag; a data URL (SPB-175)", () => {
  const dir = tmp("subs-");
  try {
    const v = path.join(dir, "a.webm");
    fs.writeFileSync(v, "x");
    fs.writeFileSync(path.join(dir, "a.chapters.vtt"), VTT);
    assert.equal(subtitlesBeside(v), null, "the chapters file is not subtitles");
    fs.writeFileSync(path.join(dir, "a.vtt"), VTT);
    assert.equal(subtitlesBeside(v), path.join(dir, "a.vtt"));
    assert.equal(subtitlesBeside(path.join(dir, "a.mp4")), path.join(dir, "a.vtt"), "the MP4 shares the WebM's subtitles");
    assert.equal(subtitlesBeside(null), null);
    assert.equal(trackTag('x".vtt'), '<track kind="subtitles" src="x&quot;.vtt" srclang="en" label="Captions" default>');
    assert.equal(Buffer.from(vttDataUrl(path.join(dir, "a.vtt")).replace(/^data:text\/vtt;base64,/, ""), "base64").toString(), VTT);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("deployment-summary's page embeds each video's subtitles with it (SPB-175)", { skip: !win && "build-page zips with PowerShell" }, () => {
  const dir = tmp("ds-page-");
  try {
    fs.writeFileSync(path.join(dir, "EX-1 - One.mp4"), "not really a video");
    fs.writeFileSync(path.join(dir, "EX-1 - One.vtt"), VTT);
    fs.writeFileSync(path.join(dir, "EX-2 - Two.mp4"), "not really a video");
    const spec = {
      folder: dir, output: "page.html", title: "T", intro: "I",
      tickets: [
        { key: "EX-1", title: "One", body: "b", videos: [{ file: "EX-1 - One.mp4" }] },
        { key: "EX-2", title: "Two", body: "b", videos: [{ file: "EX-2 - Two.mp4" }] },
      ],
    };
    fs.writeFileSync(path.join(dir, "spec.json"), JSON.stringify(spec));
    const build = path.join(PLUGIN, "skills", "deployment-summary", "scripts", "build-page.mjs");
    const r = spawnSync(process.execPath, [build, path.join(dir, "spec.json")], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    const html = fs.readFileSync(path.join(dir, "page.html"), "utf8");
    const tracks = [...html.matchAll(/<track kind="subtitles" src="data:text\/vtt;base64,([^"]+)" srclang="en" label="Captions" default><\/video>/g)];
    assert.equal(tracks.length, 1, "EX-1 has subtitles, EX-2 has none");
    assert.equal(Buffer.from(tracks[0][1], "base64").toString(), VTT);
    // a subtitles file the spec names but the folder hasn't got stops the build
    spec.tickets[1].videos[0].subtitles = "missing.vtt";
    fs.writeFileSync(path.join(dir, "spec.json"), JSON.stringify(spec));
    const bad = spawnSync(process.execPath, [build, path.join(dir, "spec.json")], { encoding: "utf8" });
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /MISSING VIDEOS: missing\.vtt/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("the hands-off summary page copies the recording's subtitles beside it and shows them (SPB-175)", () => {
  const ws = tmp("auto-page-");
  try {
    const git = (cwd, ...a) => execFileSync("git", ["-C", cwd, ...a], { encoding: "utf8" }).trim();
    const app = path.join(ws, "main");
    fs.mkdirSync(app);
    git(app, "init", "-q", "-b", "main");
    git(app, "config", "user.email", "t@example.com");
    git(app, "config", "user.name", "Test");
    fs.writeFileSync(path.join(app, "Demo.mpr"), "index");
    git(app, "add", "-A");
    git(app, "commit", "-q", "-m", "init");
    fs.mkdirSync(path.join(ws, ".claude"));
    fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "Page Demo", checkout: "main", mcpPort: 7797, studioProVersion: "11.12.6", autonomous: { app: "page-demo", modelPort: 8797, reviewPort: 8897 } }));
    const rec = path.join(ws, "rec");
    fs.mkdirSync(rec);
    fs.writeFileSync(path.join(rec, "x.webm"), "video");
    fs.writeFileSync(path.join(rec, "x.vtt"), VTT);
    fs.writeFileSync(path.join(ws, "summary.md"), "# Done\n");
    const manifest = path.join(ws, "m.json");
    const page = (m) => {
      fs.writeFileSync(manifest, JSON.stringify(m));
      const r = spawnSync(process.execPath, [path.join(PLUGIN, "skills", "autonomous", "scripts", "page.mjs"), "summary", manifest], { encoding: "utf8", env: { ...process.env, MENDIX_WORKSPACE: ws } });
      assert.equal(r.status, 0, r.stderr);
      return path.join(ws, ".claude", "state", "autonomous", "served", "T-1");
    };
    const base = { ticket: "T-1", title: "t", summaryFile: path.join(ws, "summary.md"), commit: { repo: app, sha: "HEAD" } };
    let out = page({ ...base, recording: path.join(rec, "x.webm") });
    assert.equal(fs.readFileSync(path.join(out, "demo.vtt"), "utf8"), VTT);
    assert.match(fs.readFileSync(path.join(out, "summary.html"), "utf8"), /<video controls preload="metadata" src="demo\.webm"><track kind="subtitles" src="demo\.vtt" srclang="en" label="Captions" default><\/video>/);
    // a recording with no subtitles: no track, and no old demo.vtt left behind
    fs.rmSync(path.join(rec, "x.vtt"));
    out = page({ ...base, recording: path.join(rec, "x.webm") });
    assert.ok(!fs.existsSync(path.join(out, "demo.vtt")));
    assert.doesNotMatch(fs.readFileSync(path.join(out, "summary.html"), "utf8"), /<track/);
    // a manifest naming a subtitles file that isn't there: the page is still written, without a track
    out = page({ ...base, recording: path.join(rec, "x.webm"), subtitles: path.join(rec, "missing.vtt") });
    assert.ok(fs.existsSync(path.join(out, "summary.html")));
    assert.doesNotMatch(fs.readFileSync(path.join(out, "summary.html"), "utf8"), /<track/);
    // serve.mjs serves it as a subtitle file
    assert.match(fs.readFileSync(path.join(PLUGIN, "skills", "autonomous", "scripts", "serve.mjs"), "utf8"), /"\.vtt": "text\/vtt; charset=utf-8"/);
  } finally { fs.rmSync(ws, { recursive: true, force: true }); }
});
