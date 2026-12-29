// SPB-303, live on a version's own test app: node live.mjs <version> revive|close|fail. An edit made on a microflow's canvas and not saved; revive.mjs
// closes that Studio Pro (told its model service doesn't answer) and opens it again; or closeStudioPro, a hands-off run's close,
// closes it; or (fail) closeStudioPro while the document's file and the .mpr are read-only, so the save fails: what Studio Pro
// shows then, and whether that box has an owner. That Studio Pro, started here, is then ended by its process id. Each time: the document's file before and after. Then the app is put back from git.
import { spawn } from "node:child_process"; import crypto from "node:crypto"; import fs from "node:fs"; import path from "node:path";
import { Session } from "../../tools/prove-version/session.mjs"; import { takeTurn, putBackLeft, baselineFile } from "../../tools/prove-version/turn.mjs"; import { copyClient } from "../../tools/copy-client.mjs";
import { revive, closeStudioPro, modelPing, lockPid } from "../../../plugins/mendix-agentic/skills/open-studio-pro/scripts/revive.mjs";
const [v, how] = process.argv.slice(2), s = new Session(v), t0 = Date.now(), lines = [], out = path.join(import.meta.dirname, `live-${v}-${how}.txt`), NAME = "SUB_Number_Double", F = `MyFirstModule.${NAME}`;
const say = (m) => { const l = `${((Date.now() - t0) / 1000).toFixed(0).padStart(4)}s ${m}`; console.log(l); lines.push(l); fs.writeFileSync(out, lines.join("\n") + "\n"); };
takeTurn(s, (m) => { console.error(m); process.exit(1); }); await putBackLeft(s);
const base = s.baseline(); fs.writeFileSync(baselineFile(s), JSON.stringify(base)); let bad = 0; const check = (ok, m) => { if (!ok) bad = 1; say(`${ok ? "ok   " : "WRONG"} ${m}`); };
const unit = async () => { const m = copyClient(s.app); return m.get((await m.list("Microflows$Microflow")).find((x) => x.$QualifiedName === F).$ID); };
const places = (u) => JSON.stringify(u.objectCollection.objects.map((o) => o.relativeMiddlePoint));
try {
  say(`${v} opened in ${await s.open()} s, pid ${lockPid(s.mpr)}`);
  const u = await unit(), file = path.join(s.dir, "mprcontents", u.$ID.slice(0, 2), u.$ID.slice(2, 4), `${u.$ID}.mxunit`), hash = () => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex").slice(0, 12);
  const edit = () => { const h = hash(), r = s.ps(path.join(import.meta.dirname, "ui-edit.ps1"), ["-Mpr", s.mpr, "-Name", NAME], 200); say(`an edit on ${NAME}'s canvas (exit ${r.status}): ${r.out}`); if (!/Save All=True/.test(r.out)) throw new Error("no unsaved edit was made, so there is nothing to try"); check(true, "Studio Pro holds an unsaved edit"); check(hash() === h, `its file is unchanged on disk (${h})`); return h; };
  let was = edit(), n = 0, pid = lockPid(s.mpr);
  if (how === "revive") {
  const code = await revive(s.ws, { modelService: true, pause: 1000, say: (m) => say(`  ${m}`), pingModel: (...a) => (++n <= 3 ? { ok: false, line: "told so for this try" } : modelPing(...a)) });
  check(code === 0, `revive exit ${code}`); check(lockPid(s.mpr) !== pid, `a new Studio Pro has the app (pid ${pid}, then ${lockPid(s.mpr)})`); check(hash() !== was, `the edit is on disk (${was}, then ${hash()}); git: ${s.git("status", "--porcelain", "--", "mprcontents")}`);
  const now = await unit(); check(places(now) !== places(u), `opened again, the app holds the edit: ${places(u)} then ${places(now)}`);
  } else if (how === "fail") {
    const locked = [file, s.mpr], ro = (on) => locked.forEach((f) => fs.chmodSync(f, on ? 0o444 : 0o666)); ro(true); const t = Date.now();
    try {
      const ok = await closeStudioPro(pid, (m) => say(`  ${m}`)); say(`closeStudioPro gave ${ok} after ${Math.round((Date.now() - t) / 1000)} s`); say(`windows then: ${s.ps(path.join(import.meta.dirname, "windows.ps1"), ["-Id", String(pid)], 60).out}`);
      check(!ok === s.isOpen(), "left open unless it closed"); check(!ok || hash() !== was, `the file: ${was}, then ${hash()}`);
    } finally { ro(false); }
    if (s.isOpen()) { process.kill(pid); for (let i = 0; i < 30 && s.isOpen(); i++) await new Promise((r) => setTimeout(r, 1000)); fs.rmSync(`${s.mpr}.lock`, { force: true }); say(`ended the Studio Pro this try started (pid ${pid})`); }
  } else { const t = Date.now();
  // the exit code of a normal close, read by a process of its own the same way as close-save.ps1 does: from a handle taken before
  const watch = spawn("powershell", ["-NoProfile", "-Command", `$p = Get-Process -Id ${pid}; $null = $p.Handle; 'held'; while (-not $p.HasExited) { Start-Sleep -Milliseconds 500 }; "exit code [$($p.ExitCode)]"`], { windowsHide: true, stdio: ["ignore", "pipe", "ignore"] });
  let seen = ""; watch.stdout.on("data", (d) => (seen += d)); const ended = new Promise((r) => watch.on("close", r)); for (let i = 0; i < 300 && !/held/.test(seen); i++) await new Promise((r) => setTimeout(r, 100));
  check(await closeStudioPro(pid, (m) => say(`  ${m}`)), `closed in ${Math.round((Date.now() - t) / 1000)} s`); check(hash() !== was, `the edit is on disk (${was}, then ${hash()})`); check(!s.isOpen(), "no Studio Pro has the app"); await ended; check(/exit code \[0\]/.test(seen), `Studio Pro ended with ${seen.trim().split("\n").pop()}`); }
} catch (e) { bad = 1; say(`STOPPED ${e.stack}`); }
finally { try { if (s.isOpen()) say(s.close().split("\n").slice(-2).join(" | ")); say(await s.restore(base)); s.portBack(); fs.rmSync(baselineFile(s)); say("put back"); } catch (e) { bad = 1; say(`NOT PUT BACK ${e.message}`); } }
process.exit(bad);
