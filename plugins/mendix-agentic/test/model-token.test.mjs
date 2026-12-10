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
    // review of SPB-090: a file that isn't "<port> <token>" with a real port is unreadable, said plainly
    for (const bad of ["8802", "", "   \r\n", "abc def", "0 tok", "65536 tok", "-1 tok", "88.5 tok", "8802x tok"]) {
      fs.writeFileSync(tokenFileFor("app1", dir), bad);
      assert.throws(() => readModelToken("app1", dir), /can't be read as "<port> <token>" with a port from 1 to 65535; open the app again/, JSON.stringify(bad));
    }
    fs.writeFileSync(tokenFileFor("app1", dir), "\uFEFF65535\ttok\n");
    assert.equal(readModelToken("app1", dir).port, "65535");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("review of SPB-090: an app name that isn't one plain file-name part is refused, so the file stays in mendix-agentic", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mx-token-"));
  try {
    for (const bad of ["../escape", "..", "x/y", "x\\y", "a:b", "C:\\x", "a..b", "", " a", "a ", "a.", ".a", null, undefined, 5]) {
      assert.throws(() => tokenFileFor(bad, dir), /can't name a model-service token/, JSON.stringify(bad));
      assert.throws(() => readModelToken(bad, dir), /can't name a model-service token/, JSON.stringify(bad));
    }
    for (const good of ["titan-time", "ameristar-orion-x", "app_1", "v1.2", "My App", "throwaway-1117"]) {
      assert.equal(path.dirname(tokenFileFor(good, dir)), path.join(dir, "mendix-agentic"), good);
    }
    assert.equal(fs.readdirSync(dir).length, 0, "nothing was written");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("review of SPB-090: LOCALAPPDATA unset, empty or relative is refused, not turned into a relative path", () => {
  const saved = process.env.LOCALAPPDATA;
  try {
    delete process.env.LOCALAPPDATA;
    assert.throws(() => tokenFileFor("app1"), /LOCALAPPDATA isn't set to a full path \(null\)/);
    assert.throws(() => readModelToken("app1"), /LOCALAPPDATA isn't set/);
    process.env.LOCALAPPDATA = "";
    assert.throws(() => tokenFileFor("app1"), /LOCALAPPDATA isn't set to a full path \(""\)/);
    assert.throws(() => tokenFileFor("app1", "rel\\dir"), /LOCALAPPDATA isn't set to a full path \("rel\\\\dir"\)/);
  } finally {
    if (saved === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = saved;
  }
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
