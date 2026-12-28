// lib/private-constants.mjs (SPB-125): private constants with no value in the active run configuration, an error to
// Studio Pro (CE7159) that mx check doesn't see, named before a commit (vc.mjs, lib/direct-vc.mjs, commit.mjs) with the
// fix. Each test builds a fixture app (an .mpr with mprcontents, or an MPR v1 .mpr) and a stand-in Settings.sqlite in
// the OS temp folder, shaped like what Studio Pro 11.17.0 and 11.12.2 keep (seen on studio-box-2, 2026-12-21). No test
// reads this machine's own Settings.sqlite: in-process calls name the stand-in, and child processes get a temp
// LOCALAPPDATA.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { checkPrivateConstants, readConfigurations, readStored, judge, describe, dpapiStates, secretKey, STUDIO_PRO_ENTROPY, LOOK_TIMEOUT_MS } from "../lib/private-constants.mjs";
import { checkBefore } from "../lib/direct-vc.mjs";
import { readSettings } from "../lib/settings.mjs";
import { removeTemp, stopChild } from "./temp-helpers.mjs";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const LIB = path.join(PLUGIN, "lib", "private-constants.mjs");
const VC = path.join(PLUGIN, "skills", "version-control", "scripts", "vc.mjs");
const COMMIT = path.join(PLUGIN, "skills", "autonomous", "scripts", "commit.mjs");
const WIN = process.platform === "win32";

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
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.rmSync(file, { force: true });
  const db = new DatabaseSync(file);
  db.exec("CREATE TABLE ModelerSettings (Version TEXT PRIMARY KEY NOT NULL, Settings TEXT NOT NULL)");
  db.exec("CREATE TABLE GlobalSettings (Name TEXT PRIMARY KEY NOT NULL, Value TEXT NOT NULL)");
  const pss = Object.fromEntries(Object.entries(entries).map(([k, e]) => [k, { ActiveConfigurationID: e.active ?? "cfg-default", CurrentLanguageCode: "en_US", Secrets: e.secrets ?? {}, AppTrustSettings: { IsTrusted: false } }]));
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
// a stand-in decrypter: every blob reads as "ok", or the word its text maps to
const reads = (map) => (blobs) => blobs.map((b) => map[b] ?? "ok");
const K = (c, cfg = "Default") => secretKey(cfg, c);
// a DPAPI blob as Studio Pro makes it (this Windows user, Studio Pro's entropy), or with no entropy
function protect(value, { entropy = true } = {}) {
  const e = entropy ? `[byte[]](${STUDIO_PRO_ENTROPY.join(",")})` : "$null";
  return execFileSync("powershell", ["-NoProfile", "-NonInteractive", "-Command",
    `Add-Type -AssemblyName System.Security; [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::UTF8.GetBytes([Console]::In.ReadToEnd()), ${e}, 'CurrentUser'))`], { input: value, encoding: "utf8" }).trim();
}
const check = (f, extra = {}) => checkPrivateConstants({ mpr: f.mpr, version: "11.17.0", file: f.file, openAs: null, decrypt: reads({}), ...extra });

test("the model half: each configuration's private constants, from mprcontents and from an MPR v1 file", () => {
  for (const v1 of [false, true]) {
    const f = fixture({ v1 });
    try {
      assert.deepEqual(readConfigurations(f.mpr), [
        { id: "cfg-default", name: "Default", privates: ["Core.CONST_TestAccountPassword", "UnitTesting.RemoteApiPassword"] },
        { id: "cfg-acc", name: "Acceptance", privates: ["Core.CONST_ApiKey"] },
      ], v1 ? "MPR v1" : "MPR v2");
    } finally { f.done(); }
  }
});

