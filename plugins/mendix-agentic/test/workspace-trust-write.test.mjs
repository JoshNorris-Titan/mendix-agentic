// SPB-105: lib/workspace-trust.mjs trusts a project workspace in Claude Code unless it opts out (trustWorkspace:
// false). Every test points it at a temp copy of Claude Code's config, never the real ~/.claude.json: the functions
// get { file }, the command line gets --config, and the spawned process's CLAUDE_CONFIG_DIR is a temp folder too.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { trustKey, claudeConfigFile, trustState, trustWorkspace, runStep, BACKUP_SUFFIX } from "../lib/workspace-trust.mjs";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const CLI = path.join(PLUGIN, "lib", "workspace-trust.mjs");
const REAL = path.join(os.homedir(), ".claude.json");

// a temp folder with a workspace (its settings as given, or none) and a Claude Code config holding other projects
function setup({ settings = {}, config } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "spb105-"));
  const ws = path.join(root, "My App");
  fs.mkdirSync(path.join(ws, ".claude"), { recursive: true });
  if (settings !== null) fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify(settings));
  const file = path.join(root, "cfg", ".claude.json");
  fs.mkdirSync(path.dirname(file));
  const cfg = config ?? {
    numStartups: 42,
    oauthAccount: { emailAddress: "someone@example.com" },
    projects: {
      "C:/Other/Project": { hasTrustDialogAccepted: true, allowedTools: [], history: [{ display: "hi" }] },
      "D:/Untrusted": { hasTrustDialogAccepted: false, mcpServers: {} },
    },
  };
  if (config !== false) fs.writeFileSync(file, JSON.stringify(cfg, null, 2) + "\n");
  return { root, ws, file, cfg, read: () => JSON.parse(fs.readFileSync(file, "utf8")), done: () => fs.rmSync(root, { recursive: true, force: true }) };
}

// the files beside the config, with each call's timestamped backup shown as TIMED_NAME
const TIMED_NAME = ".claude.json.mendix-agentic.<time>.bak";
const isTimed = (n) => /^\.claude\.json\.mendix-agentic\.\d{8}-\d{9}(-\d+)?\.bak$/.test(n);
const left = (t) => fs.readdirSync(path.dirname(t.file)).map((n) => (isTimed(n) ? TIMED_NAME : n)).sort();
const timedBackups = (t) => fs.readdirSync(path.dirname(t.file)).filter(isTimed).sort().map((n) => path.join(path.dirname(t.file), n));

test("the config file: CLAUDE_CONFIG_DIR's .claude.json when set, else ~/.claude.json", () => {
  assert.equal(claudeConfigFile({}, "H"), path.join("H", ".claude.json"));
  assert.equal(claudeConfigFile({ CLAUDE_CONFIG_DIR: "C:\\cfg" }, "H"), path.join("C:\\cfg", ".claude.json"));
});

test("the key is the folder as claude writes it: forward slashes, upper-case drive, no trailing slash", () => {
  if (process.platform === "win32") {
    assert.equal(trustKey("c:\\Users\\Josh\\Mendix\\Titan Time\\"), "C:/Users/Josh/Mendix/Titan Time");
    assert.equal(trustKey("C:/Users/Josh/Mendix/Titan Time"), "C:/Users/Josh/Mendix/Titan Time");
  } else {
    assert.equal(trustKey("/home/josh/app/"), "/home/josh/app");
  }
});

test("trusts an untrusted workspace: only its entry changes, a backup is kept, and no temp file is left", () => {
  const t = setup();
  try {
    const before = fs.readFileSync(t.file, "utf8");
    const r = trustWorkspace(t.ws, { file: t.file });
    assert.equal(r.status, "trusted", r.message);
    const after = t.read();
    const key = trustKey(t.ws);
    assert.deepEqual(after.projects[key], { hasTrustDialogAccepted: true });
    // every other project's entry, and every other field, exactly as it was
    const { [key]: _, ...others } = after.projects;
    assert.deepEqual(others, t.cfg.projects);
    assert.deepEqual({ ...after, projects: undefined }, { ...t.cfg, projects: undefined });
    assert.equal(fs.readFileSync(t.file + BACKUP_SUFFIX, "utf8"), before, "the backup is the file as it was");
    assert.deepEqual(left(t), [".claude.json", ".claude.json" + BACKUP_SUFFIX, TIMED_NAME].sort());
    assert.equal(fs.readFileSync(timedBackups(t)[0], "utf8"), before, "this call's own backup too");
    assert.ok(fs.readFileSync(t.file, "utf8").endsWith("}\n"), "the trailing newline is kept");
    // a second run writes nothing
    const mtime = fs.statSync(t.file).mtimeMs;
    assert.equal(trustWorkspace(t.ws, { file: t.file }).status, "already");
    assert.equal(fs.statSync(t.file).mtimeMs, mtime);
  } finally { t.done(); }
});

