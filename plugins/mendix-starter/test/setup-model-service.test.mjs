// SPB-097: a new app's setup runs jobs.mjs itself, so it needs the model service and a write approval. These checks
// keep that true: the workspace the starter makes gets the model-service settings (the suite's setup.mjs, run on a
// throwaway workspace filled from the starter's template) and a launch that starts the service; and the setup skills
// name the commands that reopen Studio Pro with it and start and end setup's approval, each a script the suite has.
// Nothing here opens Studio Pro or reads the real ~/.claude.json. Run with: node --test plugins/mendix-starter/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readSettings } from "../../mendix-agentic/lib/settings.mjs";
import { launchSettings } from "../../mendix-agentic/skills/open-studio-pro/scripts/launch.mjs";

const STARTER = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SUITE = path.join(STARTER, "..", "mendix-agentic");
const SKILLS = path.join(STARTER, "skills");
const read = (...p) => fs.readFileSync(path.join(SKILLS, ...p), "utf8");
const SUITE_RUNNER = path.join(STARTER, "scripts", "suite.mjs");

// A workspace as scaffold-workspace makes it: the templates filled, the checkout with its .mpr.
function newWorkspace() {
  // its own parent folder: setup.mjs looks at the workspaces beside it for app ids and ports in use
  const ws = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mx-starter-ms-")), "Orion X");
  fs.mkdirSync(ws);
  const t = path.join(SKILLS, "scaffold-workspace", "templates");
  const fill = (f) => fs.readFileSync(path.join(t, f), "utf8").replace(/\{\{PORT\}\}/g, "7790").replace(/\{\{NAME\}\}/g, "Orion X")
    .replace(/\{\{CHECKOUT\}\}/g, "main").replace(/\{\{MPR\}\}/g, "OrionX.mpr").replace(/\{\{STUDIO_PRO_VERSION\}\}/g, "11.15.0");
  fs.mkdirSync(path.join(ws, ".claude"));
  fs.mkdirSync(path.join(ws, "main"));
  fs.writeFileSync(path.join(ws, "main", "OrionX.mpr"), "");
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), fill("mendix-project.json"));
  fs.writeFileSync(path.join(ws, ".claude", "settings.json"), fill("settings.json"));
  fs.writeFileSync(path.join(ws, ".mcp.json"), fill("mcp.json"));
  fs.writeFileSync(path.join(ws, ".gitignore"), fs.readFileSync(path.join(t, "gitignore"), "utf8"));
  return ws;
}

test("the suite's setup.mjs, as scaffold-workspace runs it, gives a new app the model-service settings and a launch that starts the service", () => {
  const ws = newWorkspace();
  try {
    // before: the template alone has no model service (what SPB-054 found)
    assert.equal(launchSettings(readSettings(ws)).settings.modelApp, null);
    const r = spawnSync(process.execPath, [SUITE_RUNNER, "skills/autonomous/scripts/setup.mjs"], { cwd: ws, encoding: "utf8", env: { ...process.env, MENDIX_AGENTIC_ROOT: SUITE, CLAUDE_PROJECT_DIR: ws, LOCALAPPDATA: path.join(path.dirname(ws), "_lad") } });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.doesNotMatch(r.stdout, /left for a person/, r.stdout);
    const project = readSettings(ws);
    assert.equal(project.autonomous.app, "orion-x");
    assert.equal(project.autonomous.modelPort, 8790);
    // the rest of the template is kept
    assert.equal(project.conventions, "starter");
    assert.equal(project.allowRunApp, true);
    const s = launchSettings(project).settings;
    assert.deepEqual([s.modelApp, s.modelPort, s.port], ["orion-x", 8790, 7790]);
    assert.deepEqual(s.args, [], "Josh's own launch adds no automation mode");
  } finally { fs.rmSync(path.dirname(ws), { recursive: true, force: true }); }
});