test("no value stored for an app Studio Pro has opened: both named, with the fix, and the fix text says to reopen Studio Pro", () => {
  const f = fixture();
  try {
    makeSettings(f.file, "11.17.0", { [f.mpr.replace(/\\/g, "/")]: {} });
    const r = check(f);
    assert.equal(r.checked, true);
    assert.equal(r.config, "Default");
    assert.equal(r.refuse, true);
    assert.deepEqual(r.missing, [{ constant: "Core.CONST_TestAccountPassword", why: "none" }, { constant: "UnitTesting.RemoteApiPassword", why: "none" }]);
    const text = r.lines.join("\n");
    assert.match(text, /PRIVATE CONSTANTS WITHOUT A VALUE in the active run configuration 'Default'/);
    assert.match(text, /CE7159/);
    assert.match(text, /- Core\.CONST_TestAccountPassword: no value is stored/);
    assert.match(text, /How to fix: in Studio Pro 11\.17\.0, App > Settings > Configurations > 'Default' > Edit > Constants/);
    assert.match(text, /-ValueFile <path>\)/, "Default needs no -Config");
    assert.match(text, /only when it closes, so then close Studio Pro normally and open it again/);
    // a single-configuration app with no active one recorded, or never opened (no entry): its only one, refused
    const one = fixture({ configs: [CONFIGS[0]] });
    try {
      for (const entries of [{ [one.mpr]: { active: "" } }, {}]) {
        makeSettings(one.file, "11.17.0", entries);
        const o = check(one);
        assert.deepEqual(o.missing.map((m) => m.why), ["none", "none"]);
        assert.equal(o.refuse, true);
      }
      assert.match(check(one).lines.join("\n"), /note: no active run configuration is recorded for this app; its only one, 'Default', is used/);
    } finally { one.done(); }
  } finally { f.done(); }
});

test("more than one configuration and none recorded as active (\"the first one\" is assumed, unproven): notes, no refusal", () => {
  const f = fixture();
  try {
    for (const entries of [{ [f.mpr]: { active: "" } }, {}]) {
      makeSettings(f.file, "11.17.0", entries);
      const r = check(f);
      assert.equal(r.uncertain, true); assert.deepEqual(r.missing, []); assert.equal(r.refuse, false);
      assert.ok(r.lines.every((l) => /^note:/.test(l)), r.lines.join("\n"));
      assert.match(r.lines.join("\n"), /no active run configuration is recorded for this app and it has 2; Studio Pro is assumed to use the first one, 'Default' \(assumed: only proven with one configuration\)/);
      assert.match(r.lines.join("\n"), /if 'Default' is the active one, .*Core\.CONST_TestAccountPassword/);
    }
  } finally { f.done(); }
});

