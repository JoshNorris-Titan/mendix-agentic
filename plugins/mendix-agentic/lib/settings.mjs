// The one reader of a project's settings, .claude/mendix-project.json (SPB-109). Every hook, skill script and
// the hands-off runner reads a project's choices through here, so they all see the same defaults.
//
// The approved list and its defaults are SPB-099 section 2 (planning/reviews/spb-099-proposal.html), with the
// shapes that shipped before it kept (SPB-109 Gate 1): `outward.forbid` / `outward.label` for the wording
// limits, `identity.marker` for the checkout marker. A field a project doesn't set gets the default for an
// existing project; anything new defaults to off. The starter writes a new app's own values.
//
// readSettings(dir) returns the settings with every default filled in, in the same shape as the file, plus:
//   workspace     the folder holding .claude/mendix-project.json
//   checkoutDir   the checkout, resolved (default "main")
//   mprPath       the app file (`mpr`, else the only .mpr in the checkout), or null
//   raw           the file exactly as written
//   problems      fields set to a value of the wrong kind; each falls back to its default
// It returns null when there is no settings file, and { error } (no settings) when the file doesn't parse.
//
// On the command line (for skills and PowerShell scripts):
//   node lib/settings.mjs [--workspace <dir>]            every setting, as JSON
//   node lib/settings.mjs [--workspace <dir>] <a.b.c>    one field, as JSON
//   node lib/settings.mjs [--workspace <dir>] steps      the workflow's steps in order: key, name, skipped
//   node lib/settings.mjs [--workspace <dir>] floor      the safety floor and which named exceptions are in effect
//   node lib/settings.mjs [--workspace <dir>] review     the project facts every Gate 5 reviewer is handed, as text
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const SETTINGS_FILE = path.join(".claude", "mendix-project.json");

// The suite's seven gates, in order, and the skill that runs each.
export const STEPS = [
  { key: "understand", name: "Gate 1", skill: "gate-1-understand" },
  { key: "plan", name: "Gate 2", skill: "gate-2-plan" },
  { key: "mirror", name: "Gate 3", skill: "gate-3-mirror" },
  { key: "build", name: "Gate 4", skill: "gate-4-build" },
  { key: "review", name: "Gate 5", skill: "gate-5-review" },
  { key: "verify", name: "Gate 6", skill: "gate-6-verify" },
  { key: "summary", name: "Gate 7", skill: "gate-7-summary" },
];
// The steps a project may leave out. Gate 1 is where Josh approves the work, and the build, review, verify
// and summary steps are where the safety floor and his last look sit, so those always run.
export const SKIPPABLE = ["plan", "mirror"];

// The safety floor (SPB-099 section 3, core.md). A project's settings can't turn any of these off; the only
// loosenings are the named settings below, or Josh's word for one session.
export const FLOOR = [
  { id: "git", rule: "Destructive git commands are refused.", hooks: ["guard-git.mjs"], exceptions: [] },
  { id: "restore-point", rule: "A restore point is made before every model write.", hooks: ["before-write.mjs"], exceptions: [] },
  { id: "error-gate", rule: "A session can't finish while something it wrote hasn't passed the error check.", hooks: ["error-gate.mjs"], exceptions: [] },
  { id: "reviewers", rule: "Review agents can't write.", hooks: ["guard-reviewers.mjs"], exceptions: [] },
  // SPB-131. checkoutWrites.allowedPaths narrows where the second half applies; nothing loosens the first.
  { id: "command-writes", rule: "The command line never writes the model (mxcli, mx), and the shell never writes into the checkout outside checkoutWrites.allowedPaths.", hooks: ["guard-exec.mjs"], exceptions: [] },
  {
    id: "studio-pro-commit", rule: "No commit or push through the Studio Pro connection, except a hands-off run set to commit that way.",
    hooks: ["guard-handlers.mjs", "guard-git.mjs"],
    exceptions: [{ field: "autonomous.commitVia", value: "studio-pro", effect: "a hands-off run commits and pushes the app through Studio Pro's own Version Control (commit.mjs), never Claude over the connection" }],
  },
  // SPB-240. Raw git in the checkout stays read-only (guard-git); this is the one way in, and nothing loosens it.
  { id: "version-control", rule: "Claude commits, pushes, pulls or changes branch in the Mendix checkout only when Josh asks in his latest message, through version-control (vc.mjs); that message is the go-ahead.", hooks: ["guard-vc.mjs"], exceptions: [] },
  {
    id: "first-write", rule: "Before the first model write, the connection is proven to be this checkout's app and the checkout is proven current.",
    hooks: ["model-preflight.mjs", "after-page-write.mjs"],
    exceptions: [{ field: "preflight.enabled", value: false, effect: "the first-write checks and the page records are off" }],
  },
];

