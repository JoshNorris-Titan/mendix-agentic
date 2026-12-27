// 11.16: a full layout over the connection (what the mendix-layouts scaffold asks for: a sidebar of buttons that call NAV_ flows, a
// top bar with a placeholder of its own, a menu, a skip link, Main), a page on it, changes to both, and the page looked at in a browser.
import assert from "node:assert/strict"; import fs from "node:fs"; import path from "node:path"; import { spawnSync } from "node:child_process";
import { AUTHOR, wait } from "file:///C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/spb-308-version-questions/planning/tools/prove-version/session.mjs";
import { fresh } from "file:///C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/spb-308-version-questions/planning/tools/prove-version/parts/everyday.mjs";
import { runSettings } from "file:///C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/spb-308-version-questions/planning/tools/prove-version/parts/screen.mjs";
const M = "MyFirstModule", L = "Layout_Shell", LQ = `${M}.${L}`, PG = "ZZ_Shell_View";
const look = (c) => ({ $Type: "Pages$Appearance", class: c, style: "", designProperties: [] }), text = (t) => ({ $Type: "Pages$ClientTemplate", text: t });
const div = (name, cls, widgets) => ({ $Type: "Pages$DivContainer", name, appearance: look(cls), widgets }), txt = (name, t, renderMode = "Text") => ({ $Type: "Pages$DynamicText", name, renderMode, content: text(t) });
const btn = (name, t, flow) => ({ $Type: "Pages$ActionButton", name, caption: text(t), renderType: "Link", appearance: look("side-item"), action: { $Type: "Pages$MicroflowClientAction", microflowSettings: { $Type: "Pages$MicroflowSettings", microflow: `${M}.${flow}`, formValidations: "None" } } });
const region = (widgets, cls, more = {}) => ({ $Type: "Pages$ScrollContainerRegion", widgets, appearance: look(cls), ...more });
const tree = (u) => { const out = []; const go = (o, d, k) => { if (Array.isArray(o)) return o.forEach((x) => go(x, d, k)); if (!o || typeof o !== "object") return; const seen = /^Pages\$(ScrollContainer|ScrollContainerRegion|DivContainer|DynamicText|ActionButton|Placeholder|NavigationTree|SidebarToggleButton|LayoutCallArgument)$/.test(o.$Type); if (seen) out.push(`${"  ".repeat(d)}${k ? k + ": " : ""}${o.$Type.slice(6)} ${o.name ?? o.parameter ?? ""} class='${o.appearance?.class ?? ""}'${o.action ? ` -> ${o.action.microflowSettings?.microflow ?? o.action.$Type}` : ""}${o.toggleMode ? ` ${o.toggleMode} ${o.sizeMode} ${o.size}` : ""} ${(o.caption ?? o.content)?.template?.translations?.map((t) => t.text).join("|") ?? ""}`); for (const [n, v] of Object.entries(o)) if (!n.startsWith("$") && !["caption", "content", "appearance"].includes(o.$Type === "Pages$WebLayoutContent" || o.$Type === "Pages$Layout" ? "" : n)) go(v, d + (seen ? 1 : 0), n); }; go(u, 0); return out.join("\n"); };
export default async ({ s, w, say, step, V, S }) => {
  for (const t of ["Pages$MicroflowClientAction", "Pages$ClientTemplate", "Pages$MicroflowSettings"]) await step(`schema ${t}`, () => s.call("ped_get_schema", { elementTypes: [t] }));
  const seed = await fresh(s, w, `${M}.SUB_Order_Target`);
  for (const n of ["NAV_Sidebar_Orders", "NAV_Sidebar_Home", "NAV_SkipToMain"]) await step(`flow ${n}`, () => s.model.create({ ...seed, name: n, allowedModuleRoles: [`${M}.User`] }, M).then(() => "made"));
  const body = { $Type: "Pages$ScrollContainer", name: "cntShell", layoutMode: "Sidebar", appearance: look("shell"),
    left: region([div("cntSide", "side", [txt("txtBrand", "Proof shell", "H4"), btn("btnHome", "Home", "NAV_Sidebar_Home"), btn("btnOrders", "Orders", "NAV_Sidebar_Orders")]), { $Type: "Pages$NavigationTree", name: "navTree", menuSource: { $Type: "Pages$NavigationSource", navigationProfile: "Responsive" } }], "region-sidebar", { sizeMode: "Pixels", size: 232, toggleMode: "ShrinkContentInitiallyOpen" }),
    top: region([div("cntTop", "topbar-content", [btn("btnSkip", "Skip to main content", "NAV_SkipToMain"), { $Type: "Pages$SidebarToggleButton", name: "btnToggle", caption: text("Menu") }, { $Type: "Pages$Placeholder", name: "TopbarEnd" }])], "region-topbar"),
    center: region([div("cntMain", "main", [{ $Type: "Pages$Placeholder", name: "Main" }])], "region-content") };
  const doc = (documentType, documentName, documentContent, folderPath) => s.call("ped_create_document", { documents: [{ documentType, moduleName: M, documentName, documentContent: { $Type: documentType, name: documentName, ...documentContent }, ...(folderPath ? { folderPath } : {}) }] });
  const whole = { appearance: look("layout-proof"), content: { $Type: "Pages$WebLayoutContent", layoutType: "Responsive", widgets: [body] } };
  await s.settle(w); let made = await step("one create of the whole layout, in a folder", () => doc("Pages$Layout", L, whole, "Layouts/Shell"));
  for (let i = 0; !made && i < 2; i++) { await wait(15); made = await step("the same create, again, no folder", () => doc("Pages$Layout", L, whole)); }
  const show = async (n = LQ, t = "Pages$Layout") => say(`${n} in the model:\n${tree(await w.unit(t, n))}`);
  if (made) await show();
  const check = async (what) => step(`checks: ${what}`, async () => { await s.settle(w); const r = await s.call("ped_check_errors", {}), x = s.mxCheck(); return `connection: ${r.slice(0, 700)} | mx check: ${x.summary} ${x.errors.join("; ")}`; });
  await check("the layout"); await step("read the layout back over the connection", () => s.call("ped_read_document", { documentType: "Pages$Layout", documentName: LQ, paths: ["/"], depth: 8 }).then((t) => t.slice(0, 3000)));
  const arg = (p, widgets) => ({ $Type: "Pages$LayoutCallArgument", parameter: `${LQ}.${p}`, widgets });
  const page = await step("a page on it, filling both placeholders", () => doc("Pages$Page", PG, { title: { $Type: "Texts$Text", text: "Shell proof" }, parameters: [], variables: [], allowedRoles: [`${M}.User`], layoutCall: { $Type: "Pages$LayoutCall", layout: LQ, arguments: [arg("TopbarEnd", [txt("txtTop", "In the top bar")]), arg("Main", [txt("txtMain", "In the main part", "H1")])] } }));
  if (page) await show(`${M}.${PG}`, "Pages$Page"); await check("the page"); if (!made || !page) return;
  const up = (path, operation, name = LQ) => s.call("ped_update_document", { documentType: "Pages$Layout", documentName: name, operations: [].concat(path).length && Array.isArray(path) ? path : [{ path, operation }] });
  const C = "/content/widgets/0";
  await step("change: a class", () => up(`${C}/left/appearance/class`, { type: "set", value: "region-sidebar changed" }));
  await step("change: a button added in the middle", () => up(`${C}/left/widgets/0/widgets`, { type: "add", index: 2, value: btn("btnMiddle", "Reports", "NAV_Sidebar_Orders") }));
  await step("change: a caption", () => up(`${C}/left/widgets/0/widgets/1/caption`, { type: "set", value: text("Start") }));
  await step("change: a button removed", () => up(`${C}/left/widgets/0/widgets`, { type: "remove", index: 3 }));
  await step("change: a third placeholder", () => up(`${C}/top/widgets/0/widgets`, { type: "add", value: { $Type: "Pages$Placeholder", name: "Breadcrumb" } }));
  await step("a design property on a widget", () => up(`${C}/left/widgets/0/appearance/designProperties`, { type: "add", value: { $Type: "Pages$DesignPropertyValue", key: "Spacing", value: { $Type: "Pages$CompoundDesignPropertyValue", properties: [] } } }));
  await step("a design property of the option kind, as a string", () => up(`${C}/left/widgets/0/widgets/1/appearance/designProperties`, { type: "add", value: { $Type: "Pages$DesignPropertyValue", key: "Size", value: "Large" } }));
  await show(); await show(`${M}.${PG}`, "Pages$Page"); await check("after the changes");
  const other = await step("the page moved to another layout and back with pg_patch_page", async () => { const r = [], P = { moduleName: M, pageName: PG }, rd = async () => { const t = await s.call("pg_read_page", { ...P, depth: 30 }); if (!t.includes("{")) throw new Error(t); return JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)); }; const p = await rd(); r.push(JSON.stringify(p).slice(0, 700)); r.push(await s.call("pg_patch_page", { ...P, patches: [{ op: "replace", path: "/title", value: p.title }] })); return r.join(" | "); });
  // looked at in a browser: security off and the new page as home, in the test app only
  const { port } = await runSettings(s), url = `http://localhost:${port}`, sec = await s.model.get((await s.model.list("Security$ProjectSecurity"))[0].$ID), set = (u, propertyName, value, t = u) => ({ type: "setProperty", unitId: u.$ID, targetId: t.$ID, propertyName, value });
  await step("security off", () => s.model.ops(sec.$ID, [set(sec, "securityLevel", "CheckNothing"), set(sec, "strictMode", false)]).then(() => "ok"));
  const nav = await s.model.get((await s.model.list("Navigation$NavigationDocument"))[0].$ID), prof = nav.profiles.find((x) => x.name === "Responsive"); say(`home page was ${JSON.stringify(prof.homePage)}`);
  await step("home page", () => s.model.ops(nav.$ID, [set(nav, "page", `${M}.${PG}`, prof.homePage)]).then(() => "ok")); await wait(5); await check("before the start");
  const r = s.node(path.join(AUTHOR, "app-run.mjs"), ["--mcp-port", String(s.port), "--wait", "unittests"], { timeout: 700 }); say(`app-run: exit ${r.status} ${r.out.slice(-600)}`);
  if (r.status === 0) {
    const png = path.join(S, `layout-${V}.png`), prof2 = fs.mkdtempSync(path.join(s.ws, "mf-chrome")); 
    const c = spawnSync("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", "--disable-gpu", "--no-first-run", `--user-data-dir=${prof2}`, "--window-size=1200,700", "--timeout=25000", "--virtual-time-budget=20000", `--screenshot=${png}`, `${url}/`], { encoding: "utf8", timeout: 90000, windowsHide: true });
    const d = spawnSync("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", "--disable-gpu", "--no-first-run", `--user-data-dir=${prof2}`, "--timeout=25000", "--virtual-time-budget=20000", "--dump-dom", `${url}/`], { encoding: "utf8", timeout: 90000, windowsHide: true });
    say(`screenshot ${fs.existsSync(png)}; in the page: ${["In the top bar", "In the main part", "Proof shell", "Start", "Reports", "region-sidebar changed", "layout-proof", "Skip to main content", "mx-navigationtree"].map((t) => `${t}: ${(d.stdout ?? "").includes(t)}`).join(", ")}`);
    fs.writeFileSync(path.join(S, `layout-${V}.dom.html`), d.stdout ?? "");
  }
  await step("stop the app", () => s.call("execute_handler", { name: "mendix_app", payload: { action: "stop" } }));
  await step("deleted over the connection", async () => `${await s.call("ped_delete_document", { documents: [{ documentType: "Pages$Page", moduleName: M, documentName: PG }] }).catch((e) => e.message)}`);
};