test("nothing to read is 'couldn't check', never 'none': no Settings.sqlite, LOCALAPPDATA unset, no row for the version, unreadable JSON", () => {
  const f = fixture();
  const saved = process.env.LOCALAPPDATA;
  try {
    let r = check(f);
    assert.equal(r.checked, false); assert.match(r.reason, /there is no .*Settings\.sqlite/);
    delete process.env.LOCALAPPDATA;
    r = checkPrivateConstants({ mpr: f.mpr, version: "11.17.0", openAs: null });
    assert.equal(r.checked, false); assert.match(r.reason, /LOCALAPPDATA isn't set/);
    process.env.LOCALAPPDATA = saved;
    makeSettings(f.file, "11.15.0", { [f.mpr]: {} });
    r = check(f);
    assert.equal(r.checked, false); assert.match(r.reason, /no settings for Studio Pro 11\.17\.0/);
    // a broken row: the reason never quotes the file's text (it holds the blobs)
    const db = new DatabaseSync(f.file);
    db.prepare("INSERT INTO ModelerSettings VALUES (?, ?)").run("11.17.0", '{"ProjectSpecificSettings":{"x":{"Secrets":{"k":"FAKEBLOB_AQAAANCM"}}}, oops');
    db.close();
    r = check(f);
    assert.equal(r.checked, false); assert.doesNotMatch(r.reason, /FAKEBLOB/);
  } finally { process.env.LOCALAPPDATA = saved; f.done(); }
});

test("values stored and readable: nothing missing; one this Windows user can't decrypt, or an empty one, is missing", () => {
  const f = fixture();
  try {
    makeSettings(f.file, "11.17.0", { [f.mpr]: { active: "cfg-default", secrets: { [K("Core.CONST_TestAccountPassword")]: "good", [K("UnitTesting.RemoteApiPassword")]: "good2" } } });
    const ok = check(f);
    assert.deepEqual(ok.missing, []);
    assert.deepEqual(ok.ok, ["Core.CONST_TestAccountPassword", "UnitTesting.RemoteApiPassword"]);
    assert.match(ok.lines[0], /every private constant in configuration 'Default' has a value/);
    const bad = check(f, { decrypt: reads({ good: "bad", good2: "empty" }) });
    assert.deepEqual(bad.missing, [{ constant: "Core.CONST_TestAccountPassword", why: "unreadable" }, { constant: "UnitTesting.RemoteApiPassword", why: "empty" }]);
    assert.match(bad.lines.join("\n"), /can't read it \(it was set on another machine/);
    // a blob that couldn't be tested (off Windows, PowerShell missing) counts as there: never a false refusal
    assert.deepEqual(check(f, { decrypt: reads({ good: "unknown", good2: "unknown" }) }).missing, []);
  } finally { f.done(); }
});

test("the active configuration is Studio Pro's ActiveConfigurationID; the fix names a configuration other than Default", () => {
  const f = fixture();
  try {
    makeSettings(f.file, "11.17.0", { [f.mpr]: { active: "cfg-acc" } });
    const r = check(f);
    assert.equal(r.config, "Acceptance");
    assert.deepEqual(r.missing, [{ constant: "Core.CONST_ApiKey", why: "none" }]);
    assert.match(r.lines.join("\n"), /-ValueFile <path> -Config 'Acceptance'\)/);
    // a value under another configuration's name doesn't count for this one
    makeSettings(f.file, "11.17.0", { [f.mpr]: { active: "cfg-acc", secrets: { [K("Core.CONST_ApiKey")]: "b" } } });
    assert.deepEqual(check(f).missing, [{ constant: "Core.CONST_ApiKey", why: "none" }]);
    // an id that names no configuration (deleted since) says so, and with two configurations nothing is refused
    makeSettings(f.file, "11.17.0", { [f.mpr]: { active: "gone" } });
    const stale = check(f);
    assert.equal(stale.uncertain, true); assert.equal(stale.refuse, false);
    assert.match(stale.lines.join("\n"), /names an active run configuration \(gone\) that is no longer in the app/);
    assert.match(stale.lines.join("\n"), /the active run configuration recorded for this app no longer exists/);
    assert.doesNotMatch(stale.lines.join("\n"), /no active run configuration is recorded/);
    assert.match(describe({ config: "Josh's Local", missing: [{ constant: "A.B", why: "none" }], ok: [], notes: [] }).join("\n"), /-Config 'Josh''s Local'/);
  } finally { f.done(); }
});

// the review's crafted cases (spb125-review/probe-crafted.mjs 1, 1b, 2)
const TWO = [{ id: "cfg-default", name: "Default", privates: ["A.X"] }, { id: "cfg-acc", name: "Acceptance", privates: ["A.Y"] }];
const SPLIT = [
  { key: "C:\\a\\App.mpr", active: "cfg-acc", secrets: {} },
  { key: "C:/a/App.mpr", active: "", secrets: { [K("A.X")]: "blob" } },
];
test("two spellings that disagree on the active configuration, neither known to be open: notes naming both, no refusal (cases 1, 1b)", () => {
  for (const stored of [SPLIT, [...SPLIT].reverse()]) {
    const r = judge(TWO, stored, { decrypt: reads({}) });
    assert.deepEqual(r.missing, [], "nothing refused");
    assert.equal(r.uncertain, true);
    const lines = describe(r);
    assert.ok(lines.every((l) => /^note:/.test(l)), lines.join("\n"));
    assert.match(lines.join("\n"), /disagree on the active run configuration \('(Acceptance|Default)', '(Acceptance|Default)'\)/);
    assert.match(lines.join("\n"), /if 'Default' is the active one, its private constants all have a value/);
    assert.match(lines.join("\n"), /if 'Acceptance' is the active one, .*A\.Y/);
  }
});

test("the spelling Studio Pro has open decides the active configuration (case 1 with Studio Pro open)", () => {
  // opened by the forward-slash spelling, active "" in an app with two configurations: assumed, so notes only
  let r = judge(TWO, SPLIT, { decrypt: reads({}), openAs: "c:/A/App.mpr" });
  assert.equal(r.uncertain, true); assert.deepEqual(r.missing, []);
  // the same with Default recorded there: its value is under that spelling, passes
  r = judge(TWO, [SPLIT[0], { ...SPLIT[1], active: "cfg-default" }], { decrypt: reads({}), openAs: "c:/A/App.mpr" });
  assert.equal(r.uncertain, false); assert.equal(r.config, "Default"); assert.deepEqual(r.missing, []);
  // opened by the backslash spelling, whose active configuration is Acceptance: A.Y has no value, refused
  r = judge(TWO, SPLIT, { decrypt: reads({}), openAs: "C:\\a\\App.mpr" });
  assert.equal(r.config, "Acceptance"); assert.deepEqual(r.missing, [{ constant: "A.Y", why: "none" }]);
  // open under a spelling with no entry: as if unknown, with a note naming it
  r = judge(TWO, SPLIT, { decrypt: reads({}), openAs: "C:\\a\\x\\..\\App.mpr" });
  assert.equal(r.uncertain, true);
  assert.match(describe(r).join("\n"), /Studio Pro has the app open as C:\\a\\x\\\.\.\\App\.mpr, which has no settings entry yet/);
});

// the second review's probes (spb125-review2/probe-judge.mjs 1, 2, 5)
const ONE = [{ id: "d", name: "Default", privates: ["M.P"] }];
const KP = secretKey("Default", "M.P");
test("the open spelling's entry is judged alone: a value only under another spelling is a note (probe 1); none anywhere is refused", () => {
  const stored = [{ key: "C:\\a\\App.mpr", active: "d", secrets: {} }, { key: "C:/a/App.mpr", active: "d", secrets: { [KP]: "x" } }];
  let r = judge(ONE, stored, { decrypt: reads({}), openAs: "C:\\a\\App.mpr" });
  assert.deepEqual(r.missing, []);
  assert.match(describe(r).join("\n"), /note: M\.P has a value only under C:\/a\/App\.mpr, not under C:\\a\\App\.mpr, the spelling of the app's path Studio Pro has open/);
  r = judge(ONE, [stored[0], { ...stored[1], secrets: {} }], { decrypt: reads({}), openAs: "C:\\a\\App.mpr" });
  assert.deepEqual(r.missing, [{ constant: "M.P", why: "none" }]);
  // the open spelling's own value: no note
  r = judge(ONE, [{ ...stored[0], secrets: { [KP]: "y" } }, stored[1]], { decrypt: reads({}), openAs: "C:\\a\\App.mpr" });
  assert.deepEqual(r.missing, []); assert.deepEqual(r.notes, []);
});

test("the open spelling has no entry yet (Studio Pro writes it at close): the others are read, with a note (probe 2)", () => {
  const r = judge(ONE, [{ key: "C:/a/App.mpr", active: "d", secrets: { [KP]: "x" } }], { decrypt: reads({}), openAs: "C:\\a\\App.mpr" });
  assert.deepEqual(r.missing, []);
  assert.match(describe(r).join("\n"), /note: Studio Pro has the app open as C:\\a\\App\.mpr, which has no settings entry yet \(Studio Pro writes one when it closes\), so C:\/a\/App\.mpr was read instead/);
});

test("a value whose state couldn't be tested counts as there, with a note saying so (probe 5)", () => {
  const r = judge(ONE, [{ key: "C:/a/App.mpr", active: "d", secrets: { [KP]: "x" } }], { decrypt: reads({ x: "unknown" }) });
  assert.deepEqual(r.missing, []);
  assert.match(describe(r).join("\n"), /note: whether the stored values can be read couldn't be tested/);
});

test("on the 11.17 route (noteOnly) missing values are notes and nothing is refused", () => {
  const f = fixture();
  try {
    makeSettings(f.file, "11.17.0", { [f.mpr]: {} });
    const r = check(f, { noteOnly: true });
    assert.equal(r.refuse, false); assert.equal(r.missing.length, 2);
    assert.ok(r.lines.every((l) => /^note:/.test(l)), r.lines.join("\n"));
    assert.doesNotMatch(r.lines.join("\n"), /refuses the commit/, "it goes ahead here");
    assert.match(r.lines[0], /a commit over Studio Pro's connection \(vc_commit\) isn't stopped by these: .*Commit window instead, that one stops at them/);
    assert.match(r.lines.join("\n"), /note: - Core\.CONST_TestAccountPassword: no value is stored/);
  } finally { f.done(); }
});

test("one spelling's value bad, the other's good: passes with a note naming where it is (case 2)", () => {
  const r = judge(TWO.slice(0, 1), [
    { key: "C:\\a\\App.mpr", active: "cfg-default", secrets: { [K("A.X")]: "bad1" } },
    { key: "C:/a/App.mpr", active: "", secrets: { [K("A.X")]: "good" } },
  ], { decrypt: reads({ bad1: "bad" }) });
  assert.deepEqual(r.missing, []);
  assert.match(describe(r).join("\n"), /note: A\.X's value is stored only under C:\/a\/App\.mpr/);
});

test("every spelling of the app's path is read, and only this app's", () => {
  const f = fixture();
  try {
    makeSettings(f.file, "11.17.0", {
      [f.mpr.replace(/\//g, "\\")]: { active: "cfg-default", secrets: { [K("Core.CONST_TestAccountPassword")]: "a", [K("UnitTesting.RemoteApiPassword")]: "b" } },
      [f.mpr.replace(/\\/g, "/").toUpperCase()]: { active: "cfg-default" },
      "C:/elsewhere/App.mpr": { active: "cfg-acc", secrets: { [K("Core.CONST_TestAccountPassword")]: "c" } },
    });
    assert.equal(readStored("11.17.0", f.mpr, { file: f.file }).length, 2);
    const r = check(f);
    assert.deepEqual(r.missing, []);
    assert.equal(r.notes.filter((n) => /stored only under/.test(n)).length, 2);
  } finally { f.done(); }
});

test("a check that can't run says why and refuses nothing (no app file, an app file that isn't SQLite)", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "spb125-"));
  try {
    assert.equal(checkPrivateConstants({ mpr: path.join(root, "none.mpr"), version: "11.17.0", openAs: null }).checked, false);
    fs.writeFileSync(path.join(root, "Demo.mpr"), "index");
    const r = checkPrivateConstants({ mpr: path.join(root, "Demo.mpr"), version: "11.17.0", file: path.join(root, "S.sqlite"), openAs: null });
    assert.equal(r.checked, false);
    assert.ok(r.reason);
    assert.equal(judge([], []).config, null);
  } finally { removeTemp(root); }
});

test("DPAPI with Studio Pro's entropy: a blob made like Studio Pro's reads ok, one with other entropy or another key bad", { skip: !WIN }, () => {
  const mine = protect("spb125-fixture-value");
  const noEntropy = protect("spb125-fixture-value", { entropy: false });
  const foreign = Buffer.from("not a DPAPI blob from this machine").toString("base64");
  const wrapped = mine.slice(0, 20) + "\n" + mine.slice(20);
  assert.deepEqual(dpapiStates([mine, noEntropy, foreign, wrapped, protect("")]), ["ok", "bad", "bad", "ok", "empty"]);
  assert.deepEqual(dpapiStates([]), []);
});

// a workspace for a child process: the fixture app under app/, a stand-in LOCALAPPDATA with its Settings.sqlite
function workspace(f, { version = "11.17.0", extra = {} } = {}) {
  const ws = f.root;
  fs.mkdirSync(path.join(ws, ".claude"), { recursive: true });
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "Fixture", checkout: "app", mpr: "App.mpr", studioProVersion: version, ...extra }));
  const local = path.join(ws, "local");
  return { ws, local, settings: path.join(local, "Mendix", "Settings.sqlite"), env: { ...process.env, LOCALAPPDATA: local } };
}

