#!/usr/bin/env node
// Brings the Java and JavaScript action files Studio Pro generates up to date, in one commit of their own (SPB-310). The first
// start of the app in a newly opened Studio Pro writes them again where the committed ones are out of date (SPB-299); left
// alone, they turn up among somebody's own changes. Offered to Josh, never run without his yes, and never in a hands-off
// run, whose commit puts them back instead (autonomous/scripts/set-aside.mjs). See ../SKILL.md, part 5. Commands:
//
//   look     before the app is started: the checkout must have no changes. Notes what every action file is.
//   commit   after the start: commits the files it wrote anew, and nothing else. Not pushed.
//
// A file goes in only when it changed between the two looks (start-record.mjs) and all that changed in it is what Studio Pro is
// known to change (generated-text.mjs): the looks can't tell a start from somebody editing at the same time. Left and named:
//   - a file from which the start dropped code that somebody had put outside the USER CODE and EXTRA CODE marks (a Marketplace
//     module's default value, say), or a comment: committing it would lose that
//   - one with any other change in it, one with something staged, one that is gone, and one the last commit doesn't have
// One comment is no reason to leave a file out: the documentation right above a JavaScript action's function. Studio Pro replaces
// it by the model's, and its own old text there and a line somebody wrote look the same. So the file is committed, and each
// line of it that is gone is named, except the @param and @returns ones, which are always Studio Pro's.
// A file git calls the same as the committed one (only its line ends were written anew, with core.autocrlf) isn't a change.
// Both commands refuse without a branch, in the middle of a merge, rebase, cherry-pick, revert or bisect, and for an app in a folder
// inside its checkout; commit refuses on another branch.
// A change to the model since `look` stops it: whoever made it may have changed an action, and its file then belongs to that.
//
// Exit: 0 done, or nothing to do; 1 some files were left out, or a git hook put more in the commit; 2 refused or failed.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { findWorkspace, readProject } from "../../studio-pro-authoring/scripts/lib/workspace.mjs";
import { ACTION, after, before, blobTexts, changedFiles, committed, git, hash, readRecord } from "../../autonomous/scripts/start-record.mjs";
import { onlyRewritten } from "../../autonomous/scripts/generated-text.mjs";
import { named } from "../../autonomous/scripts/set-aside.mjs";

class Stop extends Error {}
const say = (s) => console.log(s);

function workspace() {
  const root = findWorkspace(); if (!root) throw new Stop("No .claude/mendix-project.json found from here up.");
  const p = readProject(root); if (!p.checkoutDir || !p.mprPath) throw new Stop(p.problems?.[0] ?? "no app is named in .claude/mendix-project.json");
  const dir = p.checkoutDir, top = (() => { try { return git(dir, ["rev-parse", "--show-toplevel"]).trim(); } catch { return null; } })(), real = (x) => fs.realpathSync.native(x).toLowerCase();
  if (!top || real(top) !== real(dir)) throw new Stop("the checkout isn't its own git repository");
  const state = path.join(root, ".claude", "state"), mpr = path.relative(dir, p.mprPath).replaceAll("\\", "/");
  if (mpr.includes("/")) throw new Stop(`the app is in a folder inside its checkout (${path.posix.dirname(mpr)}), and this only handles an app at the top of it. Commit the generated files the usual way`);
  return { dir, version: p.studioProVersion, mpr, note: path.join(state, "generated-files.json"), record: path.join(state, "generated-files-start.json") };
}
const head = (ws) => git(ws.dir, ["rev-parse", "HEAD"]).trim();
// every changed file, new ones too, by its path in the checkout
const dirty = (ws) => git(ws.dir, ["status", "--porcelain", "-z", "--no-renames", "--untracked-files=all"]).split("\0").filter(Boolean).map((l) => l.slice(3));
// the branch, or a refusal: a commit without one, or in the middle of something, would end up in that or be lost
function onBranch(ws) {
  const DOING = { MERGE_HEAD: "merge", "rebase-merge": "rebase", "rebase-apply": "rebase", CHERRY_PICK_HEAD: "cherry-pick", REVERT_HEAD: "revert", sequencer: "series of cherry-picks or reverts", BISECT_LOG: "bisect" }, names = Object.keys(DOING);
  const at = git(ws.dir, ["rev-parse", ...names.flatMap((n) => ["--git-path", n])]).trim().split(/\r?\n/), i = at.findIndex((p) => fs.existsSync(path.resolve(ws.dir, p)));
  if (i >= 0) throw new Stop(`a ${DOING[names[i]]} is under way in the checkout. Finish it or cancel it first, then run look`);
  try { return git(ws.dir, ["symbolic-ref", "-q", "--short", "HEAD"]).trim(); } catch { throw new Stop("the checkout isn't on a branch, so a commit here could get lost. Switch to the branch first, then run look"); }
}
const forget = (ws) => { for (const f of [ws.note, ws.record, ws.record.replace(/\.json$/, "")]) fs.rmSync(f, { recursive: true, force: true }); };

