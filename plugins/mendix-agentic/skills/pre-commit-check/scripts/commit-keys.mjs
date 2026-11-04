// Which commits on the ticket's branch are missing the ticket key (SPB-106). A later summary finds a
// ticket's changes with `git log --grep <KEY>`, so a commit without the key is lost to it. Read-only.
//
// Usage: node commit-keys.mjs --checkout <app folder> --key <TICKET KEY> [--base <ref>]
//   --base   where the ticket's branch left; default: the first of origin/main, main, origin/master, master
//            that exists, merged with HEAD (git merge-base)
// Prints one line per commit since the base (merges left out), then a verdict line.
// Exit 0: every commit carries the key (or there are none yet). Exit 1: at least one is missing it (a
// warning to Josh, not a blocker). Exit 2: can't tell (not a git checkout, on the base branch itself, no base).
import { execFileSync } from "node:child_process";

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}
const checkout = arg("checkout"), key = arg("key");
if (!checkout || !key) { console.error("usage: node commit-keys.mjs --checkout <app folder> --key <TICKET KEY> [--base <ref>]"); process.exit(2); }

const git = (...a) => execFileSync("git", ["-C", checkout, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const tryGit = (...a) => { try { return git(...a); } catch { return null; } };
const cantTell = (why) => { console.log(`COMMIT KEYS: can't tell (${why})`); process.exit(2); };

if (tryGit("rev-parse", "--is-inside-work-tree") !== "true") cantTell(`${checkout} is not a git checkout`);
const branch = tryGit("rev-parse", "--abbrev-ref", "HEAD");
let base = arg("base");
if (!base) base = ["origin/main", "main", "origin/master", "master"].find((r) => tryGit("rev-parse", "--verify", "--quiet", r));
if (!base) cantTell("no base branch found; pass --base");
if (branch === base || `origin/${branch}` === base) cantTell(`the checkout is on ${branch} itself, not a ticket branch; pass --base to check a range`);
const from = tryGit("merge-base", "HEAD", base);
if (!from) cantTell(`HEAD and ${base} share no history`);

const SEP = "\x1f", END = "\x1e";
const log = git("log", "--no-merges", `--format=%h${SEP}%B${END}`, `${from}..HEAD`);
const commits = log.split(END).map((s) => s.trim()).filter(Boolean).map((s) => {
  const [hash, message = ""] = s.split(SEP);
  return { hash, message: message.trim() };
});
const re = new RegExp(`(^|[^A-Za-z0-9-])${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![0-9])`);
let missing = 0;
for (const c of commits) {
  const ok = re.test(c.message);
  if (!ok) missing++;
  const first = c.message.split("\n")[0];
  console.log(`${ok ? "ok     " : "MISSING"} ${c.hash} ${first}${ok && !first.startsWith(key) ? `  (key not at the start)` : ""}`);
}
if (!commits.length) { console.log(`COMMIT KEYS: no commits on ${branch} since ${base} yet`); process.exit(0); }
if (!missing) { console.log(`COMMIT KEYS: all ${commits.length} commit(s) on ${branch} since ${base} carry ${key}`); process.exit(0); }
console.log(`COMMIT KEYS: ${missing} of ${commits.length} commit(s) on ${branch} since ${base} don't carry ${key}; a summary that searches history for ${key} won't find them`);
process.exit(1);
