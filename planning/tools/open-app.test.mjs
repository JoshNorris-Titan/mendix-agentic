// SPB-044: open-app.ps1 -WhatIf against a temporary apps.json and workspace. Starts no Studio Pro and writes no token.
//   node --test planning/tools/open-app.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, "open-app.ps1");
const modelMjs = path.join(here, "..", "..", "plugins", "mendix-agentic", "skills", "autonomous", "scripts", "model.mjs");

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "spb-044-"));
  const ws = path.join(root, "Real Project");
  fs.mkdirSync(path.join(ws, ".claude"), { recursive: true });
  fs.mkdirSync(path.join(ws, "main"));
  const mpr = path.join(ws, "main", "App.mpr");
  fs.writeFileSync(mpr, "");
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({
    checkout: "main", mpr: "App.mpr", mcpPort: 7795, studioProVersion: "99.0.0",
    autonomous: { app: "real-app", modelPort: 8895, studioProArgs: ["--enable-automation-mode", "--from-project"] },
  }));
  const noProject = path.join(root, "no-project");
  fs.mkdirSync(noProject);
  const local = path.join(root, "LocalAppData");
  fs.mkdirSync(local);
  // version 99.0.0: no real Studio Pro matches it, so the open-version check can't refuse
  const apps = {
    studioPro: "C:/Program Files/Mendix/99.0.0/modeler/studiopro.exe", version: "99.0.0",
    apps: {
      real: { mpr, workspace: ws, port: 7795, args: ["--from-apps-json"], modelPort: 8795 },
      proof: { mpr, port: 7799, args: ["--from-apps-json"], modelPort: 8799 },
      gone: { mpr, workspace: noProject, port: 7798, args: ["--from-apps-json"], modelPort: 8798 },
      drift: { mpr, workspace: ws, port: 7000, args: [] },
    },
  };
  const config = path.join(root, "apps.json");
  fs.writeFileSync(config, JSON.stringify(apps));
  return { root, ws, mpr, local, config };
}

function whatIf(f, app) {
  const r = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script, "-App", app, "-Config", f.config, "-WhatIf"],
    { encoding: "utf8", env: { ...process.env, LOCALAPPDATA: f.local } });
  return { status: r.status, out: r.stdout + r.stderr };
}

// the token file the suite's model.mjs reads for an app, asked of model.mjs itself (it loads a workspace's settings on import)
function suiteTokenFile(f, app) {
  const r = spawnSync(process.execPath, ["--input-type=module", "-e",
    `const m = await import(${JSON.stringify(pathToFileURL(modelMjs).href)}); process.stdout.write(m.tokenFileFor(${JSON.stringify(app)}))`],
    { encoding: "utf8", cwd: f.ws, env: { ...process.env, LOCALAPPDATA: f.local, MENDIX_WORKSPACE: f.ws } });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
}

test("a workspace's project file gives the model port, arguments and token name; the token goes where model.mjs reads it", () => {
  const f = fixture();
  try {
    const { status, out } = whatIf(f, "real");
    assert.equal(status, 0, out);
    assert.match(out, /settings: model port 8895 from .*mendix-project\.json; args '--enable-automation-mode --from-project' from .*mendix-project\.json; token name real-app from .*mendix-project\.json/);
    assert.match(out, /--web-server-port=8895 /);
    assert.doesNotMatch(out, /--from-apps-json|8795/);
    const want = suiteTokenFile(f, "real-app");
    assert.equal(want, path.join(f.local, "mendix-agentic", "real-app.model-token"));
    assert.ok(out.includes(`would write a new model service token to ${want} `), out);
    // (PowerShell itself may make LOCALAPPDATA\Microsoft; nothing of ours)
    assert.ok(!fs.existsSync(path.join(f.local, "mendix-agentic")) && !fs.existsSync(path.join(f.local, "spb-box")), "a dry run writes no token");
  } finally { fs.rmSync(f.root, { recursive: true, force: true }); }
});

test("an entry with no workspace (a proof copy) keeps apps.json's values, token named by its key", () => {
  const f = fixture();
  try {
    const { status, out } = whatIf(f, "proof");
    assert.equal(status, 0, out);
    assert.match(out, /settings: model port 8799 from apps\.json; args '--from-apps-json' from apps\.json; token name proof from the apps\.json key/);
    assert.ok(out.includes(path.join(f.local, "mendix-agentic", "proof.model-token")), out);
    assert.ok(out.includes(path.join(f.local, "spb-box", "proof.model-token")), out);
  } finally { fs.rmSync(f.root, { recursive: true, force: true }); }
});

test("a workspace with no project file falls back to apps.json and says so", () => {
  const f = fixture();
  try {
    const { status, out } = whatIf(f, "gone");
    assert.equal(status, 0, out);
    assert.match(out, /WARN .*no \.claude\\mendix-project\.json; using apps\.json's values/);
    assert.match(out, /settings: model port 8798 from apps\.json/);
  } finally { fs.rmSync(f.root, { recursive: true, force: true }); }
});

test("an MCP port that differs between apps.json and the project file is flagged", () => {
  const f = fixture();
  try {
    const { status, out } = whatIf(f, "drift");
    assert.equal(status, 0, out);
    assert.match(out, /WARN .*has mcpPort 7795 but apps\.json opens drift on 7000/);
    assert.match(out, /model port 8895 from .*mendix-project\.json/, "a project's modelPort applies even when apps.json has none");
  } finally { fs.rmSync(f.root, { recursive: true, force: true }); }
});
