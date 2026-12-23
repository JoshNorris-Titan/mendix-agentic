// The one Mendix Cloud connection: lib/mendix-cloud.mjs is the only place the cloud skills read the
// token and call the Deploy API; it sends GET only, to the Deploy API hosts only, and never prints the
// token. Exercised against a stand-in on this machine; the real Deploy API is never called.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const LIB = pathToFileURL(path.join(PLUGIN, "lib", "mendix-cloud.mjs")).href;
const SCRIPTS = {
  "release-runbook": path.join(PLUGIN, "skills", "release-runbook", "scripts", "cloud-read.mjs"),
  "deployment-summary": path.join(PLUGIN, "skills", "deployment-summary", "scripts", "builds.mjs"),
  "check-logs": path.join(PLUGIN, "skills", "check-logs", "scripts", "fetch-logs.mjs"),
};

async function standIn() {
  const seen = [];
  const server = http.createServer((req, res) => {
    seen.push({ method: req.method, url: req.url, auth: req.headers.authorization });
    if (req.headers.authorization !== "MxToken good-token") { res.writeHead(401); return res.end("nope good-token"); }
    if (req.url === "/v4/apps/11111111-2222-3333-4444-555555555555") return json(res, { subdomain: "myapp" });
    if (req.url === "/v1/apps/myapp/environments") return json(res, [{ Mode: "Acceptance", Status: "Running", ModelVersion: "1.2.3.abcdef12" }]);
    res.writeHead(404); res.end();
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;
  return { server, seen, env: { MENDIX_CLOUD_V4: `http://127.0.0.1:${port}/v4`, MENDIX_CLOUD_V1: `http://127.0.0.1:${port}/v1` } };
}
const json = (res, x) => { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(x)); };
async function withEnv(vars, fn) {
  const old = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]));
  Object.assign(process.env, vars);
  try { return await fn(); } finally { for (const [k, v] of Object.entries(old)) v === undefined ? delete process.env[k] : (process.env[k] = v); }
}
function runScript(script, args, env) {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [script, ...args], { env: { ...process.env, ...env } });
    let out = "";
    p.stdout.on("data", (c) => (out += c)); p.stderr.on("data", (c) => (out += c));
    p.on("close", (status) => resolve({ status, out }));
  });
}

test("every cloud script uses the shared client and keeps no Deploy API access of its own", () => {
  for (const [skill, f] of Object.entries(SCRIPTS)) {
    const s = fs.readFileSync(f, "utf8");
    assert.match(s, /from "\.\.\/\.\.\/\.\.\/lib\/mendix-cloud\.mjs"/, skill);
    assert.doesNotMatch(s, /MxToken|HKCU\\\\Environment|deploy\.mendix\.com|cloud\.home\.mendix\.com/, `${skill} sets up its own access`);
  }
  // cloud-dev-proof has no script of its own: it waits through release-runbook's reader and reads logs through check-logs.
  const proof = fs.readFileSync(path.join(PLUGIN, "skills", "cloud-dev-proof", "SKILL.md"), "utf8");
  assert.match(proof, /release-runbook\/scripts\/cloud-read\.mjs/);
  assert.match(proof, /fetch-logs\.mjs/);
  assert.equal(fs.readdirSync(path.join(PLUGIN, "skills", "cloud-dev-proof")).includes("scripts"), false);
  // The lib sends nothing but GET.
  assert.doesNotMatch(fs.readFileSync(fileURLToPath(LIB), "utf8"), /method: "(POST|PUT|PATCH|DELETE)"/);
});

test("readToken: MENDIX_PAT, trimmed; nothing set is null", async () => {
  const { readToken } = await import(LIB);
  assert.equal(readToken({ MENDIX_PAT: "  abc \n" }), "abc");
  assert.equal(readToken({}), null);
});

