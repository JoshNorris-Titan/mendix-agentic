// The one reader of a project's settings, .claude/mendix-project.json. Every hook, skill script and
// the hands-off runner reads a project's choices through here, so they all see the same defaults.
//
// The approved list and its defaults are the approved settings proposal (section 2), with the
// shapes that shipped before it kept: `outward.forbid` for the wording limits, `identity.marker` for the checkout marker. A field a project doesn't set gets the default for an
// existing project; anything new defaults to off. The starter writes a new app's own values.
//
// readSettings(dir) returns the settings with every default filled in, in the same shape as the file, plus:
//   workspace     the folder holding .claude/mendix-project.json
//   checkoutDir   the checkout, resolved (default "main")
//   mprPath       the app file (`mpr`, else the only .mpr in the checkout), or null
//   raw           the file exactly as written
//   problems      fields set to a value of the wrong kind; each falls back to its default
// A key the reader doesn't know is kept as written and otherwise ignored, never a failure.
// It returns null when there is no settings file, and { error } (no settings) when the file doesn't parse.
//
// On the command line (for skills and PowerShell scripts):
//   node lib/settings.mjs [--workspace <dir>]            every setting, as JSON
//   node lib/settings.mjs [--workspace <dir>] <a.b.c>    one field, as JSON
//   node lib/settings.mjs [--workspace <dir>] steps      the seven roles in order: key, name, skill, skipped
//   node lib/settings.mjs [--workspace <dir>] floor      the safety floor and which named exceptions are in effect
//   node lib/settings.mjs [--workspace <dir>] review     the project facts every reviewer is handed, as text
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { listed, versionsWith } from "./studio-pro-versions.mjs";

export const SETTINGS_FILE = path.join(".claude", "mendix-project.json");

// The suite's seven roles, in order, and the skill that runs each. The same in every project: a project doesn't
// rename them. The keys of the older six steps are unchanged, so a project's workflow.skip keeps working.
export const STEPS = [
  { key: "understand", name: "Project Manager", skill: "project-manager" },
  { key: "design", name: "UI/UX Designer", skill: "ui-ux-designer" },
  { key: "plan", name: "Solution Architect", skill: "solution-architect" },
  { key: "build", name: "Developer", skill: "developer" },
  { key: "review", name: "Code Reviewer", skill: "code-reviewer" },
  { key: "prove", name: "QA Tester", skill: "qa-tester" },
  { key: "summary", name: "Release Manager", skill: "release-manager" },
];
// The steps a project may leave out. The Project Manager and the Designer are where Josh approves the work, and the build, review,
// prove and summary steps are where the safety floor and his last look sit, so those always run. The plan step stays
// skippable: a project that leaves it out still gets the plan file written as the build's notes, and no stop.
export const SKIPPABLE = ["plan"];

