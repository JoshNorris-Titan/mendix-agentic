#!/usr/bin/env node
// Moves this project to the newest mendix-agentic release and shows what that brings.
//
//   node upgrade.mjs            upgrade, record the new version, print what changed
//   node upgrade.mjs --check    say what an upgrade would do, change nothing
//   --project <dir>             the project (default CLAUDE_PROJECT_DIR, else the current folder)
//
// Steps: refresh the mendix-agentic marketplace (its `release` branch), update the project-scope
// install of mendix-agentic (and mendix-starter, if this project has it), check the install is now
// the newest release, and write that version to .claude/mendix-project.json ("suite"). Committing
// that file is left to Josh. With the starter installed Claude Code records the suite's version with a commit on it
// (3.5.0-c8a6225ef04e); it is read as the plain 3.5.0 everywhere here (SPB-274). A starter left behind by an earlier upgrade is
// moved also when the suite is already on the newest release. A plugin is behind when its version is lower than the newest release,
// a pre-release of exactly that one, or can't be read; one that is ahead is left alone, never moved back. An update is success only when it
// lands on a plain X.Y.Z at or above the newest release. When the starter's releases can't be read it is left alone and the run ends in REFUSED.
// Before all of that, and whatever the install's source, the project's .claude/settings.json is moved onto the
// suite's git ask rules (lib/git-ask.mjs): the suite's twelve are taken out of permissions.deny
// (where 2.1.0 put them; no other deny entry is touched) and any missing are added to permissions.ask (--check:
// listed), keeping every entry already there. That step touches only the project's own settings file, so it also
// runs for a test copy that loads the suite from a folder, whose install is then refused as before. It
// runs only in a workspace: a valid .claude/mendix-project.json, or none yet in a project that declares
// the marketplace. The rules come from the copy of this
// script that runs, so the release that brought them adds them on the next run after it is loaded. Only a project that loads the suite from GitHub can be upgraded; a
// test copy that runs the repository's files is refused, since it already follows the repository.
// The project file is checked before anything runs: one that isn't a JSON object is refused.
//
// `claude` is found on PATH by this script, skipping relative PATH entries and any inside the
// project, and run by its full path, with those PATH entries removed and
// NoDefaultCurrentDirectoryInExePath=1, so cmd.exe doesn't look in the project folder for the
// programs a claude.cmd shim runs (`node`). "Inside the project" is checked on real paths too, so a
// junction or 8.3 short name into it counts. It must run in the project folder (that is what
// --scope project means). Every claude step runs without the inherited GIT_* variables that would
// point git at another repository. A step's outcome is its exit code; output still in the pipes is
// read for one more second, and anything the step left running is left alone. A step still running
// at the timeout is killed with its whole process tree (taskkill /T on Windows). "suite" is changed
// by replacing only its value's characters, and the file is written whole and renamed into place; an
// edit that can't be made exactly is refused. Only an X.Y.Z version is ever recorded.
// Known limits: a program a shim names by a relative path, or that finds its own helpers through
// the current folder, can still pick up a file in the project; on a timeout, a process the step
// started outside its own tree keeps running.
// (the fixes studio-agentic's review rounds made to its copy, its SAG-055 and SAG-174.)
//
// Exit codes: 0 done (or nothing to do), 2 refused (a REFUSED: line on stderr says what did and
// didn't change).
// MENDIX_AGENTIC_CLAUDE overrides the command used to run `claude` (tests use a stand-in);
// MENDIX_AGENTIC_CLAUDE_TIMEOUT_MS overrides the five-minute limit on each claude step.
import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import {
  SUITE, TAG_PREFIX, PROJECT_FILE, pluginsDir, declaredSource, describeSource, newestRelease, releasedChangelog,
  sectionsBetween, compareVersions, parseVersion, isStrictVersion, plainVersion, readJson, stripBom, cleanGitEnv,
} from "../../../hooks/suite-release.mjs";
import { decodeText } from "../../../lib/settings.mjs";
import { moveGitRulesToAsk, ASK_RULES } from "../../../lib/git-ask.mjs";

