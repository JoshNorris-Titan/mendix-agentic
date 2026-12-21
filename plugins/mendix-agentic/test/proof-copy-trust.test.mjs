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
    assert.match(section[0], /^  ok    .* isn't trusted in Claude Code, as its settings ask: it opts out \(it is a proof copy .*set "trustWorkspace": true to trust it\)/);
  } finally { t.done(); }
  t = setup("spb-throwaway", {}, { trusted: ["."] });
  try {
    const { section, all } = doctorTrust(t);
    assert.match(section[0], /^  WARN  .* is trusted in Claude Code, but it opts out \(it is a proof copy .*\)\. The suite never takes trust away/);
    assert.ok(all.bad >= 1);
  } finally { t.done(); }
  t = setup("spb-throwaway", { trustWorkspace: "no" }, { trusted: ["."] });
  try {
    const { section } = doctorTrust(t);
    assert.match(section[0], /^  WARN  .*but it opts out \(trustWorkspace is "no", which isn't true or false and counts as false\)/);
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

test("workspace-doctor: a project passed without its raw file still gets the proof-copy default; the doctor writes nothing", () => {
  const t = setup("spb-072-proof", {}, { trusted: [] });
  try {
    const before = fs.readFileSync(t.file);
    const lines = trustLines(t.ws, S.normalize({ checkout: "main" }, t.ws), { file: t.file });
    assert.equal(lines[0][0], "ok");
    const r = doctor(t.ws, { checkout: "main", mcpPort: 7799 }, { localAppData: t.lad, claudeConfig: t.file });
    assert.ok(r.lines.some((l) => /opts out \(it is a proof copy/.test(l)), r.lines.join("\n"));
    assert.ok(fs.readFileSync(t.file).equals(before));
    assert.deepEqual(fs.readdirSync(path.dirname(t.file)), [".claude.json"]);
  } finally { t.done(); }
});