// The safety floor (core.md). A project's settings can't turn any of these off; the only
// loosening is the named setting below, or Josh's word for one session.
export const FLOOR = [
  // Behind the hook, as a second line: Claude Code's own ask rules. The upgrade writes them into the project's
  // .claude/settings.json and the workspace doctor warns when one is missing or still denied (lib/git-ask.mjs).
  { id: "git", rule: "git reset, checkout, restore, clean, stash and switch wait for Josh's plain yes, for that one command; a hands-off run and a subagent never run one. The project's ask rules (.claude/settings.json) stay behind it. So uncommitted model work can't be thrown away.", hooks: ["guard-discard.mjs"], rules: "lib/git-ask.mjs", exceptions: [] },
  { id: "restore-point", rule: "A restore point is made before every model write.", hooks: ["before-write.mjs"], exceptions: [] },
  { id: "error-gate", rule: "A session can't finish while something it wrote hasn't passed the error check.", hooks: ["error-gate.mjs"], exceptions: [] },
  { id: "reviewers", rule: "Review agents can't write.", hooks: ["guard-reviewers.mjs"], exceptions: [] },
  { id: "command-writes", rule: "mxcli never writes the model; Mendix's own mx may, with the app closed and a restore point first.", hooks: ["guard-exec.mjs"], exceptions: [] },
  {
    id: "studio-pro-commit", rule: `Claude calls vc_commit or vc_push on the Studio Pro connection directly only on a Studio Pro version that is proven for it (lib/studio-pro-versions.mjs: ${listed(versionsWith("directCommit"))}), in the main session, after the suite's checks pass (lib/direct-vc.mjs); everywhere else commits and pushes of the app go through version-control (vc.mjs) or a hands-off run's commit.mjs.`,
    hooks: ["guard-handlers.mjs"],
    exceptions: [{ field: "autonomous.commitVia", value: "studio-pro", effect: "a hands-off run's commit.mjs commits and pushes the app through Studio Pro's own Version Control instead of git; the run itself never calls vc_commit or vc_push directly" }],
  },
  // vc.mjs is how Claude commits, pushes, pulls or changes branch in the checkout. A commit, push or pull needs no
  // ask (Josh undoes one he didn't want); branch changes run only on Josh's word, and guard-vc refuses them otherwise. Since the git guard was removed the suite doesn't
  // refuse raw git commit or push: where a project allows the shell tools outright they run without a prompt, and the
  // project's own rules (CLAUDE.md) govern when Claude commits.
  { id: "version-control", rule: "Claude commits, pushes, pulls or changes branch in the Mendix checkout only through version-control (vc.mjs). A commit (with its push), a push or a pull needs no ask; a switch or new branch runs only when Josh asks in his latest message, and that message is the go-ahead.", hooks: ["guard-vc.mjs"], exceptions: [] },
  { id: "portal", rule: "Claude changes the Mendix Portal only through the suite's fixed list of actions (portal-access's portal.mjs), only for this project's own app, and only as shown first. Every change to Production or the whole company, every one that destroys data and every one to people's access goes only when Josh asked for it in his own words in that session; one that can't be undone is shown to him and waits for a plain yes. A permission box isn't enough. A hands-off run only looks.", hooks: ["guard-portal.mjs"], exceptions: [] },
  {
    id: "first-write", rule: "Before the first model write, the connection is proven to be this checkout's app and the checkout is proven current. When the server can't be asked, writes wait for Josh's yes, for this session and this Studio Pro.",
    hooks: ["model-preflight.mjs", "after-page-write.mjs"], exceptions: [],
  },
];


// The wait for Studio Pro to open the app (launch.lockWaitMinutes): its default and its longest (SPB-227).
export const LOCK_WAIT_DEFAULT_MINUTES = 10;
export const LOCK_WAIT_MAX_MINUTES = 15;