test("the command line: exit 1 naming them, 0 once Studio Pro-style values are there; exit 2 for bad arguments, always JSON with --json; a value is never printed", { skip: !WIN }, () => {
  const f = fixture();
  try {
    const w = workspace(f);
    const run = (...a) => spawnSync("node", [LIB, ...a], { encoding: "utf8", env: w.env });
    let r = run("--workspace", w.ws);
    assert.equal(r.status, 2, "no Settings.sqlite: couldn't check"); assert.match(r.stdout, /couldn't check/);
    makeSettings(w.settings, "11.17.0", { [f.mpr]: {} });
    r = run("--workspace", w.ws);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout, /UnitTesting\.RemoteApiPassword: no value is stored/);
    r = run("--workspace", w.ws, "--json");
    assert.equal(r.status, 1);
    const j = JSON.parse(r.stdout);
    assert.match(j.lines.join("\n"), /UnitTesting\.RemoteApiPassword: no value is stored/);
    assert.match(j.lines.join("\n"), /How to fix:/);
    const secrets = ["spb125-SECRET-" + crypto.randomBytes(6).toString("hex"), "spb125-SECRET-" + crypto.randomBytes(6).toString("hex")];
    makeSettings(w.settings, "11.17.0", { [f.mpr]: { secrets: { [K("Core.CONST_TestAccountPassword")]: protect(secrets[0]), [K("UnitTesting.RemoteApiPassword")]: protect(secrets[1]) } } });
    for (const args of [["--workspace", w.ws], ["--workspace", w.ws, "--json"]]) {
      r = run(...args);
      assert.equal(r.status, 0, r.stdout + r.stderr);
      for (const s of secrets) assert.ok(!(r.stdout + r.stderr).includes(s), "the value is never printed");
    }
    assert.match(run("--workspace", w.ws).stdout, /every private constant in configuration 'Default' has a value/);
    assert.deepEqual(JSON.parse(run("--json", "--workspace", w.ws).stdout).missing, []);
    for (const bad of [["--workspace"], ["--bogus"], ["--workspace", path.join(w.ws, "nope")]]) {
      for (const json of [false, true]) {
        r = run(...bad, ...(json ? ["--json"] : []));
        assert.equal(r.status, 2, `${bad} ${json}`);
        if (json) assert.equal(JSON.parse(r.stdout).checked, false);
      }
    }
  } finally { f.done(); }
});

