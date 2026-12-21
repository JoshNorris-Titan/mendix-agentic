// lib/private-constants.mjs (SPB-125): private constants with no value in the active run configuration, an error to
// Studio Pro (CE7159) that mx check doesn't see, named before a commit (vc.mjs, lib/direct-vc.mjs) with the fix.
// Each test builds a fixture app (an .mpr with mprcontents, or an MPR v1 .mpr) and a stand-in Settings.sqlite in the
// OS temp folder, shaped like what Studio Pro 11.17.0 and 11.12.2 keep (seen on studio-box-2, 2026-12-21).
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { checkPrivateConstants, readConfigurations, readStored, judge, describe, dpapiStates, secretKey } from "../lib/private-constants.mjs";
import { checkBefore } from "../lib/direct-vc.mjs";
import { readSettings } from "../lib/settings.mjs";
import { removeTemp } from "./temp-helpers.mjs";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const LIB = path.join(PLUGIN, "lib", "private-constants.mjs");
const VC = path.join(PLUGIN, "skills", "version-control", "scripts", "vc.mjs");

// ---- a small BSON writer, enough for a Settings$ProjectSettings unit ----------------------------------------------
function bson(doc, isArray = false) {
  const parts = [];
  const entries = isArray ? doc.map((v, i) => [String(i), v]) : Object.entries(doc);
  for (const [k, v] of entries) {
    const key = Buffer.from(k + "\0", "utf8");
    if (typeof v === "string") { const s = Buffer.from(v + "\0", "utf8"); const l = Buffer.alloc(4); l.writeInt32LE(s.length); parts.push(Buffer.from([2]), key, l, s); }
    else if (typeof v === "number") { const b = Buffer.alloc(4); b.writeInt32LE(v); parts.push(Buffer.from([16]), key, b); }
    else if (typeof v === "boolean") parts.push(Buffer.from([8]), key, Buffer.from([v ? 1 : 0]));
    else if (v === null) parts.push(Buffer.from([10]), key);
    else if (Array.isArray(v)) parts.push(Buffer.from([4]), key, bson(v, true));
    else parts.push(Buffer.from([3]), key, bson(v));
  }
  const body = Buffer.concat(parts);
  const len = Buffer.alloc(4); len.writeInt32LE(body.length + 5);
  return Buffer.concat([len, body, Buffer.from([0])]);
}
const shared = (constant, value) => ({ $ID: `sv-${constant}`, $Type: "Settings$ConstantValue", ConstantId: constant, SharedOrPrivateValue: { $ID: `s-${constant}`, $Type: "Settings$SharedValue", Value: value } });
const priv = (constant) => ({ $ID: `pv-${constant}`, $Type: "Settings$ConstantValue", ConstantId: constant, SharedOrPrivateValue: { $ID: `p-${constant}`, $Type: "Settings$PrivateValue" } });
const config = (id, name, values) => ({ $ID: id, $Type: "Settings$ServerConfiguration", Name: name, ConstantValues: [3, ...values], HttpPortNumber: 8080 });
const projectSettings = (configs) => ({
  $ID: "ps-1", $Type: "Settings$ProjectSettings",
  Settings: [2, { $ID: "m-1", $Type: "Settings$ModelSettings", AfterStartupMicroflow: "" }, { $ID: "cs-1", $Type: "Settings$ConfigurationSettings", Configurations: [3, ...configs] }],
});
const CONFIGS = [
  config("cfg-default", "Default", [priv("Core.CONST_TestAccountPassword"), shared("Core.CONST_IsTestEnv", "True"), priv("UnitTesting.RemoteApiPassword")]),
  config("cfg-acc", "Acceptance", [priv("Core.CONST_ApiKey")]),
];