// Every field on the approved list, with its default for an existing project. `kind` checks the value.
function defaults(home) {
  return {
    name: { value: null, kind: "string" },
    checkout: { value: "main", kind: "string" },
    mpr: { value: null, kind: "string" },
    mcpPort: { value: null, kind: "port" },
    studioProVersion: { value: null, kind: "string" },
    localAppUrl: { value: "http://localhost:8080", kind: "string" },
    "identity.modules": { value: [], kind: "strings" },
    "identity.marker": { value: null, kind: "marker" },
    "workflow.rules": { value: ["CLAUDE.md"], kind: "strings" },
    "workflow.skip": { value: [], kind: "skip" },
    "workflow.tests": { value: null, kind: "string" },
    "workflow.roleScreens": { value: false, kind: "boolean" },
    "naming.rules": { value: null, kind: "string" },
    // The house style a project follows: "starter" for an app the starter made, whose model, security,
    // runtime and styling rules are studio-pro-authoring/reference/starter-house-style.md. Unset: none.
    conventions: { value: null, kind: ["starter"] },
    // Standard Mendix mode: true has the suite build with Mendix's own widgets, Data grid 2 for tables and
    // the stock and Marketplace widgets for the rest (studio-pro-authoring/reference/pages.md, "Standard Mendix
    // mode"), and stops treating their use as a deviation. Off: hand-built tables (grid-tables.md), as before.
    // The Data grid 2 styling checks run the same either way.
    standardMendixMode: { value: false, kind: "boolean" },
    // Where the project's list of emails lives, relative to the workspace. Unset: the starter's
    // docs/email-catalog.md for a starter-style project, otherwise none, and the reviewer skips its email-list row.
    "docs.emailCatalog": { value: null, kind: "string" },
    // Agent files the project keeps inside its checkout on purpose, relative to the checkout (Titan Time
    // tracks .claude and CLAUDE.md in its app repo). The workspace doctor shows them instead of warning, and the
    // reviewer is told; any other agent file in the checkout is still a stray.
    keepInCheckout: { value: [], kind: "strings" },
    "lint.enabled": { value: false, kind: "boolean" },
    "lint.register": { value: "docs/lint-register.md", kind: "string" },
    // Modules every lint run leaves out: System is Mendix's own, never the project's.
    "lint.exclude": { value: ["System"], kind: "strings" },
    allowRunApp: { value: false, kind: "boolean" },
    "backup.autoPush": { value: false, kind: "boolean" },
    // Unit tests. tests.unit false: the project has none, and no step writes, proposes or runs them.
    // tests.unitFolder: "<Module>/<folder path>" where they sit in the model (the starter's is Core/995. Unit Tests).
    "tests.unit": { value: true, kind: "boolean" },
    "tests.unitFolder": { value: null, kind: "unitFolder" },
    // false: a hands-off run never adds a new end-to-end spec (it may still fix one it broke). Titan Time's rule.
    "tests.newEndToEnd": { value: true, kind: "boolean" },
    // The project's own checks before a commit, run in order after lint by
    // pre-commit-check/scripts/project-checks.mjs: { "name", "run" (a shell command), "cwd" (relative to the
    // workspace; default the workspace) }. Any check that exits non-zero stops the commit.
    "preCommit.checks": { value: [], kind: "checks" },
    // The board's To Do column is picked by jira.project (next-task's Jira path). jira.board was on the
    // approved list, but no step needs a board id, so it was taken off.
    "jira.site": { value: "", kind: "text" },
    "jira.project": { value: "", kind: "text" },
    "jira.server": { value: "atlassian", kind: "string" },
    "jira.cloudId": { value: null, kind: "string" },
    // false: Claude never comments on the board. The Release Manager hands over its approved summary to paste, and the
    // outward-wording hook refuses Jira comment writes; reads (next-task, the Project Manager), worklogs and other writes still
    // work. A value that isn't true or false counts as false (wrongIs); unset or null takes the default. SPB-108.
    "jira.postComments": { value: true, kind: "boolean", wrongIs: false },
    // The project's own list of what to do next, read by next-task: a file in the workspace, filled by the
    // project's own rules ("Next-task list" in its rule files). from "jira": the list is the board's To Do
    // column, and next-task takes the top ticket by its Jira path. The list is always docs/next-tasks.md.
    "nextTask.from": { value: "list", kind: ["list", "jira"] },
    "outward.forbid": { value: [], kind: "strings" },
    "cloud.appId": { value: null, kind: "string" },
    "cloud.subdomain": { value: null, kind: "string" },
    "cloud.proofOnDev": { value: false, kind: "boolean" },
    // What screen-demo records: "app" the local run after the work (the default), or "deployed" a
    // deployed environment at deployed.url (development, sandbox or test; production only with deployed.production),
    // signed in through its sign-in page. Proof recordings go under Desktop, artifacts, recordings.
    "screenDemo.target": { value: "app", kind: ["app", "deployed"] },
    "screenDemo.deployed.url": { value: null, kind: "string" },
    // The deployed environment's own sign-in page, for an app with its own (SPB-175). Checked here but not filled
    // in: screen-demo uses Mendix's standard login.html (#usernameInput, #passwordInput, #loginButton) and the
    // password in MX_DEV_PASSWORD when a field isn't set.
    "screenDemo.deployed.signInPath": { value: undefined, kind: "string" },
    "screenDemo.deployed.usernameField": { value: undefined, kind: "string" },
    "screenDemo.deployed.passwordField": { value: undefined, kind: "string" },
    "screenDemo.deployed.signInButton": { value: undefined, kind: "string" },
    "screenDemo.deployed.passwordEnv": { value: undefined, kind: "string" },
    // Test accounts that may press buttons that change data there; for everyone else a demo there only looks.
    "screenDemo.deployed.changeAccounts": { value: [], kind: "strings" },
    // true: deployed.url is production (SPB-171). It is then always look only (change accounts too), and the only
    // place the name checks run. Opt-in: a value that isn't true or false counts as false (wrongIs).
    "screenDemo.deployed.production": { value: false, kind: "boolean", wrongIs: false },
    // The deployed environment's name ("acceptance"); a production word in it (prod, production, prd, live) makes
    // the address production, so it is refused unless deployed.production is true.
    "screenDemo.deployed.environment": { value: null, kind: "string" },
    // How the video is captured (SPB-177): the browser's own frames encoded by the suite, or Playwright's recorder.
    "screenDemo.capture": { value: "screencast", kind: ["screencast", "playwright"] },
    // Names and details that must never be on screen on production (plain text or /pattern/flags); checked on
    // production only, since every other environment holds test data.
    "screenDemo.mustNotAppear": { value: [], kind: "strings" },
    // Kept off camera in every recording (SPB-161): selectors hidden on every page (a chat bubble, a banner), and
    // text swapped for something believable ({ "manual_consultant": "Jordan Smith", "/E2E [A-Z0-9]+/": "Northwind" }).
    "screenDemo.hide": { value: [], kind: "strings" },
    "screenDemo.mask": { value: {}, kind: "textMap" },
    reservedPorts: { value: [], kind: "ports" },
    // How long a launch waits, from the start, for Studio Pro to open the app (its .mpr.lock), in whole minutes from 1 to
    // LOCK_WAIT_MAX_MINUTES (launch-core.ps1 Start-AppInStudioPro; SPB-227). The longest is what revive and open-on-start allow for.
    "launch.lockWaitMinutes": { value: LOCK_WAIT_DEFAULT_MINUTES, kind: "lockWait" },
    // Trust the workspace in Claude Code (lib/workspace-trust.mjs, run by kickoff), so a session there gets the
    // project's permissions.allow. On by default, unlike other new settings: Josh's decision (SPB-103, SPB-105).
    // false: the suite never trusts it. A value that isn't true or false counts as false (wrongIs), so a typo never
    // trusts; unset or null takes the default. A proof copy (isProofCopy below) defaults to false instead (SPB-115).
    trustWorkspace: { value: true, kind: "boolean", wrongIs: false },
    // The suite version the project records (upgrade-suite).
    suite: { value: null, kind: "string" },
  };
}

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const nonEmpty = (v) => typeof v === "string" && v.trim() !== "";
const isPort = (v) => Number.isInteger(v) && v > 0 && v < 65536;
const KINDS = {
  string: nonEmpty,
  text: (v) => typeof v === "string",
  boolean: (v) => typeof v === "boolean",
  port: isPort,
  lockWait: (v) => Number.isInteger(v) && v >= 1 && v <= LOCK_WAIT_MAX_MINUTES,
  number: (v) => typeof v === "number" && Number.isFinite(v) && v >= 0,
  ports: (v) => Array.isArray(v) && v.every(isPort),
  strings: (v) => Array.isArray(v) && v.every(nonEmpty),
  marker: (v) => isObj(v) && nonEmpty(v.path) && (v.contains === undefined || typeof v.contains === "string"),
  skip: (v) => Array.isArray(v) && v.every((k) => SKIPPABLE.includes(k)),
  unitFolder: (v) => nonEmpty(v) && /^[^/\\]+[/\\]\S/.test(v.trim()),
  checks: (v) => Array.isArray(v) && v.every((c) => isObj(c) && nonEmpty(c.name) && nonEmpty(c.run) && (c.cwd === undefined || nonEmpty(c.cwd))),
  textMap: (v) => isObj(v) && Object.entries(v).every(([k, t]) => k !== "" && typeof t === "string"),
};
const valid = (kind, v) => (Array.isArray(kind) ? kind.includes(v) : KINDS[kind](v));
const describeKind = (kind) => (Array.isArray(kind) ? kind.map((k) => JSON.stringify(k)).join(" or ") : {
  string: "a non-empty text", text: "a text", lockWait: `a whole number of minutes from 1 to ${LOCK_WAIT_MAX_MINUTES}`, number: "a number", boolean: "true or false", port: "a port number", ports: "a list of port numbers",
  strings: "a list of non-empty texts", marker: '{ "path", "contains" }',
  skip: `a list of ${SKIPPABLE.join(", ")}`,
  unitFolder: '"<Module>/<folder path>", for example "Core/995. Unit Tests"', checks: 'a list of { "name", "run", "cwd" }',
  textMap: '{ "<text or /pattern/>": "<shown instead>" }',
}[kind]);

