// Does ped_update_document change a page? Its title, its own settings, a class and a widget inside; each read back through the model
// service, the rest of the page compared, then the checks. Also what a change does to the bold text inside a data grid.
import crypto from "node:crypto"; import { wait } from "file:///C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/spb-308-version-questions/planning/tools/prove-version/session.mjs";
const PT = "Pages$Page";
const again = (u) => { const m = new Map(); const walk = (o) => { if (Array.isArray(o)) return o.map(walk); if (o && typeof o === "object") return Object.fromEntries(Object.entries(o).filter(([k]) => !["$UnitID", "$BaseTypes", "$ModuleName", "$QualifiedName"].includes(k)).map(([k, v]) => [k, walk(v)])); if (typeof o === "string" && /^[0-9a-f]{8}-[0-9a-f-]{27}$/.test(o)) { if (!m.has(o)) m.set(o, crypto.randomUUID()); return m.get(o); } return o; }; return walk(u); };
// every leaf by its path, ids left out
const flat = (o, p = "", out = {}) => { if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) { if (!/^\$(ID|UnitID|BaseTypes)$/.test(k)) flat(v, `${p}/${k}`, out); } else out[p] = o; return out; };
const diff = (a, b) => { const x = flat(a), y = flat(b); return [...new Set([...Object.keys(x), ...Object.keys(y)])].filter((k) => x[k] !== y[k]).map((k) => `${k}: ${JSON.stringify(x[k])} -> ${JSON.stringify(y[k])}`); };
export default async ({ s, w, say, step }) => {
  const N = "MyFirstModule.Order_Page", get = (n = N) => w.unit(PT, n), P = { documentType: PT, documentName: N };
  await step("schema of a page and its texts", () => s.call("ped_get_schema", { elementTypes: ["Pages$Page", "Texts$Text", "Pages$ClientTemplate", "Pages$DynamicText"] }));
  const deep = s.tools.find((t) => t.name === "ped_read_document").inputSchema.properties.depth ? { depth: 8 } : {};   // 11.12's read takes no depth
  await step("read", () => s.call("ped_read_document", { ...P, paths: ["/"], ...deep }).then((t) => t.slice(0, 2500))); await step("read a widget", () => s.call("ped_read_document", { ...P, paths: ["/layoutCall/arguments/0/widgets/0"], ...deep }).then((t) => t.slice(0, 1200)));
  const doc = await get(), found = [];
  const walk = (o, p) => { if (Array.isArray(o)) return o.forEach((x, i) => walk(x, `${p}/${i}`)); if (o && typeof o === "object") { if (o.$Type) found.push([o.$Type, o.name ?? "", p]); for (const [k, v] of Object.entries(o)) if (!k.startsWith("$")) walk(v, `${p}/${k}`); } }; walk(doc, ""); say(`WIDGETS ${found.filter((f) => f[1]).map((f) => f.join(" ")).join(" ; ")}`);
  const change = async (what, operations, name = N) => { const before = await get(name), t0 = Date.now(); const said = await step(what, () => s.call("ped_update_document", { documentType: PT, documentName: name, operations })); await wait(2); const d = diff(before, await get(name)); say(`   ${d.length} value(s) differ: ${d.slice(0, 14).join(" ; ").slice(0, 1800)}`); return { said, d, t0 }; };
  const set = (path, value) => [{ path, operation: { type: "set", value } }], add = (path, value, index) => [{ path, operation: { type: "add", value, ...(index === undefined ? {} : { index }) } }];
  const forms = { "a text": (t) => t, "with text": (t) => ({ $Type: "Texts$Text", text: t }), "with translations": (t) => ({ $Type: "Texts$Text", translations: [{ $Type: "Texts$Translation", languageCode: "en_US", text: t }] }) }; let T = null;
  for (const [n, f] of Object.entries(forms)) if ((await change(`title, ${n}`, set("/title", f("Changed by ped_update")))).said) { T = f; say(`the title form this version takes: ${n}`); break; }
  T ??= forms["with text"]; const CT = (t) => (T === forms["with translations"] ? { $Type: "Pages$ClientTemplate", template: T(t) } : { $Type: "Pages$ClientTemplate", text: t });
  for (const [k, v] of [["popupWidth", 640], ["popupResizable", false], ["documentation", "proof"], ["url", "proof-order"]]) await change(k, set(`/${k}`, v));
  await change("a role added", add("/allowedRoles", "MyFirstModule.User"));
  await change("the page's class", set("/appearance/class", "proof-page"));
  const wd = found.find(([t, n, p]) => n && /\/widgets\/\d+$/.test(p) && !/Layout(Call)?$/.test(t)); say(`widget used: ${wd}`);
  if (wd) {
    const list = wd[2].replace(/\/\d+$/, "");
    await change(`a class on ${wd[1]}`, set(`${wd[2]}/appearance/class`, "proof-widget"));
    const a = await change("a text added beside it", add(list, { $Type: "Pages$DynamicText", name: "txtProof", renderMode: "H2", content: CT("Proof text") }, 0));
    if (a.said) { await change("its text changed", set(`${list}/0/content`, CT("Proof text two"))); await change("two in one call, the second one wrong", [...set(`${list}/0/appearance/class`, "half"), ...set("/noSuchThing", 1)]); await change("the text removed", [{ path: list, operation: { type: "remove", index: 0 } }]); }
  }
  await step("pg_read_page afterwards", () => s.call("pg_read_page", { moduleName: "MyFirstModule", pageName: "Order_Page", depth: 200 }).then((t) => t.slice(0, 1500)));
  // a data grid's own text, bold, and an unrelated change by each tool
  let g = null; for (const u of await s.model.list(PT)) { const x = await s.model.get(u.$ID); if (/datagrid\.Datagrid"/i.test(JSON.stringify(x))) { g = [u.$QualifiedName, x]; break; } }
  say(`page with a data grid: ${g?.[0] ?? "none"}`);
  if (g) {
    const G = "MyFirstModule.ZZ_Grid"; await step("a copy of it in our own module", () => s.model.create({ ...again(g[1]), name: "ZZ_Grid", url: "", allowedRoles: ["MyFirstModule.User"] }, "MyFirstModule").then(() => "made")); await wait(4);
    const inGrid = (u) => { const out = []; const go = (o, inside) => { if (Array.isArray(o)) return o.forEach((x) => go(x, inside)); if (o && typeof o === "object") { const now = inside || o.$Type === "CustomWidgets$CustomWidget" || o.$Type === "Widgets$CustomWidget"; if (inside && o.appearance?.designProperties && o.name) out.push(o); for (const [k, v] of Object.entries(o)) if (!k.startsWith("$")) go(v, now); } }; go(u, false); return out; };
    const props = async () => inGrid(await get(G)).filter((x) => x.appearance.designProperties.length).map((x) => `${x.name}: ${x.appearance.designProperties.map((p) => `${p.key}=${p.value?.option ?? p.value?.$Type}`).join(",")}`);
    const u = await get(G), t = inGrid(u); say(`widgets inside the grid: ${t.map((x) => `${x.$Type} ${x.name}`).join(", ")}; styled: ${(await props()).join(" ; ") || "none"}`);
    if (t.length) {
      const bold = async () => { const now = await get(G), x = inGrid(now)[0], v = { $ID: crypto.randomUUID(), $Type: "Pages$OptionDesignPropertyValue", option: "Bold" }, p = { $ID: crypto.randomUUID(), $Type: "Pages$DesignPropertyValue", key: "Weight", value: v }; await s.model.ops(now.$ID, [{ type: "createElement", element: p }, { type: "insertElement", unitId: now.$ID, targetId: x.appearance.$ID, propertyName: "designProperties", index: 0, elementId: p.$ID }]); return x.name; };
      if (!(await props()).length) await step("made one bold through the model service", bold); await wait(3); say(`styled before: ${(await props()).join(" ; ") || "none"}`);
      await change("the grid page's documentation", set("/documentation", "x"), G); say(`styled after ped_update_document on the page's own settings: ${(await props()).join(" ; ") || "NONE"}`);
      await change("the grid page's class", set("/appearance/class", "x"), G); say(`styled after ped_update_document on its class: ${(await props()).join(" ; ") || "NONE"}`);
      const list = "/layoutCall/arguments/0/widgets"; await change("a text added to the grid page, outside the grid", add(list, { $Type: "Pages$DynamicText", name: "txtProof", content: CT("Proof") }, 0), G); say(`styled after ped_update_document added a widget: ${(await props()).join(" ; ") || "NONE"}`);
      await change("and removed", [{ path: list, operation: { type: "remove", index: 0 } }], G); say(`styled after it removed one: ${(await props()).join(" ; ") || "NONE"}`);
      // a design property written inside the grid, which pg_patch_page drops
      const at = (u) => { let hit = null; const go = (o, p) => { if (Array.isArray(o)) return o.forEach((x, i) => go(x, `${p}/${i}`)); if (o && typeof o === "object") { if (o.name === "text2" && o.appearance) hit ??= p; for (const [k, v] of Object.entries(o)) if (!k.startsWith("$")) go(v, `${p}/${k}`); } }; go(u, ""); return hit; }, path = at(await get(G)); say(`text2, in a column: ${path}`);
      if (path) { for (const v of ["Bold", { $Type: "Pages$OptionDesignPropertyValue", option: "Bold" }]) { const r = await change(`Weight ${JSON.stringify(v)} on text2`, add(`${path}/appearance/designProperties`, { $Type: "Pages$DesignPropertyValue", key: "Weight", value: v }), G); if (r.said) break; } await change("text2's class", set(`${path}/appearance/class`, "in-grid"), G); say(`styled now: ${(await props()).join(" ; ") || "NONE"}`); }
      await change("the grid page's title", set("/title", T("Grid proof")), G); say(`styled after ped_update_document on its title: ${(await props()).join(" ; ") || "NONE"}`);
      await step("the same title by pg_patch_page", async () => { const r = await s.call("pg_read_page", { moduleName: "MyFirstModule", pageName: "ZZ_Grid", depth: 30 }), j = JSON.parse(r.slice(r.indexOf("{"), r.lastIndexOf("}") + 1)); return s.call("pg_patch_page", { moduleName: "MyFirstModule", pageName: "ZZ_Grid", patches: [{ op: "replace", path: "/title", value: j.title }] }); }); await wait(2); say(`styled after pg_patch_page: ${(await props()).join(" ; ") || "NONE"}`);
    }
  }
  await s.settle(w); await step("checks", async () => { const r = w.check(["MyFirstModule", `Page:${N}`]), x = s.mxCheck(); return `suite's check: ${r.out.slice(-300)} | ${x.summary} ${x.errors.join("; ")}`; });
  await step("on disk", async () => s.git("status", "--porcelain").split("\n").slice(0, 6).join(" ; "));
};