test("the client sends GET with MxToken, resolves the subdomain, and redacts the token from errors", async () => {
  const s = await standIn();
  try {
    await withEnv(s.env, async () => {
      const { createClient, resolveSubdomain } = await import(LIB);
      const c = createClient({ token: "good-token" });
      const sub = await resolveSubdomain(c, os.tmpdir(), { cloud: { appId: "11111111-2222-3333-4444-555555555555" } });
      assert.equal(sub, "myapp");
      assert.deepEqual(s.seen.map((r) => r.method), ["GET"]);
      assert.equal(s.seen[0].auth, "MxToken good-token");
      const bad = createClient({ token: "good-tokenX" });
      await assert.rejects(bad.get(`${bad.v1}/apps/myapp/environments`), (e) => e.status === 401 && /-> 401 \(token missing/.test(e.message) && !e.message.includes("good-tokenX"));
      await assert.rejects(c.get("https://example.com/x"), /refused: example\.com is not the Deploy API/);
      await assert.rejects(resolveSubdomain(c, os.tmpdir(), { cloud: {} }), (e) => e.code === "NO-APP");
      assert.equal(await resolveSubdomain(c, os.tmpdir(), { cloud: {} }, { subdomain: "given" }), "given");
    });
  } finally { s.server.close(); }
});

test("a test override that names another machine is refused", async () => {
  await withEnv({ MENDIX_CLOUD_V1: "http://example.com/api" }, async () => {
    const { createClient } = await import(LIB);
    assert.throws(() => createClient({ token: "t" }), /MENDIX_CLOUD_V1 may only name this machine/);
  });
});

test("deployment-summary's builds.mjs reads through the shared client", async () => {
  const s = await standIn();
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-cloud-"));
  try {
    const r = await runScript(SCRIPTS["deployment-summary"], ["--workspace", ws, "--app", "11111111-2222-3333-4444-555555555555"], { ...s.env, MENDIX_PAT: "good-token" });
    assert.equal(r.status, 0, r.out);
    assert.match(r.out, /=== myapp ===/);
    assert.match(r.out, /Acceptance\s+Running\s+1\.2\.3\.abcdef12\s+commit=abcdef12/);
    assert.ok(s.seen.every((x) => x.method === "GET"));
  } finally { s.server.close(); fs.rmSync(ws, { recursive: true, force: true }); }
});

test("no token: each script stops with exit 2 and the same NO-TOKEN line", async () => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-cloud-"));
  // With a stand-in named, only the process environment counts: never the stored token or the Windows setting.
  try {
    for (const [skill, args] of [["deployment-summary", ["--workspace", ws, "--subdomain", "x"]], ["check-logs", ["--workspace", ws, "--subdomain", "x", "--out", path.join(ws, "logs")]], ["release-runbook", ["envs", "--workspace", ws, "--app", "x"]]]) {
      const r = await runScript(SCRIPTS[skill], args, { MENDIX_PAT: "", MENDIX_CLOUD_V4: "http://127.0.0.1:9", MENDIX_CLOUD_V1: "http://127.0.0.1:9" });
      assert.equal(r.status, 2, `${skill}: ${r.out}`);
      assert.match(r.out, /NO-TOKEN: no Mendix token is stored/, skill);
    }
  } finally { fs.rmSync(ws, { recursive: true, force: true }); }
});

