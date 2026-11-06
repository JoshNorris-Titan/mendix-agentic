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
  for (const p of ["src/data/store.ts", "translator/port/port.ts", "scripts/engine-check.mjs", "CLAUDE.md"]) assert.ok(engine.includes(p), p);
  assert.deepEqual(E.classify().merged, ["package.json"]);
  for (const p of ["src/pages/registry.ts", "src/flows/overrides/index.ts", "src/layouts/navigation.ts", "fixtures/data/sample.json", "DIVERGENCES.md", "src/model/property-order.json", "package-lock.json", ".gitignore"]) assert.ok(content.includes(p), p);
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
  // SPB-154: named as the mirror step, not by the suite's gate number (a project's own numbering can differ)
  assert.match(lines[0], /the mirror step will refuse/);
  assert.doesNotMatch(lines[0], /Gate \d/);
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

test("package.json is merged: suite scripts and missing dependencies come in, the project's versions and scripts stay", () => {
  const suitePkg = JSON.stringify({ engines: { node: ">=22" }, scripts: { sync: "node sync", presync: "node check" }, devDependencies: { mendix: "11.15.0", vite: "^8" } });
  const project = JSON.stringify({ scripts: { sync: "node sync", verify: "node mine" }, devDependencies: { mendix: "11.12.6" } });
  const m = E.mergePackage(project, suitePkg);
  assert.deepEqual(m.conflicts, []);
  assert.equal(m.next.devDependencies.mendix, "11.12.6");
  assert.equal(m.next.devDependencies.vite, "^8");
  assert.equal(m.next.scripts.presync, "node check");
  assert.equal(m.next.scripts.verify, "node mine");
  const clash = E.mergePackage(JSON.stringify({ scripts: { sync: "node my-sync" } }), suitePkg);
  assert.deepEqual(clash.conflicts.map((c) => c.path), ["package.json#scripts.sync"]);
  assert.equal(E.mergePackage(JSON.stringify({ scripts: { sync: "node my-sync" } }), suitePkg, (p) => p === "package.json#scripts.sync").next.scripts.sync, "node sync");
});

test("the real engine: a project on another Studio Pro version keeps its mendix package and passes the check", () => {
  const m = tmp("mx-pkg-");
  fs.cpSync(E.TEMPLATE, m, { recursive: true, filter: (p) => !/node_modules|EXTRACTION\.md$/.test(p) });
  const pkg = JSON.parse(read(m, "package.json"));
  pkg.devDependencies.mendix = "11.12.6";
  delete pkg.scripts.presync;
  pkg.scripts.mine = "node mine";
  put(m, "package.json", JSON.stringify(pkg, null, 2));
  put(m, ".gitignore", read(m, ".gitignore") + "local/\n");
  const up = cli("upgrade", "--mirror", m);
  assert.equal(up.status, 0, up.stdout);
  assert.match(up.stdout, /script presync added/);
  const after = JSON.parse(read(m, "package.json"));
  assert.equal(after.devDependencies.mendix, "11.12.6");
  assert.equal(after.scripts.mine, "node mine");
  assert.equal(after.scripts.presync, "node scripts/engine-check.mjs");
  assert.ok(!("package.json" in E.readLock(m).files));
  after.devDependencies.extra = "1.0.0";
  put(m, "package.json", JSON.stringify(after, null, 2));
  assert.equal(cli("check", "--mirror", m).status, 0);
});

test("a file the suite stops calling engine is left in place, untracked, never deleted", () => {
  const s1 = suite(BASE);
  const m = mirrorFrom(s1);
  install(m, s1);
  const s2 = suite(BASE, "1.1.0");
  const manifest = JSON.parse(fs.readFileSync(path.join(path.dirname(s2.template), "machinery.json"), "utf8"));
  manifest.content.push("src/app/shell.tsx");
  fs.writeFileSync(path.join(path.dirname(s2.template), "machinery.json"), JSON.stringify(manifest));
  s2.manifest = E.readManifest(path.join(path.dirname(s2.template), "machinery.json"));
  const p = E.plan(m, s2);
  assert.deepEqual(p.remove, []);
  assert.deepEqual(p.untrack, ["src/app/shell.tsx"]);
  E.apply(m, p, s2);
  assert.equal(read(m, "src/app/shell.tsx"), "shell v1\n");
  assert.ok(!("src/app/shell.tsx" in E.readLock(m).files));
});