function look(ws) {
  const branch = onBranch(ws), changed = dirty(ws);
  if (changed.length) throw new Stop(`the checkout has ${changed.length} uncommitted change(s) (${changed.slice(0, 3).join(", ")}${changed.length > 3 ? ", ..." : ""}); commit them first, so that what the start writes is told from them`);
  forget(ws); before(ws.dir, ws.record);
  fs.writeFileSync(ws.note, JSON.stringify({ head: head(ws), branch }));
  say(`LOOKED   ${Object.keys(readRecord(ws.record).rec.open.files).length} action file(s) noted. Now start the app in a Studio Pro that hasn't started it since it was opened (only its first start writes them), change nothing meanwhile, and run commit once the app answers.`);
  return 0;
}

// What is gone from a file outside the marks, less what a start is known to take away without loss: `export { Name };` where the function
// itself is exported now, and an import nothing uses
const CUSTOM = "import com.mendix.webui.CustomJavaAction;", COMMENT = /^(\/\/|\*|\/\*)/;
function gone(ws, f, lost) {
  const text = fs.readFileSync(path.join(ws.dir, f), "latin1"), exported = (l) => { const n = l.match(/^export \{ ?(\w+) ?\};?$/)?.[1]; return n && new RegExp(`^export (async )?function ${n}\\b`, "m").test(text); };
  return lost.filter((l) => !(l === CUSTOM && !/\bCustomJavaAction\b/.test(text)) && !exported(l)).map((l) => Buffer.from(l, "latin1").toString("utf8"));
}