test("direct-vc: a vc_commit, which asks nothing, gets the constants as notes, never a denial; a push isn't checked", () => {
  const f = fixture();
  try {
    const { ws } = workspace(f);
    const app = path.dirname(f.mpr);
    const server = path.join(ws, "server.git");
    const git = (cwd, ...a) => execFileSync("git", ["-C", cwd, ...a], { encoding: "utf8" }).trim();
    git(ws, "init", "-q", "--bare", "-b", "main", server);
    git(app, "init", "-q", "-b", "main");
    git(app, "config", "user.email", "t@example.com"); git(app, "config", "user.name", "Test");
    git(app, "add", "-A"); git(app, "commit", "-q", "-m", "init");
    git(app, "remote", "add", "origin", server); git(app, "push", "-q", "-u", "origin", "main");
    const project = readSettings(ws);
    const absent = () => ({ state: "absent", detail: "no box" });
    makeSettings(f.file, "11.17.0", { [f.mpr]: {} });
    const privates = (a) => checkPrivateConstants({ ...a, file: f.file, decrypt: reads({}), openAs: null });
    const r = checkBefore({ handler: "vc_commit", payload: { message: "TT-1: totals" }, project, signIn: absent, privates });
    assert.equal(r.ok, true, r.reason);
    const said = r.notes.join("\n");
    assert.match(said, /a commit over Studio Pro's connection \(vc_commit\) isn't stopped by these: .*Commit window instead, that one stops at them/);
    assert.match(said, /PRIVATE CONSTANTS WITHOUT A VALUE.*'Default'/);
    assert.match(said, /Core\.CONST_TestAccountPassword: no value is stored/);
    assert.match(said, /How to fix/);
    const cant = checkBefore({ handler: "vc_commit", payload: { message: "TT-1: totals" }, project, signIn: absent, privates: () => ({ checked: false, reason: "no app file" }) });
    assert.equal(cant.ok, true);
    assert.ok(cant.notes.some((n) => /couldn't check the private constants \(no app file\)/.test(n)));
    // split entries disagreeing on the active configuration: notes, not a refusal
    makeSettings(f.file, "11.17.0", { [f.mpr.replace(/\//g, "\\")]: { active: "cfg-acc" }, [f.mpr.replace(/\\/g, "/")]: { active: "" } });
    const unsure = checkBefore({ handler: "vc_commit", payload: { message: "TT-1: totals" }, project, signIn: absent, privates });
    assert.equal(unsure.ok, true, unsure.reason);
    assert.ok(unsure.notes.some((n) => /disagree on the active run configuration/.test(n)), unsure.notes.join("; "));
    assert.ok(!unsure.notes.some((n) => /isn't stopped by these/.test(n)), "nothing missing for sure, so no route note");
    let called = false;
    fs.writeFileSync(path.join(app, "x.txt"), "x"); git(app, "add", "-A"); git(app, "commit", "-q", "-m", "local");
    const push = checkBefore({ handler: "vc_push", payload: {}, project, signIn: absent, privates: () => { called = true; return { checked: true, missing: [{ constant: "A.B", why: "none" }], lines: ["x"] }; } });
    assert.equal(push.ok, true);
    assert.equal(called, false, "a push commits nothing, so isn't checked");
  } finally { f.done(); }
});

// A stand-in Studio Pro for vc.mjs's "Studio Pro open" check (the .mpr.lock names a running process whose image is
// studiopro*): a copy of ping.exe, which just waits.
function fakeStudioPro(dir) {
  const exe = path.join(dir, "studiopro.exe");
  fs.copyFileSync(path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "PING.EXE"), exe);
  return spawn(exe, ["-n", "120", "127.0.0.1"], { stdio: "ignore" });
}
const gitIn = (cwd) => (...a) => execFileSync("git", ["-C", cwd, ...a], { encoding: "utf8" }).trim();

test("vc.mjs commit: refused naming the constants before anything is done, and the ask is given back", { skip: !WIN }, async () => {
  const f = fixture();
  let sp;
  const passDir = fs.mkdtempSync(path.join(os.tmpdir(), "spb125-pass-"));
  try {
    const w = workspace(f, { version: "11.14.0" });
    const app = path.dirname(f.mpr);
    const g = gitIn(app);
    g("init", "-q", "-b", "main"); g("config", "user.email", "t@example.com"); g("config", "user.name", "T");
    g("add", "-A"); g("commit", "-q", "-m", "init");
    const bare = path.join(w.ws, "origin.git");
    execFileSync("git", ["init", "-q", "--bare", "-b", "main", bare]);
    g("remote", "add", "origin", bare); g("push", "-q", "-u", "origin", "main");
    fs.writeFileSync(path.join(app, "changed.txt"), "a change to commit");
    // the version the fixture app says it was saved by
    makeSettings(w.settings, "11.14.0", { [f.mpr]: {} });
    sp = fakeStudioPro(w.ws);
    fs.writeFileSync(`${f.mpr}.lock`, JSON.stringify({ ProcessId: sp.pid }));
    const env = { ...w.env, MENDIX_VC_PASS_DIR: passDir, CLAUDE_PROJECT_DIR: "" };
    const pass = await import(pathToFileURL(path.join(PLUGIN, "lib", "vc-pass.mjs")).href + `?d=${Date.now()}`);
    const prev = process.env.MENDIX_VC_PASS_DIR;
    process.env.MENDIX_VC_PASS_DIR = passDir;
    try {
      pass.issuePass("commit", null, null, w.ws, "m-125");
      const before = g("rev-parse", "HEAD");
      const r = spawnSync("node", [VC, "commit", "-m", "TT-1: a change"], { cwd: w.ws, encoding: "utf8", env });
      assert.equal(r.status, 1, r.stdout + r.stderr);
      assert.match(r.stderr, /REFUSED: PRIVATE CONSTANTS WITHOUT A VALUE in the active run configuration 'Default'/);
      assert.match(r.stderr, /Core\.CONST_TestAccountPassword: no value is stored/);
      assert.match(r.stderr, /Nothing was committed\./);
      assert.doesNotMatch(r.stdout, /Doing:/, "refused before announcing anything");
      assert.equal(g("rev-parse", "HEAD"), before);
      assert.equal(pass.wasSpent("m-125", "commit"), false, "the ask is given back");
      // on 11.17's commit over the connection (no combine), the same gaps are notes: it goes ahead over them there
      const src = fs.readFileSync(VC, "utf8");
      assert.match(src, /privateConstantsFirst\("committed", !!conn && behind === 0\)/);
      assert.match(src, /if \(r\.refuse\) refuse\(/);
    } finally { if (prev === undefined) delete process.env.MENDIX_VC_PASS_DIR; else process.env.MENDIX_VC_PASS_DIR = prev; }
  } finally { await stopChild(sp); removeTemp(passDir); f.done(); }
});

test("commit.mjs --via studio-pro: refused naming the constants on 11.14 (Studio Pro's window commit); a note on 11.17 (vc_commit); the git route isn't checked", { skip: !WIN }, () => {
  const f = fixture();
  try {
    const w = workspace(f, { extra: { mcpPort: 7799, autonomous: { app: "run", reviewPort: 8898 } } });
    const setVersion = (v) => fs.writeFileSync(path.join(w.ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "Run", checkout: "app", mpr: "App.mpr", mcpPort: 7799, studioProVersion: v, autonomous: { app: "run", reviewPort: 8898 } }));
    setVersion("11.14.0");
    fs.mkdirSync(path.join(w.ws, "work", "plans"), { recursive: true });
    fs.writeFileSync(path.join(w.ws, "work", "plans", "T-1.md"), "# T-1 — a title\n\n**Mirror:** skipped\n");
    const state = path.join(w.ws, ".claude", "state", "autonomous");
    fs.mkdirSync(path.join(state, "tickets"), { recursive: true });
    fs.writeFileSync(path.join(state, "current-ticket"), "T-1");
    fs.writeFileSync(path.join(state, "tickets", "T-1.json"), JSON.stringify({ side: [] }));
    fs.writeFileSync(path.join(state, "tickets", "T-1-gates.json"), JSON.stringify({ version: 3, "code-reviewer": "green", "qa-tester": "green" }));
    const env = { ...w.env, MENDIX_WORKSPACE: w.ws };
    const approvals = pathToFileURL(path.join(PLUGIN, "skills", "autonomous", "scripts", "approvals.mjs")).href;
    const rec = spawnSync("node", ["--input-type=module", "-e", `const a = await import(${JSON.stringify(approvals)}); a.record("T-1", "plan", a.planHash("T-1"), "test");`], { cwd: w.ws, encoding: "utf8", env });
    assert.equal(rec.status, 0, rec.stderr);
    const app = path.dirname(f.mpr);
    const g = gitIn(app);
    g("init", "-q", "-b", "ticket/T-1"); g("config", "user.email", "t@example.com"); g("config", "user.name", "T");
    g("add", "-A"); g("commit", "-q", "-m", "init");
    g("notes", "--ref=mx_metadata", "add", "-m", "{}", "HEAD");
    const bare = path.join(w.ws, "origin.git");
    execFileSync("git", ["init", "-q", "--bare", "-b", "main", bare]);
    g("remote", "add", "origin", bare); g("push", "-q", "origin", "ticket/T-1", "refs/notes/mx_metadata");
    makeSettings(w.settings, "11.14.0", { [f.mpr]: {} });
    const before = g("rev-parse", "HEAD");
    const r = spawnSync("node", [COMMIT, "--via", "studio-pro"], { cwd: w.ws, encoding: "utf8", env });
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stderr, /REFUSED: PRIVATE CONSTANTS WITHOUT A VALUE.*'Default'/);
    assert.match(r.stderr, /Nothing was committed or pushed; park for Josh/);
    assert.equal(g("rev-parse", "HEAD"), before);
    // 11.17 commits over the connection: the same gaps are notes and the run goes on (to fail later here: no Studio Pro)
    setVersion("11.17.0");
    makeSettings(w.settings, "11.17.0", { [f.mpr]: {} });
    const n = spawnSync("node", [COMMIT, "--via", "studio-pro"], { cwd: w.ws, encoding: "utf8", env });
    assert.match(n.stdout, /note: a commit over Studio Pro's connection/, n.stdout + n.stderr);
    assert.match(n.stdout, /note: - Core\.CONST_TestAccountPassword: no value is stored/);
    assert.doesNotMatch(n.stderr, /REFUSED: PRIVATE CONSTANTS/);
    assert.equal(g("rev-parse", "HEAD"), before);
    // the check sits on the Studio Pro route only
    const src = fs.readFileSync(COMMIT, "utf8");
    const at = src.indexOf("checkPrivateConstants({");
    assert.ok(at > src.indexOf("if (viaStudioPro) {\n  // the last write") && at < src.indexOf("} else {\n  // Studio Pro closed"), "inside the Studio Pro branch");
  } finally { f.done(); }
});

test("the two outside calls (which spelling is open, DPAPI) are capped at 10 s each, well inside the guard hook's 120 s", () => {
  assert.ok(LOOK_TIMEOUT_MS <= 10000);
  const hooks = JSON.parse(fs.readFileSync(path.join(PLUGIN, "hooks", "hooks.json"), "utf8"));
  const guard = JSON.stringify(hooks).match(/guard-handlers[^}]*?"timeout":\s*(\d+)/);
  assert.ok(guard && Number(guard[1]) >= 2 * LOOK_TIMEOUT_MS / 1000 + 30, guard && guard[1]);
  const src = fs.readFileSync(LIB, "utf8");
  assert.equal((src.match(/timeout: LOOK_TIMEOUT_MS/g) ?? []).length, 2);
  assert.doesNotMatch(src, /timeout: \d{5,}/);
});