// an app folder: App.mpr (SQLite, as Studio Pro writes it) and, for MPR v2, the unit under mprcontents
function makeApp(dir, { v1 = false, configs = CONFIGS, version = "11.17.0" } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const mpr = path.join(dir, "App.mpr");
  const db = new DatabaseSync(mpr);
  db.exec("CREATE TABLE _MetaData (_FormatVersion INTEGER, _ProductVersion TEXT, _BuildVersion TEXT, _SchemaHash TEXT)");
  db.prepare("INSERT INTO _MetaData VALUES (?, ?, ?, ?)").run(v1 ? 1 : 2, version, "1", "x");
  const unit = bson(projectSettings(configs));
  if (v1) {
    db.exec("CREATE TABLE Unit (UnitID BLOB PRIMARY KEY NOT NULL, ContainerID BLOB, ContainmentName TEXT, Contents BLOB)");
    db.prepare("INSERT INTO Unit VALUES (?, ?, ?, ?)").run(Buffer.alloc(16, 1), null, "", unit);
    db.prepare("INSERT INTO Unit VALUES (?, ?, ?, ?)").run(Buffer.alloc(16, 2), null, "", bson({ $ID: "x", $Type: "Projects$ModuleImpl", Name: "Core" }));
  } else {
    db.exec("CREATE TABLE Unit (UnitID BLOB PRIMARY KEY NOT NULL, ContainerID BLOB, ContainmentName TEXT, TreeConflict LONG, ContentsHash TEXT, ContentsConflicts TEXT)");
    const at = path.join(dir, "mprcontents", "4e", "70");
    fs.mkdirSync(at, { recursive: true });
    fs.writeFileSync(path.join(at, "4e70063d-53e1-477a-ab92-6b763330c293.mxunit"), unit);
    fs.writeFileSync(path.join(at, "another.mxunit"), bson({ $ID: "y", $Type: "Projects$ModuleImpl", Name: "Core" }));
  }
  db.close();
  return mpr;
}

// a stand-in Settings.sqlite: entries = { "<mpr path as Studio Pro keyed it>": { active, secrets } }
function makeSettings(file, version, entries) {
  const db = new DatabaseSync(file);
  db.exec("CREATE TABLE ModelerSettings (Version TEXT PRIMARY KEY NOT NULL, Settings TEXT NOT NULL)");
  db.exec("CREATE TABLE GlobalSettings (Name TEXT PRIMARY KEY NOT NULL, Value TEXT NOT NULL)");
  const pss = Object.fromEntries(Object.entries(entries).map(([k, e]) => [k, { ActiveConfigurationID: e.active ?? "", CurrentLanguageCode: "en_US", Secrets: e.secrets ?? {}, AppTrustSettings: { IsTrusted: false } }]));
  db.prepare("INSERT INTO ModelerSettings VALUES (?, ?)").run(version, JSON.stringify({ SerializationVersion: 1, ProjectSpecificSettings: pss, McpServerPort: 7800 }));
  db.prepare("INSERT INTO ModelerSettings VALUES (?, ?)").run("11.12.6", JSON.stringify({ ProjectSpecificSettings: {} }));
  db.close();
}

function fixture(opts = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "spb125-"));
  const mpr = makeApp(path.join(root, "app"), opts);
  const file = path.join(root, "Settings.sqlite");
  return { root, mpr, file, done: () => removeTemp(root) };
}
// a stand-in decrypter: every blob reads as `word`, or by blob text
const reads = (map) => (blobs) => blobs.map((b) => map[b] ?? "ok");
const K = (c) => secretKey("Default", c);

test("the model half: each configuration's private constants, from mprcontents and from an MPR v1 file", () => {
  for (const v1 of [false, true]) {
    const f = fixture({ v1 });
    try {
      const configs = readConfigurations(f.mpr);
      assert.deepEqual(configs, [
        { id: "cfg-default", name: "Default", privates: ["Core.CONST_TestAccountPassword", "UnitTesting.RemoteApiPassword"] },
        { id: "cfg-acc", name: "Acceptance", privates: ["Core.CONST_ApiKey"] },
      ], v1 ? "MPR v1" : "MPR v2");
    } finally { f.done(); }
  }
});