const STARTER = "mendix-starter";
const argv = process.argv.slice(2);
const check = argv.includes("--check");
const pi = argv.indexOf("--project");
if (pi >= 0 && !argv[pi + 1]) {
  console.error("REFUSED: --project needs the project's folder.");
  process.exit(2);
}
const project = path.resolve(pi >= 0 ? argv[pi + 1] : process.env.CLAUDE_PROJECT_DIR || process.cwd());

function refuse(msg) {
  console.error(`REFUSED: ${msg}`);
  process.exit(2);
}

// The project file, read and checked before anything runs, so a broken one can't stop the upgrade
// half done. Missing is fine: the upgrade writes it.
const projectFile = path.join(project, PROJECT_FILE);
const fileProblem = (text) => {
  let doc;
  try { doc = JSON.parse(stripBom(text)); } catch (e) { return `isn't valid JSON (${e.message})`; }
  return doc && typeof doc === "object" && !Array.isArray(doc) ? null : "isn't a JSON object";
};
let projectDoc = null;
if (fs.existsSync(projectFile)) {
  let text;
  try { text = decodeText(fs.readFileSync(projectFile)); } catch (e) { refuse(`.claude/mendix-project.json can't be read (${e.code || e.message}). Nothing changed.`); }
  const problem = fileProblem(text);
  if (problem) refuse(`.claude/mendix-project.json ${problem}. Fix it first. Nothing changed.`);
  projectDoc = JSON.parse(stripBom(text));
}
const recorded = projectDoc && typeof projectDoc.suite === "string" ? projectDoc.suite : null;

// The git ask rules, first: they only touch the project's own .claude/settings.json, so a test copy
// (whose install is refused below) gets them too. A settings file that can't take them is refused before anything
// changes.
let changedNote = "Nothing changed.";
// After a claude step has run, the install may have moved, so later refusals say only that the rules were changed.
let rulesNote = "";
// A workspace without a project file yet (the upgrade writes it) still gets them when it declares the marketplace.
if (projectDoc || (!fs.existsSync(projectFile) && declaredSource(project))) {
  const git = moveGitRulesToAsk(project, { dryRun: check });
  if (git.error && !check) refuse(`the git ask rules couldn't be written: ${git.error}. Fix the file and run the upgrade again. Nothing changed.`);
  if (git.error) console.log(`Git ask rules: can't be checked: ${git.error}.`);
  else if (!git.added.length && !git.removed.length) console.log(`Git ask rules: .claude/settings.json already asks for all ${ASK_RULES.length}, and denies none of them.`);
  else {
    if (git.removed.length) console.log(`Git ask rules: ${check ? "would take" : "took"} ${git.removed.length} of the suite's git rules out of .claude/settings.json's permissions.deny, so they can be approved at the prompt (no other deny entry ${check ? "would be" : "was"} touched): ${git.removed.join(", ")}.`);
    if (git.added.length) console.log(`Git ask rules: ${check ? "would add" : "added"} ${git.added.length} to .claude/settings.json (permissions.ask${check ? "" : "; commit that file"}): ${git.added.join(", ")}.`);
    if (!check) {
      changedNote = "Only the git ask rules above were changed in .claude/settings.json; the install was not changed.";
      rulesNote = " The git ask rules above were changed in .claude/settings.json.";
    }
  }
}

const source = declaredSource(project);
if (!source) refuse(`${project} doesn't declare the ${SUITE} marketplace in .claude/settings.json or .claude/settings.local.json. ${changedNote}`);
if (source.source !== "github") {
  refuse(`${project} loads the suite from ${describeSource(source)}, not a GitHub release. A test copy follows the repository's files, so there is nothing to upgrade. ${changedNote}`);
}


function installed(plugin) {
  const all = (readJson(path.join(pluginsDir(), "installed_plugins.json")) || {}).plugins || {};
  const mine = (all[`${plugin}@${SUITE}`] || []).filter(
    (e) => e.scope === "project" && e.projectPath && path.resolve(e.projectPath).toLowerCase() === project.toLowerCase(),
  );
  return mine[0] ? { ...mine[0], version: plainVersion(mine[0].version) } : null;
}

