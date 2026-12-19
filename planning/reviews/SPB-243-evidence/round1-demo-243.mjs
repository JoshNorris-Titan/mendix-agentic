// SPB-243 evidence: the texts vc.mjs now gives after a cancelled Sign In box, for push and pull, landed and not, on
// temp checkouts with a local bare remote ("Studio Pro carrying on" = a git command 1.5 s after the wait starts).
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const lib = process.argv[2];
const { describeAfterSignIn, gitView, waitForGit } = await import(new URL(`file:///${lib.replace(/\\/g, "/")}`));
const git = (cwd, ...a) => execFileSync("git", ["-C", cwd, ...a], { encoding: "utf8" }).trim();
function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "demo-243-"));
  const server = path.join(dir, "server.git"); git(dir, "init", "-q", "--bare", "-b", "main", server);
  const app = path.join(dir, "app"); fs.mkdirSync(app); git(app, "init", "-q", "-b", "main");
  for (const d of [app]) { git(d, "config", "user.email", "t@e.com"); git(d, "config", "user.name", "T"); }
  fs.writeFileSync(path.join(app, "a.txt"), "a"); git(app, "add", "-A"); git(app, "commit", "-q", "-m", "init");
  git(app, "remote", "add", "origin", server); git(app, "push", "-q", "-u", "origin", "main");
  const other = path.join(dir, "other"); git(dir, "clone", "-q", server, other); git(other, "config", "user.email", "o@e.com"); git(other, "config", "user.name", "O");
  const commit = (d, n) => { fs.writeFileSync(path.join(d, n), n); git(d, "add", "-A"); git(d, "commit", "-q", "-m", n); };
  return { dir, app, other, commit, view: gitView(app, "main") };
}
const carry = (cwd, cmds) => new Promise((res) => {
  const c = spawn(process.execPath, ["-e", `setTimeout(() => { const { execFileSync } = require("node:child_process"); for (const c of ${JSON.stringify(cmds)}) execFileSync("git", ["-C", ${JSON.stringify(cwd)}, ...c], { stdio: "ignore" }); }, 1500);`], { stdio: "ignore" });
  c.on("exit", res);
});
async function run(label, kind, prep, cmds, opts = {}) {
  const w = setup();
  prep(w);
  const before = w.view.read();
  const t = Date.now();
  const bg = cmds ? carry(w.app, cmds) : null;
  const r = await waitForGit(w.view.read);
  await bg;
  const d = describeAfterSignIn(kind, before, r.state, { branch: "main", has: w.view.has, count: w.view.count, settled: r.settled, waitedSec: Math.round(r.waitedMs / 1000), ...opts });
  console.log(`== ${label}\nbefore: HEAD ${before.head.slice(0, 10)} server ${before.server.slice(0, 10)}\nafter:  HEAD ${r.state.head.slice(0, 10)} server ${r.state.server.slice(0, 10)}  (waited ${((Date.now() - t) / 1000).toFixed(1)} s, settled ${r.settled})\noutcome: ${d.outcome}\n${d.text}\n`);
  fs.rmSync(w.dir, { recursive: true, force: true });
}
await run("push, landed after the cancel", "push", (w) => w.commit(w.app, "mine.txt"), [["push", "-q", "origin", "main"]]);
await run("push, not landed", "push", (w) => w.commit(w.app, "mine.txt"), null);
await run("pull (clean), landed after the cancel", "pull", (w) => { w.commit(w.other, "theirs.txt"); git(w.other, "push", "-q"); }, [["fetch", "-q", "origin"], ["merge", "-q", "--ff-only", "origin/main"]]);
await run("pull (both sides ahead, rebase), landed after the cancel", "pull", (w) => { w.commit(w.other, "theirs.txt"); git(w.other, "push", "-q"); w.commit(w.app, "mine.txt"); }, [["fetch", "-q", "origin"], ["rebase", "-q", "origin/main"]], { how: "rebase" });
await run("pull, not landed", "pull", (w) => { w.commit(w.other, "theirs.txt"); git(w.other, "push", "-q"); }, null);
const STARTED = "FAILED: the step didn't finish: Studio Pro asked to sign in to the version control server after the step had started, and the box was cancelled, so Studio Pro may still finish it: check git log and the server before running it again. Sign in once in Studio Pro with 'Keep me signed in'";
await run("push landed, Information box left open (review M1)", "push", (w) => w.commit(w.app, "mine.txt"), [["push", "-q", "origin", "main"]], { failed: `${STARTED}. Studio Pro's Information window may be still open (left as it is): look at Studio Pro and deal with it there first` });
await run("push, nothing yet, the step had started (review M2)", "push", (w) => w.commit(w.app, "mine.txt"), null, { failed: STARTED });