export function getPath(obj, dotted) {
  return dotted.split(".").reduce((o, k) => (isObj(o) && k in o ? o[k] : undefined), obj);
}
function setPath(obj, dotted, value) {
  const keys = dotted.split(".");
  let o = obj;
  for (const k of keys.slice(0, -1)) o = isObj(o[k]) ? o[k] : (o[k] = {});
  o[keys.at(-1)] = value;
}

// Whether a workspace is a proof copy: the throwaway app (spb-throwaway, spb-throwaway-b, throwaway-1117) or a copy
// of a project made to prove a change (tt-proof, wq-proof, spb-072-proof, spb-049-proof-b, SPB-153-proof2). Read
// from the workspace folder's own name only, never a folder above it: the word "proof" or "throwaway", any case,
// standing alone between the name's start or end and anything that isn't a letter or digit, with digits allowed
// straight after it ("proof2"). "waterproof" and "proofing" aren't. A proof copy isn't trusted in Claude Code
// unless its mendix-project.json sets "trustWorkspace": true (SPB-115, Josh's decision 2026-12-21). Getting this
// wrong only ever leaves a workspace untrusted, the safe side; true in the file always wins.
export const PROOF_COPY_NAME = /(^|[^a-z0-9])(proof|throwaway)\d*([^a-z0-9]|$)/i;
export function isProofCopy(workspace) {
  if (!workspace || typeof workspace !== "string") return false;
  return PROOF_COPY_NAME.test(path.basename(path.resolve(workspace)));
}

