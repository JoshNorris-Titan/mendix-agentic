#!/usr/bin/env node
// Brings the Java and JavaScript action files Studio Pro generates up to date, in one commit of their own (SPB-310). The first
// start of the app in a newly opened Studio Pro writes them again where the committed ones are out of date (SPB-299); left
// alone, they turn up among somebody's own changes. Offered to Josh, never run without his yes, and never in a hands-off
// run, whose commit puts them back instead (autonomous/scripts/set-aside.mjs). See ../SKILL.md, part 5. Commands:
//
//   look     before the app is started: the checkout must have no changes. Notes what every action file is.
//   commit   after the start: commits the files it wrote anew, and nothing else. Not pushed.
//
// Which files those are comes from the two looks (start-record.mjs), never from a file's text. Left as they are and named:
//   - a file from which the start dropped program text that somebody had put outside the USER CODE and EXTRA CODE marks (a
//     Marketplace module's default value, say): committing it would lose that. Comments dropped there don't count
//   - one whose hand-written code changed meanwhile, one the start removed, and one the last commit doesn't have
// A change to the model since `look` stops it: whoever made it may have changed an action, and its file then belongs to that.
//
// Exit: 0 done, or nothing to do; 1 some files were left out; 2 refused or failed.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { findWorkspace, readProject } from "../../studio-pro-authoring/scripts/lib/workspace.mjs";
import { ACTION, after, before, changedFiles, committed, git, hash, readRecord } from "../../autonomous/scripts/start-record.mjs";
import { named } from "../../autonomous/scripts/set-aside.mjs";

class Stop extends Error {}
const say = (s) => console.log(s);

function workspace() {
  const root = findWorkspace(); if (!root) throw new Stop("No .claude/mendix-project.json found from here up.");
  const p = readProject(root); if (!p.checkoutDir || !p.mprPath) throw new Stop(p.problems?.[0] ?? "no app is named in .claude/mendix-project.json");
  const dir = p.checkoutDir, top = (() => { try { return git(dir, ["rev-parse", "--show-toplevel"]).trim(); } catch { return null; } })(), real = (x) => fs.realpathSync.native(x).toLowerCase();
  if (!top || real(top) !== real(dir)) throw new Stop("the checkout isn't its own git repository");
  const state = path.join(root, ".claude", "state");
  return { dir, version: p.studioProVersion, mpr: path.relative(dir, p.mprPath).replaceAll("\\", "/"), note: path.join(state, "generated-files.json"), record: path.join(state, "generated-files-start.json") };
}
const head = (ws) => git(ws.dir, ["rev-parse", "HEAD"]).trim();
// every changed file, new ones too, by its path in the checkout
const dirty = (ws) => git(ws.dir, ["status", "--porcelain", "-z", "--no-renames", "--untracked-files=all"]).split("\0").filter(Boolean).map((l) => l.slice(3));
const forget = (ws) => { for (const f of [ws.note, ws.record, ws.record.replace(/\.json$/, "")]) fs.rmSync(f, { recursive: true, force: true }); };

function look(ws) {
  const changed = dirty(ws);
  if (changed.length) throw new Stop(`the checkout has ${changed.length} uncommitted change(s) (${changed.slice(0, 3).join(", ")}${changed.length > 3 ? ", ..." : ""}); commit them first, so that what the start writes is told from them`);
  forget(ws); before(ws.dir, ws.record);
  fs.writeFileSync(ws.note, JSON.stringify({ head: head(ws) }));
  say(`LOOKED   ${Object.keys(readRecord(ws.record).rec.open.files).length} action file(s) noted. Now start the app in a Studio Pro that hasn't started it since it was opened (only its first start writes them), change nothing meanwhile, and run commit once the app answers.`);
  return 0;
}

// what is gone from a file outside the marks and would be missed: not a comment, not an export that is written on the function now,
// and not a Java import of a class nothing in the file names (the start tidies those away)
function missed(ws, f, lost) {
  const text = fs.readFileSync(path.join(ws.dir, f), "latin1"), COMMENT = /^(\/\/|\*|\/\*((?!\*\/).)*(\*\/)?$)/;
  const exported = (l) => { const n = l.match(/^export \{ ?(\w+) ?\};?$/)?.[1]; return n && new RegExp(`^export (async )?function ${n}\\b`, "m").test(text); };
  const unused = (l) => { const n = l.match(/^import (?:\w+\.)+(\w+);$/)?.[1]; return n && !new RegExp(`\\b${n}\\b`).test(text); };
  return lost.filter((l) => !COMMENT.test(l) && !exported(l) && !unused(l));
}

function commit(ws) {
  let note; try { note = JSON.parse(fs.readFileSync(ws.note, "utf8")); } catch { throw new Stop("run look first, before the app is started"); }
  if (head(ws) !== note.head) throw new Stop("there is a new commit, or another branch, since look: which files the start wrote can't be told any more. Run look again on a checkout without changes");
  const all = dirty(ws), model = all.filter((f) => f.toLowerCase() === ws.mpr.toLowerCase() || /(^|\/)mprcontents\//i.test(f));
  if (model.length) throw new Stop(`the model was changed since look (${model.length} file(s)), so an action's file can belong to that change: commit it all the usual way`);
  after(ws.dir, ws.record);
  const { rec, why } = readRecord(ws.record); if (!rec) throw new Stop(`${why}: run look again`);
  const blobs = committed(ws.dir), files = [], left = [];
  for (const f of new Set([...changedFiles(ws.dir), ...all.filter((x) => ACTION.test(x))])) {
    const r = rec.files[f], now = hash(ws.dir, f);
    if (!blobs.has(f)) left.push([f, "the last commit doesn't have it"]);
    else if (now === "gone") left.push([f, "it is gone"]);
    else if (!r) continue;   // git called it different before the start already (line ends), and the start left it alone
    else if (!r.from || r.from !== blobs.get(f) || r.left !== now) left.push([f, "its hand-written code was changed since look, or git called it different before the start already"]);
    else { const gone = missed(ws, f, r.lost); if (gone.length) left.push([f, `the start dropped this from outside the marks: ${gone.map((x) => Buffer.from(x, "latin1").toString("utf8")).join(" | ")}`]); else files.push(f); }
  }
  const others = all.filter((f) => !ACTION.test(f));
  if (files.length) {
    git(ws.dir, ["commit", "-q", "--only", "-m", `Generated action files, as Studio Pro ${ws.version ?? ""} writes them`.replace("  ", " "), "--pathspec-from-file=-", "--pathspec-file-nul"], { input: files.join("\0") });
    say(`COMMITTED ${files.length} generated file(s) as ${head(ws).slice(0, 8)}, on this machine, not pushed. Nothing else is in it.\n${named(files)}`);
  } else if (!left.length) say("NOTHING  no action file was written anew: they are up to date, or this Studio Pro had started the app before. To be sure, close it, open it again, and run look before the start");
  if (left.length) say(`LEFT     ${left.length} file(s), changed and not committed; what a start dropped goes between the USER CODE or EXTRA CODE marks, where Studio Pro keeps it\n${left.map(([f, w]) => `  ${f}: ${w}`).join("\n")}`);
  if (others.length) say(`KNOW     ${others.length} other changed file(s) aren't in the commit: ${others.slice(0, 5).join(", ")}${others.length > 5 ? ", ..." : ""}`);
  forget(ws);
  return left.length ? 1 : 0;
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
