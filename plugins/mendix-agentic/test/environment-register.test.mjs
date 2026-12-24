// SPB-291: the one reader of docs/environment-register.md (lib/environment-register.mjs).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { REGISTER, readRegister } from "../lib/environment-register.mjs";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
let root, n = 0;
before(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), "register-")); });
after(() => fs.rmSync(root, { recursive: true, force: true }));
const workspace = (...lines) => { const ws = path.join(root, `w${n++}`); fs.mkdirSync(path.join(ws, "docs"), { recursive: true }); if (lines.length) fs.writeFileSync(path.join(ws, REGISTER), lines.join("\r\n")); return ws; };

test("the starter's own template, filled in: every table, its environments, its lines, and no placeholder", () => {
  const t = fs.readFileSync(path.join(PLUGIN, "..", "mendix-starter", "skills", "new-mendix-project", "templates", "environment-register.md"), "utf8")
    .replaceAll("{{ENV_COLUMNS}}", "Test | Production").replaceAll("{{ENV_COLUMN_RULE}}", "---|---|").replace("{{CONSTANT_ROWS}}", "| `Core.A` | String | yes | | set | set | |\n| Core.B | String | no | x | default | | |").replace("{{HEADER_ROWS}}", "| Referrer-Policy | no-referrer | yes | no | |");
  const r = readRegister(workspace(t));
  assert.deepEqual([r.constants.envs, r.events.envs, r.headers.envs], Array(3).fill(["Test", "Production"]));
  assert.deepEqual(r.constants.rows.map((x) => x.name), ["Core.A", "Core.B"]); assert.deepEqual(r.events.rows, []);
  assert.equal(t.split("\n")[r.constants.row("Core.B").line - 1], "| Core.B | String | no | x | default | | |");
  assert.equal(r.constants.row("Core.B").of("production"), ""); assert.equal(r.constants.row("Core.B").of("Acceptance"), undefined); assert.equal(r.constants.row("core.b"), null);
  assert.equal(r.headers.row("Referrer-Policy").of("Value"), "no-referrer");
});

test("a constant is a secret when any of its rows says so, there or everywhere", () => {
  const r = readRegister(workspace("## constants", "| Constant | Type | SECRET | Model default | Test | Production |", "|---|---|---|---|---|---|", "| Core.A | String | no | | x | set |", "| Core.B | String | no | | x | |", "| Core.B | String | Yes | | | |"));
  assert.deepEqual([r.secret("Core.A", "test"), r.secret("Core.A", "PRODUCTION"), r.secret("Core.B", "Test"), r.secret("Core.C", "Test")], [false, true, true, false]);
  assert.deepEqual([...r.secrets("production")], ["Core.A", "Core.B"]); assert.deepEqual([...r.secrets("Test")], ["Core.B"]);
});

test("no register is null; one that can't be read is an error; a register without a table is empty", () => {
  assert.equal(readRegister(workspace()), null); assert.equal(readRegister(path.join(root, "nowhere")), null);
  const ws = workspace(); fs.mkdirSync(path.join(ws, REGISTER)); assert.throws(() => readRegister(ws), /is there but couldn't be read/);
  const r = readRegister(workspace("# Nothing here")); assert.deepEqual([r.constants.rows, r.constants.envs, r.constants.has("Test")], [[], [], false]);
});

test("nothing else in the suite takes the register's table apart by itself", () => {
  const files = ["lib", "skills", "hooks"].flatMap((d) => fs.readdirSync(path.join(PLUGIN, d), { recursive: true }).filter((f) => /\.mjs$/.test(f)).map((f) => path.join(PLUGIN, d, f)));
  const naming = files.filter((f) => /environment-register\.md/.test(fs.readFileSync(f, "utf8").replace(/^\s*\/\/.*$/gm, "")) && /split\("\|"\)|readFileSync\([^)]*environment-register/.test(fs.readFileSync(f, "utf8")));
  assert.deepEqual(naming.map((f) => path.basename(f)), ["environment-register.mjs"]);
});
