// Marketplace module updates (skills/marketplace-update): the decisions, with no Studio Pro, network or clicks.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as C from "../skills/marketplace-update/scripts/core.mjs";

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "marketplace-update");
const v = (versionNumber, minSupportedMendixVersion = "10.0.0") => ({ versionNumber, minSupportedMendixVersion });

test("versions compare by number, and only a proven version can update", () => {
  assert.ok(C.compareVersions("4.10.0", "4.9.9") > 0);
  assert.equal(C.compareVersions("4.5", "4.5.0"), 0);
  assert.ok(C.compareVersions("1.2.0-beta", "1.2.1") < 0);
  for (const [ver, ok] of [["11.12.6", false], ["11.15.0", false], ["11.16.1", false], ["11.17.0", true], ["11.17.1", false], ["11.18.0", false], [null, false]]) assert.equal(C.canUpdate(ver), ok, String(ver));
});

test("behind, current, and every way a module can't be matched", () => {
  const mod = { name: "M", label: "4.3.2", contentId: "1" };
  const vs = [v("4.3.2"), v("4.10.0", "11.12.0"), v("4.9.0"), v("5.0.0", "11.18.0")];
  const b = C.judgeModule(mod, vs, "11.17.0");
  assert.deepEqual([b.state, b.target.versionNumber, b.newest, !!b.original], ["behind", "4.10.0", "5.0.0", true]);
  assert.equal(C.judgeModule({ ...mod, label: "4.10.0" }, vs, "11.17.0").state, "current");
  assert.equal(C.judgeModule({ ...mod, label: "4.4.0" }, vs, "11.17.0").original, null, "an installed version no longer listed has no package");
  for (const [m, x] of [[{ ...mod, contentId: null }, null], [mod, { error: "no answer" }], [mod, []], [{ ...mod, label: null }, vs]]) {
    const j = C.judgeModule(m, x, "11.17.0");
    assert.equal(j.state, "unknown"); assert.ok(j.why);
  }
});

test("the noted version counts only while the model still shows the label it was noted with", () => {
  const vs = [v("2.0.1"), v("4.5.0"), v("4.6.0")];
  const m = { name: "Administration", label: "2.0.1", contentId: "1" };
  assert.equal(C.judgeModule(m, vs, "11.17.0", { version: "4.5.0", label: "2.0.1" }).installed, "4.5.0");
  assert.equal(C.judgeModule({ ...m, label: "4.6.0" }, vs, "11.17.0", { version: "4.5.0", label: "2.0.1" }).installed, "4.6.0");
});

const id = (n) => `${String(n).padStart(8, "0")}-0000-0000-0000-000000000000`;
const page = (n, caption, link = n + 1) => ({ $ID: id(n), $Type: "Forms$Page", Name: "P", Parts: [3, { $ID: id(n + 1), Caption: caption }, { $ID: id(n + 2), Points: id(link) }] });
const unit = (doc) => ({ doc, label: C.unitLabel(doc) });

test("fresh ids aren't a change; a caption or a reference to another element is", () => {
  assert.equal(C.fingerprint(page(1, "a")), C.fingerprint(page(50, "a")));
  assert.notEqual(C.fingerprint(page(1, "a")), C.fingerprint(page(1, "b")));
  assert.notEqual(C.fingerprint(page(1, "a")), C.fingerprint(page(1, "a", 3)));
});

const widget = (settings, extra = []) => {
  const all = [["old", "x", settings.old ?? "x"], ...extra.map(([k, def, val]) => [k, def, val ?? def])];
  return { $Type: "Forms$Page", Name: "P", W: { $ID: id(9), $Type: "CustomWidgets$CustomWidget", Name: "w",
    Type: { $ID: id(8), WidgetId: "a.B", ObjectType: { PropertyTypes: [2, ...all.map(([k, def], i) => ({ $ID: id(100 + i), PropertyKey: k, ValueType: { DefaultValue: def, DefaultType: "None", ObjectType: null } }))] } },
    Object: { $ID: id(7), Properties: [2, ...all.map(([, , val], i) => ({ TypePointer: id(100 + i), Value: { PrimitiveValue: val, Action: { $Type: "Forms$NoAction" }, Objects: [2], Widgets: [2], Selection: "None" } }))] } } };
};
test("'update all widgets' isn't a project change; a setting somebody made is, a new one included", () => {
  const f = C.fingerprint;
  assert.equal(f(widget({})), f(widget({}, [["added", "default"]])));
  assert.notEqual(f(widget({})), f(widget({ old: "y" })));
  const differ = (a, b) => C.changedUnits([unit(a)], [unit(b)]).length;
  assert.equal(differ(widget({}), widget({ old: "" })), 1, "blanked counts where the default isn't blank");
  assert.equal(differ(widget({}), widget({}, [["added", "default", ""]])), 0, "a blank in a setting the older widget didn't have doesn't");
  assert.notEqual(f(widget({})), f(widget({}, [["added", "default", "never"]])));
  const expr = widget({}, [["shown", "true", ""]]); expr.W.Type.ObjectType.PropertyTypes[2].ValueType.Type = "Expression";
  assert.equal(f(widget({})), f(expr), "a blank expression is what a widget refresh leaves");
});