const suiteNow = installed(SUITE);
if (!suiteNow) refuse(`${SUITE} isn't installed for ${project}. Run: claude plugin install ${SUITE}@${SUITE} --scope project. ${changedNote}`);
const starterNow = installed(STARTER), hasStarter = !!starterNow;
const from = suiteNow.version;
if (!parseVersion(from)) refuse(`the installed ${SUITE} has no readable version (${JSON.stringify(from)}) in installed_plugins.json. ${changedNote}`);

let newest;
try { newest = newestRelease(); } catch (e) { refuse(`the newest release couldn't be read from GitHub: ${e.message}. ${changedNote}`); }
const late = (version, release) => {
  const c = compareVersions(release, version);
  return Number.isNaN(c) || c > 0 || (c === 0 && !isStrictVersion(version));
};
const arrived = (version, release) => isStrictVersion(version) && !late(version, release);
// The starter has releases of its own; null and why when they can't be read.
let starterNewest = null, starterUnread = "";
if (hasStarter) { try { starterNewest = newestRelease({ plugin: STARTER }).version; } catch (e) { starterUnread = e.message.split("\n")[0]; } }
const starterAt = () => { const e = installed(STARTER); return e ? e.version || "an unknown version" : "nothing"; };
const uncheckedStarter = () => `${STARTER}'s newest release couldn't be read (${starterUnread}), so whether it is behind isn't known: it is left at ${starterAt()}. Run the upgrade again.`;

function whatsNew(to) {
  if (!(compareVersions(to, from) > 0)) return "";
  const log = releasedChangelog(`${TAG_PREFIX}${to}`);
  if (!log) return "(the release's changelog couldn't be read)";
  return sectionsBetween(log, from, to).map((s) => `## ${s.heading}\n${s.body}`).join("\n\n");
}

// Key order doesn't matter when checking the edited file says what it should.
const canonical = (v) => Array.isArray(v) ? v.map(canonical)
  : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonical(v[k])])) : v;
const sameJson = (a, b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

// Writes the top-level "suite": "<version>" into the project file by replacing only that value's
// characters (or inserting the member before the first one), so the file's indent, line endings,
// byte-order mark, numbers and everything else stay as written. Throws when the version isn't one,
// the file is no longer a JSON object, or the edit can't be made exactly; nothing is written then.
// The file is written whole beside itself, then renamed over, so it is never left half written.
function writeWhole(file, text) {
  const part = `${file}.${process.pid}.part`;
  try {
    fs.writeFileSync(part, text);
    fs.renameSync(part, file);
  } catch (e) {
    try { fs.rmSync(part, { force: true }); } catch {}
    throw e;
  }
}
function recordIn(file, version) {
  if (!isStrictVersion(version)) throw new Error(`${JSON.stringify(version)} isn't an X.Y.Z version`);
  if (!fs.existsSync(file)) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    writeWhole(file, JSON.stringify({ suite: version }, null, 2) + "\n");
    return;
  }
  // UTF-8 or UTF-16 with a byte-order mark is read; it is written back as UTF-8, keeping a mark if it had one.
  const buf = fs.readFileSync(file);
  const bom = (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) || (buf[0] === 0xff && buf[1] === 0xfe) || (buf[0] === 0xfe && buf[1] === 0xff) ? "\uFEFF" : "";
  const text = stripBom(decodeText(buf));
  const problem = fileProblem(text);
  if (problem) throw new Error(`.claude/mendix-project.json ${problem}`);
  const want = { ...JSON.parse(text), suite: version };
  const value = JSON.stringify(version);
  const { open, close, members } = topLevelMembers(text);
  // the last top-level "suite" is the one JSON.parse keeps
  const suite = members.filter((m) => m.key === "suite").pop();
  let next;
  if (suite) next = text.slice(0, suite.valueStart) + value + text.slice(suite.valueEnd);
  else if (members.length) {
    // before the first member, with the same whitespace that already leads into it
    const lead = text.slice(open + 1, members[0].keyStart);
    next = text.slice(0, open + 1) + lead + `"suite": ${value},` + lead + text.slice(members[0].keyStart);
  } else next = text.slice(0, open + 1) + `"suite": ${value}` + text.slice(close);
  let ok = false;
  try { ok = sameJson(JSON.parse(next), want); } catch {}
  if (!ok) throw new Error(`.claude/mendix-project.json couldn't be edited in place; set "suite": ${value} in it by hand`);
  writeWhole(file, bom + next);
}

