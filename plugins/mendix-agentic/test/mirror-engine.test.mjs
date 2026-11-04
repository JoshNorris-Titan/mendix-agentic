// The mirror's engine as a managed copy (mirror/engine.mjs, SPB-110): the manifest, install and upgrade,
// the refusals, the in-mirror check (scripts/engine-check.mjs) and the session-start line.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const ENGINE = path.join(PLUGIN, "mirror", "engine.mjs");
const E = await import(pathToFileURL(ENGINE).href);

const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));
const put = (dir, rel, text) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), text); };
const read = (dir, rel) => fs.readFileSync(path.join(dir, rel), "utf8");
const cli = (...args) => spawnSync(process.execPath, [ENGINE, ...args], { encoding: "utf8" });

// A small suite: a template with engine and content files, a manifest, and a version.
function suite(files, version = "1.0.0") {
  const root = tmp("mx-suite-");
  for (const [p, t] of Object.entries(files)) put(path.join(root, "template"), p, t);
  put(root, "machinery.json", JSON.stringify({ machinery: ["src/**", "scripts/**", "package.json"], content: ["src/pages/registry.ts", "src/flows/overrides/**"], notInstalled: ["NOTES.md"] }));
  const template = path.join(root, "template");
  return { template, manifest: E.readManifest(path.join(root, "machinery.json")), version };
}
const BASE = {
  "src/data/store.ts": "store v1\n",
  "src/app/shell.tsx": "shell v1\n",
  "src/pages/registry.ts": "export const PAGES = [];\n",
  "src/flows/overrides/index.ts": "export const LIST = [];\n",
  "scripts/sync.mjs": "sync v1\n",
  "package.json": "{}\n",
  "NOTES.md": "maintainer notes\n",
  "DIVERGENCES.md": "none\n",
};
function mirrorFrom(s) {
  const m = tmp("mx-mirror-");
  fs.cpSync(s.template, m, { recursive: true, filter: (p) => !p.endsWith("NOTES.md") });
  return m;
}
const install = (m, s, takeSuite) => { const p = E.plan(m, { ...s, takeSuite }); assert.deepEqual(p.conflicts, []); return E.apply(m, p, s); };

test("the real template: every file is engine, content or not installed, and the manifest matches something", () => {
  const { engine, content, skipped } = E.classify();
  assert.ok(engine.length > 150, `engine: ${engine.length}`);
  assert.deepEqual(skipped, ["EXTRACTION.md"]);
  for (const p of ["src/data/store.ts", "translator/port/port.ts", "scripts/engine-check.mjs", "package.json", "CLAUDE.md"]) assert.ok(engine.includes(p), p);
  for (const p of ["src/pages/registry.ts", "src/flows/overrides/index.ts", "src/layouts/navigation.ts", "fixtures/data/sample.json", "DIVERGENCES.md", "src/model/property-order.json"]) assert.ok(content.includes(p), p);
  const m = E.readManifest();
  for (const g of m.raw.machinery) assert.ok(engine.some((p) => new RegExp(`^${g.replace(/\./g, "\\.").replace(/\*\*/g, "\u0000").replace(/\*/g, "[^/]*").replace(/\u0000\/?/g, ".*")}$`).test(p)), `machinery pattern ${g} matches no file`);
  const pkg = JSON.parse(read(E.TEMPLATE, "package.json"));
  assert.equal(pkg.scripts.presync, "node scripts/engine-check.mjs");
});

test("first install on a fresh copy records every engine file and no content file", () => {
  const s = suite(BASE);
  const m = mirrorFrom(s);
  const lock = install(m, s);
  assert.equal(lock.version, "1.0.0");
  assert.deepEqual(Object.keys(lock.files).sort(), ["package.json", "scripts/sync.mjs", "src/app/shell.tsx", "src/data/store.ts"]);
  assert.deepEqual(E.check(m), { managed: true, version: "1.0.0", edited: [], deleted: [] });
});