test("changed, added and removed documents; who decides a conflict", () => {
  const a = [unit({ $Type: "Forms$Page", Name: "A", T: 1 }), unit({ $Type: "Forms$Page", Name: "B", T: 1 }), unit({ $Type: "DomainModels$DomainModel", T: 1 }), unit({ $Type: "Projects$Folder", Name: "v1" })];
  const b = [unit({ $Type: "Forms$Page", Name: "A", T: 2 }), unit({ $Type: "DomainModels$DomainModel", T: 1 }), unit({ $Type: "Forms$Page", Name: "C", T: 1 }), unit({ $Type: "Projects$Folder", Name: "v2" })];
  assert.deepEqual(C.changedUnits(a, b).map((x) => `${x.label} ${x.how}`), ["A changed", "B removed", "C added"]);
  assert.deepEqual(C.decideConflicts([{ label: "A" }, { label: "D" }], [{ label: "A" }, { label: "E" }]), { local: ["D"], both: ["A"] });
});

const model = ({ admin = ["M.Admin", "X.User"], guid = "g1", roles = ["Admin"], page = ["M.Admin"] } = {}) => [
  { id: "p", container: null, doc: { $Type: "Security$ProjectSecurity", UserRoles: [3, { Name: "Administrator", ModuleRoles: [1, ...admin] }] } },
  { id: "m", container: "r", doc: { $Type: "Projects$ModuleImpl", Name: "M" } },
  { id: "s", container: "m", doc: { $Type: "Security$ModuleSecurity", ModuleRoles: [3, ...roles.map((n) => ({ Name: n, Description: "" }))] } },
  { id: "d", container: "m", doc: { $Type: "DomainModels$DomainModel", Entities: [3, { Name: "E", GUID: guid, Attributes: [3, { Name: "A", GUID: "a1" }], AccessRules: [3, { AllowedModuleRoles: [1, "M.Admin"] }] }], Associations: [3, { Name: "E_F", GUID: "as" }] } },
  { id: "f", container: "m", doc: { $Type: "Projects$Folder", Name: "F" } },
  { id: "g", container: "f", doc: { $Type: "Forms$Page", Name: "P", AllowedModuleRoles: [1, ...page] } },
];
test("access or stored data that quietly went missing is seen; the same model loses nothing", () => {
  const before = C.snapshot(model());
  assert.deepEqual(C.losses(before, C.snapshot(model())), { userRoles: [], access: [], stored: [], rules: [] });
  assert.deepEqual(C.losses(before, C.snapshot(model({ admin: ["X.User"] }))).userRoles, [{ role: "Administrator", lost: ["M.Admin"] }]);
  assert.deepEqual(C.losses(before, C.snapshot(model({ page: ["M.Other"] }))).access, [{ what: "Page M.P", lost: ["M.Admin"] }]);
  assert.deepEqual(C.losses(before, C.snapshot(model({ guid: "g2" }))).stored, [{ what: "M.E", how: "its stored id changed" }]);
  const renamed = model(); renamed[3].doc.Entities[1].Name = "E2";
  assert.deepEqual(C.losses(before, C.snapshot(renamed)).stored, [], "a rename keeps its data");
  const tighter = model(); tighter[3].doc.Entities[1].AccessRules[1].XPathConstraint = "[1=0]";
  assert.deepEqual(C.losses(before, C.snapshot(tighter)).rules, ["M.E for M.Admin"]);
  assert.deepEqual(Object.keys(before.stored), ["M.E", "M.E.A", "M.E_F"]);
  assert.deepEqual(C.doubledRoles(C.snapshot(model({ roles: ["Admin", "User", "Admin"] })).roles.M), ["Admin"]);
});

test("new errors are counted, so a second copy of an old one is new", () => {
  assert.deepEqual(C.newErrors(["a", "b"], ["b", "a", "a", "c"]), ["a", "c"]);
});

test("a package's files: line endings don't count, a path out of the checkout is dropped", () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "mx-mk-"));
  try {
    for (const [f, t] of [["p/a.scss", "x\ny"], ["c/a.scss", "x\r\ny"], ["p/b.js", "1"], ["c/b.js", "2"], ["p/gone.js", "1"]]) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), t); }
    assert.deepEqual(C.changedFiles(path.join(d, "p"), path.join(d, "c"), ["a.scss", "b.js", "gone.js"]), [{ file: "b.js", how: "changed" }, { file: "gone.js", how: "removed" }]);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
  assert.deepEqual(C.packageFiles('<file path="a\\b.js" /><file path="../x" /><file path="C:/x" />'), ["a/b.js"]);
});

