// SPB-265: Josh's one token (lib/mendix-token.mjs and portal.mjs token), in a folder of the test's own.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const CLI = path.join(PLUGIN, "skills", "portal-access", "scripts", "portal.mjs");
const LIB = pathToFileURL(path.join(PLUGIN, "lib", "mendix-token.mjs")).href;
const win = { skip: process.platform !== "win32" && "Windows only" };

function machine() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "mx-token-"));
  const env = { ...process.env, LOCALAPPDATA: path.join(home, "local"), USERPROFILE: home, HOME: home, MENDIX_PAT: "from-setting-456" };
  for (const k of ["MENDIX_CLOUD_V4", "MENDIX_CLOUD_V1", "MENDIX_PORTAL_TEST"]) delete env[k];
  const cli = (...a) => { const r = spawnSync(process.execPath, [CLI, ...a], { env, encoding: "utf8" }); return { code: r.status, out: r.stdout + r.stderr }; };
  const which = (more = {}) => spawnSync(process.execPath, ["-e", `import(${JSON.stringify(LIB)}).then(m=>process.stdout.write(String(m.readToken())))`], { env: { ...env, ...more }, encoding: "utf8" }).stdout;
  return { home, env, cli, which, store: path.join(home, "local", "mendix-agentic", "mendix.token") };
}

test("stored encrypted, used before MENDIX_PAT, never printed, and never for a stand-in", win, () => {
  const m = machine();
  try {
    assert.equal(m.which(), "from-setting-456");
    const f = path.join(m.home, "t.txt"); fs.writeFileSync(f, "\uFEFFsecret-token-789\r\n");
    const r = m.cli("token", "store", f);
    assert.equal(r.code, 0, r.out); assert.ok(!r.out.includes("secret-token-789"));
    assert.ok(!fs.readFileSync(m.store, "utf8").includes("secret-token-789"));
    assert.equal(m.which(), "secret-token-789");
    assert.equal(m.which({ MENDIX_PORTAL_TEST: "http://127.0.0.1:1" }), "from-setting-456");
    assert.ok(!m.cli("token", "status").out.includes("secret-token-789"));
    assert.equal(m.cli("token", "store", "--from-setting").code, 2); assert.equal(m.which(), "secret-token-789");
    fs.writeFileSync(m.store, "not an encrypted token");
    assert.equal(m.which(), "from-setting-456");
    const st = m.cli("token", "status"); assert.equal(st.code, 0); assert.match(st.out, /can't decrypt it/);
  } finally { fs.rmSync(m.home, { recursive: true, force: true }); }
});

test("tidy deletes only text files that hold the stored token, and nothing before it is stored", win, () => {
  const m = machine(), dir = path.join(m.home, ".mendix"), a = path.join(dir, "deployment-pat.txt"), b = path.join(dir, "marketplace-pat.txt");
  try {
    fs.mkdirSync(dir); fs.writeFileSync(a, "same-1"); fs.writeFileSync(b, "other-2");
    assert.equal(m.cli("token", "tidy").code, 2); assert.ok(fs.existsSync(a));
    assert.equal(m.cli("token", "store", a).code, 0);
    assert.equal(m.cli("token", "tidy").code, 0);
    assert.equal(fs.existsSync(a), false); assert.equal(fs.existsSync(b), true);
    for (const bad of ["two words", Buffer.from("n\0e\0w\0")]) { fs.writeFileSync(a, bad); assert.equal(m.cli("token", "store", a).code, 1); }
    assert.equal(m.which(), "same-1");
    fs.writeFileSync(a, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from("notepad-3", "utf16le")]));
    assert.equal(m.cli("token", "store", a).code, 0); assert.equal(m.which(), "notepad-3");
  } finally { fs.rmSync(m.home, { recursive: true, force: true }); }
});

test("a stored token that can't be decrypted, with no other, says to store it again", win, () => {
  const m = machine();
  try {
    fs.mkdirSync(path.dirname(m.store), { recursive: true }); fs.writeFileSync(m.store, "garbage");
    const r = spawnSync(process.execPath, ["-e", `import(${JSON.stringify(LIB)}).then(m=>{try{m.readToken(process.env,{setting:()=>null})}catch(e){console.log(e.code,e.message)}})`], { env: { ...m.env, MENDIX_PAT: "" }, encoding: "utf8" });
    const mk = spawnSync(process.execPath, [path.join(PLUGIN, "skills", "marketplace-update", "scripts", "marketplace.mjs"), "list"], { env: m.env, encoding: "utf8" });
    assert.ok(!/garbage|at .*\.mjs:\d/.test(mk.stdout + mk.stderr), mk.stderr);
    assert.match(r.stdout, /^NO-TOKEN NO-TOKEN: the encrypted Mendix token on this machine can't be decrypted/);
  } finally { fs.rmSync(m.home, { recursive: true, force: true }); }
});

test("the Marketplace gets the general token, or its own when that is the only one that works there", async () => {
  const { pickToken } = await import("../skills/marketplace-update/scripts/core.mjs");
  const no = async () => false, yes = async () => true, never = async () => assert.fail("asked for nothing");
  const bad = () => { throw new Error("broken"); };
  assert.equal(await pickToken(() => "g", () => "o", yes), "g");
  assert.equal(await pickToken(() => "g", () => "o", no), "o");
  assert.equal(await pickToken(() => "g", () => null, never), "g");
  assert.equal(await pickToken(() => "g", () => "g", never), "g");
  assert.equal(await pickToken(() => null, () => "o", never), "o");
  assert.equal(await pickToken(bad, () => "o", never), "o");
  assert.equal(await pickToken(() => null, () => null, never), null);
  await assert.rejects(pickToken(bad, () => null, never), /broken/);
});
