// The starter's scaffold-mirror scripts read a workspace's settings through the suite's reader (SPB-124).
// Each test builds a throwaway workspace under the OS temp folder and removes it afterwards. The suite is found
// beside the starter in this repository (scripts/suite.mjs). Run with: node --test plugins/mendix-starter/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readProjectSettings, setProjectSetting } from "../scripts/project-settings.mjs";

const STARTER = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPTS = path.join(STARTER, "skills", "scaffold-mirror", "scripts");

function workspace(settings) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-starter-"));
  fs.mkdirSync(path.join(ws, ".claude"));
  if (settings !== undefined) fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), typeof settings === "string" ? settings : JSON.stringify(settings, null, 2));
  return { ws, file: path.join(ws, ".claude", "mendix-project.json"), done: () => fs.rmSync(ws, { recursive: true, force: true }) };
}

function run(script, ...args) {
  const r = spawnSync(process.execPath, [path.join(SCRIPTS, script), ...args], { encoding: "utf8" });
  return { status: r.status, out: r.stdout + r.stderr };
}

const line = (out, what) => out.split(/\r?\n/).find((l) => l.includes(` ${what}`)) || "";

test("settings come from the suite's reader: the checkout defaults to main", () => {
  const w = workspace({ name: "Demo", mcpPort: 7797, studioProVersion: "11.12.6" });
  try {
    const { settings, error } = readProjectSettings(w.ws);
    assert.equal(error, undefined);
    assert.equal(settings.checkout, "main");
    assert.equal(path.resolve(settings.checkoutDir), path.resolve(w.ws, "main"));
    assert.equal(settings.mirror.remote, true);

    const c = run("create-mirror.mjs", "--workspace", w.ws, "--check-only");
    assert.match(line(c.out, "project file"), /^PASSED\s+project file - Demo, checkout main, port 7797, Studio Pro 11\.12\.6/);
    assert.ok(line(c.out, "app built").includes(path.join(w.ws, "main")), c.out);

    const a = run("add-layouts.mjs", "--workspace", w.ws, "--check-only");
    assert.match(line(a.out, "project file"), /^PASSED\s+project file - Demo, checkout main/);
    assert.ok(line(a.out, "compiled layouts").includes(path.join(w.ws, "main", "deployment", "web", "layouts")), a.out);
  } finally { w.done(); }
});

test("a field of the wrong kind fails the project-file check, as the suite would report it", () => {
  const w = workspace({ name: "Demo", mcpPort: "seven", studioProVersion: "11.12.6" });
  try {
    const c = run("create-mirror.mjs", "--workspace", w.ws, "--check-only");
    // Named as the wrong kind, not as missing.
    assert.match(line(c.out, "project file"), /^FAILED\s+project file - mcpPort in \.claude\/mendix-project\.json must be a port number; using the default$/);
    assert.doesNotMatch(c.out, /has no/);
    assert.equal(c.status, 1);
    // --no-remote never writes into a file that failed its check.
    const before = fs.readFileSync(w.file, "utf8");
    const nr = run("create-mirror.mjs", "--workspace", w.ws, "--check-only", "--no-remote");
    assert.match(line(nr.out, "record no remote"), /^NOT RUN/);
    assert.equal(fs.readFileSync(w.file, "utf8"), before);
    const a = run("add-layouts.mjs", "--workspace", w.ws, "--check-only");
    assert.match(line(a.out, "project file"), /^FAILED\s+project file - .*mcpPort/);
    assert.equal(a.status, 1);
  } finally { w.done(); }
});