test("another project's app is refused before anything is sent; the checkout's own needs no setting (SPB-265)", async () => {
  const s = await standIn(), ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-cloud-")), mine = "11111111-2222-3333-4444-555555555555", other = "99999999-2222-3333-4444-555555555555";
  try {
    fs.mkdirSync(path.join(ws, ".claude")); fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), "{}");
    execFileSync("git", ["init", "-q", path.join(ws, "main")]);
    execFileSync("git", ["-C", path.join(ws, "main"), "remote", "add", "origin", `https://git.api.mendix.com/${mine}.git/`]);
    const env = { ...s.env, MENDIX_PAT: "good-token" };
    for (const [skill, args] of [["deployment-summary", []], ["check-logs", ["--out", path.join(ws, "logs")]], ["release-runbook", ["envs"]]]) {
      const r = await runScript(SCRIPTS[skill], [...args, "--workspace", ws, "--app", other], env);
      assert.notEqual(r.status, 0, skill); assert.match(r.out, /REFUSED: 99999999-.* is not this project's app/, skill);
    }
    assert.equal(s.seen.length, 0);
    const sub = await runScript(SCRIPTS["deployment-summary"], ["--workspace", ws, "--subdomain", "theirs"], env);
    assert.match(sub.out, /REFUSED: theirs is not/); assert.ok(s.seen.every((x) => !x.url.includes("theirs")));
    // the settings alone name the app (a proof copy), or name another subdomain than the checkout's app has
    const settings = (x) => fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify(x));
    settings({ cloud: { subdomain: "theirs" } });
    assert.match((await runScript(SCRIPTS["deployment-summary"], ["--workspace", ws], env)).out, /REFUSED: the project's settings name theirs, but its app is myapp/);
    settings({ cloud: { subdomain: "myapp" } });
    assert.match((await runScript(SCRIPTS["deployment-summary"], ["--workspace", ws, "--app", other], env)).out, /REFUSED: 99999999/);
    execFileSync("git", ["-C", path.join(ws, "main"), "remote", "set-url", "origin", path.join(ws, "copy-remote.git")]);
    settings({ cloud: { appId: mine } });
    for (const a of [["--app", other], ["--subdomain", "theirs"]]) assert.match((await runScript(SCRIPTS["deployment-summary"], ["--workspace", ws, ...a], env)).out, /REFUSED: .* is not this project's app/);
    assert.ok(s.seen.every((x) => !/theirs|99999999/.test(x.url)));
    const own = await runScript(SCRIPTS["deployment-summary"], ["--workspace", ws], env);
    assert.equal(own.status, 0, own.out); assert.match(own.out, /=== myapp ===/);
  } finally { s.server.close(); fs.rmSync(ws, { recursive: true, force: true }); }
});

test("check-logs reads a day's log, and cloud-read lists the environments as Mendix names them (SPB-265)", async () => {
  const id = "11111111-2222-3333-4444-555555555555", ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-cloud-")), seen = [];
  const server = http.createServer((q, r) => {
    seen.push([q.url, q.headers.authorization]);
    if (q.url === `/v4/apps/${id}`) return json(r, { subdomain: "myapp" });
    if (q.url.startsWith(`/v4/apps/${id}/environments`)) return json(r, { Environments: [{ id: "e1", name: "Production", isProduction: true, state: "Running" }] });
    if (/\/logs\//.test(q.url)) return json(r, { DownloadUrl: `http://127.0.0.1:${server.address().port}/file` });
    if (q.url === "/file") return r.end("2026-12-22T10:00:00.000000 [APP/PROC/WEB/0]   ERROR - Mail: it broke\n");
    json(r, { Status: "Running", Name: "p.mda" });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const b = `http://127.0.0.1:${server.address().port}`, env = { MENDIX_CLOUD_V4: `${b}/v4`, MENDIX_CLOUD_V1: `${b}/v1`, MENDIX_PAT: "good-token" };
  try {
    const logs = await runScript(SCRIPTS["check-logs"], ["--workspace", ws, "--app", id, "--env", "Production", "--days", "1", "--out", path.join(ws, "logs")], env);
    assert.equal(logs.status, 0, logs.out); assert.match(logs.out, /it broke/); assert.doesNotMatch(logs.out, /LOG-ERR|STATUS-ERR/);
    assert.equal(seen.find(([u]) => u === "/file")[1], undefined);
    const envs = await runScript(SCRIPTS["release-runbook"], ["envs", "--workspace", ws, "--app", id], env);
    assert.equal(envs.status, 0, envs.out); assert.match(envs.out, /"name": "Production"/);
  } finally { server.close(); fs.rmSync(ws, { recursive: true, force: true }); }
});