test("no value stored on this machine: both named, in the first configuration when none is active, with the fix", () => {
  const f = fixture();
  try {
    makeSettings(f.file, "11.17.0", { [f.mpr.replace(/\\/g, "/")]: { active: "" } });
    const r = checkPrivateConstants({ mpr: f.mpr, version: "11.17.0", file: f.file, decrypt: reads({}) });
    assert.equal(r.checked, true);
    assert.equal(r.config, "Default");
    assert.equal(r.assumedActive, true);
    assert.deepEqual(r.missing, [{ constant: "Core.CONST_TestAccountPassword", why: "none" }, { constant: "UnitTesting.RemoteApiPassword", why: "none" }]);
    const text = r.lines.join("\n");
    assert.match(text, /PRIVATE CONSTANTS WITHOUT A VALUE in the active run configuration 'Default'/);
    assert.match(text, /CE7159/);
    assert.match(text, /- Core\.CONST_TestAccountPassword: no value is stored/);
    assert.match(text, /How to fix: in Studio Pro 11\.17\.0, App > Settings > Configurations > 'Default' > Edit > Constants/);
    assert.match(text, /private-value\.ps1/);
  } finally { f.done(); }
});

test("an app Studio Pro has never opened (no entry, no row for the version, no Settings.sqlite) has no values", () => {
  const f = fixture();
  try {
    assert.deepEqual(checkPrivateConstants({ mpr: f.mpr, version: "11.17.0", file: f.file }).missing.map((m) => m.why), ["none", "none"]);
    makeSettings(f.file, "11.15.0", { [f.mpr]: { secrets: { [K("Core.CONST_TestAccountPassword")]: "blob" } } });
    assert.equal(checkPrivateConstants({ mpr: f.mpr, version: "11.17.0", file: f.file }).missing.length, 2, "another version's values don't count");
  } finally { f.done(); }
});

test("values stored and readable: nothing missing; a value this Windows user can't decrypt or an empty one counts as missing", () => {
  const f = fixture();
  try {
    makeSettings(f.file, "11.17.0", { [f.mpr]: { active: "cfg-default", secrets: { [K("Core.CONST_TestAccountPassword")]: "good", [K("UnitTesting.RemoteApiPassword")]: "good2" } } });
    const ok = checkPrivateConstants({ mpr: f.mpr, version: "11.17.0", file: f.file, decrypt: reads({}) });
    assert.deepEqual(ok.missing, []);
    assert.deepEqual(ok.ok, ["Core.CONST_TestAccountPassword", "UnitTesting.RemoteApiPassword"]);
    assert.equal(ok.assumedActive, false);
    assert.match(ok.lines[0], /every private constant in configuration 'Default' has a value/);
    const bad = checkPrivateConstants({ mpr: f.mpr, version: "11.17.0", file: f.file, decrypt: reads({ good: "bad", good2: "empty" }) });
    assert.deepEqual(bad.missing, [{ constant: "Core.CONST_TestAccountPassword", why: "unreadable" }, { constant: "UnitTesting.RemoteApiPassword", why: "empty" }]);
    assert.match(bad.lines.join("\n"), /can't read it \(it was set on another machine/);
    // a blob that couldn't be tested (off Windows, PowerShell missing) counts as there: never a false refusal
    assert.deepEqual(checkPrivateConstants({ mpr: f.mpr, version: "11.17.0", file: f.file, decrypt: reads({ good: "unknown", good2: "unknown" }) }).missing, []);
  } finally { f.done(); }
});

test("the active configuration is Studio Pro's ActiveConfigurationID: only its private constants count", () => {
  const f = fixture();
  try {
    makeSettings(f.file, "11.17.0", { [f.mpr]: { active: "cfg-acc", secrets: {} } });
    const r = checkPrivateConstants({ mpr: f.mpr, version: "11.17.0", file: f.file, decrypt: reads({}) });
    assert.equal(r.config, "Acceptance");
    assert.deepEqual(r.missing, [{ constant: "Core.CONST_ApiKey", why: "none" }]);
    // a value under another configuration's name doesn't count for this one
    fs.rmSync(f.file);
    makeSettings(f.file, "11.17.0", { [f.mpr]: { active: "cfg-acc", secrets: { [K("Core.CONST_ApiKey")]: "b" } } });
    assert.deepEqual(checkPrivateConstants({ mpr: f.mpr, version: "11.17.0", file: f.file, decrypt: reads({}) }).missing, [{ constant: "Core.CONST_ApiKey", why: "none" }]);
    // an id that names no configuration (deleted since) falls back to the first one
    fs.rmSync(f.file);
    makeSettings(f.file, "11.17.0", { [f.mpr]: { active: "gone" } });
    assert.equal(checkPrivateConstants({ mpr: f.mpr, version: "11.17.0", file: f.file, decrypt: reads({}) }).config, "Default");
  } finally { f.done(); }
});

test("every spelling of the app's path is read; a value under only some of them is a note, not a refusal", () => {
  const f = fixture();
  try {
    const back = f.mpr.replace(/\//g, "\\"), fwd = f.mpr.replace(/\\/g, "/").toUpperCase();
    makeSettings(f.file, "11.17.0", {
      [back]: { active: "cfg-default", secrets: { [K("Core.CONST_TestAccountPassword")]: "a", [K("UnitTesting.RemoteApiPassword")]: "b" } },
      [fwd]: { active: "" },
      "C:/elsewhere/App.mpr": { secrets: { [K("Core.CONST_TestAccountPassword")]: "c" } },
    });
    assert.equal(readStored("11.17.0", f.mpr, { file: f.file }).length, 2, "the other app's entry isn't read");
    const r = checkPrivateConstants({ mpr: f.mpr, version: "11.17.0", file: f.file, decrypt: reads({}) });
    assert.deepEqual(r.missing, []);
    assert.equal(r.partial.length, 2);
    assert.match(r.lines.join("\n"), /note: Core\.CONST_TestAccountPassword's value is stored only under/);
  } finally { f.done(); }
});

test("a check that can't run says why and refuses nothing (no app file, an app file that isn't SQLite)", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "spb125-"));
  try {
    assert.equal(checkPrivateConstants({ mpr: path.join(root, "none.mpr"), version: "11.17.0" }).checked, false);
    fs.writeFileSync(path.join(root, "Demo.mpr"), "index");
    const r = checkPrivateConstants({ mpr: path.join(root, "Demo.mpr"), version: "11.17.0", file: path.join(root, "S.sqlite") });
    assert.equal(r.checked, false);
    assert.ok(r.reason);
  } finally { removeTemp(root); }
});

