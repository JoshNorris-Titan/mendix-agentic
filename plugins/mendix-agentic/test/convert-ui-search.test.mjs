// SPB-034: convert-ui.ps1 reaches a flow in a Marketplace module. On 11.12.6 the App Explorer keeps Marketplace modules in a
// "Marketplace modules" group under the App's row, both closed, so the module had no row and the convert fell back to
// asking Josh. The script now puts the flow's name in the App Explorer's own search box, which shows the matching rows
// with every ancestor opened (the group, the module, its folders), and gives the box back what it held.
// Nothing here opens Studio Pro: the stand-in is test/fixtures/app-explorer-standin.ps1 (a WPF grid of tree rows with its
// own search box, and another pane's search box ahead of it), and the script's own functions (Find-DocRow and all it
// calls) and its own finally run against it through test/fixtures/app-explorer-harness.ps1; only the one function that
// clicks and presses a key (Open-ModuleRow, the old route) is replaced by one that records the row it was given.
// The live proof is in planning/reviews/SPB-034-evidence/.
// The warning convert-flow.mjs and convert.mjs print for a Marketplace module is checked here too: convert.mjs is run
// against a stand-in model service, with a stand-in for PowerShell (no Studio Pro, no UI).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { marketplaceModules, marketplaceWarning, otherFlowChanges, psErrorText, uiArgs } from "../skills/mendix-nanoflows/convert-flow.mjs";
import { removeTemp, stopChild } from "./temp-helpers.mjs";
import { needsScreen, onScreen } from "./screen-helpers.mjs";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPTS = path.join(PLUGIN, "skills", "autonomous", "scripts");
const FIX = path.join(PLUGIN, "test", "fixtures");
const win = process.platform === "win32";
const list = (v) => (v == null ? [] : [].concat(v)); // ConvertTo-Json writes a one-item array as the item

async function standIn(args = [], file = "app-explorer-standin.ps1") {
  needsScreen();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "app-explorer-"));
  const info = path.join(dir, "w.info");
  const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File",
    path.join(FIX, file), "-Info", info, "-LifeSec", "150", ...args], { stdio: "ignore", windowsHide: true });
  const deadline = Date.now() + 60000;
  for (;;) {
    try { const t = fs.readFileSync(info, "utf8"); if (/^\d+ \d+\s*\n$/.test(t)) return { child, pid: Number(t.split(" ")[0]), dir }; } catch { /* not yet */ }
    if (Date.now() > deadline) { await stopChild(child); removeTemp(dir); throw new Error("the stand-in App Explorer didn't show within 60 s"); }
    await new Promise((r) => setTimeout(r, 200));
  }
}
// one harness case against a fresh stand-in (args: the stand-in's switches)
async function harness(kase, args = [], file = undefined) {
  const w = await standIn(args, file);
  try {
    let r;
    for (let i = 0; i < 10; i++) {   // a moment more for UI Automation to see the rows
      const out = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", path.join(FIX, "app-explorer-harness.ps1"),
        "-Scripts", SCRIPTS, "-StandIn", String(w.pid), "-Case", kase], { encoding: "utf8", timeout: 120000, windowsHide: true });
      try { r = JSON.parse(out.stdout.trim()); } catch { r = { error: `no JSON: ${out.stdout}${out.stderr}` }; }
      if (r.functions) break;
      await new Promise((res) => setTimeout(res, 500));
    }
    assert.equal(r.error, undefined, JSON.stringify(r));
    assert.equal(list(r.functions).length, 23, "the script's own functions were run");
    assert.equal(r.finallies, 1, "the script's own finally that gives the box back was found and run");
    return r;
  } finally { await stopChild(w.child); removeTemp(w.dir); }
}
const WIN = { skip: !win && "Windows only", timeout: 200000 };

onScreen("a flow in a closed Marketplace group and folder is found through the App Explorer's search, and the script's finally gives the box back", WIN, async () => {
  const r = await harness("search");
  // the gap: with the App's row closed, the Marketplace module has no row at all
  assert.deepEqual(list(r.before), ["App 'Stand-in'", "System", "MyFirstModule", "Main"]);
  // the App Explorer's own box, found from a module's row while text in it hides the App's row, not the other pane's
  // box that a search of the whole window takes first
  assert.deepEqual(list(r.preset), ["System"]);
  assert.equal(r.firstBoxInWindow, "toolbox");
  assert.equal(r.box, "explorer");
  assert.equal(r.otherBox, "", "the other pane's box is left alone");
  // the search opens the group, the module and its folders; the flow under the module, past a folder of the same name
  assert.deepEqual(list(r.admin.shownWhileFound), ["App 'Stand-in'", "Marketplace modules", "Administration", "MF_Probe", "User Management", "User", "MF_Probe", "Main", "MF_Probe"]);
  assert.equal(r.admin.doc, "admin-doc");
  assert.equal(r.admin.route, "search");
  assert.deepEqual(list(r.admin.opened), [], "the old route (a click and a key) wasn't needed");
  assert.equal(r.adminNoFolderCheck.doc, "admin-folder", "without the folder check the folder would be taken");
  // the same name in another module is that module's
  assert.equal(r.main.doc, "main-doc");
  // the script's own finally put back what the box held
  for (const k of ["admin", "main"]) { assert.equal(r[k].restored, true); assert.equal(r[k].boxAfter, "Sys"); assert.deepEqual(list(r[k].after), ["System"]); }
});

onScreen("a folder named after a module is neither that module's row nor the end of another's (review)", WIN, async () => {
  const r = await harness("folder-module", ["-Tree", "folder-module"]);
  // module Admin holds a folder "Reporting" with its own MF_Export, before the module Reporting
  assert.equal(r.reporting.doc, "reporting-doc", JSON.stringify(r.reporting));
  assert.equal(r.admin.doc, "admin-doc", "the folder doesn't end Admin before its flow");
  assert.equal(r.reportingByNameOnly.doc, "admin-doc", "taken by name alone, the folder's flow would be converted");
  assert.equal(r.reporting.boxAfter, "");
});

