import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
const ROOT = process.argv[2]; const N = Number(process.argv[3] || 1);
const imp = (p) => import(pathToFileURL(path.join(ROOT, p)).href);
const { startFixture, PASSWORD } = await imp("test/fixtures/screen-demo-app/server.mjs");
const { findFullFfmpeg } = await imp("skills/screen-demo/scripts/lib/ffmpeg.mjs");
const { cardLagIn, isCardColour } = await imp("skills/screen-demo/scripts/lib/capture.mjs");
// take screen-demo-live's lock, as its tests do, so this recording doesn't overlap theirs (the load is the other tests)
const LOCK = path.join(os.tmpdir(), "mx-screen-demo-live.lock");
for (;;) { try { fs.mkdirSync(LOCK); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
fs.writeFileSync(path.join(LOCK, "pid"), String(process.pid));
const app = await startFixture();
const ws = fs.mkdtempSync(path.join(os.tmpdir(), "sd-ws-")); const artifacts = fs.mkdtempSync(path.join(os.tmpdir(), "sd-art-"));
fs.mkdirSync(path.join(ws, ".claude"));
fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "Fixture App", localAppUrl: app.url, screenDemo: { hide: [".chat-bubble"] } }));
Object.assign(process.env, { CLAUDE_PROJECT_DIR: ws, MENDIX_ARTIFACTS_DIR: artifacts, MX_TEST_PASSWORD: PASSWORD });
const { startDemo, testHooks } = await imp("skills/screen-demo/scripts/demo-lib.mjs");
testHooks.routeTo = app.url;
const ff = findFullFfmpeg();
const rgb = (f, fps) => spawnSync(ff, ["-hide_banner", "-loglevel", "error", "-i", f, "-vf", `fps=${fps},scale=1:1:flags=area,format=rgb24`, "-f", "rawvideo", "-"], { maxBuffer: 1 << 26 }).stdout;
const grey = (f, fps) => [...spawnSync(ff, ["-hide_banner", "-loglevel", "error", "-i", f, "-vf", `fps=${fps},scale=1:1:flags=area,format=gray`, "-f", "rawvideo", "-"], { maxBuffer: 1 << 24 }).stdout];
const real = testHooks.cutRange;
const keepDir = process.argv[4];
for (let i = 0; i < N; i++) {
  let info = null;
  testHooks.cutRange = (file, from, to) => { const keep = file + `.diag${i}.webm`; fs.copyFileSync(file, keep); info = { keep, from, to }; return real(file, from, to); };
  const d = await startDemo({ kind: "demo", folder: "fx", name: "lag-cut", title: "Weeks", capture: "playwright", mp4: false });
  const out = await d.run(async () => { await d.signIn("Consultant"); await d.say("The weeks list"); });
  const u = rgb(info.keep, 50);
  const ca = testHooks.lastCardAt;
  const around = []; for (let t = ca - 1.2; t < ca + 1.2; t += 0.04) { const k = Math.round(t * 50); around.push(`${t.toFixed(2)}:${[...u.subarray(k * 3, k * 3 + 3)].join("/")}`); }
  const cut = grey(out.split("\n")[0], 10);
  console.log(JSON.stringify({ run: i, cardAt: ca, flashLag: testHooks.lastFlashLag, lag: testHooks.lastLag, at: testHooks.lastLagAt, cutFrom: info.from, recompute: cardLagIn(u, ca), cutFirst: cut.slice(0, 32).join(","), around: around.join(" ") }));
  if (keepDir) { fs.copyFileSync(info.keep, path.join(keepDir, `uncut-${i}.webm`)); fs.copyFileSync(out.split("\n")[0], path.join(keepDir, `cut-${i}.webm`)); }
}
testHooks.cutRange = real; await app.close();
for (const dd of [ws, artifacts]) fs.rmSync(dd, { recursive: true, force: true });
fs.rmSync(LOCK, { recursive: true, force: true });
process.exit(0);
