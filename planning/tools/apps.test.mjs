// The plan's apps.json reader (apps.mjs). Reads temporary files only; opens nothing.
//   node --test planning/tools/apps.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { planToken, tokenAppFor } from "./apps.mjs";
import { tokenFileFor } from "../../plugins/mendix-agentic/lib/model-token.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.join(here, "..", "..");

function tmp() { return fs.mkdtempSync(path.join(os.tmpdir(), "spb-apps-")); }

test("SPB-090: planToken reads the suite's token file, named as open-app.ps1 names it", () => {
  const root = tmp();
  try {
    const local = path.join(root, "Local");
    const ws = path.join(root, "ws");
    fs.mkdirSync(path.join(ws, ".claude"), { recursive: true });
    fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ autonomous: { app: "real-app" } }));
    const config = path.join(root, "apps.json");
    fs.writeFileSync(config, JSON.stringify({ apps: { proof: { mpr: "x" }, real: { mpr: "y", workspace: ws }, bare: { mpr: "z", workspace: path.join(root, "none") } } }));
    fs.mkdirSync(path.join(local, "mendix-agentic"), { recursive: true });
    fs.writeFileSync(tokenFileFor("proof", local), "8799 tok-proof");
    fs.writeFileSync(tokenFileFor("real-app", local), "8895 tok-real\r\n");
    // an old spb-box copy is never read
    fs.mkdirSync(path.join(local, "spb-box"));
    fs.writeFileSync(path.join(local, "spb-box", "bare.model-token"), "1 old");
    assert.deepEqual(planToken("proof", { config, localAppData: local }), ["8799", "tok-proof"]);
    assert.deepEqual(planToken("real", { config, localAppData: local }), ["8895", "tok-real"]);
    assert.equal(tokenAppFor("bare", { workspace: path.join(root, "none") }), "bare");
    assert.throws(() => planToken("bare", { config, localAppData: local }), /no model service token for bare at .*mendix-agentic.*bare\.model-token/);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

// Every script that reads a model-service token goes through tokenFileFor; none builds the old path itself.
// Comment lines may still mention the old folder (to say it is gone); code may not.
test("SPB-090: no script hard-codes the old %LOCALAPPDATA%\\spb-box token path", () => {
  const roots = [path.join(repo, "planning", "tools"), path.join(repo, "plugins")];
  const hits = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === "node_modules" || e.name === "fixtures") continue;
      const f = path.join(dir, e.name);
      if (e.isDirectory()) walk(f);
      else if (/\.(mjs|js|cjs|ps1)$/.test(e.name) && !/\.test\.mjs$/.test(e.name)) {
        fs.readFileSync(f, "utf8").split(/\r?\n/).forEach((line, i) => {
          if (/^\s*(\/\/|#)/.test(line)) return;
          if (/spb-box/.test(line) && /model-token|LOCALAPPDATA/i.test(line)) hits.push(`${path.relative(repo, f)}:${i + 1}: ${line.trim()}`);
        });
      }
    }
  };
  roots.forEach(walk);
  assert.deepEqual(hits, []);
});