onScreen("a search that shows nothing: the box is given back and the old route (the module's row) finds the flow", WIN, async () => {
  const r = await harness("fallback", ["-SearchFindsNothing", "-Open", "main"]);
  assert.equal(r.main.doc, "main-doc", JSON.stringify(r.main));
  assert.equal(r.main.route, "module row");
  assert.deepEqual(list(r.main.opened), ["Main=main"], "the module's own row was opened");
  assert.match(list(r.main.notes).join("\n"), /didn't show it under 'Main' \(no row of that name appeared\); trying the module's row/);
  assert.equal(r.main.boxAfter, "");
  assert.equal(r.main.restored, true);
});

onScreen("the search shows the name but not under the module: the old route, then a plain failure, and the box given back", WIN, async () => {
  const r = await harness("fallback-missing");
  assert.match(r.mfm.error, /^No row named 'MF_Probe' under 'MyFirstModule' in the App Explorer/);
  assert.equal(r.mfm.doc, null);
  assert.deepEqual(list(r.mfm.opened), ["MyFirstModule=mfm"]);
  assert.match(list(r.mfm.notes).join("\n"), /didn't show it under 'MyFirstModule'; trying the module's row/);
  assert.equal(r.mfm.boxAfter, "");
});

onScreen("a module listed below the first screen of search results is paged to, by the search and by the old route (second review)", WIN, async () => {
  const r = await harness("many", ["-Tree", "many"]);
  // 15 Marketplace modules, each with an MF_Probe, come before Administration: its row is below the first screen
  assert.equal(r.admin.doc, "admin-doc", JSON.stringify(r.admin));
  assert.equal(r.admin.route, "search");
  assert.ok(!list(r.admin.shownWhileFound).includes("Aaa1"), "the grid was paged down to it");
  assert.equal(r.admin.boxAfter, "");
  assert.equal(r.adminOldRoute.doc, "admin-doc", JSON.stringify(r.adminOldRoute));
  assert.equal(r.adminOldRoute.route, "module row");
  assert.deepEqual(list(r.adminOldRoute.opened), ["Administration=admin"]);
});

onScreen("the box already holding text that shows the same rows ('MF_Prob' for 'MF_Probe') counts as settled, without the 10 s wait (second review)", WIN, async () => {
  const r = await harness("prefix");
  assert.equal(r.admin.route, "search", JSON.stringify(r.admin));
  assert.equal(r.admin.doc, "admin-doc");
  assert.ok(r.seconds < 8, `took ${r.seconds} s`);
  assert.equal(r.admin.boxAfter, "MF_Prob", "the box's own text given back");
});

onScreen("the App Explorer's rows are its grid's only: another pane's row named as the flow is never taken (second review)", WIN, async () => {
  const r = await harness("other-pane");
  assert.ok(list(r.allRowsInWindow).includes("MF_Stray"), "the other pane's row is in the window");
  assert.match(r.main.error, /^No row named 'MF_Stray' under 'Main' in the App Explorer/, JSON.stringify(r.main));
  assert.equal(r.main.doc, null);
  assert.equal(r.mainByWindow.doc, "other-stray", "taken from the whole window, the other pane's row would be clicked");
});