test("an older suite can't overwrite a newer engine, and a damaged record stops everything", () => {
  const s = suite(BASE, "1.7.0");
  const m = mirrorFrom(s);
  install(m, s);
  const older = E.plan(m, suite(BASE, "1.6.0"));
  assert.equal(older.older, true);
  assert.throws(() => E.apply(m, older), /newer suite/);
  assert.equal(E.plan(m, { ...suite(BASE, "1.6.0"), allowOlder: true }).older, false);
  const lock = E.readLock(m);
  lock.files["../outside.txt"] = "x";
  put(m, ".mendix-agentic/engine.json", JSON.stringify(lock));
  assert.throws(() => E.readLock(m), /outside the mirror/);
  const c = cli("check", "--mirror", m);
  assert.equal(c.status, 1);
  assert.match(c.stdout, /^CANNOT RUN:/);
});

test("the CLI says CANNOT RUN, not REFUSED, for a missing mirror or a missing option value", () => {
  const nope = path.join(tmp("mx-none-"), "nope");
  assert.match(cli("check", "--mirror", nope).stdout, /^CANNOT RUN: .* does not exist/);
  const m = mirrorFrom(suite(BASE));
  const r = cli("upgrade", "--mirror", m, "--take-suite", "--dry-run");
  assert.equal(r.status, 1);
  assert.match(r.stdout, /CANNOT RUN: --take-suite needs a value/);
  assert.equal(fs.existsSync(path.join(m, ".mendix-agentic")), false);
});