test("a value is never printed: describe names constants only", () => {
  const lines = describe({ config: "Default", assumedActive: false, missing: [{ constant: "A.B", why: "unreadable" }], ok: [], partial: [] }, { version: "11.17.0", mpr: "C:/x/App.mpr" });
  assert.ok(!lines.join("\n").includes("SECRET"));
  assert.equal(judge([], []).config, null);
});

test("DPAPI: a blob this Windows user made reads as ok, one from elsewhere as bad; nothing but those words comes back", { skip: process.platform !== "win32" }, () => {
  const mine = execFileSync("powershell", ["-NoProfile", "-NonInteractive", "-Command",
    "Add-Type -AssemblyName System.Security; [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::UTF8.GetBytes('spb125-fixture-value'), $null, 'CurrentUser'))"], { encoding: "utf8" }).trim();
  const foreign = Buffer.from("not a DPAPI blob from this machine").toString("base64");
  assert.deepEqual(dpapiStates([mine, foreign]), ["ok", "bad"]);
  assert.deepEqual(dpapiStates([]), []);
});

test("the command line: exit 1 naming them for a workspace whose values are missing, 0 once they're there", { skip: process.platform !== "win32" }, () => {
  const f = fixture();
  try {
    const ws = path.dirname(path.dirname(f.mpr));
    fs.mkdirSync(path.join(ws, ".claude"), { recursive: true });
    fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "Fixture", checkout: "app", mpr: "App.mpr", studioProVersion: "11.17.0" }));
    const local = path.join(ws, "local");
    fs.mkdirSync(path.join(local, "Mendix"), { recursive: true });
    const run = () => spawnSync("node", [LIB, "--workspace", ws], { encoding: "utf8", env: { ...process.env, LOCALAPPDATA: local } });
    let r = run();
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout, /UnitTesting\.RemoteApiPassword: no value is stored/);
    const blob = (v) => execFileSync("powershell", ["-NoProfile", "-NonInteractive", "-Command",
      `Add-Type -AssemblyName System.Security; [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::UTF8.GetBytes('${v}'), $null, 'CurrentUser'))`], { encoding: "utf8" }).trim();
    makeSettings(path.join(local, "Mendix", "Settings.sqlite"), "11.17.0", { [f.mpr]: { secrets: { [K("Core.CONST_TestAccountPassword")]: blob("one"), [K("UnitTesting.RemoteApiPassword")]: blob("two") } } });
    r = run();
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /every private constant in configuration 'Default' has a value/);
    assert.ok(!/one|two/.test(r.stdout.replace(/configuration|Core|Account|RemoteApi/g, "")), "no value printed");
  } finally { f.done(); }
});