test("an upgrade replaces engine files, adds and removes them, and never touches the project's own files", () => {
  const s1 = suite(BASE);
  const m = mirrorFrom(s1);
  install(m, s1);
  // The project's own work.
  put(m, "src/pages/registry.ts", "export const PAGES = ['Main.Home'];\n");
  put(m, "src/flows/overrides/index.ts", "export const LIST = [mine];\n");
  put(m, "src/pages/Main.Home.tsx", "my page\n");
  put(m, "scripts/my-check.mjs", "mine\n");
  put(m, "baselines/home.png", "png");
  const before = Object.fromEntries(["src/pages/registry.ts", "src/flows/overrides/index.ts", "src/pages/Main.Home.tsx", "scripts/my-check.mjs", "baselines/home.png", "DIVERGENCES.md"].map((p) => [p, read(m, p)]));
  const next = { ...BASE, "src/data/store.ts": "store v2\n", "src/data/xpath.ts": "xpath\n", "src/pages/registry.ts": "export const PAGES = [/* v2 seed */];\n" };
  delete next["src/app/shell.tsx"];
  const s2 = suite(next, "1.1.0");
  const p = E.plan(m, s2);
  assert.deepEqual(p.conflicts, []);
  assert.deepEqual(p.update, ["src/data/store.ts"]);
  assert.deepEqual(p.add, ["src/data/xpath.ts"]);
  assert.deepEqual(p.remove, ["src/app/shell.tsx"]);
  E.apply(m, p, s2);
  assert.equal(read(m, "src/data/store.ts"), "store v2\n");
  assert.equal(fs.existsSync(path.join(m, "src/app/shell.tsx")), false);
  for (const [f, t] of Object.entries(before)) assert.equal(read(m, f), t, `${f} was touched`);
  assert.equal(E.readLock(m).version, "1.1.0");
});

test("an edited engine file is caught by the check and refuses the upgrade, which writes nothing", () => {
  const s1 = suite(BASE);
  const m = mirrorFrom(s1);
  install(m, s1);
  put(m, "src/data/store.ts", "store, my fix\n");
  fs.rmSync(path.join(m, "scripts/sync.mjs"));
  assert.deepEqual(E.check(m), { managed: true, version: "1.0.0", edited: ["src/data/store.ts"], deleted: ["scripts/sync.mjs"] });
  const s2 = suite({ ...BASE, "src/data/store.ts": "store v2\n", "src/app/shell.tsx": "shell v2\n" }, "1.1.0");
  const p = E.plan(m, s2);
  assert.deepEqual(p.conflicts.map((c) => c.path).sort(), ["scripts/sync.mjs", "src/data/store.ts"]);
  assert.throws(() => E.apply(m, p, s2), /refused/);
  assert.equal(read(m, "src/app/shell.tsx"), "shell v1\n");
  assert.equal(E.readLock(m).version, "1.0.0");
  // Once Josh has decided, --take-suite puts the suite's files back.
  const taken = E.plan(m, { ...s2, takeSuite: new Set(["src/data/store.ts", "scripts/sync.mjs"]) });
  assert.deepEqual(taken.conflicts, []);
  E.apply(m, taken, s2);
  assert.equal(read(m, "src/data/store.ts"), "store v2\n");
  assert.deepEqual(E.check(m).edited, []);
});

test("an edit that already matches the suite's new file is not a conflict", () => {
  const s1 = suite(BASE);
  const m = mirrorFrom(s1);
  install(m, s1);
  put(m, "src/data/store.ts", "store v2\n");
  const p = E.plan(m, suite({ ...BASE, "src/data/store.ts": "store v2\n" }, "1.1.0"));
  assert.deepEqual(p.conflicts, []);
  assert.ok(p.keep.includes("src/data/store.ts"));
});