test("an existing entry keeps its other fields; on Windows it is found whatever its case", () => {
  const t = setup();
  try {
    let key = trustKey(t.ws);
    if (process.platform === "win32") key = key.toLowerCase();
    const cfg = { ...t.cfg, projects: { ...t.cfg.projects, [key]: { hasTrustDialogAccepted: false, allowedTools: ["x"], lastCost: 1.5 } } };
    fs.writeFileSync(t.file, JSON.stringify(cfg, null, 2));
    const r = trustWorkspace(t.ws, { file: t.file });
    assert.equal(r.status, "trusted", r.message);
    assert.equal(r.key, key, "the entry claude already had, not a second one");
    const after = t.read();
    assert.deepEqual(after.projects[key], { hasTrustDialogAccepted: true, allowedTools: ["x"], lastCost: 1.5 });
    assert.equal(Object.keys(after.projects).length, 3);
    assert.deepEqual(after.projects["C:/Other/Project"], t.cfg.projects["C:/Other/Project"]);
  } finally { t.done(); }
});

test("a workspace under a trusted folder is already trusted, and nothing is written", () => {
  const t = setup();
  try {
    const cfg = { projects: { [trustKey(t.root)]: { hasTrustDialogAccepted: true } } };
    fs.writeFileSync(t.file, JSON.stringify(cfg));
    const r = trustWorkspace(t.ws, { file: t.file });
    assert.equal(r.status, "already");
    assert.equal(r.by, trustKey(t.root));
    assert.equal(fs.readFileSync(t.file, "utf8"), JSON.stringify(cfg));
    assert.ok(!fs.existsSync(t.file + BACKUP_SUFFIX));
    // a sibling whose name only starts the same is not a parent
    fs.writeFileSync(t.file, JSON.stringify({ projects: { [trustKey(t.ws) + "-old"]: { hasTrustDialogAccepted: true } } }));
    assert.equal(trustState(t.ws, { file: t.file }).trusted, false);
  } finally { t.done(); }
});

test("a missing or unreadable config is never written or created", () => {
  const t = setup({ config: false });
  try {
    assert.equal(trustWorkspace(t.ws, { file: t.file }).status, "skipped");
    assert.ok(!fs.existsSync(t.file));
    for (const bad of ["{ not json", "[1,2]", '{"projects": 5}']) {
      fs.writeFileSync(t.file, bad);
      const r = trustWorkspace(t.ws, { file: t.file });
      assert.equal(r.status, "error", bad);
      assert.equal(fs.readFileSync(t.file, "utf8"), bad, "left exactly as it was");
      assert.ok(!fs.existsSync(t.file + BACKUP_SUFFIX));
    }
  } finally { t.done(); }
});

test("a config with a UTF-8 byte-order mark is read", () => {
  const t = setup();
  try {
    fs.writeFileSync(t.file, "\uFEFF" + JSON.stringify(t.cfg));
    assert.equal(trustWorkspace(t.ws, { file: t.file }).status, "trusted");
    const after = fs.readFileSync(t.file, "utf8");
    assert.ok(after.startsWith("\uFEFF"), "the byte-order mark is kept (SPB-116)");
    assert.equal(JSON.parse(after.slice(1)).projects[trustKey(t.ws)].hasTrustDialogAccepted, true);
  } finally { t.done(); }
});