test("direct-vc: a vc_commit is denied naming the constants; a push isn't checked; a check that can't run is a note", () => {
  const f = fixture();
  try {
    const ws = path.dirname(path.dirname(f.mpr));
    const app = path.dirname(f.mpr);
    const server = path.join(ws, "server.git");
    const git = (cwd, ...a) => execFileSync("git", ["-C", cwd, ...a], { encoding: "utf8" }).trim();
    git(ws, "init", "-q", "--bare", "-b", "main", server);
    git(app, "init", "-q", "-b", "main");
    git(app, "config", "user.email", "t@example.com"); git(app, "config", "user.name", "Test");
    git(app, "add", "-A"); git(app, "commit", "-q", "-m", "init");
    git(app, "remote", "add", "origin", server); git(app, "push", "-q", "-u", "origin", "main");
    fs.mkdirSync(path.join(ws, ".claude"), { recursive: true });
    fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "Fixture", checkout: "app", mpr: "App.mpr", studioProVersion: "11.17.0" }));
    const project = readSettings(ws);
    const absent = () => ({ state: "absent", detail: "no box" });
    makeSettings(f.file, "11.17.0", { [f.mpr]: { active: "" } });
    const privates = (a) => checkPrivateConstants({ ...a, file: f.file, decrypt: reads({}) });
    const r = checkBefore({ handler: "vc_commit", payload: { message: "TT-1: totals" }, project, signIn: absent, privates });
    assert.equal(r.ok, false);
    assert.match(r.reason, /PRIVATE CONSTANTS WITHOUT A VALUE.*'Default'/);
    assert.match(r.reason, /Core\.CONST_TestAccountPassword/);
    assert.match(r.reason, /How to fix/);
    const cant = checkBefore({ handler: "vc_commit", payload: { message: "TT-1: totals" }, project, signIn: absent, privates: () => ({ checked: false, reason: "no app file" }) });
    assert.equal(cant.ok, true);
    assert.ok(cant.notes.some((n) => /couldn't check the private constants \(no app file\)/.test(n)));
    let called = false;
    fs.writeFileSync(path.join(app, "x.txt"), "x"); git(app, "add", "-A"); git(app, "commit", "-q", "-m", "local");
    const push = checkBefore({ handler: "vc_push", payload: {}, project, signIn: absent, privates: () => { called = true; return { checked: true, missing: [{ constant: "A.B", why: "none" }], lines: ["x"] }; } });
    assert.equal(push.ok, true);
    assert.equal(called, false, "a push commits nothing, so isn't checked");
  } finally { f.done(); }
});

test("vc.mjs checks before a commit and before the local commit a pull makes, ahead of announce() (his ask given back)", () => {
  const src = fs.readFileSync(VC, "utf8");
  assert.match(src, /import \{ checkPrivateConstants \} from "\.\.\/\.\.\/\.\.\/lib\/private-constants\.mjs"/);
  const commitAt = src.indexOf('if (step === "commit") {');
  const pullAt = src.indexOf('} else if (step === "pull") {');
  const c = src.indexOf('privateConstantsFirst("committed")', commitAt);
  assert.ok(c > commitAt && c < src.indexOf("announce(", commitAt), "commit: checked before announce");
  const p = src.indexOf("privateConstantsFirst(\"committed and the pull didn't run\")", pullAt);
  assert.ok(p > pullAt && p < src.indexOf("announce(", pullAt), "pull: checked before announce");
  // a check that can't run is a note, never a refusal
  assert.match(src, /if \(!r\.checked\) \{ console\.log\(`note: couldn't check the private constants/);
});
