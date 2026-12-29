// Holds .git/index.lock in the 11.12.6 test app from the moment a rebase stops on a clash until Studio Pro's abort has failed on it <fails> times (or 150 s).
import fs from "node:fs"; import { execFileSync } from "node:child_process";
const [stop, fails = "1"] = process.argv.slice(2), dir = "C:/Users/josh52/Mendix/throwaway-11.12.6", lock = `${dir}/.git/index.lock`, log = "C:/Users/josh52/AppData/Local/Mendix/log/11.12.6/log.txt";
const say = (m) => console.log(`${new Date().toISOString()} ${m}`), nap = (ms) => new Promise((r) => setTimeout(r, ms));
const from = fs.statSync(log).size, count = () => { const fd = fs.openSync(log, "r"), n = fs.fstatSync(fd).size - from; if (n <= 0) { fs.closeSync(fd); return 0; } const b = Buffer.alloc(n); fs.readSync(fd, b, 0, n, from); fs.closeSync(fd); return (b.toString("utf8").match(/--abort\. process output.*index\.lock/g) ?? []).length; };
const clash = () => { try { return fs.existsSync(`${dir}/.git/rebase-merge`) && !!execFileSync("git", ["--no-optional-locks", "-C", dir, "diff", "--name-only", "--diff-filter=U"], { encoding: "utf8" }).trim(); } catch { return false; } };
while (!fs.existsSync(stop) && !clash()) await nap(150);
if (!fs.existsSync(stop)) {
  let mine = false; while (!mine) try { fs.writeFileSync(lock, "", { flag: "wx" }); mine = true; } catch { await nap(20); }
  say("locked"); const t0 = Date.now();
  while (Date.now() - t0 < 150000 && count() < Number(fails) && !fs.existsSync(stop)) await nap(100);
  fs.rmSync(lock); say(`let go after ${Math.round((Date.now() - t0) / 1000)} s, ${count()} failed abort(s)`);
}