// every `suite.mjs <path>` line in the starter's setup docs that names one of these scripts, as [file, path, args]
const NEEDED = ["skills/autonomous/scripts/setup.mjs", "skills/open-studio-pro/scripts/revive.mjs", "skills/autonomous/scripts/setup-approval.mjs"];
function suiteCalls(text) {
  return [...text.matchAll(/scripts\/suite\.mjs"? (skills\/\S+?\.mjs)([^`\n]*)/g)].map((m) => [m[1], m[2].trim()]);
}

test("setup's skills reopen Studio Pro with the model service and start and end setup's approval, with scripts the suite has", () => {
  const ws = read("scaffold-workspace", "SKILL.md");
  const calls = suiteCalls(ws);
  const has = (p, args) => calls.some(([cp, ca]) => cp === p && ca === args);
  assert.ok(has("skills/autonomous/scripts/setup.mjs", ""), "scaffold-workspace runs setup.mjs");
  assert.ok(has("skills/open-studio-pro/scripts/revive.mjs", "--model-service"), "scaffold-workspace runs revive.mjs --model-service");
  assert.ok(has("skills/autonomous/scripts/setup-approval.mjs", "start"), "scaffold-workspace starts setup's approval");
  // begin marks the setup as under way in step 5.4, right after setup.mjs and long before check 3's start (SPB-132)
  assert.ok(has("skills/autonomous/scripts/setup-approval.mjs", "begin"), "scaffold-workspace begins the setup");
  assert.equal(calls.filter(([p, a]) => p === "skills/autonomous/scripts/setup-approval.mjs" && a === "begin").length, 1, "begin runs once");
  assert.ok(ws.indexOf("scripts/setup.mjs") < ws.indexOf("setup-approval.mjs begin"));
  assert.ok(ws.indexOf("setup-approval.mjs begin") < ws.indexOf("5. Create the private GitHub repo"));
  assert.ok(ws.indexOf("setup-approval.mjs begin") < ws.indexOf("setup-approval.mjs start"));
  // revive before the approval, both after the connection check (check 3)
  assert.ok(ws.indexOf("revive.mjs --model-service") < ws.indexOf("setup-approval.mjs start"));
  assert.ok(ws.indexOf("3. **Connection:**") < ws.indexOf("revive.mjs --model-service"));
  const setup = read("new-mendix-project", "SKILL.md");
  assert.ok(suiteCalls(setup).some(([p, a]) => p === "skills/autonomous/scripts/setup-approval.mjs" && a === "end"), "new-mendix-project ends setup's approval");
  assert.match(setup, /renew setup's approval \(`setup-approval\.mjs start`/);
  const manual = read("new-mendix-project", "reference", "manual-steps.md");
  assert.match(manual, /Claude's final pass\. First setup's approval is renewed/);
  assert.match(manual, /`setup-approval\.mjs end` closes setup's approval/);
  // a resume and the final pass check the model service again (Josh may have reopened Studio Pro himself), and a
  // resume closes Studio Pro only before Sitting A is out (review round 2)
  assert.match(setup, /check the model service, and carry on/);
  assert.match(setup, /`revive\.mjs --model-service --dry-run`/);
  assert.match(setup, /only while nobody can be working in\s+that Studio Pro, which the ledger says without asking anyone: Sitting A not handed out yet/);
  assert.match(setup, /Once\s+Sitting A is out, never close it mid-run/);
  // the final pass never force-closes a Studio Pro Josh may have unsaved work in (review round 3)
  assert.match(manual, /`revive\.mjs --model-service --dry-run`/);
  assert.match(manual, /Claude asks Josh to confirm his Sitting B work is saved, or to close Studio\s+Pro himself, and waits/);
  assert.match(manual, /Only then `revive\.mjs --model-service --no-force`, which asks Studio Pro to close and\s+never force-stops it/);
  assert.match(manual, /When you say Sitting B is done, save in Studio Pro first/);
  assert.match(setup, /only after Josh has confirmed his Studio Pro work is saved, and\s+never force-stops it/);
  assert.match(fs.readFileSync(path.join(SUITE, "skills", "open-studio-pro", "scripts", "revive.mjs"), "utf8"), /polite: args\.includes\("--no-force"\)/);
  // each named script is in the suite, and setup-approval.mjs takes the words used
  for (const p of NEEDED) assert.ok(fs.existsSync(path.join(SUITE, p)), `${p} is in the suite`);
  const usage = fs.readFileSync(path.join(SUITE, "skills", "autonomous", "scripts", "setup-approval.mjs"), "utf8");
  for (const w of ["begin", "start", "end", "status"]) assert.match(usage, new RegExp(`cmd === "${w}"`));
  assert.match(fs.readFileSync(path.join(SUITE, "skills", "open-studio-pro", "scripts", "revive.mjs"), "utf8"), /args\.includes\("--model-service"\)/);
});

test("the scheduled events are parked only when jobs.mjs is still refused, not because setup lacks the service or the approval", () => {
  const manual = read("new-mendix-project", "reference", "manual-steps.md");
  assert.doesNotMatch(manual, /Only if `jobs\.mjs` is refused \(no model\s+service, or no write approval\)/);
  assert.match(manual, /Only if `jobs\.mjs` is still refused/);
  const jobs = read("scaffold-core-module", "reference", "scheduled-jobs.md");
  assert.match(jobs, /A setup run has both from its workspace step/);
  assert.match(read("scaffold-core-module", "SKILL.md"), /In a setup run both have what\s+they need from step 1/);
});

test("a Studio Pro --no-force couldn't close: the docs quote revive's own message and say what answering the save prompt does (SPB-139)", async () => {
  const { notClosed } = await import("../../mendix-agentic/skills/open-studio-pro/scripts/revive.mjs");
  const said = notClosed("<pid>");
  // the message itself says to answer the save prompt, not to save and close (SPB-212)
  assert.ok(said.includes("answer Studio Pro's save prompt (Discard closes it; with no prompt showing, close it by hand)"), "the message says to answer the save prompt");
  assert.doesNotMatch(said, /save and close it/);
  const flat = (s) => s.replace(/\s+/g, " ");
  const manual = flat(read("new-mendix-project", "reference", "manual-steps.md"));
  const skill = flat(fs.readFileSync(path.join(SUITE, "skills", "open-studio-pro", "SKILL.md"), "utf8"));
  for (const [name, doc] of [["manual-steps.md", manual], ["open-studio-pro SKILL.md", skill]]) {
    assert.ok(doc.includes(`"${said}"`), `${name} quotes revive's message word for word`);
    // the exact sentence, so a negation or a claim beyond the evidence (Discard in SPB-097, Save in SPB-303) fails
    assert.ok(doc.includes("Discard closed Studio Pro by itself (proven on 11.12.6, SPB-097); Save does too (seen on 11.17.0, SPB-303); Cancel leaves it open."), `${name}: what answering the prompt does`);
    assert.ok(doc.includes("If no prompt is showing, Josh finishes what's open in Studio Pro and closes it himself."), `${name}: no prompt showing`);
    assert.doesNotMatch(doc, /Save or Discard[^.]*closes/, `${name}: no wider claim about both`);
  }
  assert.doesNotMatch(manual, /once he has saved and closed/);
  // the research notes quote it too (SPB-212 review)
  const notes = flat(fs.readFileSync(path.join(SUITE, "..", "..", "planning", "research-notes.md"), "utf8"));
  assert.ok(notes.includes(`"${said}"`), "research-notes.md quotes revive's message word for word");
});

// SPB-132: start counts only where the starter began a setup. Only scaffold-workspace runs begin; a resume and the
// final pass run start alone, and end removes the mark. Run through the starter's own suite.mjs, on a workspace made
// from its templates, with the ledger scaffold-workspace writes.
test("only scaffold-workspace begins a setup; a resume and the final pass renew with start alone, and end leaves a ledger start refuses (SPB-132)", () => {
  const setup = read("new-mendix-project", "SKILL.md"), manual = read("new-mendix-project", "reference", "manual-steps.md");
  assert.match(setup, /setup-approval\.mjs"\s+begin --josh`\) from the workspace root in a terminal of his own, not through Claude/, "the resume step says Josh's way through");
  for (const [name, doc] of [["new-mendix-project", setup], ["manual-steps.md", manual]]) {
    assert.ok(!suiteCalls(doc).some(([p, a]) => p === "skills/autonomous/scripts/setup-approval.mjs" && a === "begin"), `${name} never runs begin`);
  }
  const ws = newWorkspace();
  const lad = path.join(path.dirname(ws), "_lad");
  const env = { ...process.env, MENDIX_AGENTIC_ROOT: SUITE, CLAUDE_PROJECT_DIR: ws, MENDIX_WORKSPACE: ws, LOCALAPPDATA: lad };
  delete env.MENDIX_AUTONOMOUS_RUN; delete env.MENDIX_TICKET;
  const run = (...args) => spawnSync(process.execPath, [SUITE_RUNNER, ...args], { cwd: ws, encoding: "utf8", env });
  const approval = (cmd) => run("skills/autonomous/scripts/setup-approval.mjs", cmd);
  const git = (args, extra = {}) => { const r = spawnSync("git", ["-C", ws, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...args], { encoding: "utf8", env: { ...process.env, ...extra } }); assert.equal(r.status, 0, r.stderr); };
  try {
    // as step 5.4 finds it: the ledger (step 2), the repo (5.1), the settings with no .mpr yet (5.2, step 6 fills it)
    fs.mkdirSync(path.join(ws, "work"), { recursive: true });
    fs.writeFileSync(path.join(ws, "work", "setup.md"), "# Orion X setup\n\n| Step | Result |\n|---|---|\n| 1 | running |\n");
    git(["init", "-q", "-b", "main"]);
    const proj = path.join(ws, ".claude", "mendix-project.json");
    const filled = fs.readFileSync(proj, "utf8");
    fs.writeFileSync(proj, filled.replace('"mpr": "OrionX.mpr"', '"mpr": ""'));
    fs.rmSync(path.join(ws, "main", "OrionX.mpr"));
    assert.equal(run("skills/autonomous/scripts/setup.mjs").status, 0);
    // 5.4: begin, with no .mpr
    let r = approval("begin");
    assert.equal(r.status, 0, r.stderr);
    // step 6 brings the .mpr; check 3, days later if it waited for the checkout, starts the approval
    fs.writeFileSync(path.join(ws, "main", "OrionX.mpr"), "");
    fs.writeFileSync(proj, fs.readFileSync(proj, "utf8").replace('"mpr": ""', '"mpr": "OrionX.mpr"'));
    const when = new Date(Date.now() - 72 * 3600000).toISOString();
    git(["add", "-A"]);
    git(["commit", "-q", "-m", "backup"], { GIT_AUTHOR_DATE: when, GIT_COMMITTER_DATE: when });
    r = approval("start");
    assert.equal(r.status, 0, r.stderr);
    // a resume, then the final pass: start alone renews
    assert.equal(approval("start").status, 0);
    assert.equal(approval("start").status, 0);
    assert.equal(approval("status").status, 0);
    assert.equal(approval("end").status, 0);
    assert.ok(!fs.existsSync(path.join(ws, ".claude", "state", "setup-approval.begun")));
    // setup finished, the ledger kept: start refuses, even with the state folder gone (a fresh clone)
    assert.equal(approval("start").status, 1);
    fs.rmSync(path.join(ws, ".claude", "state"), { recursive: true, force: true });
    r = approval("start");
    assert.equal(r.status, 1);
    assert.match(r.stderr, /setup isn't under way here/);
    // and begin can't reopen it: the workspace's history is older than a day
    r = approval("begin");
    assert.equal(r.status, 1);
    assert.match(r.stderr, /setup has evidently run here already/);
    assert.equal(approval("start").status, 1);
  } finally { fs.rmSync(path.dirname(ws), { recursive: true, force: true }); }
});
