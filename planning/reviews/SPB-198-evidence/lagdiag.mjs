// SPB-198 diagnostic: the lag-cut scenario, with the uncut recording kept and analysed
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
const ROOT = process.argv[2]; const N = Number(process.argv[3] || 2);
const imp = (p) => import(pathToFileURL(path.join(ROOT, p)).href);
const { startFixture, PASSWORD } = await imp("test/fixtures/screen-demo-app/server.mjs");
const { findFullFfmpeg } = await imp("skills/screen-demo/scripts/lib/ffmpeg.mjs");
const app = await startFixture();
const ws = fs.mkdtempSync(path.join(os.tmpdir(), "sd-ws-")); const artifacts = fs.mkdtempSync(path.join(os.tmpdir(), "sd-art-"));
fs.mkdirSync(path.join(ws, ".claude"));
fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "Fixture App", localAppUrl: app.url, screenDemo: { hide: [".chat-bubble"] } }));
Object.assign(process.env, { CLAUDE_PROJECT_DIR: ws, MENDIX_ARTIFACTS_DIR: artifacts, MX_TEST_PASSWORD: PASSWORD });
const { startDemo, testHooks } = await imp("skills/screen-demo/scripts/demo-lib.mjs");
testHooks.routeTo = app.url;
const ff = findFullFfmpeg();
const grey = (f, fps) => [...spawnSync(ff, ["-hide_banner", "-loglevel", "error", "-i", f, "-vf", `fps=${fps},scale=1:1:flags=area,format=gray`, "-f", "rawvideo", "-"], { maxBuffer: 1 << 24 }).stdout];
const rgb = (f, fps) => spawnSync(ff, ["-hide_banner", "-loglevel", "error", "-i", f, "-vf", `fps=${fps},scale=1:1:flags=area,format=rgb24`, "-f", "rawvideo", "-"], { maxBuffer: 1 << 24 }).stdout;
const real = testHooks.cutRange;
for (let i = 0; i < N; i++) {
  let info = null;
  testHooks.cutRange = (file, from, to) => { const keep = file + `.diag${i}.webm`; fs.copyFileSync(file, keep); info = { keep, from, to }; return real(file, from, to); };
  const d = await startDemo({ kind: "demo", folder: "fx", name: "lag-cut", title: "Weeks", capture: "playwright", mp4: false });
  testHooks.lastLag = null;
  let c0 = 0;
  const out = await d.run(async () => { await d.signIn("Consultant"); c0 = d.clock(); await d.say("The weeks list"); });
  const u = rgb(info.keep, 50); const mag = [];
  for (let k = 0; k * 3 + 2 < u.length; k++) { const [r, g, b] = u.subarray(k * 3, k * 3 + 3); if (r > 200 && b > 200 && g < 80) mag.push(k / 50); }
  const cut = grey(out.split("\n")[0], 10);
  const ug = grey(info.keep, 50);
  const around = []; for (let t = info.from - 0.6; t < info.from + 0.8; t += 0.04) around.push(`${t.toFixed(2)}:${ug[Math.round(t * 50)]}`);
  // the fade: walk back from the first frame at the card's level while the level keeps changing
  const card = ug[Math.round((info.from + 1.0) * 50)];
  let f1 = Math.round((info.from - 1.5) * 50); while (f1 < ug.length && Math.abs(ug[f1] - card) >= 4) f1++;
  let f0 = f1; while (f0 > 1 && Math.abs(ug[f0 - 1] - ug[f0]) >= 2) f0--;
  console.log(JSON.stringify({ c0, lagExpectedFadeStart: +(c0 - testHooks.lastLag).toFixed(3), fadeFrom: f0 / 50, fadeTo: f1 / 50, fadeSpan: (f1 - f0) / 50, firstCut: cut[0], card }));
  console.log(JSON.stringify({ run: i, lag: testHooks.lastLag, cutFrom: info.from, magenta: mag.length ? [mag[0], mag.at(-1), mag.length] : null, cutFirst15: cut.slice(0, 32).join(","), uncutAroundCut: around.join(" ") }));
}
testHooks.cutRange = real; await app.close();
for (const dd of [ws, artifacts]) fs.rmSync(dd, { recursive: true, force: true });
process.exit(0);