// SPB-116: the rewrite keeps the file's own layout, so the only bytes that change are the entry's
test("the rewrite is byte-for-byte apart from the entry: BOM, CRLF, indentation, one-line and UTF-16 files keep their layout", () => {
  const BOM = Buffer.from([0xef, 0xbb, 0xbf]);
  const cases = [
    ["UTF-8 with BOM, CRLF, 2 spaces", (o) => Buffer.concat([BOM, Buffer.from(JSON.stringify(o, null, 2).replace(/\n/g, "\r\n") + "\r\n")])],
    ["UTF-8, LF, 2 spaces (as claude writes it)", (o) => Buffer.from(JSON.stringify(o, null, 2) + "\n")],
    ["UTF-8, LF, no final line end", (o) => Buffer.from(JSON.stringify(o, null, 2))],
    ["tabs, CRLF", (o) => Buffer.from(JSON.stringify(o, null, "\t").replace(/\n/g, "\r\n") + "\r\n")],
    ["4 spaces", (o) => Buffer.from(JSON.stringify(o, null, 4) + "\n")],
    ["one line", (o) => Buffer.from(JSON.stringify(o))],
    ["one line with BOM and CRLF at the end", (o) => Buffer.concat([BOM, Buffer.from(JSON.stringify(o) + "\r\n")])],
    ["UTF-16 LE with BOM, CRLF", (o) => Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(JSON.stringify(o, null, 2).replace(/\n/g, "\r\n") + "\r\n", "utf16le")])],
    ["UTF-16 BE with BOM", (o) => Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(JSON.stringify(o, null, 2) + "\n", "utf16le")]).swap16()],
    // review round 1
    ["lone CR line ends", (o) => Buffer.from(JSON.stringify(o, null, 2).replace(/\n/g, "\r"))],
    ["lone CR line ends, CR at the end", (o) => Buffer.from(JSON.stringify(o, null, 2).replace(/\n/g, "\r") + "\r")],
    ["ends in a blank line", (o) => Buffer.from(JSON.stringify(o, null, 2) + "\n\n")],
    ["ends in CRLF CRLF and a space", (o) => Buffer.from(JSON.stringify(o, null, 2).replace(/\n/g, "\r\n") + "\r\n\r\n ")],
    ["multi-line, no indentation", (o) => Buffer.from(JSON.stringify(o, null, "\t").replace(/\n\t+/g, "\n") + "\n")],
    ["12 spaces (over JSON.stringify's 10)", (o) => Buffer.from(JSON.stringify(o, null, "\t").replace(/\n(\t+)/g, (_, t) => "\n" + " ".repeat(12 * t.length)) + "\n")],
  ];
  for (const [name, encode] of cases) {
    const t = setup();
    try {
      const original = encode(t.cfg);
      fs.writeFileSync(t.file, original);
      const r = trustWorkspace(t.ws, { file: t.file });
      assert.equal(r.status, "trusted", name);
      const want = structuredClone(t.cfg);
      want.projects[trustKey(t.ws)] = { hasTrustDialogAccepted: true };
      assert.ok(fs.readFileSync(t.file).equals(encode(want)), `${name}: the file is exactly the original layout with the entry added`);
      assert.ok(fs.readFileSync(t.file + BACKUP_SUFFIX).equals(original), `${name}: the backup is the original bytes`);
      // and it still reads as trusted
      assert.equal(trustState(t.ws, { file: t.file }).trusted, true, name);
    } finally { t.done(); }
  }
});

