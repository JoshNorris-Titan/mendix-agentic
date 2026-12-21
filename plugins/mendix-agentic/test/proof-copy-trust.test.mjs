// SPB-115: a proof copy (the throwaway, a *-proof copy) isn't trusted in Claude Code unless its mendix-project.json
// sets "trustWorkspace": true; real projects keep the default (trusted unless false). And workspace-doctor says
// whether the workspace is trusted and whether its settings opt it out. Every test reads a temp Claude Code config,
// never the real ~/.claude.json.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as S from "../lib/settings.mjs";
import { runStep, optOutReason, trustKey } from "../lib/workspace-trust.mjs";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const TRUST_CLI = path.join(PLUGIN, "lib", "workspace-trust.mjs");
const { doctor, trustLines } = await import(new URL("../skills/studio-pro-authoring/scripts/workspace-doctor.mjs", import.meta.url));
// how the doctor's command line reads the project: defaults when the file doesn't parse
const { readProject } = await import(new URL("../skills/studio-pro-authoring/scripts/lib/workspace.mjs", import.meta.url));

// a workspace folder named `name` with the given settings, and a Claude Code config trusting `trusted` folders
function setup(name, settings = {}, { trusted = [], config = true } = {}) {
  const box = fs.mkdtempSync(path.join(os.tmpdir(), "spb115-"));
  const ws = path.join(box, name);
  fs.mkdirSync(path.join(ws, ".claude"), { recursive: true });
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ checkout: "main", mcpPort: 7799, ...settings }));
  const file = path.join(box, "cfg", ".claude.json");
  fs.mkdirSync(path.dirname(file));
  const projects = { "C:/Other/Project": { hasTrustDialogAccepted: true } };
  for (const t of trusted) projects[trustKey(t === "." ? ws : t)] = { hasTrustDialogAccepted: true };
  if (config) fs.writeFileSync(file, JSON.stringify({ numStartups: 1, projects }, null, 2) + "\n");
  return { box, ws, file, lad: path.join(box, "lad"), done: () => fs.rmSync(box, { recursive: true, force: true }) };
}

test("isProofCopy: the throwaway and *-proof copies by the workspace folder's own name; real projects and look-alikes aren't", () => {
  for (const n of ["spb-throwaway", "spb-throwaway-b", "throwaway-1117", "Throwaway", "tt-proof", "wq-proof", "spb-072-proof",
    "spb-049-proof-b", "SPB-153-proof2", "spb-1115-proof-b", "proof"]) {
    assert.equal(S.isProofCopy(path.join(os.tmpdir(), n)), true, n);
  }
  for (const n of ["Titan Time", "Brookfield", "WebCoQuote", "Ameristar Orion X", "DataConnect", "Purchasing", "Talon Scheduler",
    "waterproof", "proofing", "bulletproof-app", "throwaways"]) {
    assert.equal(S.isProofCopy(path.join(os.tmpdir(), n)), false, n);
  }
  // only the folder's own name: a real project inside a folder called proof is still a real project
  assert.equal(S.isProofCopy(path.join(os.tmpdir(), "tt-proof", "Titan Time")), false);
  assert.equal(S.isProofCopy(null), false);
});

test("settings: a proof copy defaults trustWorkspace to false; true in its file opts it back in; real projects keep true", () => {
  const proof = path.join(os.tmpdir(), "tt-proof"), real = path.join(os.tmpdir(), "Titan Time");
  const cases = [
    [proof, {}, false, "proof copy"], [proof, { trustWorkspace: null }, false, "proof copy"],
    [proof, { trustWorkspace: true }, true, "setting"], [proof, { trustWorkspace: false }, false, "setting"],
    [proof, { trustWorkspace: "true" }, false, "setting"],
    [real, {}, true, "default"], [real, { trustWorkspace: false }, false, "setting"], [real, { trustWorkspace: true }, true, "setting"],
  ];
  for (const [ws, raw, want, from] of cases) {
    const s = S.normalize(raw, ws);
    assert.equal(s.trustWorkspace, want, `${path.basename(ws)} ${JSON.stringify(raw)}`);
    assert.equal(s.trustWorkspaceFrom, from, `${path.basename(ws)} ${JSON.stringify(raw)}`);
    assert.equal(s.proofCopy, ws === proof);
  }
  // the proof-copy default is a default, not a problem in the file
  assert.deepEqual(S.normalize({}, proof).problems, []);
  assert.equal(optOutReason(S.normalize({}, real)), null);
  assert.match(optOutReason(S.normalize({}, proof)), /proof copy .* set "trustWorkspace": true to trust it/);
  assert.equal(optOutReason(S.normalize({ trustWorkspace: false }, proof)), "trustWorkspace is false");
});