// The workspace for a command: the nearest folder up from `start` with a settings file.
export function findWorkspace(start = process.env.CLAUDE_PROJECT_DIR || process.cwd()) {
  for (let dir = path.resolve(start); ; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, SETTINGS_FILE))) return dir;
    if (path.dirname(dir) === dir) return null;
  }
}

// The settings for one parsed file. Exported for tests and for code that already holds the parsed file.
export function normalize(raw, workspace, { home = os.homedir() } = {}) {
  const eff = isObj(raw) ? raw : {};
  const s = structuredClone(eff);
  const problems = [];
  for (const [field, { value, kind, wrongIs }] of Object.entries(defaults(home))) {
    const given = getPath(eff, field);
    // a parent set to something that isn't a block ("backup": true) hides the field: say so, once per parent
    const parts = field.split(".");
    for (let i = 1; i < parts.length; i++) {
      const parent = parts.slice(0, i).join(".");
      const v = getPath(eff, parent);
      const msg = `${parent} in ${SETTINGS_FILE.replace(/\\/g, "/")} must be a block ({ ... }); using the defaults for its fields`;
      if (v !== undefined && v !== null && !isObj(v) && !problems.includes(msg)) problems.push(msg);
    }
    if (given === undefined || given === null) {
      if (value !== undefined) setPath(s, field, structuredClone(value));
    } else if (!valid(kind, given) && wrongIs !== undefined) {
      // a setting whose safe side isn't its default: a wrong value takes the safe side (trustWorkspace)
      problems.push(`${field} in ${SETTINGS_FILE.replace(/\\/g, "/")} must be ${describeKind(kind)}; ${JSON.stringify(given)} is treated as ${JSON.stringify(wrongIs)}`);
      setPath(s, field, structuredClone(wrongIs));
    } else if (!valid(kind, given)) {
      problems.push(`${field} in ${SETTINGS_FILE.replace(/\\/g, "/")} must be ${describeKind(kind)}; using the default`);
      setPath(s, field, structuredClone(value ?? null));
    }
  }
  // where trustWorkspace came from: "setting" (the file's own true or false, or a wrong value read as false),
  // "proof copy" (unset in a proof copy, so false: SPB-115) or "default" (unset elsewhere, so true)
  // Settings this reader returned before (they carry any of trustWorkspaceFrom, proofCopy, problems, checkoutDir,
  // none of which a settings file has) keep their trustWorkspace only when it came from the file ("setting"); a
  // value the reader filled in, or one whose origin was lost (a copy without trustWorkspaceFrom), counts as unset.
  // So normalizing twice, or for another workspace than the first time (none, say), gives this workspace's default,
  // and a proof copy never comes out trusted by a default carried over from a real project. The one loss is on the
  // safe side: a copy that dropped trustWorkspaceFrom also drops a file's own true, so a proof copy reads false.
  s.proofCopy = isProofCopy(workspace);
  const readBefore = ["trustWorkspaceFrom", "proofCopy", "problems", "checkoutDir"].some((k) => k in eff);
  const givenTrust = readBefore && eff.trustWorkspaceFrom !== "setting" ? undefined : eff.trustWorkspace;
  if (givenTrust !== undefined && givenTrust !== null) s.trustWorkspaceFrom = "setting";
  else if (s.proofCopy) { s.trustWorkspace = false; s.trustWorkspaceFrom = "proof copy"; }
  else { s.trustWorkspace = true; s.trustWorkspaceFrom = "default"; }
  s.workspace = workspace;
  s.checkoutDir = workspace ? path.resolve(workspace, s.checkout) : null;
  s.mprPath = null;
  if (s.checkoutDir) {
    try {
      const mpr = s.mpr ?? fs.readdirSync(s.checkoutDir).find((f) => f.toLowerCase().endsWith(".mpr"));
      if (mpr) s.mprPath = path.join(s.checkoutDir, mpr);
    } catch {}
  }
  s.raw = raw;
  s.problems = problems;
  return s;
}