test("the step: trusted by default (unset or null too); false, or a value that isn't true or false, opts out and writes nothing", () => {
  for (const [settings, want] of [[{}, "trusted"], [{ trustWorkspace: true }, "trusted"], [{ trustWorkspace: null }, "trusted"],
    [{ trustWorkspace: false }, "out"], [{ trustWorkspace: "false" }, "out"], [{ trustWorkspace: 0 }, "out"], [{ trustWorkspace: "true" }, "out"]]) {
    const t = setup({ settings });
    try {
      const before = fs.readFileSync(t.file, "utf8");
      const r = runStep({ workspace: t.ws, file: t.file });
      assert.equal(r.code, 0, r.line);
      if (want === "trusted") {
        assert.match(r.line, /^trust: .* is now trusted in Claude Code/);
        assert.equal(t.read().projects[trustKey(t.ws)].hasTrustDialogAccepted, true);
      } else {
        assert.match(r.line, /opts out \(trustWorkspace is .*\), so it wasn't trusted/, JSON.stringify(settings));
        // the line quotes the value actually set
        if (settings.trustWorkspace === false) assert.match(r.line, /\(trustWorkspace is false\)/);
        else assert.ok(r.line.includes(`trustWorkspace is ${JSON.stringify(settings.trustWorkspace)}, which isn't true or false and counts as false`), r.line);
        assert.equal(fs.readFileSync(t.file, "utf8"), before);
        assert.ok(!fs.existsSync(t.file + BACKUP_SUFFIX));
      }
    } finally { t.done(); }
  }
});

test("the step: an opted-out workspace already trusted is reported, never untrusted", () => {
  const t = setup({ settings: { trustWorkspace: false } });
  try {
    const cfg = { projects: { [trustKey(t.ws)]: { hasTrustDialogAccepted: true } } };
    fs.writeFileSync(t.file, JSON.stringify(cfg));
    const r = runStep({ workspace: t.ws, file: t.file });
    assert.equal(r.code, 0);
    assert.match(r.line, /but it is still trusted/);
    assert.equal(fs.readFileSync(t.file, "utf8"), JSON.stringify(cfg));
  } finally { t.done(); }
});

test("the step: no settings file, or one that doesn't parse, trusts nothing", () => {
  const t = setup({ settings: null });
  try {
    const before = fs.readFileSync(t.file, "utf8");
    assert.equal(runStep({ workspace: t.ws, file: t.file }).code, 1);
    fs.writeFileSync(path.join(t.ws, ".claude", "mendix-project.json"), "{ broken");
    const r = runStep({ workspace: t.ws, file: t.file });
    assert.equal(r.code, 1);
    assert.match(r.line, /doesn't parse/);
    assert.equal(fs.readFileSync(t.file, "utf8"), before);
  } finally { t.done(); }
});

test("the command line: --config, --check, and a bad option; the real ~/.claude.json is never touched", () => {
  const t = setup();
  try {
    const env = { ...process.env, CLAUDE_CONFIG_DIR: path.join(t.root, "nowhere"), CLAUDE_PROJECT_DIR: t.ws };
    const run = (...a) => spawnSync("node", [CLI, ...a], { encoding: "utf8", env });
    let r = run("--workspace", t.ws, "--config", t.file, "--check");
    assert.equal(r.status, 1);
    assert.match(r.stdout, /isn't trusted yet/);
    r = run("--workspace", t.ws, "--config", t.file);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^trust: .* is now trusted in Claude Code/);
    r = run("--workspace", t.ws, "--config", t.file, "--check");
    assert.equal(r.status, 0);
    assert.match(r.stdout, /is trusted/);
    // without --config it uses CLAUDE_CONFIG_DIR, here a folder with no config: nothing written or created
    r = run("--workspace", t.ws);
    assert.equal(r.status, 1);
    assert.match(r.stdout, /no Claude Code config at/);
    assert.ok(!fs.existsSync(path.join(t.root, "nowhere")));
    assert.equal(run("--bogus").status, 2);
    assert.equal(run("--workspace").status, 2);
  } finally { t.done(); }
  // a running claude rewrites the real file all the time, so check it gained no entry for these temp workspaces
  if (fs.existsSync(REAL)) assert.ok(!/spb105-/.test(Object.keys(JSON.parse(fs.readFileSync(REAL, "utf8").replace(/^\uFEFF/, "")).projects || {}).join("\n")), "the real ~/.claude.json has no test entry");
});

// SPB-105 review round 2: another writer, the backup, claude's lock, odd entries, and the settings reader
test("another writer between the read and the rename: its write is kept, ours is redone on top, the backup is the original", () => {
  const t = setup();
  try {
    const original = fs.readFileSync(t.file, "utf8");
    const r = trustWorkspace(t.ws, { file: t.file, test: { beforeRename: (attempt) => {
      if (attempt === 1) fs.writeFileSync(t.file, JSON.stringify({ ...t.cfg, numStartups: 43, projects: { ...t.cfg.projects, "C:/New": { hasTrustDialogAccepted: true } } }, null, 2));
    } } });
    assert.equal(r.status, "trusted", r.message);
    const after = t.read();
    assert.equal(after.numStartups, 43, "the other writer's change is kept");
    assert.ok(after.projects["C:/New"], "the other writer's new entry is kept");
    assert.equal(after.projects[trustKey(t.ws)].hasTrustDialogAccepted, true);
    assert.equal(fs.readFileSync(t.file + BACKUP_SUFFIX, "utf8"), original, "the backup is the file as this call first read it");
    assert.deepEqual(left(t), [".claude.json", ".claude.json" + BACKUP_SUFFIX, TIMED_NAME].sort(), "one backup of each kind, no temp file or lock left");
    assert.equal(fs.readFileSync(timedBackups(t)[0], "utf8"), original, "a retry didn't rewrite this call's backup");
  } finally { t.done(); }
});

test("a file that keeps changing is given up on: an error, our entry never written, the backup still the original", () => {
  const t = setup();
  try {
    const original = fs.readFileSync(t.file, "utf8");
    let n = 0;
    const r = trustWorkspace(t.ws, { file: t.file, test: { beforeRename: () => fs.writeFileSync(t.file, JSON.stringify({ ...t.cfg, numStartups: 100 + ++n }, null, 2)) } });
    assert.equal(r.status, "error");
    assert.match(r.message, /kept changing/);
    const after = t.read();
    assert.equal(after.numStartups, 103, "the other writer's last version stands");
    assert.equal(after.projects[trustKey(t.ws)], undefined);
    assert.equal(fs.readFileSync(t.file + BACKUP_SUFFIX, "utf8"), original);
    assert.deepEqual(left(t), [".claude.json", ".claude.json" + BACKUP_SUFFIX, TIMED_NAME].sort());
  } finally { t.done(); }
});

test("claude's config lock: a held lock means no write; a stale one is cleared; ours is released", () => {
  const t = setup();
  try {
    const lock = t.file + ".lock";
    fs.mkdirSync(lock);
    const before = fs.readFileSync(t.file, "utf8");
    const r = trustWorkspace(t.ws, { file: t.file, lockWaitMs: 300 });
    assert.equal(r.status, "error");
    assert.match(r.message, /\.lock stayed held/);
    assert.equal(fs.readFileSync(t.file, "utf8"), before);
    assert.ok(fs.existsSync(lock), "someone else's lock is left alone");
    assert.ok(!fs.existsSync(t.file + BACKUP_SUFFIX));
    const old = new Date(Date.now() - 60000);
    fs.utimesSync(lock, old, old);
    assert.equal(trustWorkspace(t.ws, { file: t.file, lockWaitMs: 300 }).status, "trusted");
    assert.ok(!fs.existsSync(lock), "the stale lock was cleared and ours released");
  } finally { t.done(); }
});

test("an existing entry that isn't an object is replaced and reported as trusted; keys that aren't absolute paths are ignored", () => {
  const t = setup();
  try {
    const key = trustKey(t.ws);
    fs.writeFileSync(t.file, JSON.stringify({ projects: { [key]: "weird", "C:/Other": { x: 1 } } }));
    const r = trustWorkspace(t.ws, { file: t.file });
    assert.equal(r.status, "trusted", r.message);
    assert.deepEqual(t.read().projects, { [key]: { hasTrustDialogAccepted: true }, "C:/Other": { x: 1 } });
    // a relative key would resolve against the current folder; it never counts as a parent
    const rel = path.relative(process.cwd(), t.root) || ".";
    fs.writeFileSync(t.file, JSON.stringify({ projects: { [rel]: { hasTrustDialogAccepted: true }, "A": { hasTrustDialogAccepted: true } } }));
    assert.equal(trustState(t.ws, { file: t.file }).trusted, false);
  } finally { t.done(); }
});

test("settings: trustWorkspace that isn't true or false is read as false, and the problem says so; null is the default", async () => {
  const S = await import("../lib/settings.mjs");
  for (const v of ["true", "false", 0, "no"]) {
    const s = S.normalize({ trustWorkspace: v }, null);
    assert.equal(s.trustWorkspace, false, JSON.stringify(v));
    assert.ok(s.problems.some((p) => p.includes(`trustWorkspace in .claude/mendix-project.json must be true or false; ${JSON.stringify(v)} is treated as false`)), s.problems.join("\n"));
  }
  assert.equal(S.normalize({ trustWorkspace: null }, null).trustWorkspace, true);
  assert.deepEqual(S.normalize({ trustWorkspace: null }, null).problems, []);
});

// SPB-105 review round 3: the lock never spins, a live lock is never taken over, and backups survive later calls
test("a stale lock that can't be removed ends in an error at the deadline, not a spin; nothing is written", () => {
  const t = setup();
  const orig = fs.rmSync;
  let calls = 0;
  try {
    fs.mkdirSync(t.file + ".lock");
    const old = new Date(Date.now() - 120000);
    fs.utimesSync(t.file + ".lock", old, old);
    const before = fs.readFileSync(t.file, "utf8");
    fs.rmSync = (p, o) => { if (String(p).endsWith(".lock")) { calls++; const e = new Error("EPERM: operation not permitted"); e.code = "EPERM"; throw e; } return orig(p, o); };
    const start = Date.now();
    const r = trustWorkspace(t.ws, { file: t.file, lockWaitMs: 500 });
    const ms = Date.now() - start;
    fs.rmSync = orig;
    assert.equal(r.status, "error");
    assert.match(r.message, /\.lock stayed held/);
    assert.ok(ms >= 400 && ms < 3000, `gave up at the deadline (${ms} ms)`);
    assert.ok(calls >= 2 && calls < 20, `it paused between tries (${calls} tries)`);
    assert.equal(fs.readFileSync(t.file, "utf8"), before);
    assert.equal(timedBackups(t).length, 0);
  } finally { fs.rmSync = orig; t.done(); }
});

test("a lock younger than 30 s is a live one: waited on, then an error; never taken over", async () => {
  const { LOCK_WAIT_MS, LOCK_STALE_MS } = await import("../lib/workspace-trust.mjs");
  assert.ok(LOCK_STALE_MS >= 3 * LOCK_WAIT_MS, `stale (${LOCK_STALE_MS}) is well past the wait (${LOCK_WAIT_MS})`);
  const t = setup();
  try {
    fs.mkdirSync(t.file + ".lock");
    const aged = new Date(Date.now() - 15000); // older than the wait, younger than stale
    fs.utimesSync(t.file + ".lock", aged, aged);
    const before = fs.readFileSync(t.file, "utf8");
    const r = trustWorkspace(t.ws, { file: t.file, lockWaitMs: 300 });
    assert.equal(r.status, "error");
    assert.ok(fs.existsSync(t.file + ".lock"), "the live lock is left alone");
    assert.equal(fs.readFileSync(t.file, "utf8"), before);
  } finally { t.done(); }
});

test("the first-ever backup is never overwritten; each call keeps its own, the last 5 of them", () => {
  const t = setup();
  try {
    const original = fs.readFileSync(t.file, "utf8");
    const states = [original];
    for (let i = 0; i < 7; i++) {
      const ws = path.join(t.root, `App ${i}`);
      fs.mkdirSync(path.join(ws, ".claude"), { recursive: true });
      const r = trustWorkspace(ws, { file: t.file });
      assert.equal(r.status, "trusted", r.message);
      assert.ok(isTimed(path.basename(r.backup)), r.backup);
      assert.equal(fs.readFileSync(r.backup, "utf8"), states.at(-1), `call ${i}'s backup is the file as that call found it`);
      states.push(fs.readFileSync(t.file, "utf8"));
    }
    assert.equal(fs.readFileSync(t.file + BACKUP_SUFFIX, "utf8"), original, "the first-ever backup still holds the original");
    const kept = timedBackups(t);
    assert.equal(kept.length, 5);
    assert.deepEqual(kept.map((f) => fs.readFileSync(f, "utf8")), states.slice(2, 7), "the last 5 calls' backups, oldest first");
    // an old first-ever backup that is read-only doesn't stop the write
    fs.chmodSync(t.file + BACKUP_SUFFIX, 0o444);
    const ws = path.join(t.root, "App ro");
    fs.mkdirSync(path.join(ws, ".claude"), { recursive: true });
    assert.equal(trustWorkspace(ws, { file: t.file }).status, "trusted");
    fs.chmodSync(t.file + BACKUP_SUFFIX, 0o666);
  } finally { t.done(); }
});