onScreen("Test-DocStill: the row found and selected is still the document; selected elsewhere, under another module, or refreshed away, it isn't (second review)", WIN, async () => {
  const r = await harness("still");
  assert.equal(r.doc, "admin-doc");
  assert.equal(r.selected, "", "found, selected and under Administration: fine");
  assert.equal(r.afterKeepingRefresh, "", "a refresh that keeps it in place: still fine");
  assert.match(r.wrongModule, /is under 'Administration' now/);
  assert.match(r.otherSelected, /isn't the selected one|another row/);
  assert.notEqual(r.afterRefresh, "", "after a refresh that drops it, not converted");
});

const WEB = "app-explorer-web-standin.ps1";
onScreen("11.17's web App Explorer: the flow is the row with its own id, never one that only looks like it (SPB-292)", WIN, async () => {
  const r = await harness("web", [], WEB);
  assert.deepEqual(list(r.cells), ["Expand App 'Stand-in' App 'Stand-in'", "Expand Admin Admin [mp 4.3.2]", "Expand Reporting Reporting [1.0.0]"], "the names 11.17 gives its rows");
  assert.deepEqual(list(r.labels), ["App 'Stand-in'", "Admin", "Reporting"]);
  assert.deepEqual(list(r.before), ["App 'Stand-in'", "Admin", "Reporting"]);
  assert.deepEqual([r.web, r.grid, r.gridScrolls], [true, "tree", false], "the grid, not the page around it, though nothing scrolls yet");
  // both searches also show the other module's flow, a folder of the flow's name, a longer name, and a folder named as the module
  assert.deepEqual(list(r.reporting.shownWhileFound), ["App 'Stand-in'", "Admin", "Reporting", "MF_Export", "Reporting", "MF_Export2", "MF_Export", "MF_Export"].slice(1));
  assert.deepEqual([r.reporting.doc, r.reporting.route, r.reporting.boxAfter], ["reporting-doc", "search", ""], JSON.stringify(r.reporting));
  assert.deepEqual([r.admin.doc, r.admin.route], ["admin-doc", "search"]);
  assert.deepEqual(list(r.reporting.opened), []);
  assert.match(r.noId.error, /can only be found by its id: run convert-flow\.mjs or convert\.mjs/); assert.equal(r.noId.doc, null);
  for (const k of ["strangeId", "otherName"]) { assert.match(r[k].error, /^No row named 'MF_Export' under 'Reporting'/); assert.equal(r[k].doc, null); assert.equal(r[k].boxAfter, ""); }
  assert.equal(r.still, "");
  assert.match(r.stillOther, /another 'MF_Export' now/); assert.match(r.stillNoId, /another 'MF_Export' now/);
  assert.match(r.stillFolder, /isn't the selected one|is selected too/); assert.notEqual(r.stillGone, "");
});
onScreen("11.17's web App Explorer: a flow no row of the first screen is named as is paged to by its id, in a folder, a Marketplace module or a module's root (SPB-292 review)", WIN, async () => {
  const r = await harness("web-many", ["-Many"], WEB);
  assert.ok(list(r.firstScreen).includes("MF_Export_1") && !list(r.firstScreen).includes("MF_Export"), JSON.stringify(r.firstScreen));
  assert.deepEqual(list(r.emptied), ["App 'Stand-in'", "Reporting", "Other"], "emptying the box closes what the search opened, as on 11.17");
  for (const [k, doc] of [["market", "market-doc"], ["folder", "folder-doc"], ["root", "root-doc"]]) assert.deepEqual([r[k].doc, r[k].route, r[k].boxAfter, list(r[k].opened)], [doc, "search", "", []], JSON.stringify(r[k]));
});
onScreen("11.17's web App Explorer: with no search, the module's own row is opened, not a folder of its name above it (SPB-292 review)", WIN, async () => {
  const r = await harness("web-no-search", ["-Open", "admin"], WEB);
  assert.deepEqual([r.byId.doc, r.byId.route, list(r.byId.opened)], ["reporting-doc", "module row", ["Reporting=reporting"]], JSON.stringify(r.byId));
  assert.deepEqual([r.byName.doc, list(r.byName.opened)], [null, ["Reporting=admin-folder-reporting"]], "by the name alone the folder would be opened");
});
onScreen("11.17's web App Explorer: a row half off the page is brought on screen before the click; rows with no document ids are refused (SPB-292)", WIN, async () => {
  const e = await harness("web-edge", ["-Many", "-Open", "app,group,aaa"], WEB);
  assert.deepEqual([e.before, e.after], [false, true]);
  const ui = fs.readFileSync(path.join(SCRIPTS, "convert-ui.ps1"), "utf8"); assert.match(ui, /\nShow-WebRow \$doc\r?\ntry \{ \$want = Open-ConvertItem /, "before the first click");
  const n = await harness("web-no-ids", ["-NoIds"], WEB);
  assert.match(n.reporting.error, /don't carry the documents' ids[\s\S]*not converting/); assert.equal(n.reporting.doc, null);
});
onScreen("11.17's Find Results: each usage is read from its web table; a list that isn't whole, isn't this flow's or hasn't changed is never passed off as it (SPB-292 reviews)", WIN, async () => {
  const rows = ["1 | Reporting | ACT_One | Call microflow activity 'MF_Export' | Microflow", "2 | Reporting | MF_Export | Call microflow activity 'MF_Export' | Microflow"];
  const u = async (kase, ...args) => list((await harness(kase, args, WEB)).usages), cant = ["(Studio Pro's list of what uses Reporting.MF_Export couldn't be read; open Find Results in Studio Pro)"];
  assert.deepEqual(await u("web-usages", "-Usages", "2"), rows);
  assert.deepEqual(await u("web-usages", "-Usages", "1,234"), [...rows, "(and 1232 more; open Find Results in Studio Pro)"], "a thousands separator");
  assert.deepEqual(await u("web-usages", "-Usages", "2", "-For", "Other.MF_Export"), cant, "another flow's");
  const late = await u("web-new-usages", "-Usages", "2", "-For", "Other.MF_Old", "-RowsAfter", "4");
  assert.deepEqual(late.map((l) => l.split(" | ")[2]), ["ACT_New", "ACT_Newer"], "the text names this flow 3 s before the rows are its own");
  assert.deepEqual(await u("web-new-usages", "-Usages", "2", "-For", "Other.MF_Old"), cant, "the rows never change");
});
onScreen("the older versions' usage list: an earlier search's rows aren't printed as this flow's (SPB-292 second review)", WIN, async () => {
  const r = await harness("old-usages");
  assert.deepEqual(list(r.new), ["new"]); assert.match(list(r.never).join(), /^\(Studio Pro's list didn't change, so it may be an earlier search's/);
});
onScreen("11.17: Find Results, with cells named as a module and the flow, is never taken for the App Explorer (SPB-292 second review)", WIN, async () => {
  const r = await harness("web-pane", ["-Many", "-Open", "app,group,aaa", "-Slice", "-Usages", "2"], WEB);
  assert.equal(r.grid, "tree"); assert.ok(list(r.before).every((n) => /^MF_Export_/.test(n)), JSON.stringify(r.before));
  assert.deepEqual([r.root.doc, r.root.route], ["root-doc", "search"], JSON.stringify(r.root));
  assert.equal(r.strange.doc, null); assert.match(r.strange.error, /not found|^No row named/);
  assert.match(r.still, /isn't from it/, "refused though the script had taken the App Explorer for an older one");
});
onScreen("11.17: the App Explorer's page isn't there at first: refused, never read from another pane; once it shows, the flow is found by its id (SPB-292)", WIN, async () => {
  const g = await harness("web-gone", ["-Many", "-NoExplorer", "-Usages", "2"], WEB);
  for (const k of ["known", "unknown"]) assert.match(g[k], /^Module row 'Reporting' not found \(no App Explorer rows in Studio Pro's window\); is the App Explorer showing\?/, k);
  assert.equal(g.webBefore, false, "nothing says it is a web page yet");
  assert.match(g.cellStill, /the App Explorer is showing now, and the row 'MF_Export' isn't from it/);
  assert.match(g.noId.error, /can only be found by its id/);
  assert.deepEqual([g.root.doc, g.root.route, g.webAfter, g.usagesFor], ["root-doc", "search", true, "Reporting.MF_Export"], JSON.stringify(g.root));
});
onScreen("a filter that lands while the rows are paged through starts the paging again (SPB-292 second review)", WIN, async () => {
  const r = await harness("web-late", ["-Many", "-Open", "app,group,aaa"], WEB);
  assert.deepEqual([r.late.doc, r.late.error], ["late-doc", undefined], JSON.stringify(r)); assert.ok(r.looks >= 4);
});
test("convert-flow.mjs hands convert-ui.ps1 the flow's own id and its module's (SPB-292 review)", () => {
  const p = { module: "Main", name: "MF_X", src: { id: "doc-id" } };
  assert.deepEqual(uiArgs("C:/a/App.mpr", p, "nanoflow", ["System", "Main"], { Main: "mod-id" }), ["-Mpr", "C:/a/App.mpr", "-Module", "Main", "-Name", "MF_X", "-To", "nanoflow", "-Modules", "System,Main", "-DocId", "doc-id", "-ModuleId", "mod-id"]);
  assert.match(fs.readFileSync(path.join(PLUGIN, "skills/mendix-nanoflows/convert-flow.mjs"), "utf8"), /"convert-ui\.ps1"\), \.\.\.uiArgs\(mpr, p, to, modules, moduleIds\)\]/);
});

test("Get-RowLabel: a row's label from its name, only when the whole name reads that way (SPB-292)", { skip: !win && "Windows only", timeout: 60000 }, () => {
  const cases = { "Expand App 'Throwaway' App 'Throwaway'": "App 'Throwaway'", "App 'Throwaway'": "App 'Throwaway'", "Expand System System": "System", "Collapse MyFirstModule MyFirstModule [1.0.0]": "MyFirstModule",
    "Collapse Administration Administration [mp 4.3.2]": "Administration", "Collapse User Management User Management": "User Management", "Expand Main Main Main Main": "Main Main", MF_Export: "MF_Export",
    "Expand Main Main2": "Expand Main Main2", "Expand Main Main 2": "Expand Main Main 2", "Expand All": "Expand All", "expand Main Main": "expand Main Main" };
  const uia = path.join(SCRIPTS, "uia.ps1").replace(/'/g, "''"), names = Object.keys(cases).map((n) => `'${n.replace(/'/g, "''")}'`).join(",");
  const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", `. '${uia}'; ConvertTo-Json @(${names} | ForEach-Object { Get-RowLabel $_ })`], { encoding: "utf8", windowsHide: true });
  assert.deepEqual(JSON.parse(r.stdout), Object.values(cases), r.stderr);
  // one reader of those names, not one a script
  for (const f of ["private-value.ps1", "probe-background.ps1"]) assert.match(fs.readFileSync(path.join(SCRIPTS, f), "utf8"), /function Label\(\$r\) \{ Get-RowLabel \(Read-Uia \$r Name\) \}/, f);
});

test("convert-ui.ps1: the box is given back in the try's finally, inside the input lock's own (still the last line); the drive is only in Open-ModuleRow", () => {
  const s = fs.readFileSync(path.join(SCRIPTS, "convert-ui.ps1"), "utf8").replace(/\r\n/g, "\n");
  assert.match(s, /\} finally \{\n  # the search box's text back as it was[^\n]*\n  Restore-ExplorerSearch \$st\n\}\n\} finally \{ Exit-UiInputLock \}[^\n]*\n?$/);
  assert.equal((s.match(/SendWait\('\{RIGHT\}'\)/g) || []).length, 1, "one Right key press");
  const open = s.slice(s.indexOf("function Open-ModuleRow("), s.indexOf("\n}\n", s.indexOf("function Open-ModuleRow(")));
  assert.match(open, /SendWait\('\{RIGHT\}'\)/);
  // the box is looked for above a row, never in the whole main window
  const getBox = s.slice(s.indexOf("function Get-ExplorerSearch("), s.indexOf("\n}\n", s.indexOf("function Get-ExplorerSearch(")));
  assert.doesNotMatch(getBox, /Find-Uia \$main /);
  // the row under the menu is checked before the menu item is given to be pressed; when it moved, the menu is closed and it throws
  const menu = s.slice(s.indexOf("function Open-ConvertItem("), s.indexOf("\n}\n", s.indexOf("function Open-ConvertItem(")));
  const check = menu.indexOf("$moved = Test-DocStill $rows $doc $Module $Name $allModules $DocId"), give = menu.indexOf("return @{ Item = $want");
  assert.ok(check > 0 && check < give && s.indexOf("$want = Open-ConvertItem ") < s.indexOf("Press $want"), "Test-DocStill between finding the menu item and pressing it");
  assert.match(menu.slice(check, give), /if \(\$moved\) \{ throw "Not converting: \$moved/);
  assert.match(s, /\ntry \{ \$want = Open-ConvertItem [^\n]*\} finally \{ \$st\.Said \}\n/, "what was said is printed however it ends");
  assert.equal((s.match(/Press \$want/g) || []).length, 1); assert.doesNotMatch(menu, /Press |Invoke-Uia/, "nothing that is tried again presses anything");
  assert.equal((s.match(/SendWait\('\{ESC\}'\)/g) || []).length, 1, "Esc only through Close-FlowMenu, with Studio Pro in front");
  // the rows are the App Explorer grid's, never the main window's
  assert.match(s, /\n\$rows = \{ Get-ExplorerRows \$main \$allModules \}\n/);
});

// Open-ConvertItem itself, with the clicks and UI Automation replaced: each right-click opens the next menu of $menus (the last
// stays), whose looks follow one another (the last stays); Esc closes it. An item is a name, '-name' a disabled one, '?name'
// one that has gone when it is read, '!name' one that goes as its IsEnabled is read; File is always there. front: who is in
// front, by try (the last stays); clicks: what Click-At throws, by try; left: another menu that stays open; dialogs: Studio
// Pro's own windows, [before the click, once the menu is open]; throws: the function that times out once the menu is open;
// defaults: with the script's own times and number of tries.
function openItem(menus, { front = [7], moved = "", clicks = [], left = "", dialogs = ["", ""], throws = "", defaults = false } = {}) {
  const q = (v) => `ConvertFrom-Json '${JSON.stringify({ v }).replace(/'/g, "''")}'`;
  const ps = `$ast = [Management.Automation.Language.Parser]::ParseFile('${path.join(SCRIPTS, "convert-ui.ps1").replace(/'/g, "''")}', [ref]$null, [ref]$null)
foreach ($f in $ast.FindAll({ $args[0] -is [Management.Automation.Language.FunctionDefinitionAst] -and $args[0].Name -in 'Open-ConvertItem', 'Get-OtherInFront', 'Close-FlowMenu' }, $true)) { . ([scriptblock]::Create($f.Extent.Text)) }
$menus = @((${q(menus)}).v); $front = @((${q(front)}).v); $clicks = @((${q(clicks)}).v); $dialogs = @((${q(dialogs)}).v); $script:n = 0; $script:open = $false; $script:look = 0; $script:right = 0; $script:still = 0
Add-Type -TypeDefinition 'namespace System.Windows.Forms { public static class SendKeys { public static int N; public static void SendWait(string k) { N++; } } }'
function Click-At($p, $e, [switch]$Right) { if (-not $Right) { $script:n++; $script:open = $false; if ($clicks[$script:n - 1]) { throw $clicks[$script:n - 1] } } else { $script:open = $true; $script:escs = [System.Windows.Forms.SendKeys]::N; $script:look = 0; $script:right++ } }
function Up { $script:open -and $script:escs -eq [System.Windows.Forms.SendKeys]::N }
function Get-MenuItems { $l = @('File', '${left}'); if (Up) { $m = @($menus[[Math]::Min($script:right, $menus.Count) - 1].looks); $l += @($m[[Math]::Min($script:look, $m.Count - 1)].items); $script:look++ }; $l | Where-Object { $_ } | ForEach-Object { [pscustomobject]@{ N = "$_" } } }
function Get-UiaId($e) { $e.N }
function Read-Uia($e, $prop) { if ($prop -eq 'NativeWindowHandle') { 55 } elseif ($e.N -eq 'row') { 'MF_X' } elseif ($e.N -like '[?]*') { $null } elseif ($prop -eq 'IsEnabled') { if ($e.N -like '!*') { $null } else { $e.N -notlike '-*' } } else { $e.N.TrimStart('-', '!') } }
function Get-ForegroundPid { $front[[Math]::Min([Math]::Max($script:n, 1), $front.Count) - 1] }
$script:late = '${throws}'
function Fail($f) { if ($script:open -and $script:late -eq $f) { $script:late = ''; throw (New-Object TimeoutException "Studio Pro didn't answer") } }
function Test-DocStill { $script:still++; Fail 'Test-DocStill'; '${moved}' }
function Get-Dialogs { Fail 'Get-Dialogs'; $d = $dialogs[[int]$script:open]; if ($d) { [pscustomobject]@{ N = $d } } }
$To = 'microflow'; $Module = 'Main'; $Name = 'MF_X'; $st = @{ Route = 'search'; Said = @(); Before = @() }
$times = @{ ${defaults ? "" : "seconds = 1; tries = 3; between = 0"} }
$r = @{}; try { $r.item = (Open-ConvertItem ([pscustomobject]@{ Id = 7 }) $null {} ([pscustomobject]@{ N = 'row' }) $st @times).Name } catch { $r.error = "$($_.Exception.Message)" }
$r.tries = $script:n; $r.right = $script:right; $r.still = $script:still; $r.said = @($st.Said); $r.before = @($st.Before); $r.up = [bool](Up); $r.esc = [System.Windows.Forms.SendKeys]::N; 'RESULT' + (ConvertTo-Json $r -Compress)`;
  const o = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "-"], { input: `& {\n${ps}\n}\n\n`, encoding: "utf8", windowsHide: true });
  const at = o.stdout.indexOf("RESULT"); assert.ok(at >= 0, o.stdout + o.stderr); return JSON.parse(o.stdout.slice(at + 6));
}
const opens = (...looks) => ({ looks: looks.map((items) => ({ items })) }), full = ["Open", "Rename.", "Convert to microflow", "Delete"], GIVEN = "Convert to microflow";
const NOFRONT = "Studio Pro is not in the foreground; not acting (in front: chrome, window 'x', class y)", OVER = "Something else is over 'MF_X' (another program's window: notepad (pid 9)); not clicking", ITEM = { skip: !win && "Windows only", timeout: 150000 };
test("the context menu: one that closed or never opened is opened again, three times at most (SPB-258)", ITEM, () => {
  const first = openItem([opens(full)], { dialogs: ["", "Progress"] }); assert.deepEqual([first.item, first.right, first.said.length, first.up, first.esc], [GIVEN, 1, 1, true, 0], "left open for the press");
  assert.deepEqual(first.before, [55], "the windows open just before the press are noted");
  const again = openItem([opens([]), opens(["Open"], []), opens(full)]); assert.deepEqual([again.item, again.right, again.esc], [GIVEN, 3, 0], "never opened, then closed under the look, then there; no key without an open menu");
  assert.match(again.said[0], /^try 1: the context menu closed, or didn't open, before 'Convert to microflow' could be pressed$/);
  const lost = openItem([opens([])], { front: [process.pid] }); assert.deepEqual([lost.right, lost.item, lost.esc], [3, undefined, 0], "no key goes to the program in front");
  assert.match(lost.error, /didn't stay open, 3 times; in front of Studio Pro: node on try 1, 2, 3$/); assert.match(lost.said[0], /\(node \(pid \d+\) was in front\)/);
  const once = openItem([opens([])], { front: [process.pid, 7] }); assert.match(once.error, /in front of Studio Pro: node on try 1$/, "a window there on one try isn't blamed for the others");
  assert.deepEqual(once.said.map((l) => /was in front/.test(l)), [true, false, false]);
  const left = openItem([opens(full)], { left: "Other" }); assert.deepEqual([left.item, left.right, left.esc], [GIVEN, 1, 0], "another menu gets no key, and doesn't hide the new one");
});
test("the context menu: the script's own number of tries and time to look (SPB-258 last review)", ITEM, () => {
  assert.equal(openItem([opens(full)], { clicks: Array(40).fill(NOFRONT), defaults: true }).tries, 3);
  const slow = openItem([opens([], [], [], [], full)], { defaults: true }); assert.deepEqual([slow.item, slow.right], [GIVEN, 1], "a menu that takes 2 s to show");
});
test("the context menu: a click refused because of another program's window is a try like any other; any other refusal ends it, and what was said is kept (SPB-258 review)", ITEM, () => {
  const back = openItem([opens([]), opens(full)], { clicks: ["", NOFRONT] }); assert.deepEqual([back.item, back.tries, back.right], [GIVEN, 3, 2]);
  const kept = openItem([opens([])], { clicks: ["", NOFRONT, NOFRONT] }); assert.equal(kept.tries, 3);
  assert.equal(kept.error, "The context menu didn't stay open, 3 times; in front of Studio Pro: chrome on try 2, 3"); assert.equal(kept.said.length, 3); assert.match(kept.said[1], /^try 2: Studio Pro is not in the foreground/);
  const over = openItem([opens(full)], { clicks: [OVER] }); assert.deepEqual([over.item, over.tries], [GIVEN, 2]);
  const never = openItem([opens(full)], { clicks: [OVER, OVER, OVER] }); assert.equal(never.error, "The right-click on 'MF_X' was refused, 3 times, so no menu was opened; in front of Studio Pro: notepad on try 1, 2, 3"); assert.equal(never.esc, 0);
  for (const m of ["BLOCKED-BY-PROMPT: a Windows question is open", "'MF_X' isn't on screen", "Something else is over 'MF_X'; not clicking"]) { const r = openItem([opens([])], { clicks: ["", m] }); assert.deepEqual([r.error, r.tries, r.said.length, r.esc], [m, 2, 1, 0]); }
});
test("the context menu: a window of Studio Pro's own ends it at once and gets no key; an error closes the menu (SPB-258 last review)", ITEM, () => {
  const own = /^Not converting: Studio Pro's own window 'Properties' is open; it was left as it is/;
  const there = openItem([opens(full)], { dialogs: ["Properties", "Properties"] }); assert.match(there.error, own); assert.deepEqual([there.tries, there.esc], [0, 0], "before the first click");
  for (const items of [full, []]) { const came = openItem([opens(items)], { dialogs: ["", "Properties"] }); assert.match(came.error, own); assert.deepEqual([came.tries, came.right, came.esc], [1, 1, 0], "while the menu was open"); }
  for (const f of ["Test-DocStill", "Get-Dialogs"]) { const r = openItem([opens(full)], { throws: f }); assert.deepEqual([r.error, r.right, r.up, r.esc], ["Studio Pro didn't answer", 1, false, 1], f); }
  const s = fs.readFileSync(path.join(SCRIPTS, "convert-ui.ps1"), "utf8"); assert.ok(s.indexOf("if ($own) { throw \"Not converting:", s.indexOf("\n$st = @{ Box")) < s.indexOf("try { Find-DocRow $p"), "before the App Explorer is touched too");
});
test("the context menu without Convert is read out, once its row is known to be the flow's; an item that has gone means it closed (SPB-258 review)", ITEM, () => {
  const none = openItem([opens(["Open", "Rename.", "-Revert change", "Delete", "Duplicate as microflow"])]); assert.deepEqual([none.error, none.right, none.still, none.up, none.esc], ["No 'Convert to microflow' in the context menu", 1, 1, false, 1]);
  assert.deepEqual(none.said, ["the context menu of Main.MF_X offered: Open | Rename. | Revert change (disabled) | Delete | Duplicate as microflow"]);
  const away = openItem([opens(["Open", "Rename."])], { front: [process.pid] }); assert.deepEqual([away.up, away.esc], [true, 0], "still open, but another program is in front: the key would go there");
  const fixed = openItem([opens(["Open", "Find usages"])]).error; assert.match(fixed, /nor anything else that changes it: its module looks read-only\. On 11\.18\.0 .*'Imported module' is on in its settings; .*Josh's choice/); assert.doesNotMatch(fixed, /Turn off|convert again/, "what was seen, not an instruction");
  for (const one of ["Rename.", "Delete"]) assert.equal(openItem([opens(["Open", one])]).error, "No 'Convert to microflow' in the context menu", `${one} alone says the module can be changed`);
  for (const items of [full, ["Open", "Find usages"]]) { const m = openItem([opens(items)], { moved: "another row is selected" }); assert.match(m.error, /^Not converting: another row is selected/); assert.deepEqual([m.right, m.said.length, m.up], [1, 0, false]); }
  const off = openItem([opens([]), opens(["Open", "-Convert to microflow"])]); assert.deepEqual([off.error, off.right, off.up, off.esc], ["'Convert to microflow' is disabled", 2, false, 1]); assert.match(off.said[0], /^try 1: /, "said, though it ended early");
  for (const gone of [["?Open", "?Delete"], ["Open", "!Delete"], ["Open", "!Convert to microflow"]]) { const g = openItem([opens(gone), opens(full)]); assert.deepEqual([g.item, g.right, g.esc], [GIVEN, 2, 1], `${gone.join()}: the failed try's menu is closed`); }
});
test("the context menu's items are told from the menu bar's by where they sit, a bar that has changed included (SPB-258 review)", ITEM, () => {
  const ps = `$ast = [Management.Automation.Language.Parser]::ParseFile('${path.join(SCRIPTS, "convert-ui.ps1").replace(/'/g, "''")}', [ref]$null, [ref]$null)
. ([scriptblock]::Create($ast.Find({ $args[0] -is [Management.Automation.Language.FunctionDefinitionAst] -and $args[0].Name -eq 'Get-MenuItems' }, $true).Extent.Text))
. '${path.join(SCRIPTS, "uia.ps1").replace(/'/g, "''")}'
function Find-Uia($el, $scope, $cond, $what) { $bar = 'File', 'Microflow'; switch -Wildcard ("$el $what") { 'main the menus of*' { 'menubar' }; 'menubar the menu bar*' { $bar }; '*windows' { 'main'; 'popup' }; 'main the menus in*' { 'menubar' }; 'main the context*' { $bar }; 'menubar the context*' { $bar }; 'popup the context*' { 'Open'; 'Delete' } } }
function Get-UiaId($e) { "$e" }
'RESULT' + (@(Get-MenuItems ([pscustomobject]@{ Id = 7 }) 'main') -join ',')`;
  const o = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ps], { encoding: "utf8", windowsHide: true });
  assert.match(o.stdout, /RESULTOpen,Delete\s*$/, o.stdout + o.stderr);
  // a window that closes while it is read has no items; any other error is passed on
  const closing = (e) => spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ps.replace("'popup the context*' {", `'popup the context*' { throw (New-Object ${e});`)], { encoding: "utf8", windowsHide: true });
  const shut = closing("Windows.Automation.ElementNotAvailableException"); assert.match(shut.stdout, /RESULT\s*$/, shut.stderr);
  const late = closing("TimeoutException 'no answer'"); assert.doesNotMatch(late.stdout, /RESULT/); assert.match(late.stderr, /no answer/);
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

// convert.mjs run for real against a stand-in model service, in a workspace whose ticket is approved (a session Josh
// drives: its Project Manager record and plan), with a stand-in for PowerShell first on PATH: a small program built here that
// prints what convert-ui.ps1 prints and tells the model service the convert happened. No Studio Pro, no UI.
test("convert.mjs prints the Marketplace warning before converting and after its read-back; none for another module", { skip: !win && "Windows only", timeout: 120000 }, async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "convert-mjs-"));
  const mark = path.join(tmp, "converted");
  let ms;
  try {
    const bin = path.join(tmp, "bin"); fs.mkdirSync(bin);
    const src = path.join(tmp, "fake.cs");
    fs.writeFileSync(src, 'public static class P { public static int Main(string[] a) { string f = System.Environment.GetEnvironmentVariable("FAKE_FAIL"); if (f != null) { System.Console.WriteLine("pressing \'Convert to nanoflow\' on X"); if (f == "after") System.IO.File.WriteAllText(System.Environment.GetEnvironmentVariable("FAKE_CONVERT_MARK"), string.Join(" ", a)); System.Console.Error.WriteLine("Studio Pro didn\'t answer"); return 1; } System.IO.File.WriteAllText(System.Environment.GetEnvironmentVariable("FAKE_CONVERT_MARK"), string.Join(" ", a)); System.Console.WriteLine("invoked \'Convert to nanoflow\' (stand-in)"); System.Console.WriteLine("done"); return 0; } }');
    const built = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", `Add-Type -Path '${src}' -OutputAssembly '${path.join(bin, "powershell.exe")}' -OutputType ConsoleApplication`], { encoding: "utf8", windowsHide: true });
    assert.equal(built.status, 0, built.stderr);
    const converted = () => fs.existsSync(mark);
    let bystanderGoes = false; // the third run: another flow goes too, as if another row had been converted
    const units = (type) => {
      if (type === "Projects$Module") return [{ $ID: "a", name: "Administration", fromAppStore: true, appStoreVersion: "4.3.2" }, { $ID: "b", name: "Main", fromAppStore: false, appStoreVersion: "" }];
      const mf = [{ $ID: "m1", $ModuleName: "Administration", name: "MF_Probe" }, { $ID: "m2", $ModuleName: "Main", name: "MF_Plain" }, { $ID: "m3", $ModuleName: "Main", name: "MF_Bystander" }]
        .filter((u) => !(bystanderGoes && converted() && u.$ID === "m3"));
      const done = converted() ? fs.readFileSync(mark, "utf8") : "";
      const gone = (u) => done.includes(`-Module ${u.$ModuleName} -Name ${u.name} `);
      if (type === "Microflows$Microflow") return mf.filter((u) => !gone(u));
      if (type === "Microflows$Nanoflow") return mf.filter(gone).map((u) => ({ $ID: `n-${u.$ID}`, $ModuleName: u.$ModuleName, name: `NF_${u.name.slice(3)}` }));
      return [];
    };
    ms = http.createServer((req, res) => {
      const u = new URL(req.url, "http://x");
      if (u.pathname === "/model/units") return res.end(JSON.stringify(units(u.searchParams.get("documentType"))));
      if (u.pathname.startsWith("/model/unit/by-id/")) return res.end(JSON.stringify({ $ID: u.pathname.split("/").pop() }));
      res.writeHead(404); res.end();
    });
    await new Promise((r) => ms.listen(0, "127.0.0.1", r));
    const ws = path.join(tmp, "ws");
    fs.mkdirSync(path.join(ws, "main"), { recursive: true }); fs.writeFileSync(path.join(ws, "main", "App.mpr"), "");
    fs.mkdirSync(path.join(ws, ".claude"));
    fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "Conv", mcpPort: 7799, studioProVersion: "11.12.6", autonomous: { app: "conv", reviewPort: 8898 } }));
    fs.mkdirSync(path.join(ws, "work", "project-manager"), { recursive: true }); fs.mkdirSync(path.join(ws, "work", "plans"));
    fs.writeFileSync(path.join(ws, "work", "project-manager", "T-9.json"), JSON.stringify({ round: 1, screenChanges: false, approval: { answer: "approved", round: 1, at: "2026-11-19" } }));
    fs.writeFileSync(path.join(ws, "work", "plans", "T-9.md"), "# plan\n");
    const lad = path.join(tmp, "lad"); fs.mkdirSync(path.join(lad, "mendix-agentic"), { recursive: true });
    fs.writeFileSync(path.join(lad, "mendix-agentic", "conv.model-token"), `${ms.address().port} tok`);
    const env = { ...process.env, MENDIX_WORKSPACE: ws, MENDIX_TICKET: "T-9", LOCALAPPDATA: lad, FAKE_CONVERT_MARK: mark, PATH: `${bin}${path.delimiter}${process.env.PATH}` };
    delete env.MENDIX_AUTONOMOUS_RUN;
    const run = (q) => new Promise((resolve) => {
      const c = spawn(process.execPath, [path.join(SCRIPTS, "convert.mjs"), q, "nanoflow"], { cwd: ws, env });
      let out = "", err = ""; c.stdout.on("data", (d) => (out += d)); c.stderr.on("data", (d) => (err += d)); c.on("close", (status) => resolve({ status, out, err }));
    });
    const a = await run("Administration.MF_Probe");
    assert.equal(a.status, 0, a.out + a.err);
    const lines = a.out.trim().split(/\r?\n/);
    const warn = /^WARNING: Administration is a Marketplace module \(version 4\.3\.2\): .*updating Administration from the Marketplace replaces its documents/;
    assert.match(lines[0], warn, "before the convert");
    assert.match(lines.at(-2), /^read back: Administration\.NF_Probe is a new nanoflow \(n-m1\); the microflow Administration\.MF_Probe is gone; no other flow changed$/);
    assert.match(lines.at(-1), warn, "after the read-back");
    assert.match(fs.readFileSync(mark, "utf8"), /convert-ui\.ps1 -App conv -Module Administration -Name MF_Probe -To nanoflow -Modules Administration,Main -DocId m1 -ModuleId a$/, "the flow's own id and its module's go along (SPB-292)");
    fs.rmSync(mark);
    const b = await run("Main.MF_Plain");
    assert.equal(b.status, 0, b.out + b.err);
    assert.doesNotMatch(b.out, /WARNING/);
    assert.match(b.out, /read back: Main\.NF_Plain is a new nanoflow \(n-m2\); the microflow Main\.MF_Plain is gone; no other flow changed/);
    fs.rmSync(mark); bystanderGoes = true;
    const c = await run("Administration.MF_Probe");
    assert.equal(c.status, 1, c.out + c.err);
    assert.match(c.err, /after the convert: a new nanoflow Administration\.NF_Probe exists; the old microflow is gone; other flows changed too: Main\.MF_Bystander \(microflow\) is gone \(check the model\)/);
    assert.doesNotMatch(c.out, /read back:/);
    // the press timed out: the model says whether it went through (SPB-258 last review)
    fs.rmSync(mark); bystanderGoes = false; env.FAKE_FAIL = "after";
    const d = await run("Main.MF_Plain"); assert.equal(d.status, 0, d.out + d.err); assert.match(d.out, /pressing Convert didn't end cleanly \(Studio Pro didn't answer\), but it went through\s+read back: Main\.NF_Plain is a new nanoflow/);
    fs.rmSync(mark); env.FAKE_FAIL = "before";
    const e = await run("Main.MF_Plain"); assert.equal(e.status, 1); assert.match(e.err, /Convert was pressed; the model still has the microflow Main\.MF_Plain and no new nanoflow/); assert.doesNotMatch(e.err + e.out, /nothing was converted/);
  } finally { ms?.close(); removeTemp(tmp); }
});

test("convert-flow.mjs prints the warning before converting and again after the read-back", () => {
  const flow = fs.readFileSync(path.join(PLUGIN, "skills/mendix-nanoflows/convert-flow.mjs"), "utf8");
  const main = flow.slice(flow.indexOf("async function main()"));
  const i = (src, t, from = 0) => { const n = src.indexOf(t, from); assert.ok(n >= 0, t); return n; };
  const first = i(main, "if (warning) console.log(warning);");
  assert.ok(first < i(main, "convert-ui.ps1"));
  assert.ok(i(main, "console.log(v.text);") < i(main, "if (warning) console.log(warning);", first + 1));
});

// the evidence's 1-before-fix-marketplace.txt showed the message twice ("... group) sit in a collapsed group)"): the
// second copy was the error record's wrapped CategoryInfo. Only the lines before "At <file>" are the message now.
test("psErrorText: a thrown message once, without the error record's wrapped context", { skip: !win && "Windows only", timeout: 60000 }, () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ps-error-"));
  try {
    const f = path.join(tmp, "t.ps1");
    fs.writeFileSync(f, "try { throw \"Module row 'Administration' not found; is the App Explorer showing? (Marketplace modules sit in a collapsed group)\" } finally { }\n");
    const r = spawnSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", f], { encoding: "utf8", windowsHide: true });
    assert.equal(psErrorText(r.stderr), "Module row 'Administration' not found; is the App Explorer showing? (Marketplace modules sit in a collapsed group)");
  } finally { removeTemp(tmp); }
  assert.equal(psErrorText("At C:\\x.ps1:1 char:1\r\n+ throw\r\nthe message\r\n"), "the message", "a bare At line first: as before");
  assert.equal(psErrorText(""), "");
  // a message that itself starts with "At " is kept (second review)
  assert.equal(psErrorText("At least one row was expected under 'Main'\r\nAt C:\\x\\p.ps1:1 char:1\r\n+ throw \"At least\"\r\n    + CategoryInfo : OperationStopped: (At least one ro...ed under 'Main':String) [], RuntimeException\r\n"),
    "At least one row was expected under 'Main'");
  assert.equal(psErrorText("At least two\r\nAt line:1 char:1\r\n+ x\r\n"), "At least two");
});

test("otherFlowChanges: only flows other than the one converted and the one made", () => {
  const MF = "Microflows$Microflow", NF = "Microflows$Nanoflow";
  const before = [{ id: "a", type: MF, module: "Administration", name: "MF_Probe" }, { id: "b", type: MF, module: "Main", name: "MF_X" }];
  assert.deepEqual(otherFlowChanges(before, [{ id: "n", type: NF, module: "Administration", name: "NF_Probe" }, before[1]], "a", "n"), []);
  assert.deepEqual(otherFlowChanges(before, [{ id: "n", type: NF, module: "Administration", name: "NF_Probe" }, { id: "y", type: NF, module: "Main", name: "NF_X" }], "a", "n"),
    ["Main.MF_X (microflow) is gone", "Main.NF_X (nanoflow) appeared"]);
  assert.deepEqual(otherFlowChanges(before, before, "a", undefined), [], "nothing else changed (the converted one still there is the read-back's to report)");
});