// The top-level members of a JSON object text that has already parsed: where each key and value
// start and end, so "suite" is changed by replacing only its value's characters and nothing else in
// the file moves (no rewrite, so big numbers, 1.50, spacing and key order all stay exactly as
// written).
function topLevelMembers(text) {
  let i = 0;
  const ws = () => { while (/\s/.test(text[i] || "")) i++; };
  const str = () => { i++; while (text[i] !== '"') { if (i >= text.length) throw new Error("unterminated string"); i += text[i] === "\\" ? 2 : 1; } i++; };
  const val = () => {
    if (text[i] === '"') return str();
    if (text[i] === "{" || text[i] === "[") {
      let depth = 0;
      do {
        if (text[i] === '"') { str(); continue; }
        if (text[i] === "{" || text[i] === "[") depth++;
        else if (text[i] === "}" || text[i] === "]") depth--;
        i++;
        if (i > text.length) throw new Error("unbalanced");
      } while (depth > 0);
      return;
    }
    while (i < text.length && !/[\s,\]}]/.test(text[i])) i++;
  };
  ws();
  if (text[i] !== "{") throw new Error("not an object");
  const open = i++;
  const members = [];
  for (;;) {
    ws();
    if (text[i] === "}") return { open, close: i, members };
    const keyStart = i; str();
    const key = JSON.parse(text.slice(keyStart, i));
    ws(); if (text[i] !== ":") throw new Error("expected a colon"); i++; ws();
    const valueStart = i; val();
    members.push({ key, keyStart, valueStart, valueEnd: i });
    ws();
    if (text[i] === ",") { i++; continue; }
    if (text[i] === "}") return { open, close: i, members };
    throw new Error("expected , or }");
  }
}

// Once claude has moved the install, a failure to record is reported as such, never as a stack trace.
function record(version) {
  try { recordIn(projectFile, version); } catch (e) {
    console.error(`REFUSED: ${SUITE} is installed at ${installed(SUITE)?.version ?? "nothing"}, but "suite": ${JSON.stringify(version)} couldn't be written to .claude/mendix-project.json: ${e.message}. Fix the file and run the upgrade again (it only records when already on the newest release).`);
    process.exit(2);
  }
}

const behind = late(from, newest.version), starterBehind = !!starterNewest && late(starterNow.version, starterNewest);
const newestNote = compareVersions(from, newest.version) > 0 ? `newer than the newest release, ${newest.version}` : "already on the newest release";
const starterAhead = !!starterNewest && compareVersions(starterNow.version, starterNewest) > 0 ? `${STARTER} is on ${starterNow.version}, newer than its newest release, ${starterNewest}; it is left as it is.` : "";
let recordNote = "";
const brings = behind ? whatsNew(newest.version) : "";
if (check) {
  console.log(`Project: ${project}`);
  console.log(`Installed: ${SUITE} ${from}${hasStarter ? `, with ${STARTER} ${starterAt()}` : ""}. Recorded: ${recorded || "(none)"}. Newest release: ${newest.version}.`);
  if (starterBehind) console.log(`An upgrade would move ${STARTER} to ${starterNewest}.`);
  if (starterAhead) console.log(starterAhead);
  console.log(behind ? `An upgrade would move ${starterBehind ? SUITE : "it"} to ${newest.version}.${brings && `\n\n${brings}`}` : starterBehind || starterUnread || from !== newest.version ? `${SUITE} is ${newestNote}.` : "Already on the newest release.");
  if (starterUnread) refuse(uncheckedStarter());
  process.exit(0);
}