// A settings or state file's text: UTF-8 with or without a byte-order mark, or UTF-16 LE/BE with one (Windows
// PowerShell 5.1's Set-Content/Out-File -Encoding utf8 write a UTF-8 BOM; -Encoding Unicode, UTF-16 LE with a BOM).
// Same reading as studio-agentic's auto-push (SAG-039, SAG-045), for mendix-agentic.
export function decodeText(b) {
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) return b.subarray(3).toString("utf8");
  if (b[0] === 0xff && b[1] === 0xfe) return b.subarray(2, 2 + ((b.length - 2) & ~1)).toString("utf16le");
  if (b[0] === 0xfe && b[1] === 0xff) return Buffer.from(b.subarray(2, 2 + ((b.length - 2) & ~1))).swap16().toString("utf16le");
  return b.toString("utf8");
}

// The settings for a workspace folder, or null (no file), or { error } (a file that doesn't parse).
export function readSettings(dir, opts) {
  if (!dir) return null;
  const file = path.join(dir, SETTINGS_FILE);
  let text;
  try { text = decodeText(fs.readFileSync(file)); } catch { return null; }
  let raw;
  try { raw = JSON.parse(text.replace(/^﻿/, "")); } catch (e) { return { error: `${file} doesn't parse: ${e.message}`, workspace: dir }; }
  return normalize(raw, path.resolve(dir), opts);
}

// For a script that carries on with defaults when the file is missing or broken: the settings, else the
// defaults alone for that folder.
export function projectSettings(dir, opts) {
  const s = readSettings(dir, opts);
  return s && !s.error ? s : normalize({}, dir ? path.resolve(dir) : null, opts);
}

// Where unit tests sit in the model: { module, folder, from } or null. tests.unitFolder when set, else the
// starter's Core/995. Unit Tests for a starter-style project. null: none set; propose one before the first test.
export const STARTER_UNIT_FOLDER = "Core/995. Unit Tests";
export function unitTestFolder(s) {
  if (!s || !s.tests || s.tests.unit === false) return null;
  const set = s.tests.unitFolder;
  const v = set || (s.conventions === "starter" ? STARTER_UNIT_FOLDER : null);
  if (!v) return null;
  const i = v.search(/[/\\]/);
  return { module: v.slice(0, i).trim(), folder: v.slice(i + 1).trim().replace(/\\/g, "/"), from: set ? "tests.unitFolder" : "the starter's layout" };
}

// Where the project's email list lives: { path (absolute), rel, from, exists } or null. docs.emailCatalog when
// set, else the starter's docs/email-catalog.md for a starter-style project. null: the project names none.
export const STARTER_EMAIL_CATALOG = "docs/email-catalog.md";
export function emailCatalog(s) {
  if (!s) return null;
  const set = s.docs && s.docs.emailCatalog;
  const rel = set || (s.conventions === "starter" ? STARTER_EMAIL_CATALOG : null);
  if (!rel) return null;
  const abs = s.workspace ? path.resolve(s.workspace, rel) : rel;
  return { path: abs, rel, from: set ? "docs.emailCatalog" : "the starter's layout", exists: s.workspace ? fs.existsSync(abs) : null };
}