test("bringing an unmanaged mirror under the suite lists every differing engine file first", () => {
  const s = suite(BASE);
  const m = mirrorFrom(s);
  put(m, "src/data/store.ts", "store with the project's change\n");
  put(m, "src/pages/registry.ts", "export const PAGES = ['x'];\n");
  const p = E.plan(m, s);
  assert.deepEqual(p.conflicts, [{ path: "src/data/store.ts", why: "differs from the suite's engine file" }]);
  const all = E.plan(m, { ...s, takeSuite: "all" });
  assert.deepEqual(all.update, ["src/data/store.ts"]);
});

test("a project file where a newer suite starts shipping an engine file is a conflict", () => {
  const s1 = suite(BASE);
  const m = mirrorFrom(s1);
  install(m, s1);
  put(m, "src/data/xpath.ts", "the project's own xpath\n");
  const p = E.plan(m, suite({ ...BASE, "src/data/xpath.ts": "suite xpath\n" }, "1.1.0"));
  assert.deepEqual(p.conflicts.map((c) => c.path), ["src/data/xpath.ts"]);
});

test("line endings are not edits", () => {
  const s = suite(BASE);
  const m = mirrorFrom(s);
  install(m, s);
  put(m, "src/data/store.ts", "store v1\r\n");
  assert.deepEqual(E.check(m).edited, []);
});

test("the in-mirror check and the CLI agree with the library", () => {
  const m = tmp("mx-real-");
  fs.cpSync(E.TEMPLATE, m, { recursive: true, filter: (p) => !/node_modules|EXTRACTION\.md$/.test(p) });
  const inMirror = () => spawnSync(process.execPath, [path.join(m, "scripts", "engine-check.mjs")], { encoding: "utf8" });
  assert.match(inMirror().stdout, /not managed/);
  assert.match(cli("check", "--mirror", m).stdout, /not managed/);
  const up = cli("upgrade", "--mirror", m);
  assert.equal(up.status, 0, up.stdout + up.stderr);
  assert.match(up.stdout, /installed: suite \d+\.\d+\.\d+ engine/);
  assert.equal(inMirror().status, 0);
  put(m, "src/data/store.ts", read(m, "src/data/store.ts") + "// local fix\n");
  const r = inMirror();
  assert.equal(r.status, 1);
  assert.match(r.stderr, /src\/data\/store\.ts \(edited\)/);
  const c = cli("check", "--mirror", m);
  assert.equal(c.status, 1);
  assert.match(c.stdout, /REFUSED/);
  const again = cli("upgrade", "--mirror", m);
  assert.equal(again.status, 1);
  assert.match(again.stdout, /src\/data\/store\.ts: edited in the project/);
});

test("session start names an edited engine file, and says nothing when the engine is clean or unmanaged", () => {
  const s = suite(BASE);
  const m = mirrorFrom(s);
  assert.deepEqual(E.sessionLines(m), []);
  install(m, s);
  assert.deepEqual(E.sessionLines(m), []);
  put(m, "src/app/shell.tsx", "changed\n");
  const lines = E.sessionLines(m);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /src\/app\/shell\.tsx/);
  assert.match(lines[0], /Gate 3\) will refuse/);
  assert.deepEqual(E.sessionLines(path.join(m, "nope")), []);
});

test("the session-start hook says so when the project's mirror engine was edited", () => {
  const ws = tmp("mx-ws-");
  put(ws, ".claude/mendix-project.json", JSON.stringify({ name: "Demo", checkout: "main", workflow: { mirror: "ui" } }));
  fs.mkdirSync(path.join(ws, "main"));
  const s = suite(BASE);
  const m = path.join(ws, "ui");
  fs.cpSync(s.template, m, { recursive: true });
  install(m, s);
  const start = () => spawnSync(process.execPath, [path.join(PLUGIN, "hooks", "session-start.mjs")], { input: JSON.stringify({ source: "startup" }), encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: ws } }).stdout;
  assert.doesNotMatch(start(), /engine/);
  put(m, "src/data/store.ts", "changed\n");
  assert.match(start(), /The mirror's engine was changed in this project \(src\/data\/store\.ts\)/);
});