test("an action's file: what Studio Pro regenerates isn't a change; its code and imports are", () => {
  const js = (doc, body, imp = 'import "a";') => `// This file was generated by Mendix Studio Pro.\n${imp}\n\n// BEGIN EXTRA CODE\n// END EXTRA CODE\n\n/**\n * ${doc}\n */\nexport async function A() {\n\t// BEGIN USER CODE\n\t${body}\n\t// END USER CODE\n}\n`;
  assert.equal(C.ownCode(js("old words", "return 1;")), C.ownCode(js("new words", "return 1;")));
  assert.notEqual(C.ownCode(js("w", "return 1;")), C.ownCode(js("w", "return 2;")));
  assert.notEqual(C.ownCode(js("w", "return 1;")), C.ownCode(js("w", "return 1;", 'import "b";')));
  assert.equal(C.ownCode("plain file"), "plain file");
});

test("files both sides changed: the newer widget wins, anything else is asked", () => {
  const f = (...n) => n.map((file) => ({ file })), theirs = f("widgets/a.mpk", "widgets/b.mpk", "widgets/c.mpk", "x.scss");
  const v = { "widgets/a.mpk": { ours: "3.10.0", theirs: "3.9.0" }, "widgets/b.mpk": { ours: "1.0.0", theirs: "1.0.1" }, "widgets/c.mpk": { ours: "1.0.0", theirs: "1.0.0" } };
  assert.deepEqual(C.decideFiles(f("widgets/a.mpk", "widgets/b.mpk", "widgets/c.mpk", "x.scss", "only-ours.scss"), theirs, (n) => v[n]),
    { keep: ["widgets/a.mpk", "only-ours.scss"], take: ["widgets/b.mpk"], ask: ["widgets/c.mpk", "x.scss"] });
});