if (!behind) {
  const plain = isStrictVersion(from);   // a pre-release is never recorded
  if (plain && recorded !== from) { record(from); recordNote = ` "suite": "${from}" was recorded in .claude/mendix-project.json.`; }
  console.log(`${SUITE} is ${newestNote}${from === newest.version ? `, ${from}` : ` (it is on ${from})`}.${!plain ? " A pre-release isn't recorded." : recordNote ? ` Recorded it in .claude/mendix-project.json (was ${recorded || "not recorded"}); commit that file.` : ""}`);
  if (starterAhead) console.log(starterAhead);
  if (starterUnread) refuse(`${uncheckedStarter()}${rulesNote}${recordNote}`);
  if (!starterBehind) process.exit(0);
  changedNote = `${STARTER} is still on ${starterAt()}.${rulesNote}${recordNote}`;
}

// PATH without relative entries (they would resolve against the project folder) and without
// entries inside the project; used both to find claude and as the PATH claude runs with.
const pathKey = Object.keys(process.env).find((k) => k.toUpperCase() === "PATH") || "PATH";
// Compared both as written and as real paths (fs.realpathSync.native), so an 8.3 short name or a
// junction or symlink into the project counts as the project. A path that can't be resolved is
// compared as written.
const real = (p) => { try { return fs.realpathSync.native(p); } catch { return null; } };
const projectReal = real(project);
const norm = (p) => (process.platform === "win32" ? path.resolve(p).toLowerCase() : path.resolve(p));
const within = (root, dir) => {
  const rel = path.relative(norm(root), norm(dir));
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
};
function inProject(dir) {
  if (within(project, dir)) return true;
  const r = real(dir);
  return !!r && (within(project, r) || (!!projectReal && within(projectReal, r)));
}
function safePath() {
  return (process.env[pathKey] || "").split(path.delimiter)
    .map((raw) => raw.trim().replace(/^"(.*)"$/, "$1"))
    .filter((dir) => dir && path.isAbsolute(dir) && !inProject(path.resolve(dir)));
}

// The claude command: the override, else the first claude program on PATH outside the project, by full path.
function claudeCommand() {
  if (process.env.MENDIX_AGENTIC_CLAUDE) return process.env.MENDIX_AGENTIC_CLAUDE;
  const win = process.platform === "win32";
  const exts = win
    ? (process.env.PATHEXT || ".COM;.EXE;.BAT;.CMD").split(";").map((e) => e.toLowerCase()).filter((e) => [".com", ".exe", ".bat", ".cmd"].includes(e))
    : [""];
  for (const dir of safePath()) {
    for (const ext of exts) {
      const f = path.join(dir, `claude${ext}`);
      try { if (fs.statSync(f).isFile()) return `"${f}"`; } catch {}
    }
  }
  return null;
}

function killTree(pid) {
  try {
    if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
    else process.kill(-pid, "SIGKILL");
  } catch {}
}

const timeoutMs = Number(process.env.MENDIX_AGENTIC_CLAUDE_TIMEOUT_MS) > 0 ? Number(process.env.MENDIX_AGENTIC_CLAUDE_TIMEOUT_MS) : 300000;
// How long to keep reading output after the step has exited, for what is still in the pipes. A
// process the step started and left running (holding the pipes) doesn't hold the upgrade past this.
const PIPE_GRACE_MS = 1000;
// One claude step. The outcome is decided when the step's process exits, not when its pipes close.
// The tree is killed only on a timeout before that exit, so a pid that has already exited (and
// could be reused) is never targeted.
function claude(command, args) {
  return new Promise((resolve) => {
    let out = "";
    let timedOut = false;
    let exited = false;
    let done = false;
    const child = spawn(`${command} ${args.join(" ")}`, {
      cwd: project, shell: true, windowsHide: true, detached: process.platform !== "win32",
      env: {
        ...cleanGitEnv(), [pathKey]: safePath().join(path.delimiter), NoDefaultCurrentDirectoryInExePath: "1",
        // as git() has: the marketplace refresh runs git, which must never wait on a credential prompt
        GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never",
      },
    });
    const finish = (ok) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { child.unref(); } catch {}
      for (const s of [child.stdout, child.stderr]) { try { s.removeAllListeners("data"); s.destroy(); } catch {} }
      const note = timedOut ? `timed out after ${timeoutMs / 1000} s; stopped it and everything it started\n` : "";
      resolve({ ok, out: note + out.trim() });
    };
    child.stdout.on("data", (d) => { out += d; });
    child.stderr.on("data", (d) => { out += d; });
    const timer = setTimeout(() => {
      if (exited) return;
      timedOut = true;
      killTree(child.pid);
      // if even the kill doesn't produce an exit, give up waiting rather than hang
      setTimeout(() => finish(false), 10000).unref();
    }, timeoutMs);
    child.on("error", (e) => { out += e.message; if (!exited) { exited = true; finish(false); } });
    child.on("exit", (code) => {
      exited = true;
      clearTimeout(timer);
      const ok = code === 0 && !timedOut;
      // the pipes usually close at once; if something the step left behind keeps them open, stop reading
      const grace = setTimeout(() => finish(ok), PIPE_GRACE_MS);
      child.on("close", () => { clearTimeout(grace); finish(ok); });
    });
  });
}