// Where the project's next-task list lives (always docs/next-tasks.md): { path (absolute), rel, from, exists }.
export const NEXT_TASK_LIST = "docs/next-tasks.md";
export function nextTaskList(s) {
  const nt = (s && s.nextTask) || {};
  const rel = NEXT_TASK_LIST;
  const abs = s && s.workspace ? path.resolve(s.workspace, rel) : rel;
  return { path: abs, rel, from: nt.from || "list", exists: s && s.workspace ? fs.existsSync(abs) : null };
}

// What every reviewer is handed about the project: its house style, its own rule files (which
// win over the reviewer's defaults, core.md "Which rules win"), its naming rules, its unit tests, where its email
// list is, the agent files it keeps in its checkout, and any setting written wrongly (it fell back to its default, so the facts may not be what was meant).
export function reviewFacts(s) {
  const at = (p) => (s && s.workspace ? path.resolve(s.workspace, p) : p);
  const exists = (abs) => (s && s.workspace ? fs.existsSync(abs) : null);
  const rulesNamed = !!(s && s.raw && getPath(s.raw, "workflow.rules") != null && (s.problems || []).every((p) => !/^workflow\.rules /.test(p)));
  const rules = ((s && s.workflow && s.workflow.rules) || []).map((r) => ({ path: at(r), exists: exists(at(r)) }));
  const naming = s && s.naming && s.naming.rules;
  return {
    conventions: (s && s.conventions) || null,
    standardMendixMode: !!(s && s.standardMendixMode === true),
    rules,
    rulesNamed,
    namingRules: !naming ? null : naming === "starter" ? "starter" : { path: at(naming), exists: exists(at(naming)) },
    unitTests: !s || !s.tests || s.tests.unit === false ? { none: true } : { folder: unitTestFolder(s) },
    emailCatalog: emailCatalog(s),
    keepInCheckout: (s && Array.isArray(s.keepInCheckout) && s.keepInCheckout) || [],
    problems: (s && s.problems) || [],
  };
}

// Whether an agent file inside the checkout is one the project keeps there on purpose (keepInCheckout).
// `rel` is relative to the checkout; slashes, a leading "./" and a trailing slash don't matter, nor does case.
const relKey = (p) => String(p).replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/+$/, "").toLowerCase();
export function keptInCheckout(s, rel) {
  return ((s && Array.isArray(s.keepInCheckout) && s.keepInCheckout) || []).some((k) => relKey(k) === relKey(rel));
}

// The same facts as lines for a reviewer's brief: flat facts, no reasons.
export function reviewBrief(s) {
  const f = reviewFacts(s);
  const lines = [];
  for (const p of f.problems) lines.push(`Settings problem: ${p}. The facts below use the default for it, which may not be what the project meant.`);
  lines.push(f.conventions === "starter"
    ? `House style: starter (conventions: "starter"): the starter's house-style rows apply.`
    : `House style: the project's own (conventions not "starter"): the starter's house-style rows do not apply.`);
  // Only when on, so a project that doesn't set it gets the brief it always had.
  if (f.standardMendixMode) lines.push(`Widgets: standard Mendix mode (standardMendixMode: true): tables are Data grid 2, and Mendix's stock and Marketplace widgets (layout grid, group box, combo box and the rest) are the project's choice. Using them is not a finding, including where a house-style row would otherwise steer away from them; styling rows still apply.`);
  const missing = f.rulesNamed ? " (MISSING)" : " (not there; the default, the project names no rule files)";
  lines.push(f.rules.length
    ? `Project rule files (read each in full; they win over your checklist): ${f.rules.map((r) => r.path + (r.exists === false ? missing : "")).join("; ")}`
    : `Project rule files: none named`);
  lines.push(`Naming rules: ${f.namingRules === "starter" ? "the starter's (rules/naming.json in the mendix-agentic plugin)"
    : f.namingRules ? f.namingRules.path + (f.namingRules.exists === false ? " (MISSING)" : "") : "none named"}`);
  lines.push(f.unitTests.none ? `Unit tests: none (tests.unit: false): skip every unit-test row`
    : f.unitTests.folder ? `Unit tests: in ${f.unitTests.folder.module}/${f.unitTests.folder.folder} (${f.unitTests.folder.from})`
    : `Unit tests: no folder named`);
  lines.push(f.emailCatalog
    ? `Email list: ${f.emailCatalog.path}${f.emailCatalog.exists === false ? " (does not exist yet)" : ""}`
    : `Email list: none named (skip the email-list row)`);
  lines.push(f.keepInCheckout.length
    ? `Kept in the checkout (keepInCheckout; not strays): ${f.keepInCheckout.join(", ")}`
    : `Kept in the checkout: none named (keepInCheckout)`);
  return lines;
}