test("a file the new version adds, where the project has its own there, is the project's", () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "mx-mk-"));
  try {
    for (const [f, t] of [["n/a.scss", "new"], ["c/a.scss", "ours"], ["n/b.scss", "same"], ["c/b.scss", "same"], ["n/c.scss", "new"]]) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), t); }
    assert.deepEqual(C.ownFiles(path.join(d, "n"), path.join(d, "c"), ["a.scss", "b.scss", "c.scss"]), [{ file: "a.scss", how: "own" }]);
    assert.deepEqual(["a.scss", "b.scss", "c.scss", "none"].map((f) => C.sameFile(path.join(d, "n"), path.join(d, "c"), f)), [false, true, false, true]);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("the clicking script: parses, never presses Commit and Push, leaves an unknown question open", { skip: process.platform !== "win32" }, () => {
  const f = path.join(DIR, "scripts", "module-ui.ps1"), t = fs.readFileSync(f, "utf8");
  const r = spawnSync("powershell", ["-NoProfile", "-Command", "$e=$null;$null=[Management.Automation.Language.Parser]::ParseFile($env:F,[ref]$null,[ref]$e);$e.Count"], { encoding: "utf8", env: { ...process.env, F: f } });
  assert.equal(r.stdout.trim(), "0", r.stdout + r.stderr);
  assert.doesNotMatch(t, /Press \$cp/);
  assert.match(t, /if \(-not \$b\) \{ throw "Studio Pro asks something this doesn't know/);
  assert.doesNotMatch(t, /[^\x00-\x7F]/, "ASCII only: Windows PowerShell reads a file with no BOM as ANSI");
});

test("the command refuses without a workspace, in a hands-off run, and without an update under way", () => {
  const d = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "mx-mk-")));
  const run = (args, env = {}) => { const e = { ...process.env, CLAUDE_PROJECT_DIR: d, ...env }; if (!env.MENDIX_AUTONOMOUS_RUN) delete e.MENDIX_AUTONOMOUS_RUN; const r = spawnSync("node", [path.join(DIR, "scripts", "marketplace.mjs"), ...args], { encoding: "utf8", cwd: d, env: e }); return [r.status, r.stdout]; };
  try {
    assert.match(run(["list"])[1], /STOPPED  No .claude\/mendix-project.json/);
    fs.mkdirSync(path.join(d, ".claude")); fs.mkdirSync(path.join(d, "main")); fs.writeFileSync(path.join(d, "main", "A.mpr"), "x");
    fs.writeFileSync(path.join(d, ".claude", "mendix-project.json"), JSON.stringify({ name: "A", checkout: "main", mpr: "A.mpr", studioProVersion: "11.12.6", mcpPort: 1 }));
    for (const c of ["cancel", "finish", "widgets", "check"]) { const [s, o] = run([c]); assert.equal(s, 2); assert.match(o, /no module update is under way|needs --message/); }
    for (const c of ["update", "finish", "widgets", "cancel"]) assert.match(run([c], { MENDIX_AUTONOMOUS_RUN: "1" })[1], /hands-off run doesn't update/);
    assert.match(run(["update", "M"])[1], /run plan M first|mx can't run/);
    assert.equal(run(["nope"])[0], 2);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("what Studio Pro reorders or fills in by itself is nobody's change", () => {
  const cond = (...c) => ({ $Type: "Forms$Snippet", W: { $Type: "Forms$ConditionalVisibilitySettings", Attribute: "A.B.C", Conditions: [2, ...c.map(([v, on], i) => ({ $Type: "Enumerations$Condition", AttributeValue: v, EditableVisible: on }))] } });
  const f = C.fingerprint;
  assert.equal(f(cond(["Start", true], ["End", false])), f(cond(["End", false], ["New", false], ["Start", true])));
  assert.notEqual(f(cond(["Start", true], ["End", false])), f(cond(["Start", true], ["End", true])), "a value switched on counts");
  assert.notEqual(f(cond(["Start", true])), f(cond(["Start", false])), "a value switched off counts");
  const setup = (...names) => ({ $Type: "Projects$SetupSettings", Items: [2, ...names.map((n) => ({ Name: n, Items: [2] }))] });
  assert.equal(f(setup("a", "b")), f(setup("b", "a")));
  assert.notEqual(f(setup("a", "b")), f(setup("a", "c")));
  assert.notEqual(f({ $Type: "X", Items: [2, "a", "b"] }), f({ $Type: "X", Items: [2, "b", "a"] }), "order counts everywhere else");
});

test("a name more than one document has is pointed out", () => {
  const u = (...l) => l.map((label) => ({ label }));
  assert.deepEqual(C.sharedNames([u("A", "B", "B"), u("A", "C", "C")], ["A", "B", "C", "B"]), ["B", "C"]);
  assert.deepEqual(C.sharedNames([[u("Projects$Folder", "D", "D")[0] ?? { label: "D", doc: { $Type: "Projects$Folder" } }, { label: "D", doc: { $Type: "Page" } }]], ["D"]), [], "a folder is not a document");
});

test("only what the database holds counts as stored data", () => {
  const ent = (id, Name, gen) => ({ $ID: id, GUID: `g-${Name}`, Name, MaybeGeneralization: gen, Attributes: [2, { Name: "X", GUID: `g-${Name}-X` }], AccessRules: [2] });
  const none = (Persistable) => ({ $Type: "DomainModels$NoGeneralization", Persistable });
  const model = [{ id: "m", container: null, doc: { $Type: "Projects$ModuleImpl", Name: "M" } }, { id: "d", container: "m", doc: { $Type: "DomainModels$DomainModel",
    Entities: [2, ent("1", "Kept", none(true)), ent("2", "Helper", none(false)), ent("3", "Child", { $Type: "DomainModels$Generalization", Generalization: "System.Image" })],
    Associations: [2, { Name: "Kept_Child", GUID: "a1", ParentPointer: "1", ChildPointer: "3" }, { Name: "Helper_Kept", GUID: "a2", ParentPointer: "2", ChildPointer: "1" }],
    CrossAssociations: [2, { Name: "Kept_Account", GUID: "a3", ParentPointer: "1", Child: "Administration.Account" }] } }];
  assert.deepEqual(Object.keys(C.snapshot(model).stored).sort(), ["M.Child", "M.Child.X", "M.Kept", "M.Kept.X", "M.Kept_Account", "M.Kept_Child"]);
});

test("of two documents with one name, the check follows the one the project changed", () => {
  const u = ($Type, label, v) => ({ label, doc: { $Type, Name: label, v } }), ours = [{ type: "Page", label: "A", how: "changed" }, { type: "Page", label: "Gone", how: "removed" }];
  const mine = C.staying([u("Page", "A", "ours"), u("Snippet", "A", 1)], ours, ["A"]);
  assert.equal(mine.length, 1);
  assert.equal(C.strayed([u("Page", "A", "theirs"), u("Snippet", "A", 1)], mine).length, 1, "the page lost the change though the snippet is as it was");
  assert.equal(C.strayed([u("Page", "A", "ours"), u("Snippet", "A", 2)], mine).length, 0, "the snippet was never the project's");
  assert.deepEqual(C.cameBack([u("Snippet", "Gone", 1)], { ourUnits: ours }, []), []);
  assert.equal(C.cameBack([u("Page", "Gone", 1)], { ourUnits: ours }, []).length, 1);
  assert.equal(C.strayed([u("Page", "A", "x")], { A: C.fingerprint(u("Page", "A", "y").doc) }).length, 1, "an update opened by 2.43.0");
});
