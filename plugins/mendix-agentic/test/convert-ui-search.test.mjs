// SPB-034: convert-ui.ps1 reaches a flow in a Marketplace module. On 11.12.6 the App Explorer keeps Marketplace modules in a
// "Marketplace modules" group under the App's row, both closed, so the module had no row and the convert fell back to
// asking Josh. The script now puts the flow's name in the App Explorer's own search box, which shows the matching rows
// with every ancestor opened (the group, the module, its folders), and gives the box back what it held.
// Nothing here opens Studio Pro: the stand-in is test/fixtures/app-explorer-standin.ps1 (a WPF grid of tree rows with its
// own search box, and another pane's search box ahead of it), and the script's own functions run against it through
// test/fixtures/app-explorer-harness.ps1. The live proof is in planning/reviews/SPB-034-evidence/.
// The warning convert-flow.mjs and convert.mjs print for a Marketplace module is checked here too.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { marketplaceModules, marketplaceWarning } from "../skills/mendix-nanoflows/convert-flow.mjs";
import { removeTemp, stopChild } from "./temp-helpers.mjs";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPTS = path.join(PLUGIN, "skills", "autonomous", "scripts");
const FIX = path.join(PLUGIN, "test", "fixtures");
const win = process.platform === "win32";
const list = (v) => (v == null ? [] : [].concat(v)); // ConvertTo-Json writes a one-item array as the item

async function standIn() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "app-explorer-"));
  const info = path.join(dir, "w.info");
  const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File",
    path.join(FIX, "app-explorer-standin.ps1"), "-Info", info, "-LifeSec", "150"], { stdio: "ignore", windowsHide: true });
  const deadline = Date.now() + 60000;
  for (;;) {
    try { const t = fs.readFileSync(info, "utf8"); if (/^\d+ \d+\s*\n$/.test(t)) return { child, pid: Number(t.split(" ")[0]), dir }; } catch { /* not yet */ }
    if (Date.now() > deadline) { await stopChild(child); removeTemp(dir); throw new Error("the stand-in App Explorer didn't show within 60 s"); }
    await new Promise((r) => setTimeout(r, 200));
  }
}

test("convert-ui.ps1 finds a flow in a closed Marketplace group and folder through the App Explorer's search, and gives the box back", { skip: !win && "Windows only", timeout: 150000 }, async () => {
  const w = await standIn();
  try {
    let r;
    // a moment more for UI Automation to see the rows
    for (let i = 0; i < 10; i++) {
      const out = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", path.join(FIX, "app-explorer-harness.ps1"),
        "-Scripts", SCRIPTS, "-StandIn", String(w.pid)], { encoding: "utf8", timeout: 120000, windowsHide: true });
      try { r = JSON.parse(out.stdout.trim()); } catch { r = { error: `no JSON: ${out.stdout}${out.stderr}` }; }
      if (list(r.before).length) break;
      await new Promise((res) => setTimeout(res, 500));
    }
    assert.equal(r.error, undefined, JSON.stringify(r));
    assert.deepEqual(list(r.functions).sort(), ["Find-Doc", "Get-ExplorerSearch", "Set-ExplorerSearch", "Test-FolderRow"], "the script's own functions were run");
    // the gap: with the App's row closed, the Marketplace module has no row at all
    assert.deepEqual(list(r.before), ["App 'Stand-in'", "System", "MyFirstModule", "Main"]);
    // the App Explorer's own box, found from a module's row while text in it hides the App's row, not the other pane's
    // box that a search of the whole window takes first
    assert.deepEqual(list(r.preset), ["System"]);
    assert.equal(r.firstBoxInWindow, "toolbox");
    assert.equal(r.box, "explorer");
    assert.equal(r.otherBox, "", "the other pane's box is left alone");
    // the search opens the group, the module and its folders
    assert.deepEqual(list(r.searched), ["App 'Stand-in'", "Marketplace modules", "Administration", "MF_Probe", "User Management", "User", "MF_Probe", "Main", "MF_Probe"]);
    // the flow under the asked module, past a folder of the same name; the same name in another module is that module's
    assert.equal(r.doc, "admin-doc");
    assert.equal(r.docNoFolderCheck, "admin-folder", "without the folder check the folder would be taken");
    assert.equal(r.docMain, "main-doc");
    assert.equal(r.docMissing, true, "a name not under the module finds nothing");
    // the box holds what it held before
    assert.equal(r.restored, "Sys");
    assert.deepEqual(list(r.after), ["System"]);
  } finally { await stopChild(w.child); removeTemp(w.dir); }
});