const DEFAULT_LABEL = "AI Generated Summary";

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
    "workflow.steps": { value: {}, kind: "steps" },
    "workflow.skip": { value: [], kind: "skip" },
    "workflow.mirror": { value: undefined, kind: "string" }, // filled in below: "mirror" when that folder exists
    "workflow.tests": { value: null, kind: "string" },
    "workflow.roleScreens": { value: false, kind: "boolean" },
    "review.pickLevel": { value: "after the build", kind: ["after the build", "plan"] },
    "review.planCritic": { value: true, kind: "boolean" },
    "naming.rules": { value: null, kind: "string" },
    // The house style a project follows (SPB-111): "starter" for an app the starter made, whose model, security,
    // runtime and styling rules are studio-pro-authoring/reference/starter-house-style.md. Unset: none.
    conventions: { value: null, kind: ["starter"] },
    // Standard Mendix mode (SPB-149): true has the suite build with Mendix's own widgets, Data grid 2 for tables and
    // the stock and Marketplace widgets for the rest (studio-pro-authoring/reference/pages.md, "Standard Mendix
    // mode"), and stops treating their use as a deviation. Off: hand-built tables (grid-tables.md), as before.
    // The Data grid 2 styling checks run the same either way.
    standardMendixMode: { value: false, kind: "boolean" },
    // Where the project's list of emails lives, relative to the workspace (SPB-144). Unset: the starter's
    // docs/email-catalog.md for a starter-style project, otherwise none, and the reviewer skips its email-list row.
    "docs.emailCatalog": { value: null, kind: "string" },
    // Agent files the project keeps inside its checkout on purpose, relative to the checkout (SPB-143: Titan Time
    // tracks .claude and CLAUDE.md in its app repo). The workspace doctor shows them instead of warning, and the
    // reviewer is told; any other agent file in the checkout is still a stray.
    keepInCheckout: { value: [], kind: "strings" },
    "lint.enabled": { value: false, kind: "boolean" },
    "lint.register": { value: "docs/lint-register.md", kind: "string" },
    // Modules every lint run leaves out (SPB-112): System is Mendix's own, never the project's.
    "lint.exclude": { value: ["System"], kind: "strings" },
    allowRunApp: { value: false, kind: "boolean" },
    "backup.autoPush": { value: false, kind: "boolean" },
    // Repositories, relative to the workspace, where the git guard lets a change through without asking
    // (SPB-137: Titan Time's test and mirror repos, where its unattended e2e loop commits). Never a Mendix repo.
    "git.freeRepos": { value: [], kind: "strings" },
    // Folders inside the checkout, relative to it, that a Bash or PowerShell command may write (SPB-131: Titan Time
    // edits its theme there). Everywhere else in a checkout the shell's writes are refused (hooks/guard-exec.mjs).
    "checkoutWrites.allowedPaths": { value: [], kind: "strings" },
    // Unit tests (SPB-129). tests.unit false: the project has none, and no step writes, proposes or runs them.
    // tests.unitFolder: "<Module>/<folder path>" where they sit in the model (the starter's is Core/995. Unit Tests).
    "tests.unit": { value: true, kind: "boolean" },
    "tests.unitFolder": { value: null, kind: "unitFolder" },
    // false: a hands-off run never adds a new end-to-end spec (it may still fix one it broke). Titan Time's rule.
    "tests.newEndToEnd": { value: true, kind: "boolean" },
    // The project's own checks before a commit (SPB-129), run in order after lint by
    // pre-commit-check/scripts/project-checks.mjs: { "name", "run" (a shell command), "cwd" (relative to the
    // workspace; default the workspace) }. Any check that exits non-zero stops the commit.
    "preCommit.checks": { value: [], kind: "checks" },
    // The board's To Do column is picked by jira.project and jira.todo (next-ticket). jira.board was on the
    // approved list, but no step needs a board id, so it was taken off (SPB-125).
    "jira.site": { value: "", kind: "text" },
    "jira.project": { value: "", kind: "text" },
    "jira.server": { value: "atlassian", kind: "string" },
    "jira.cloudId": { value: null, kind: "string" },
    "jira.todo": { value: null, kind: "string" },
    // The project's own list of what to do next (SPB-146), read by next-task: a file in the workspace, filled by the
    // project's own rules ("Next-task list" in its rule files). from "jira": the list is the board's To Do
    // column, and next-task hands over to next-ticket.
    "nextTask.from": { value: "list", kind: ["list", "jira"] },
    "nextTask.list": { value: "docs/next-tasks.md", kind: "string" },
    "commits.ticketKey": { value: true, kind: "boolean" },
    "outward.forbid": { value: [], kind: "strings" },
    "outward.label": { value: DEFAULT_LABEL, kind: "string" },
    "cloud.appId": { value: null, kind: "string" },
    "cloud.subdomain": { value: null, kind: "string" },
    "cloud.environments.dev": { value: "Development", kind: "string" },
    "cloud.environments.production": { value: null, kind: "string" },
    "cloud.proofOnDev": { value: false, kind: "boolean" },
    "screenDemo.dir": { value: path.join(home, "Desktop", "artifacts", "recordings"), kind: "string" },
    // What screen-demo records (SPB-128): the local run, the design mirror (recorded at Gate 3's hand-off; the
    // project's mirror dev server on mirrorPort), or cloud dev (dev.url, signed in through dev's own sign-in page).
    "screenDemo.target": { value: "app", kind: ["app", "mirror", "dev"] },
    "screenDemo.mirrorPort": { value: 5173, kind: "port" },
    "screenDemo.dev.url": { value: null, kind: "string" },
    "screenDemo.dev.signInPath": { value: "/login.html", kind: "string" },
    "screenDemo.dev.usernameField": { value: "#usernameInput", kind: "string" },
    "screenDemo.dev.passwordField": { value: "#passwordInput", kind: "string" },
    "screenDemo.dev.signInButton": { value: "#loginButton", kind: "string" },
    "screenDemo.dev.passwordEnv": { value: "MX_DEV_PASSWORD", kind: "string" },
    // Test accounts that may press buttons that change data on dev; for everyone else a demo there only looks.
    "screenDemo.dev.changeAccounts": { value: [], kind: "strings" },
    "preflight.enabled": { value: true, kind: "boolean" },
    "preflight.whenBehind": { value: "stop", kind: ["stop", "warn"] },
    reservedPorts: { value: [], kind: "ports" },
    // The branch the checkout should be on (SPB-112): checkout-current and the launcher warn on another.
    branch: { value: "main", kind: "string" },
    // Josh's own Studio Pro launch (open-studio-pro, SPB-112): extra arguments, and the free memory it needs.
    // A hands-off run keeps its own autonomous.studioProArgs.
    "launch.args": { value: [], kind: "strings" },
    "launch.minFreeRamGB": { value: 1.5, kind: "number" },
    // Open the app in Studio Pro when a new session starts and it isn't answering (SPB-250, hooks/open-on-start.mjs).
    "launch.onSessionStart": { value: true, kind: "boolean" },
    // Read before SPB-109 and kept: where Gate 1's summary goes (SPB-106), the Studio Pro install a run uses
    // (default C:/Program Files/Mendix/<studioProVersion>, config.mjs), the log environment (check-logs) and
    // the suite version the project records (upgrade-suite).
    "gate1.output": { value: "chat", kind: ["chat", "page"] },
    "mirror.mendixInstall": { value: null, kind: "string" },
    // Read by the mirror's engine (mirror/template/src/config.ts, SPB-126); listed here so they are checked and documented.
    "mirror.modules": { value: [], kind: "strings" },
    "mirror.extraPages": { value: [], kind: "strings" },
    "mirror.defaultRole": { value: null, kind: "string" },
    "mirror.plannedRoles": { value: [], kind: "strings" },
    "mirror.corpusFolders": { value: [], kind: "strings" },
    "mirror.stylingFastLane": { value: true, kind: "boolean" },
    "mirror.remote": { value: true, kind: "boolean" },
    // The mirror's three sizes of check (SPB-164): the milestone scripts/verify.mjs enforces through, and the
    // nightly run, a scheduled job on this machine (mirror/nightly.mjs) that is off until a project turns it on.
    "mirror.verifyThrough": { value: "M5", kind: ["M1", "M2", "M3", "M4", "M5"] },
    "mirror.nightly": { value: false, kind: "boolean" },
    "mirror.nightlyTime": { value: "02:00", kind: "time" },
    "cloud.logEnvironment": { value: null, kind: "string" },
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
  time: (v) => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v),
  port: isPort,
  number: (v) => typeof v === "number" && Number.isFinite(v) && v >= 0,
  ports: (v) => Array.isArray(v) && v.every(isPort),
  strings: (v) => Array.isArray(v) && v.every(nonEmpty),
  marker: (v) => isObj(v) && nonEmpty(v.path) && (v.contains === undefined || typeof v.contains === "string"),
  steps: (v) => isObj(v) && Object.entries(v).every(([k, n]) => STEPS.some((s) => s.key === k) && nonEmpty(n)),
  skip: (v) => Array.isArray(v) && v.every((k) => SKIPPABLE.includes(k)),
  unitFolder: (v) => nonEmpty(v) && /^[^/\\]+[/\\]\S/.test(v.trim()),
  checks: (v) => Array.isArray(v) && v.every((c) => isObj(c) && nonEmpty(c.name) && nonEmpty(c.run) && (c.cwd === undefined || nonEmpty(c.cwd))),
};
const valid = (kind, v) => (Array.isArray(kind) ? kind.includes(v) : KINDS[kind](v));
const describeKind = (kind) => (Array.isArray(kind) ? kind.map((k) => JSON.stringify(k)).join(" or ") : {
  string: "a non-empty text", text: "a text", number: "a number", boolean: "true or false", time: "a time, \"HH:MM\"", port: "a port number", ports: "a list of port numbers",
  strings: "a list of non-empty texts", marker: '{ "path", "contains" }', steps: `names for ${STEPS.map((s) => s.key).join(", ")}`,
  skip: `a list of ${SKIPPABLE.join(", ")}`,
  unitFolder: '"<Module>/<folder path>", for example "Core/995. Unit Tests"', checks: 'a list of { "name", "run", "cwd" }',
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

// The workspace for a command: the nearest folder up from `start` with a settings file.
export function findWorkspace(start = process.env.CLAUDE_PROJECT_DIR || process.cwd()) {
  for (let dir = path.resolve(start); ; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, SETTINGS_FILE))) return dir;
    if (path.dirname(dir) === dir) return null;
  }
}

