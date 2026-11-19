// studio-pro-authoring's mf-build.mjs: the return type's shape per Studio Pro version (SPB-055). 11.12.x refuses a
// string returnType ("Expected an object, got string") and takes {type, entity}; 11.15 takes the string with the entity
// in returnTypeEntity. The live sends are proved by planning/tools/prove-mf-build-queue.mjs on 11.12.2, 11.12.6 and
// 11.15.0 (SPB-051 and SPB-055 evidence), not here. Run with: node --test plugins/mendix-agentic/test/mf-build.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "studio-pro-authoring", "scripts", "mf-build.mjs");

// builds the outline in an empty folder (no workspace), so only --version decides the shape
function outline(spec, version) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mf-build-test-"));
  fs.writeFileSync(path.join(dir, "spec.json"), JSON.stringify(spec));
  const args = [SCRIPT, "--spec", path.join(dir, "spec.json"), "--out", dir, ...(version ? ["--version", version] : [])];
  execFileSync(process.execPath, args, { cwd: dir, encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: dir } });
  return JSON.parse(fs.readFileSync(path.join(dir, "outline.json"), "utf8")).documents[0].documentContent;
}
const voidFlow = { name: "X", module: "M", steps: [{ kind: "call", microflow: "M.T", queue: "M.Q" }] };
const objectFlow = { name: "Y", module: "M", returnType: "Object", returnEntity: "M.E", steps: [{ kind: "end", value: "empty" }] };

test("11.12.2 and 11.12.6: the return type is an object, the entity inside it", () => {
  for (const v of ["11.12.2", "11.12.6"]) {
    assert.deepEqual(outline(voidFlow, v).returnType, { type: "Void" });
    const c = outline(objectFlow, v);
    assert.deepEqual(c.returnType, { type: "Object", entity: "M.E" });
    assert.equal("returnTypeEntity" in c, false);
  }
});

test("no version says so on stderr; a bare --version is refused", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mf-build-test-"));
  fs.writeFileSync(path.join(dir, "spec.json"), JSON.stringify(voidFlow));
  const env = { ...process.env, CLAUDE_PROJECT_DIR: dir };
  const r = spawnSync(process.execPath, [SCRIPT, "--spec", path.join(dir, "spec.json"), "--out", dir], { cwd: dir, encoding: "utf8", env });
  assert.equal(r.status, 0);
  assert.match(r.stderr, /NOTE: no Studio Pro version/);
  const bare = spawnSync(process.execPath, [SCRIPT, "--spec", path.join(dir, "spec.json"), "--version", "--out", dir], { cwd: dir, encoding: "utf8", env });
  assert.equal(bare.status, 2);
  assert.match(bare.stdout, /--version takes a Studio Pro version/);
});

test("11.15.0, and no version at all: the return type stays a string, the entity beside it", () => {
  for (const v of ["11.15.0", undefined]) {
    assert.equal(outline(voidFlow, v).returnType, "Void");
    const c = outline(objectFlow, v);
    assert.equal(c.returnType, "Object");
    assert.equal(c.returnTypeEntity, "M.E");
  }
});
