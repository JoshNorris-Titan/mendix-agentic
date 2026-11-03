// cloud-read.mjs wait (studio-pro-box SPB-103, p1): after a push, wait until the dev environment runs a build of that
// commit or a later one. A stand-in for the Deploy API on localhost answers; a temp git repo stands in for the checkout.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "release-runbook", "scripts", "cloud-read.mjs");
const APP = "11111111-2222-3333-4444-555555555555";
const git = (cwd, ...a) => execFileSync("git", ["-C", cwd, ...a], { encoding: "utf8" }).trim();

function workspace() {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-wait-"));
  const co = path.join(ws, "main");
  fs.mkdirSync(co);
  git(co, "init", "-q", "-b", "main");
  git(co, "config", "user.email", "t@example.com");
  git(co, "config", "user.name", "Test");
  const shas = [];
  for (const n of ["one", "two", "three"]) {
    fs.writeFileSync(path.join(co, "f.txt"), n);
    git(co, "add", "-A");
    git(co, "commit", "-q", "-m", n);
    shas.push(git(co, "rev-parse", "HEAD"));
  }
  fs.mkdirSync(path.join(ws, ".claude"));
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "Wait test", checkout: "main", cloud: { appId: APP } }));
  return { ws, shas };
}

// states: one environment answer per poll; the last repeats.
function fakeCloud(states) {
  let n = 0;
  const server = http.createServer((req, res) => {
    if (req.method !== "GET") { res.writeHead(405); return res.end(); }
    if (!req.url.startsWith(`/apps/${APP}/environments`)) { res.writeHead(404); return res.end("{}"); }
    const s = states[Math.min(n++, states.length - 1)];
    if (s.fail) { res.writeHead(503); return res.end("busy"); }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ environments: [
      { name: "Production", id: "p", state: "running", isProduction: true, package: { modelVersion: "1.0.0.aaaaaaaa" } },
      { name: "Development", id: "d", state: s.state, isProduction: false, url: "https://dev.example", package: s.mv ? { modelVersion: s.mv } : null },
    ] }));
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

function run(ws, server, ...args) {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [SCRIPT, "wait", "--workspace", ws, ...args], {
      env: { ...process.env, MENDIX_PAT: "test-token", MENDIX_CLOUD_V4: `http://127.0.0.1:${server.address().port}` },
    });
    let out = "";
    p.stdout.on("data", (c) => (out += c));
    p.stderr.on("data", (c) => (out += c));
    p.on("close", (status) => resolve({ status, out }));
  });
}

test("waits through the old build and a restart, then reports this commit running", async () => {
  const { ws, shas } = workspace();
  const s = await fakeCloud([
    { state: "running", mv: `2.0.1.${shas[0].slice(0, 8)}` },
    { state: "stopped", mv: `2.0.2.${shas[2].slice(0, 8)}` },
    { state: "running", mv: `2.0.2.${shas[2].slice(0, 8)}` },
  ]);
  try {
    const r = await run(ws, s, "--env", "Development", "--commit", shas[2], "--interval", "0.05", "--timeout", "10");
    assert.equal(r.status, 0, r.out);
    assert.match(r.out, /"builtFrom": "this commit"/);
    assert.match(r.out, /Development: stopped/);
  } finally { s.close(); fs.rmSync(ws, { recursive: true, force: true }); }
});

test("a later build that contains the commit counts", async () => {
  const { ws, shas } = workspace();
  const s = await fakeCloud([{ state: "running", mv: `2.0.3.${shas[2].slice(0, 8)}` }]);
  try {
    const r = await run(ws, s, "--env", "Development", "--commit", shas[1], "--interval", "0.05", "--timeout", "5");
    assert.equal(r.status, 0, r.out);
    assert.match(r.out, /built from a later commit/);
  } finally { s.close(); fs.rmSync(ws, { recursive: true, force: true }); }
});

test("an older build never counts; it times out with exit 4", async () => {
  const { ws, shas } = workspace();
  const s = await fakeCloud([{ state: "running", mv: `2.0.1.${shas[0].slice(0, 8)}` }]);
  try {
    const r = await run(ws, s, "--env", "Development", "--commit", shas[2], "--interval", "0.1", "--timeout", "0.5");
    assert.equal(r.status, 4, r.out);
    assert.match(r.out, /TIMEOUT: .*not a build of/);
  } finally { s.close(); fs.rmSync(ws, { recursive: true, force: true }); }
});

test("a stand-in that isn't on this machine is refused", async () => {
  const r = await new Promise((resolve) => {
    const p = spawn(process.execPath, [SCRIPT, "wait", "--env", "Development", "--commit", "abc1234"], { env: { ...process.env, MENDIX_PAT: "t", MENDIX_CLOUD_V4: "http://example.com/api" } });
    let out = ""; p.stderr.on("data", (c) => (out += c)); p.on("close", (status) => resolve({ status, out }));
  });
  assert.equal(r.status, 1);
  assert.match(r.out, /may only name this machine/);
});

test("a failed read is retried, not fatal", async () => {
  const { ws, shas } = workspace();
  const s = await fakeCloud([{ fail: true }, { state: "running", mv: `2.0.2.${shas[2].slice(0, 8)}` }]);
  try {
    const r = await run(ws, s, "--env", "Development", "--commit", shas[2], "--interval", "0.05", "--timeout", "5");
    assert.equal(r.status, 0, r.out);
    assert.match(r.out, /read failed, retrying/);
  } finally { s.close(); fs.rmSync(ws, { recursive: true, force: true }); }
});

test("a model version ending in a build number is never taken for a hash", async () => {
  const { ws, shas } = workspace();
  const s = await fakeCloud([{ state: "running", mv: `1.0.0.${shas[2].slice(0, 2)}` }]);
  try {
    const r = await run(ws, s, "--env", "Development", "--commit", shas[2], "--interval", "0.1", "--timeout", "0.5");
    assert.equal(r.status, 4, r.out);
  } finally { s.close(); fs.rmSync(ws, { recursive: true, force: true }); }
});