test("kickoff's trust step: a proof copy isn't trusted and the config is untouched; with trustWorkspace true it is", () => {
  const t = setup("spb-throwaway");
  try {
    const before = fs.readFileSync(t.file);
    const r = runStep({ workspace: t.ws, file: t.file });
    assert.equal(r.code, 0, r.line);
    assert.match(r.line, /opts out \(it is a proof copy .*\), so it wasn't trusted/);
    assert.ok(fs.readFileSync(t.file).equals(before), "config unchanged");
    assert.deepEqual(fs.readdirSync(path.dirname(t.file)), [".claude.json"], "no backup written");
    // the command line kickoff runs says the same
    const cli = spawnSync(process.execPath, [TRUST_CLI, "--workspace", t.ws, "--config", t.file], { encoding: "utf8", env: { ...process.env, CLAUDE_CONFIG_DIR: path.join(t.box, "none") } });
    assert.equal(cli.status, 0, cli.stdout + cli.stderr);
    assert.match(cli.stdout, /^trust: .*opts out \(it is a proof copy/);
    assert.ok(fs.readFileSync(t.file).equals(before), "config unchanged by the command line");
    // opting back in trusts it
    fs.writeFileSync(path.join(t.ws, ".claude", "mendix-project.json"), JSON.stringify({ checkout: "main", trustWorkspace: true }));
    const r2 = runStep({ workspace: t.ws, file: t.file });
    assert.equal(r2.code, 0, r2.line);
    assert.match(r2.line, /is now trusted in Claude Code/);
    assert.equal(JSON.parse(fs.readFileSync(t.file, "utf8")).projects[trustKey(t.ws)].hasTrustDialogAccepted, true);
  } finally { t.done(); }
});

test("kickoff's trust step: a real project is still trusted by default", () => {
  const t = setup("Titan Time");
  try {
    const r = runStep({ workspace: t.ws, file: t.file });
    assert.equal(r.code, 0, r.line);
    assert.match(r.line, /is now trusted in Claude Code/);
  } finally { t.done(); }
});

// the doctor's trust section, as text, and its warning count
function doctorTrust(t) {
  const r = doctor(t.ws, S.readSettings(t.ws), { localAppData: t.lad, claudeConfig: t.file });
  const i = r.lines.indexOf("== Claude Code trust ==");
  assert.ok(i >= 0, r.lines.join("\n"));
  return { section: r.lines.slice(i + 1), all: r };
}

test("workspace-doctor: a real project, trusted or not yet, and its trustWorkspace", () => {
  let t = setup("Titan Time", {}, { trusted: ["."] });
  try {
    const { section } = doctorTrust(t);
    assert.deepEqual(section, [`  ok    ${trustKey(t.ws)} is trusted in Claude Code; trustWorkspace is unset (on by default)`]);
  } finally { t.done(); }
  t = setup("Titan Time", { trustWorkspace: true });
  try {
    const { section } = doctorTrust(t);
    assert.equal(section.length, 1);
    assert.match(section[0], /^  --    .* isn't trusted in Claude Code yet; trustWorkspace is true, so kickoff trusts it before a hands-off run/);
  } finally { t.done(); }
  // trusted through a folder above it
  t = setup("Titan Time");
  try {
    fs.writeFileSync(t.file, JSON.stringify({ projects: { [trustKey(t.box)]: { hasTrustDialogAccepted: true } } }));
    const { section } = doctorTrust(t);
    assert.match(section[0], new RegExp(`^  ok    .* is trusted in Claude Code \\(through ${trustKey(t.box).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\)`));
  } finally { t.done(); }
});

test("workspace-doctor: opted out by trustWorkspace false or by the proof-copy default; warns only when still trusted", () => {
  let t = setup("Titan Time", { trustWorkspace: false });
  try {
    const { section } = doctorTrust(t);
    assert.equal(section.length, 1);
    assert.match(section[0], /^  ok    .* isn't trusted in Claude Code, as its settings ask: it opts out \(trustWorkspace is false\)/);
  } finally { t.done(); }
  t = setup("tt-proof");
  try {
    const { section } = doctorTrust(t);
    // the file says nothing, so it is shown as the suite's reading of the folder name, not as what the settings ask
    assert.equal(section.length, 1);
    assert.match(section[0], /^  --    .* is treated as a proof copy by its folder name \("tt-proof"\), so it isn't trusted in Claude Code .*If it's a real project, set "trustWorkspace": true in \.claude\/mendix-project\.json$/);
    assert.doesNotMatch(section[0], /as its settings ask/);
  } finally { t.done(); }
  t = setup("spb-throwaway", {}, { trusted: ["."] });
  try {
    const { section, all } = doctorTrust(t);
    assert.match(section[0], /^  WARN  .* opts out \(it is a proof copy .*\), but it is still trusted in Claude Code: its own entry .*The suite never takes trust away; Josh may remove it by hand\./);
    assert.ok(all.bad >= 1);
  } finally { t.done(); }
  t = setup("spb-throwaway", { trustWorkspace: "no" }, { trusted: ["."] });
  try {
    const { section } = doctorTrust(t);
    assert.match(section[0], /^  WARN  .* opts out \(trustWorkspace is "no", which isn't true or false and counts as false\), but it is still trusted/);
  } finally { t.done(); }
});

test("workspace-doctor: no Claude Code config, or one that doesn't parse, is shown, not warned", () => {
  let t = setup("Titan Time", {}, { config: false });
  try {
    const { section } = doctorTrust(t);
    assert.match(section[0], /^  --    no Claude Code config at .*, so .* isn't trusted in Claude Code yet; kickoff trusts it/);
  } finally { t.done(); }
  t = setup("wq-proof", {}, { config: false });
  try {
    assert.match(doctorTrust(t).section[0], /^  --    no Claude Code config .*; it opts out \(it is a proof copy/);
  } finally { t.done(); }
  t = setup("Titan Time");
  try {
    fs.writeFileSync(t.file, "{ not json");
    assert.match(doctorTrust(t).section[0], /^  --    couldn't read whether .* is trusted in Claude Code/);
  } finally { t.done(); }
});

test("settings: reading settings twice, or for another workspace first, keeps the proof-copy default and the file's own value", () => {
  const proof = path.join(os.tmpdir(), "spb-throwaway"), real = path.join(os.tmpdir(), "Titan Time");
  const twice = S.normalize(S.normalize({ checkout: "main" }, proof), proof);
  assert.equal(twice.trustWorkspace, false);
  assert.equal(twice.trustWorkspaceFrom, "proof copy");
  // read for no workspace (default true), then for the proof copy: the proof default, not "setting"
  const noWs = S.normalize(S.normalize({ checkout: "main" }, null), proof);
  assert.equal(noWs.trustWorkspace, false);
  assert.equal(noWs.trustWorkspaceFrom, "proof copy");
  // read for the proof copy, then for a real project: the real default comes back
  const back = S.normalize(S.normalize({}, proof), real);
  assert.equal(back.trustWorkspace, true);
  assert.equal(back.trustWorkspaceFrom, "default");
  // the file's own value stays the file's
  for (const v of [true, false]) {
    const r = S.normalize(S.normalize({ trustWorkspace: v }, proof), proof);
    assert.equal(r.trustWorkspace, v);
    assert.equal(r.trustWorkspaceFrom, "setting");
  }
});

test("workspace-doctor: with no settings file, a project passed in plain or already read (for no workspace, or twice) still gets the proof-copy default; the doctor writes nothing", () => {
  const t = setup("spb-072-proof", {}, { trusted: [] });
  try {
    fs.rmSync(path.join(t.ws, ".claude", "mendix-project.json"));
    const before = fs.readFileSync(t.file);
    const raw = { checkout: "main", mcpPort: 7799 };
    for (const [label, project] of [["plain", { ...raw }], ["read for no workspace", S.normalize({ ...raw }, null)],
      ["read twice", S.normalize(S.normalize({ ...raw }, t.ws), t.ws)]]) {
      const r = doctor(t.ws, project, { localAppData: t.lad, claudeConfig: t.file });
      const i = r.lines.indexOf("== Claude Code trust ==");
      assert.match(r.lines[i + 1], /^  --    .* is treated as a proof copy by its folder name \("spb-072-proof"\), so it isn't trusted/, label);
    }
    // a wrong value read once still reads as the wrong value it was
    const wrong = doctor(t.ws, S.normalize({ ...raw, trustWorkspace: "no" }, null), { localAppData: t.lad, claudeConfig: t.file });
    assert.ok(wrong.lines.some((l) => /trustWorkspace is "no", which isn't true or false/.test(l)), wrong.lines.join("\n"));
    assert.ok(fs.readFileSync(t.file).equals(before));
    assert.deepEqual(fs.readdirSync(path.dirname(t.file)), [".claude.json"]);
  } finally { t.done(); }
});

test("still trusted while opted out: every entry that trusts it is named, in the doctor and the trust step", () => {
  const t = setup("spb-throwaway");
  try {
    const k = trustKey(t.ws), lower = k.replace(/^([A-Z]):/, (m, d) => `${d.toLowerCase()}:`);
    fs.writeFileSync(t.file, JSON.stringify({ projects: { [k]: { hasTrustDialogAccepted: true }, [lower]: { hasTrustDialogAccepted: true } } }));
    const before = fs.readFileSync(t.file);
    const { section, all } = doctorTrust(t);
    assert.equal(section.length, 1);
    assert.match(section[0], /^  WARN  /);
    assert.ok(all.bad >= 1);
    if (process.platform === "win32" && k !== lower) {
      assert.ok(section[0].includes(`its own entries "${k}", "${lower}"`), section[0]);
      assert.match(section[0], /take hasTrustDialogAccepted out of each of those entries/);
    }
    assert.match(section[0], /The suite never takes trust away; Josh may remove it by hand\./);
    assert.doesNotMatch(section[0], /can't be untrusted on its own/);
    const r = runStep({ workspace: t.ws, file: t.file });
    assert.equal(r.code, 0);
    if (process.platform === "win32" && k !== lower) assert.ok(r.line.includes(`"${k}", "${lower}"`), r.line);
    assert.match(r.line, /The suite never takes trust away; Josh may remove it by hand/);
    assert.ok(fs.readFileSync(t.file).equals(before), "nothing written");
  } finally { t.done(); }
});

test("still trusted through a folder above it: no advice to untrust that folder; it can't be untrusted on its own", () => {
  const t = setup("tt-proof");
  try {
    const parent = trustKey(t.box);
    fs.writeFileSync(t.file, JSON.stringify({ projects: { [parent]: { hasTrustDialogAccepted: true } } }));
    const { section } = doctorTrust(t);
    assert.match(section[0], /^  WARN  /);
    assert.ok(section[0].includes(`the folder above it "${parent}" trusts it, and everything under it`), section[0]);
    assert.ok(section[0].includes(`It can't be untrusted on its own while "${parent}" is trusted: untrusting that folder would untrust every project under it too.`), section[0]);
    assert.doesNotMatch(section[0], /take hasTrustDialogAccepted out/);
    const r = runStep({ workspace: t.ws, file: t.file });
    assert.match(r.line, /can't be untrusted on its own/);
    assert.doesNotMatch(r.line, /take hasTrustDialogAccepted out/);
    // its own entry and a parent: both named, and only its own entry is offered to take out
    fs.writeFileSync(t.file, JSON.stringify({ projects: { [parent]: { hasTrustDialogAccepted: true }, [trustKey(t.ws)]: { hasTrustDialogAccepted: true } } }));
    const both = doctorTrust(t).section[0];
    assert.ok(both.includes(`its own entry "${trustKey(t.ws)}"`) && both.includes(`"${parent}"`), both);
    assert.match(both, /take hasTrustDialogAccepted out of that entry\. It can't be untrusted on its own while/);
  } finally { t.done(); }
});

test("a settings file that doesn't parse: the doctor warns that kickoff won't trust it, as the trust step refuses", () => {
  for (const name of ["Titan Time", "spb-throwaway"]) {
    const t = setup(name, {}, { trusted: [] });
    try {
      fs.writeFileSync(path.join(t.ws, ".claude", "mendix-project.json"), "{ broken");
      const step = runStep({ workspace: t.ws, file: t.file });
      assert.equal(step.code, 1);
      assert.match(step.line, /doesn't parse/);
      const r = doctor(t.ws, readProject(t.ws), { localAppData: t.lad, claudeConfig: t.file });
      const line = r.lines[r.lines.indexOf("== Claude Code trust ==") + 1];
      assert.match(line, /^  WARN  kickoff won't trust .*: .*doesn't parse.*\. Fix the file first\. It isn't trusted in Claude Code\./, name);
      assert.doesNotMatch(line, /kickoff trusts it|as its settings ask/);
    } finally { t.done(); }
  }
});

test("a settings file that doesn't parse and no Claude Code config: the doctor still warns that kickoff won't trust it", () => {
  for (const name of ["Titan Time", "spb-throwaway"]) {
    const t = setup(name, {}, { config: false });
    try {
      fs.writeFileSync(path.join(t.ws, ".claude", "mendix-project.json"), "{ broken");
      const step = runStep({ workspace: t.ws, file: t.file });
      assert.equal(step.code, 1);
      assert.match(step.line, /doesn't parse/);
      const r = doctor(t.ws, readProject(t.ws), { localAppData: t.lad, claudeConfig: t.file });
      const i = r.lines.indexOf("== Claude Code trust ==");
      assert.deepEqual(r.lines.slice(i + 1), [r.lines[i + 1]], "one trust line");
      assert.match(r.lines[i + 1], /^  WARN  kickoff won't trust .*: .*doesn't parse.*\. Fix the file first\.$/, name);
      assert.doesNotMatch(r.lines[i + 1], /no Claude Code config|kickoff trusts it|proof copy/);
      assert.ok(r.bad >= 1);
      assert.equal(fs.existsSync(t.file), false, "no config created");
    } finally { t.done(); }
  }
});

test("settings: a reader's output re-read without trustWorkspaceFrom or raw never makes a proof copy trusted", () => {
  const real = path.join(os.tmpdir(), "Titan Time"), proof = path.join(os.tmpdir(), "spb-throwaway");
  const once = S.normalize({}, real);
  const { trustWorkspaceFrom, ...noFrom } = once;
  const { raw, ...noRaw } = once;
  for (const [label, input] of [["without trustWorkspaceFrom", noFrom], ["without raw", noRaw], ["JSON copy", JSON.parse(JSON.stringify(once))]]) {
    const r = S.normalize(input, proof);
    assert.equal(r.trustWorkspace, false, label);
    assert.equal(r.trustWorkspaceFrom, "proof copy", label);
  }
  // the file's own true still holds when its origin is kept
  assert.equal(S.normalize(S.normalize({ trustWorkspace: true }, real), proof).trustWorkspace, true);
});