test("convert-ui.ps1: the search comes before the module row is looked for, the old expand is only the fallback, and the box is given back in a finally", () => {
  const s = fs.readFileSync(path.join(SCRIPTS, "convert-ui.ps1"), "utf8").replace(/\r\n/g, "\n");
  const at = (t) => { const i = s.indexOf(t); assert.ok(i >= 0, t); return i; };
  assert.ok(at("$search = Get-ExplorerSearch $main (& $rows) $allModules") < at("$mod = & $rows | Where-Object $isMod"));
  assert.ok(at("Set-ExplorerSearch $search $Name $rows") < at("$mod = & $rows | Where-Object $isMod"));
  // the Click + Right on the module row runs only without a search box
  const fallback = s.slice(at("if (-not $search) {\n  # no search box"), at("$doc = Find-Doc"));
  assert.match(fallback, /SendWait\('\{RIGHT\}'\)/);
  assert.equal((s.match(/SendWait\('\{RIGHT\}'\)/g) || []).length, 1, "no other Right key press");
  // given back in an inner finally, before the input lock's own finally (which stays the script's last line)
  assert.match(s, /\} finally \{\n  # the search box back as it was[^\n]*\n  if \(\$search\) \{ try \{ \$search\.GetCurrentPattern\(\[Windows\.Automation\.ValuePattern\]::Pattern\)\.SetValue\(\$searchWas\) \}/);
  assert.match(s, /\n\} finally \{ Exit-UiInputLock \}[^\n]*\n?$/);
  // the box is looked for above a row, never in the whole main window
  const getBox = s.slice(at("function Get-ExplorerSearch("), s.indexOf("\n}\n", at("function Get-ExplorerSearch(")));
  assert.doesNotMatch(getBox, /Find-Uia \$main /);
});

test("the Marketplace warning: only for a Marketplace module, naming it, its version and that an update undoes the convert", () => {
  const units = [
    { $Type: "Projects$ModuleImpl", Name: "Administration", FromAppStore: true, AppStoreVersion: "4.3.2" },
    { $Type: "Projects$Module", Name: "Atlas_Core", FromAppStore: true, AppStoreVersion: "" },
    { $Type: "Projects$ModuleImpl", Name: "Main", FromAppStore: false, AppStoreVersion: "" },
    { $Type: "Microflows$Microflow", Name: "Administration", FromAppStore: true },
  ];
  const mp = marketplaceModules(units);
  assert.deepEqual(mp, { Administration: "4.3.2", Atlas_Core: "" });
  assert.equal(marketplaceWarning("Main", mp), null);
  assert.equal(marketplaceWarning("Main", undefined), null);
  assert.equal(marketplaceWarning("toString", mp), null, "not fooled by an inherited property");
  const w = marketplaceWarning("Administration", mp);
  assert.match(w, /^WARNING: Administration is a Marketplace module \(version 4\.3\.2\)/);
  assert.match(w, /updating Administration from the Marketplace replaces its documents/);
  assert.match(marketplaceWarning("Atlas_Core", mp), /^WARNING: Atlas_Core is a Marketplace module: /);
});

test("convert-flow.mjs and convert.mjs print the warning before converting and again after the read-back", () => {
  const flow = fs.readFileSync(path.join(PLUGIN, "skills/mendix-nanoflows/convert-flow.mjs"), "utf8");
  const main = flow.slice(flow.indexOf("async function main()"));
  const i = (src, t, from = 0) => { const n = src.indexOf(t, from); assert.ok(n >= 0, t); return n; };
  const first = i(main, "if (warning) console.log(warning);");
  assert.ok(first < i(main, "convert-ui.ps1"));
  assert.ok(i(main, "read back:") < i(main, "if (warning) console.log(warning);", first + 1));
  const auto = fs.readFileSync(path.join(SCRIPTS, "convert.mjs"), "utf8");
  assert.match(auto, /import \{ marketplaceWarning \} from "\.\.\/\.\.\/mendix-nanoflows\/convert-flow\.mjs";/);
  const a1 = i(auto, "if (warning) console.log(warning);");
  assert.ok(a1 < i(auto, `path.join(here, "convert-ui.ps1")`));
  assert.ok(i(auto, "read back:") < i(auto, "if (warning) console.log(warning);", a1 + 1));
  // the model service's module list carries fromAppStore and appStoreVersion (seen on 11.12.6)
  assert.match(auto, /mods\.filter\(\(u\) => u\.fromAppStore\)\.map\(\(u\) => \[u\.name, u\.appStoreVersion \?\? ""\]\)/);
});