// The settings for one parsed file. Exported for tests and for code that already holds the parsed file.
export function normalize(raw, workspace, { home = os.homedir() } = {}) {
  const s = structuredClone(isObj(raw) ? raw : {});
  const problems = [];
  for (const [field, { value, kind }] of Object.entries(defaults(home))) {
    const given = getPath(raw, field);
    // a parent set to something that isn't a block ("backup": true) hides the field: say so, once per parent
    const parts = field.split(".");
    for (let i = 1; i < parts.length; i++) {
      const parent = parts.slice(0, i).join(".");
      const v = getPath(raw, parent);
      const msg = `${parent} in ${SETTINGS_FILE.replace(/\\/g, "/")} must be a block ({ ... }); using the defaults for its fields`;
      if (v !== undefined && v !== null && !isObj(v) && !problems.includes(msg)) problems.push(msg);
    }
    if (given === undefined || given === null) {
      if (value !== undefined) setPath(s, field, structuredClone(value));
    } else if (!valid(kind, given)) {
      problems.push(`${field} in ${SETTINGS_FILE.replace(/\\/g, "/")} must be ${describeKind(kind)}; using the default`);
      setPath(s, field, structuredClone(value ?? null));
    }
  }
  if (getPath(raw, "workflow.mirror") == null) {
    s.workflow.mirror = workspace && fs.existsSync(path.join(workspace, "mirror")) ? "mirror" : null;
  }
  s.workspace = workspace;
  s.checkoutDir = workspace ? path.resolve(workspace, s.checkout) : null;
  s.mirrorDir = workspace && s.workflow.mirror ? path.resolve(workspace, s.workflow.mirror) : null;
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
// Same reading as studio-agentic's auto-push (SAG-039, SAG-045), for mendix-agentic SPB-262.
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

// Where the project's next-task list lives: { path (absolute), rel, from, exists } (SPB-146).
export function nextTaskList(s) {
  const nt = (s && s.nextTask) || {};
  const rel = nt.list || "docs/next-tasks.md";
  const abs = s && s.workspace ? path.resolve(s.workspace, rel) : rel;
  return { path: abs, rel, from: nt.from || "list", exists: s && s.workspace ? fs.existsSync(abs) : null };
}

// What every Gate 5 reviewer is handed about the project (SPB-144): its house style, its own rule files (which
// win over the reviewer's defaults, core.md "Which rules win"), its naming rules, its unit tests, where its email
// list is, the agent files it keeps in its checkout (SPB-143), and any setting written wrongly (it fell back to its default, so the facts may not be what was meant).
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
  // Only when on (SPB-149), so a project that doesn't set it gets the brief it always had.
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

// The workflow's steps in order, each with the project's name for it and whether the project skips it.
export function steps(s) {
  const names = (s && s.workflow && s.workflow.steps) || {};
  const skip = new Set((s && s.workflow && s.workflow.skip) || []);
  return STEPS.map((st) => ({ ...st, name: names[st.key] || st.name, skipped: skip.has(st.key) }));
}

// The named exceptions to the safety floor this project has in effect.
export function floorExceptions(s) {
  const out = [];
  for (const f of FLOOR) {
    for (const x of f.exceptions) if (getPath(s, x.field) === x.value) out.push({ floor: f.id, ...x });
  }
  return out;
}

// One plain line per thing a session should hear about this project's settings: renamed or skipped steps,
// floor exceptions in effect, and fields set to a value of the wrong kind. Empty when there is nothing to say.
export function sessionNotes(s) {
  if (!s || s.error) return s && s.error ? [`mendix-agentic: ${s.error}. Hooks that need it treat this as no project.`] : [];
  const lines = [];
  const st = steps(s);
  const renamed = st.filter((x) => s.raw && s.raw.workflow && s.raw.workflow.steps && s.raw.workflow.steps[x.key]);
  const skipped = st.filter((x) => x.skipped);
  if (renamed.length || skipped.length) {
    // steps the project gives one name (Titan Time's "Gate 1" is both understand and plan) read as one
    const groups = [];
    for (const x of st.filter((y) => !y.skipped)) {
      const last = groups.at(-1);
      if (last && last.name === x.name) last.keys.push(x.key);
      else groups.push({ name: x.name, keys: [x.key] });
    }
    const order = groups.map((g) => `${g.name} (${g.keys.join(", ")})`).join(" → ");
    // A skipped step is named by its key, never the suite's default gate number: in a project that renumbers
    // its gates that number can be a step that runs (SPB-154: "the plan step (Gate 2)" where Gate 2 is the
    // mirror). The project's own name for it is added only when no step that runs shares it.
    const running = new Set(groups.map((g) => g.name));
    const skipName = (x) => `the ${x.key} step${x.name !== STEPS.find((y) => y.key === x.key).name && !running.has(x.name) ? ` ("${x.name}")` : ""}`;
    lines.push(`This project's workflow: ${order}.${skipped.length ? ` It leaves out ${skipped.map(skipName).join(" and ")}: go straight on to the next step, and don't write or wait for what the skipped step produces.` : ""} Call each step by the project's name for it.`);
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
  if (floorExceptions(s).some((x) => x.floor === "first-write")) {
    lines.push("Safety floor: this project switches off the first-write checks (preflight.enabled: false), so nothing proves the Studio Pro connection is this checkout's app or that the checkout is current before a write. Check by hand before writing.");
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