// The seven roles in order, each with whether the project leaves it out (only the plan step can be).
export function steps(s) {
  const skip = new Set((s && s.workflow && s.workflow.skip) || []);
  return STEPS.map((st) => ({ ...st, skipped: skip.has(st.key) }));
}

// The named exceptions to the safety floor this project has in effect.
export function floorExceptions(s) {
  const out = [];
  for (const f of FLOOR) {
    for (const x of f.exceptions) if (getPath(s, x.field) === x.value) out.push({ floor: f.id, ...x });
  }
  return out;
}

// One plain line per thing a session should hear about this project's settings: a skipped plan stop, floor
// exceptions in effect, and fields set to a value of the wrong kind. Empty when
// there is nothing to say.
export function sessionNotes(s) {
  if (!s || s.error) return s && s.error ? [`mendix-agentic: ${s.error}. Hooks that need it treat this as no project.`] : [];
  const lines = [];
  if (steps(s).some((x) => x.key === "plan" && x.skipped)) {
    lines.push("This project leaves out the plan stop (\"plan\" in workflow.skip): Josh's approval of the Project Manager's summary (and of the design, when a screen changes) is the go-ahead. The Solution Architect still writes the plan file as the build's notes, then the Developer goes straight on without stopping.");
  }
  if (s.conventions === "starter") {
    lines.push("This project follows the starter's house style (conventions: \"starter\"): before changing its model, security, start-up work or screens, read studio-pro-authoring/reference/starter-house-style.md in the mendix-agentic plugin.");
  }
  if (s.standardMendixMode === true) {
    lines.push("This project builds with Mendix's own widgets (standardMendixMode: true): tables are Data grid 2, and Mendix's stock and Marketplace widgets are used where they fit, following studio-pro-authoring/reference/pages.md, Standard Mendix mode, in the mendix-agentic plugin. The hand-built tables of grid-tables.md are not for new tables here. The Data grid 2 styling checks still run.");
  }
  if (s.tests && s.tests.unit === false) {
    lines.push("This project has no unit tests (tests.unit: false): no step writes, proposes, asks for or runs unit tests. Where a step would, list the clicks Josh should try in the running app instead, and report the tests as \"none (this project has no unit tests)\".");
  }
  if (s.tests && s.tests.newEndToEnd === false) {
    lines.push("This project allows no new end-to-end specs (tests.newEndToEnd: false): fix a spec the change broke, but never add one unless Josh asks for it by name; a hands-off run never adds one. Behaviour no spec covers is reported as a gap.");
  }
  for (const p of s.problems) lines.push(`mendix-agentic settings: ${p}.`);
  return lines;
}

const cli = process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (cli) {
  const args = process.argv.slice(2);
  const wi = args.indexOf("--workspace");
  const start = wi >= 0 ? args.splice(wi, 2)[1] : undefined;
  const ws = findWorkspace(start);
  const s = readSettings(ws);
  if (!s) { console.error(`No ${SETTINGS_FILE} found from ${start || process.cwd()} up.`); process.exit(2); }
  if (s.error) { console.error(s.error); process.exit(2); }
  const what = args[0];
  const out = !what ? (({ raw, ...rest }) => rest)(s)
    : what === "steps" ? steps(s)
    : what === "review" ? reviewBrief(s).join("\n")
    : what === "floor" ? { floor: FLOOR.map(({ id, rule, exceptions }) => ({ id, rule, exceptions: exceptions.map((x) => x.field) })), inEffect: floorExceptions(s) }
    : getPath(s, what) ?? null;
  console.log(what === "review" ? out : JSON.stringify(out, null, 2));
}