const command = claudeCommand();
if (!command) refuse(`no claude program found on PATH (outside the project folder). ${changedNote}`);

const steps = [["plugin", "marketplace", "update", SUITE], ...(behind ? [["plugin", "update", `${SUITE}@${SUITE}`, "--scope", "project"]] : [])];
for (const args of steps) {
  const r = await claude(command, args);
  if (!r.ok) {
    const at = installed(SUITE);
    const moved = at && at.version !== from && isStrictVersion(at.version);
    if (moved) record(at.version);
    refuse(`\`claude ${args.join(" ")}\` failed:\n${r.out}\n${SUITE} is installed at ${at ? at.version : "nothing"}${moved ? ", recorded" : at && at.version !== from ? ", not recorded (not a version)" : ", unchanged"}${hasStarter ? `, and ${STARTER} at ${starterAt()}` : ""}.${rulesNote}${recordNote}`);
  }
}

// Only a real version is ever written to the project file.
const after = installed(SUITE);
if (behind && !arrived(after?.version, newest.version)) {
  const moved = after && after.version !== from && isStrictVersion(after.version);
  if (moved) record(after.version);
  refuse(`after the update, ${SUITE} is installed at ${after ? after.version : "nothing"}${moved ? " (recorded)" : ""}, not ${newest.version}. Is the release branch on GitHub at ${TAG_PREFIX}${newest.version}?${rulesNote}`);
}
const to = behind ? after.version : from;
if (behind) record(to);

const suiteDone = `${SUITE} ${behind ? `moved to ${to}` : `is on ${from}`}${isStrictVersion(to) ? " and is recorded" : ""}`;
let starterNote = "";
if (starterUnread) refuse(`${suiteDone}, but ${uncheckedStarter()}${rulesNote}`);
if (starterBehind) {
  const args = ["plugin", "update", `${STARTER}@${SUITE}`, "--scope", "project"];
  const r = await claude(command, args);
  if (!r.ok) {
    console.error(`REFUSED: ${suiteDone}, but \`claude ${args.join(" ")}\` failed:\n${r.out}\nRun that command again.${rulesNote}`);
    process.exit(2);
  }
  if (!arrived(installed(STARTER)?.version, starterNewest)) refuse(`${suiteDone}, but ${STARTER} is installed at ${starterAt()}, not ${starterNewest}. Is the release branch on GitHub at ${STARTER}--v${starterNewest}?${rulesNote}`);
  starterNote = ` (and ${STARTER})`;
}

if (!behind) {
  console.log(`Upgraded ${STARTER} ${starterNow.version || "(unknown)"} -> ${installed(STARTER).version} for ${project}.`);
  console.log("Next: run /reload-plugins (or start a new session) to load it.");
  process.exit(0);
}

console.log(`Upgraded ${SUITE} ${from} -> ${to}${starterNote} for ${project}.`);
if (starterAhead) console.log(starterAhead);
console.log(`Recorded "suite": "${to}" in .claude/mendix-project.json.`);
console.log(`Next: run /reload-plugins (or start a new session) to load it, then commit .claude/mendix-project.json (and .claude/settings.json if the git ask rules were changed). Then run the upgrade once more, so the new release's own steps run (on the newest release it only checks the git ask rules and records the version).\n`);
if (brings) console.log(`What ${newest.version} brings:\n\n${brings}`);
