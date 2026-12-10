// SPB-090: one place says where an app's model-service token is (lib/model-token.mjs tokenFileFor), every script that
// reads one goes through it, and none still builds the old %LOCALAPPDATA%\spb-box path.
// Run with: node --test plugins/mendix-agentic/test/model-token.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { tokenFileFor, readModelToken } from "../lib/model-token.mjs";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

test("tokenFileFor names %LOCALAPPDATA%\\mendix-agentic\\<app>.model-token; readModelToken reads it or says what's missing", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mx-token-"));
  try {
    assert.equal(tokenFileFor("app1", dir), path.join(dir, "mendix-agentic", "app1.model-token"));
    assert.throws(() => readModelToken("app1", dir), /no model service token for app1 at .*app1\.model-token/);
    fs.mkdirSync(path.join(dir, "mendix-agentic"));
    fs.writeFileSync(tokenFileFor("app1", dir), "8802 tok-123\r\n");
    assert.deepEqual(readModelToken("app1", dir), { file: tokenFileFor("app1", dir), port: "8802", token: "tok-123" });
    fs.writeFileSync(tokenFileFor("app1", dir), "8802");
    assert.throws(() => readModelToken("app1", dir), /isn't "<port> <token>"/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("model.mjs and probe-json-structures.mjs take the token's place from lib/model-token.mjs", () => {
  const model = fs.readFileSync(path.join(PLUGIN, "skills", "autonomous", "scripts", "model.mjs"), "utf8");
  assert.match(model, /import \{ tokenFileFor \} from "\.\.\/\.\.\/\.\.\/lib\/model-token\.mjs";/);
  assert.match(model, /export \{ tokenFileFor \};/);
  const probe = fs.readFileSync(path.join(PLUGIN, "skills", "studio-pro-authoring", "scripts", "probe-json-structures.mjs"), "utf8");
  assert.match(probe, /readModelToken\(app\)/);
});

test("no plugin script builds the old spb-box token path (comments may still name it)", () => {
  const hits = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === "node_modules" || e.name === "test") continue;
      const f = path.join(dir, e.name);
      if (e.isDirectory()) walk(f);
      else if (/\.(mjs|js|cjs|ps1)$/.test(e.name)) {
        fs.readFileSync(f, "utf8").split(/\r?\n/).forEach((line, i) => {
          if (!/^\s*(\/\/|#)/.test(line) && /spb-box/.test(line)) hits.push(`${path.relative(PLUGIN, f)}:${i + 1}`);
        });
      }
    }
  };
  walk(PLUGIN);
  assert.deepEqual(hits, []);
});