function commit(ws) {
  let note; try { note = JSON.parse(fs.readFileSync(ws.note, "utf8")); } catch { throw new Stop("run look first, before the app is started"); }
  const branch = onBranch(ws);
  if (branch !== note.branch) throw new Stop(`look was run on ${note.branch}, and the checkout is on ${branch} now. Switch back to ${note.branch}, or run look again here on a checkout without changes`);
  if (head(ws) !== note.head) throw new Stop("there is a new commit since look: which files the start wrote can't be told any more. Run look again on a checkout without changes");
  const all = dirty(ws), model = all.filter((f) => f.toLowerCase() === ws.mpr.toLowerCase() || /(^|\/)mprcontents\//i.test(f));
  if (model.length) throw new Stop(`the model was changed since look (${model.length} file(s)), so an action's file can belong to that change: commit it all the usual way`);
  after(ws.dir, ws.record);
  const { rec, why } = readRecord(ws.record); if (!rec) throw new Stop(`${why}: run look again`);
  const blobs = committed(ws.dir), files = [], left = [], names = [...new Set([...changedFiles(ws.dir), ...all.filter((x) => ACTION.test(x))])];
  const staged = new Set(git(ws.dir, ["diff", "--cached", "--no-renames", "--name-only", "-z"]).split("\0")), was = blobTexts(ws.dir, names.filter((f) => blobs.has(f)).map((f) => blobs.get(f)));
  const there = names.filter((f) => blobs.has(f) && fs.existsSync(path.join(ws.dir, f)) && !/\n/.test(f));
  const ids = there.length ? git(ws.dir, ["hash-object", "--stdin-paths"], { input: `${there.join("\n")}\n` }).trim().split("\n") : [], id = new Map(there.map((f, i) => [f, ids[i]])), docs = [], same = [];
  for (const f of names) {
    const r = rec.files[f], now = hash(ws.dir, f);
    if (!blobs.has(f)) left.push([f, "the last commit doesn't have it"]);
    else if (now === "gone") left.push([f, "it is gone"]);
    else if (staged.has(f)) left.push([f, "something in it is staged (git add), and this commit would lose that: commit it or take it out of the staging first"]);
    else if (id.get(f) === blobs.get(f)) same.push(f);   // as git stores it, it is the committed one
    else if (!r) continue;   // git called it different before the start already (line ends), and the start left it alone
    else if (!r.from || r.from !== blobs.get(f) || r.left !== now) left.push([f, "its hand-written code was changed since look, or git called it different before the start already"]);
    else {
      const lost = gone(ws, f, r.lost), code = lost.filter((l) => !COMMENT.test(l)), only = onlyRewritten(f, was.get(blobs.get(f)), fs.readFileSync(path.join(ws.dir, f), "utf8"));
      if (code.length) left.push([f, `the start dropped this from outside the marks: ${code.join(" | ")}. Between the USER CODE or EXTRA CODE marks Studio Pro keeps it`]);
      else if (only) { files.push(f); docs.push(...lost.filter((l) => /^\/?\*/.test(l) && !/^(\/\*)?\*+ ?@(param|returns)\b/.test(l)).map((l) => `  ${f}: ${l}`)); }
      else left.push([f, `more changed in it than a start is known to change, so it can be somebody's edit${lost.length ? `; it no longer has: ${lost.slice(0, 3).join(" | ")}${lost.length > 3 ? " | ..." : ""}` : ""}. Look at it with git diff`]);
    }
  }
  // git status goes on calling those changed until it has looked at them again; an add of the same content does only that
  if (same.length) git(ws.dir, ["add", "--pathspec-from-file=-", "--pathspec-file-nul"], { input: same.join("\0") });
  const others = all.filter((f) => !ACTION.test(f)); let more = [];
  if (files.length) {
    git(ws.dir, ["commit", "-q", "--only", "-m", `Generated action files, as Studio Pro ${ws.version ?? ""} writes them`.replace("  ", " "), "--pathspec-from-file=-", "--pathspec-file-nul"], { input: files.join("\0") });
    // a git hook can add to a commit, or change a file in it
    const has = committed(ws.dir), inIt = git(ws.dir, ["diff-tree", "--root", "-r", "--no-commit-id", "--no-renames", "--name-only", "-z", "HEAD"]).split("\0").filter(Boolean);
    more = inIt.filter((f) => !files.includes(f) || has.get(f) !== id.get(f)); const missing = files.filter((f) => !inIt.includes(f));
    say(`COMMITTED ${files.length - missing.length} generated file(s) as ${head(ws).slice(0, 8)}, on this machine, not pushed.${more.length || missing.length ? "" : " Nothing else is in it."}\n${named(files.filter((f) => !missing.includes(f)))}`);
    if (more.length) say(`ALSO     a git hook of this checkout put ${more.length} file(s) in that commit, or changed them there: ${more.slice(0, 5).join(", ")}${more.length > 5 ? ", ..." : ""}. Look at it with git show`);
    if (missing.length) say(`MISSING  a git hook kept ${missing.length} file(s) out of that commit: ${missing.slice(0, 5).join(", ")}${missing.length > 5 ? ", ..." : ""}`);
    if (docs.length) say(`GONE     ${docs.length} comment line(s) above an action's function, replaced by the model's documentation. Studio Pro's own old text and a line somebody wrote look the same here; one worth keeping goes into the action's documentation in Studio Pro (git show HEAD~1:<file> has the old text)\n${docs.join("\n")}`);
  } else if (!left.length) say("NOTHING  no action file was written anew: they are up to date, or this Studio Pro had started the app before. To be sure, close it, open it again, and run look before the start");
  if (left.length) say(`LEFT     ${left.length} file(s), changed and not committed\n${left.map(([f, w]) => `  ${f}: ${w}`).join("\n")}`);
  if (others.length) say(`KNOW     ${others.length} other changed file(s) aren't in the commit: ${others.slice(0, 5).join(", ")}${others.length > 5 ? ", ..." : ""}`);
  forget(ws);
  return left.length || more.length ? 1 : 0;
}

const COMMANDS = { look, commit };
if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  const f = Object.hasOwn(COMMANDS, process.argv[2] ?? "") ? COMMANDS[process.argv[2]] : null;
  if (!f) { say("usage: generated-files.mjs look | commit"); process.exit(2); }
  try {
    if (process.env.MENDIX_AUTONOMOUS_RUN) throw new Stop("not in a hands-off run: Josh says yes to this, and a run's own commit leaves these files out");
    process.exitCode = f(workspace());
  } catch (e) { say(`STOPPED  ${e instanceof Stop ? e.message : String(e.stderr || e.stack).trim()}`); process.exitCode = 2; }
}