test("--no-remote records mirror.remote false in the settings, keeping every other field (SPB-136)", () => {
  const given = { _comment: "kept", name: "Demo", mcpPort: 7797, studioProVersion: "11.12.6", mirror: { modules: ["Core"] }, jira: { site: "" } };
  const w = workspace(given);
  try {
    const c = run("create-mirror.mjs", "--workspace", w.ws, "--check-only", "--no-remote");
    assert.match(line(c.out, "record no remote"), /^PASSED\s+record no remote - mirror\.remote: false in /);
    const after = JSON.parse(fs.readFileSync(w.file, "utf8"));
    assert.deepEqual(after, { ...given, mirror: { modules: ["Core"], remote: false } });
    assert.equal(readProjectSettings(w.ws).settings.mirror.remote, false);
    // The suite's own command line, as the skill's check 1 runs it, reads it back false.
    const r = spawnSync(process.execPath, [path.join(STARTER, "scripts", "suite.mjs"), "lib/settings.mjs", "--workspace", w.ws, "mirror.remote"], { encoding: "utf8" });
    assert.equal(r.stdout.trim(), "false");
    // A second run says it was already recorded and changes nothing.
    const again = run("create-mirror.mjs", "--workspace", w.ws, "--check-only", "--no-remote");
    assert.match(line(again.out, "record no remote"), /\(already\)$/);

    // A file with a byte-order mark, CRLF line endings and a 4-space indent keeps all three.
    const crlf = workspace();
    try {
      fs.writeFileSync(crlf.file, "﻿" + JSON.stringify({ name: "Demo", mcpPort: 7797, studioProVersion: "11.12.6" }, null, 4).replace(/\n/g, "\r\n") + "\r\n");
      run("create-mirror.mjs", "--workspace", crlf.ws, "--check-only", "--no-remote");
      const t = fs.readFileSync(crlf.file, "utf8");
      assert.ok(t.startsWith("﻿{\r\n    \"name\""), JSON.stringify(t.slice(0, 20)));
      assert.ok(!/[^\r]\n/.test(t), "every line ends CRLF");
      assert.equal(JSON.parse(t.slice(1)).mirror.remote, false);
      assert.deepEqual(fs.readdirSync(path.dirname(crlf.file)), ["mendix-project.json"]); // no temporary file left
    } finally { crlf.done(); }

    // Without the flag nothing is written: the default stays a remote.
    const plain = workspace({ name: "Demo", mcpPort: 7797, studioProVersion: "11.12.6" });
    try {
      const before = fs.readFileSync(plain.file, "utf8");
      const p = run("create-mirror.mjs", "--workspace", plain.ws, "--check-only");
      assert.equal(line(p.out, "record no remote"), "");
      assert.equal(fs.readFileSync(plain.file, "utf8"), before);
    } finally { plain.done(); }
  } finally { w.done(); }
});

test("a settings field set to something other than a block is never overwritten", () => {
  const w = workspace({ name: "Demo", mcpPort: 7797, studioProVersion: "11.12.6", mirror: true });
  try {
    const before = fs.readFileSync(w.file, "utf8");
    assert.throws(() => setProjectSetting(w.ws, "mirror.remote", false), /mirror in .* is not a block/);
    assert.equal(fs.readFileSync(w.file, "utf8"), before);
    assert.deepEqual(fs.readdirSync(path.dirname(w.file)), ["mendix-project.json"]);
    // create-mirror fails its project-file check on it (the reader's problem), so --no-remote writes nothing.
    const c = run("create-mirror.mjs", "--workspace", w.ws, "--check-only", "--no-remote");
    assert.match(line(c.out, "project file"), /^FAILED\s+project file - mirror in .* must be a block/);
    assert.match(line(c.out, "record no remote"), /^NOT RUN/);
    assert.equal(fs.readFileSync(w.file, "utf8"), before);
  } finally { w.done(); }
});

test("no settings file, or one that doesn't parse, fails; a parent folder's file is never used", () => {
  const parent = workspace({ name: "Parent", mcpPort: 7797, studioProVersion: "11.12.6" });
  const child = path.join(parent.ws, "child");
  fs.mkdirSync(child);
  const broken = workspace("{ not json");
  try {
    assert.match(readProjectSettings(child).error, /does not exist/);
    assert.match(line(run("create-mirror.mjs", "--workspace", child, "--check-only").out, "project file"), /^FAILED/);
    assert.match(line(run("add-layouts.mjs", "--workspace", child, "--check-only").out, "project file"), /^FAILED/);
    assert.match(readProjectSettings(broken.ws).error, /doesn't parse/);
  } finally { parent.done(); broken.done(); }
});