test("second review: engines kept, pinned versions reported, sync guard checked, prereleases ordered, damaged record reported", () => {
  const suitePkg = JSON.stringify({ engines: { node: ">=22" }, scripts: {}, devDependencies: { vite: "^9", mendix: "11.15.0" } });
  const m = E.mergePackage(JSON.stringify({ engines: { node: ">=24" }, devDependencies: { vite: "^8", mendix: "11.12.6" } }), suitePkg);
  assert.equal(m.next, null);
  assert.equal(m.notes.length, 2);
  assert.match(m.notes.join("\n"), /vite: the project keeps \^8; the suite's engine is built against \^9/);
  assert.equal(E.compareVersions("1.6.0", "1.6.0-beta.1") > 0, true);
  assert.equal(E.compareVersions("1.6.0-rc", "1.6.0") < 0, true);
  assert.equal(E.compareVersions("1.10.0", "1.9.0") > 0, true);

  const r = tmp("mx-guard-");
  fs.cpSync(E.TEMPLATE, r, { recursive: true, filter: (p) => !/node_modules|EXTRACTION\.md$/.test(p) });
  put(r, "package.json", read(r, "package.json").replace(/\n/g, "\r\n"));
  assert.equal(cli("upgrade", "--mirror", r).status, 0);
  assert.deepEqual(Object.keys(E.readLock(r).scripts).sort(), ["engine:check", "presync"]);
  const pkg = JSON.parse(read(r, "package.json"));
  delete pkg.scripts.presync;
  put(r, "package.json", JSON.stringify(pkg, null, 2));
  assert.deepEqual(E.check(r).deleted, ["package.json#scripts.presync"]);
  const inMirror = spawnSync(process.execPath, [path.join(r, "scripts", "engine-check.mjs")], { encoding: "utf8" });
  assert.equal(inMirror.status, 1);
  assert.match(inMirror.stderr, /package\.json#scripts\.presync \(deleted\)/);

  const s = suite({ ...BASE, "package.json": JSON.stringify({ scripts: { a: "x" } }) });
  const mf = path.join(path.dirname(s.template), "machinery.json");
  fs.writeFileSync(mf, JSON.stringify({ machinery: ["src/**", "scripts/**"], content: [], merged: ["package.json"] }));
  s.manifest = E.readManifest(mf);
  const crlf = mirrorFrom(s);
  put(crlf, "package.json", '{\r\n    "scripts": {}\r\n}\r\n');
  install(crlf, s);
  assert.match(read(crlf, "package.json"), /^\{\r\n    "scripts": \{\r\n        "a": "x"/);

  const newer = mirrorFrom(suite(BASE, "2.0.0"));
  install(newer, suite(BASE, "2.0.0"));
  const st = cli("status", "--mirror", newer);
  assert.equal(st.status, 0, st.stdout);
  assert.match(st.stdout, /OLDER/);
  assert.match(cli("upgrade", "--mirror", newer).stdout, /CANNOT RUN: .*newer than the suite/);
  const lock = E.readLock(newer);
  lock.files["../x"] = "y";
  put(newer, ".mendix-agentic/engine.json", JSON.stringify(lock));
  assert.match(E.sessionLines(newer)[0], /can't be checked/);
});

test("a starting file the engine imports is added when the mirror has none, and an existing one is never touched", () => {
  const root = tmp("mx-suite-");
  const files = { ...BASE, "src/components/app/index.ts": "export const APP_WIDGETS = {};\n", "fixtures/data/gates.proposed.json": "{}\n" };
  for (const [p, t] of Object.entries(files)) put(path.join(root, "template"), p, t);
  put(root, "machinery.json", JSON.stringify({
    machinery: ["src/**", "scripts/**", "package.json"],
    content: ["src/pages/registry.ts", "src/flows/overrides/**", "src/components/app/**", "fixtures/data/gates.proposed.json"],
    seedIfMissing: ["src/components/app/index.ts", "fixtures/data/gates.proposed.json"],
    notInstalled: ["NOTES.md"],
  }));
  const s = { template: path.join(root, "template"), manifest: E.readManifest(path.join(root, "machinery.json")), version: "1.0.0" };
  const m = mirrorFrom(s);
  // An older mirror: no app widgets file yet, its own planned gates.
  fs.rmSync(path.join(m, "src/components/app/index.ts"));
  put(m, "fixtures/data/gates.proposed.json", '{ "gates": { "p.Shop.Order_Edit.btnSave": ["Planner"] } }\n');
  const p = E.plan(m, s);
  assert.deepEqual(p.seed, ["src/components/app/index.ts"]);
  const lock = E.apply(m, p, s);
  assert.equal(read(m, "src/components/app/index.ts"), "export const APP_WIDGETS = {};\n");
  assert.equal(read(m, "fixtures/data/gates.proposed.json"), '{ "gates": { "p.Shop.Order_Edit.btnSave": ["Planner"] } }\n');
  assert.ok(!("src/components/app/index.ts" in lock.files), "a starting file is the project's: never recorded");
  // The project edits its starting file; the next upgrade leaves it alone.
  put(m, "src/components/app/index.ts", "export const APP_WIDGETS = { mine: 1 };\n");
  assert.deepEqual(E.plan(m, s).seed, []);
  assert.deepEqual(E.check(m).edited, []);
});

test("a project test the suite now ships elsewhere is listed, left alone, and deleted only when taken (SPB-164)", () => {
  const root = tmp("mx-suite-");
  const files = { ...BASE, "test/suite/S4/engine.test.ts": "suite's\n" };
  for (const [p, t] of Object.entries(files)) put(path.join(root, "template"), p, t);
  put(root, "machinery.json", JSON.stringify({
    machinery: ["src/**", "scripts/**", "test/suite/**", "package.json"],
    content: ["src/pages/registry.ts", "src/flows/overrides/**"],
    superseded: { "test/S4/engine.test.ts": "test/suite/S4/engine.test.ts", "test/S4/absent.test.ts": "test/suite/S4/absent.test.ts" },
    notInstalled: ["NOTES.md"],
  }));
  const s = { template: path.join(root, "template"), manifest: E.readManifest(path.join(root, "machinery.json")), version: "1.0.0" };
  const m = mirrorFrom(s);
  put(m, "test/S4/engine.test.ts", "the project's copy\n");
  const p = E.plan(m, s);
  assert.deepEqual(p.superseded, [{ path: "test/S4/engine.test.ts", now: "test/suite/S4/engine.test.ts" }]);
  assert.deepEqual(p.conflicts, []);
  E.apply(m, p, s);
  assert.equal(read(m, "test/S4/engine.test.ts"), "the project's copy\n", "listed, never deleted untaken");
  assert.deepEqual(E.plan(m, { ...s, takeSuite: "all" }).deleteSuperseded, [], "`all` never deletes a project's own test");
  const taken = E.plan(m, { ...s, takeSuite: new Set(["test/S4/engine.test.ts"]) });
  assert.deepEqual(taken.deleteSuperseded, ["test/S4/engine.test.ts"]);
  E.apply(m, taken, s);
  assert.ok(!fs.existsSync(path.join(m, "test/S4/engine.test.ts")));
  assert.deepEqual(E.plan(m, s).superseded, []);
});

test("the real template ships the three sizes of check (SPB-164)", () => {
  const { engine, content } = E.classify();
  for (const p of ["scripts/verify.mjs", "test/suite/sizes.json", "test/suite/support/not-here.ts", "test/suite/verify/verify.test.ts"]) assert.ok(engine.includes(p), p);
  assert.ok(content.includes("test/sizes.json"));
  assert.ok(E.readManifest().raw.seedIfMissing.includes("test/sizes.json"));
  const pkg = JSON.parse(read(E.TEMPLATE, "package.json"));
  for (const p of ["check", "gate", "nightly"]) assert.equal(pkg.scripts[p], `node scripts/verify.mjs --path ${p}`);
  assert.equal(pkg.scripts.verify, "node scripts/verify.mjs");
  for (const [old, now] of Object.entries(E.readManifest().superseded)) {
    assert.ok(engine.includes(now), `superseded ${old} -> ${now}: the suite doesn't ship ${now}`);
    assert.ok(!engine.includes(old), `superseded ${old} is itself an engine file`);
  }
  const sizes = JSON.parse(read(E.TEMPLATE, "test/suite/sizes.json"));
  for (const k of ["quick", "background", "nightly"]) assert.ok(Array.isArray(sizes[k]), k);
});

// SPB-159: Brookfield's mirror carried mendix 11.15.0 on an 11.12.6 app, and nothing said so.
test("a mirror whose mendix package is not the project's studioProVersion is named (warn, never refuse)", () => {
  const ws = tmp("mx-ver-");
  put(ws, ".claude/mendix-project.json", JSON.stringify({ name: "Demo", checkout: "main", studioProVersion: "11.12.6", workflow: { mirror: "ui" } }));
  fs.mkdirSync(path.join(ws, "main"));
  const m = path.join(ws, "ui");
  const pkg = (spec) => put(m, "package.json", JSON.stringify({ devDependencies: { mendix: spec } }));

  pkg("11.12.6");
  assert.equal(E.mendixVersionWarning(m, "11.12.6"), null);
  assert.equal(E.mendixVersionWarning(m, null), null, "no studioProVersion: nothing to compare");
  pkg("11.15.0");
  assert.match(E.mendixVersionWarning(m, "11.12.6"), /package\.json asks for mendix 11\.15\.0, but studioProVersion is 11\.12\.6/);
  pkg("^11.12.6");
  assert.match(E.mendixVersionWarning(m, "11.12.6"), /asks for mendix \^11\.12\.6, a range rather than one exact version/, "a range must be pinned");
  pkg("~11.12.6");
  assert.match(E.mendixVersionWarning(m, "11.12.6"), /a range/);
  pkg("=11.12.6");
  assert.equal(E.mendixVersionWarning(m, "11.12.6"), null, "=x.y.z is exact");
  pkg("11.12.6");
  // a studioProVersion that is not x.y.z can't be compared, and says so (never a silent pass)
  for (const odd of ["11.12", "11.12.6.12345", "latest"]) {
    assert.match(E.mendixVersionWarning(m, odd), /can't be compared .*not an x\.y\.z version/, odd);
  }
  // the installed copy counts too: package.json fixed but npm install not run
  put(m, "node_modules/mendix/package.json", JSON.stringify({ name: "mendix", version: "11.12.0" }));
  assert.match(E.mendixVersionWarning(m, "11.12.6"), /node_modules has mendix 11\.12\.0/);
  fs.rmSync(path.join(m, "node_modules"), { recursive: true });
  pkg("11.12.0"); // WebCoQuote's real case (read 2026-11-05): 11.12.0 against Studio Pro 11.12.2
  assert.match(E.mendixVersionWarning(m, "11.12.2"), /mendix 11\.12\.0, but studioProVersion is 11\.12\.2/);

  // session start names it
  assert.equal(E.sessionLines(m, "11.12.6").length, 1);
  assert.match(E.sessionLines(m, "11.12.6")[0], /not the project's Studio Pro version/);
  assert.deepEqual(E.sessionLines(m, "11.12.0"), []);
  // the CLI: status and check print WARN and keep their exit code; --mirror finds the workspace's settings
  for (const args of [["check", "--mirror", m], ["status", "--workspace", ws]]) {
    const r = cli(...args);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^WARN: The mirror's mendix package is not the project's Studio Pro version/m);
  }
  pkg("11.12.6");
  assert.doesNotMatch(cli("check", "--mirror", m).stdout, /WARN/);
  // a mirror outside any workspace: nothing to compare against, no warning
  const lone = tmp("mx-lone-");
  put(lone, "package.json", JSON.stringify({ devDependencies: { mendix: "1.0.0" } }));
  assert.doesNotMatch(cli("check", "--mirror", lone).stdout, /WARN/);
});

test("the session-start hook names a mirror on another mendix version than studioProVersion", () => {
  const ws = tmp("mx-ws-");
  put(ws, ".claude/mendix-project.json", JSON.stringify({ name: "Demo", checkout: "main", studioProVersion: "11.12.6", workflow: { mirror: "ui" } }));
  fs.mkdirSync(path.join(ws, "main"));
  put(ws, "ui/package.json", JSON.stringify({ devDependencies: { mendix: "11.15.0" } }));
  const start = () => spawnSync(process.execPath, [path.join(PLUGIN, "hooks", "session-start.mjs")], { input: JSON.stringify({ source: "startup" }), encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: ws } }).stdout;
  assert.match(start(), /mendix 11\.15\.0, but studioProVersion is 11\.12\.6/);
  put(ws, "ui/package.json", JSON.stringify({ devDependencies: { mendix: "11.12.6" } }));
  assert.doesNotMatch(start(), /studioProVersion is/);
});

test("the workspace doctor warns on a mirror whose mendix package is not studioProVersion", async () => {
  const { doctor } = await import(pathToFileURL(path.join(PLUGIN, "skills", "studio-pro-authoring", "scripts", "workspace-doctor.mjs")).href);
  const { readSettings } = await import(pathToFileURL(path.join(PLUGIN, "lib", "settings.mjs")).href);
  const ws = tmp("mx-doc-");
  put(ws, ".claude/mendix-project.json", JSON.stringify({ name: "Demo", checkout: "main", mcpPort: 7790, studioProVersion: "11.12.6", workflow: { mirror: "ui" } }));
  fs.mkdirSync(path.join(ws, "main"));
  put(ws, "ui/package.json", JSON.stringify({ devDependencies: { mendix: "11.15.0" } }));
  let r = doctor(ws, readSettings(ws));
  assert.ok(r.lines.some((l) => /WARN .*mendix 11\.15\.0, but studioProVersion is 11\.12\.6/.test(l)), r.lines.join("\n"));
  put(ws, "ui/package.json", JSON.stringify({ devDependencies: { mendix: "11.12.6" } }));
  r = doctor(ws, readSettings(ws));
  assert.ok(r.lines.some((l) => /ok +mirror's mendix package 11\.12\.6 = studioProVersion 11\.12\.6/.test(l)), r.lines.join("\n"));
  // a studioProVersion the doctor can't compare is a warning, never a false "ok"
  put(ws, ".claude/mendix-project.json", JSON.stringify({ name: "Demo", checkout: "main", mcpPort: 7790, studioProVersion: "11.12", workflow: { mirror: "ui" } }));
  r = doctor(ws, readSettings(ws));
  assert.ok(r.lines.some((l) => /WARN .*can't be compared/.test(l)), r.lines.join("\n"));
  assert.ok(!r.lines.some((l) => /ok +mirror's mendix package/.test(l)), r.lines.join("\n"));
});
