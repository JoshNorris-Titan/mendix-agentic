// SPB-317 / SPB-318 live: the suite's own hooks run as Claude Code runs them, against Studio Pro on a test app, for ped_update_document on a page.
//   node live.mjs <version>...      (through the screen queue)
import crypto from "node:crypto"; import fs from "node:fs"; import path from "node:path"; import { spawnSync } from "node:child_process"; import { pathToFileURL } from "node:url";
const REPO = "C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic", TREE = `${REPO}/.claude/worktrees/agent-afababfa402efc4f1`, T = `${TREE}/planning/tools/prove-version/`, OUT = `${REPO}/planning/reviews/spb-317-evidence`, HERE = import.meta.dirname;
const imp = (f) => import(pathToFileURL(f)), { Session, wait } = await imp(T + "session.mjs"), { Writer } = await imp(T + "writer.mjs"), { takeTurn, baselineFile, putBackLeft } = await imp(T + "turn.mjs");
const NEW = `${TREE}/plugins/mendix-agentic`, OLD = `${REPO}/plugins/mendix-agentic`, PT = "Pages$Page", S = `${NEW}/skills/studio-pro-authoring/scripts`;
fs.mkdirSync(OUT, { recursive: true });
const again = (u) => { const m = new Map(); const walk = (o) => { if (Array.isArray(o)) return o.map(walk); if (o && typeof o === "object") return Object.fromEntries(Object.entries(o).filter(([k]) => !["$UnitID", "$BaseTypes", "$ModuleName", "$QualifiedName"].includes(k)).map(([k, v]) => [k, walk(v)])); if (typeof o === "string" && /^[0-9a-f]{8}-[0-9a-f-]{27}$/.test(o)) { if (!m.has(o)) m.set(o, crypto.randomUUID()); return m.get(o); } return o; }; return walk(u); };
const med = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
let bad = 0;
for (const V of process.argv.slice(2)) {
  const s = new Session(V), w = new Writer(s), log = path.join(OUT, `live-${V}.txt`); fs.writeFileSync(log, "");
  const say = (m) => { const l = `${new Date().toISOString().slice(11, 19)} ${m}`; console.log(l.slice(0, 400)); fs.appendFileSync(log, l + "\n"); };
  const step = async (n, f) => { try { const r = await f(); say(`-- ${n}: ok ${typeof r === "string" ? r : JSON.stringify(r) ?? ""}`); return r ?? true; } catch (e) { say(`-- ${n}: FAIL ${e.message}`); return null; } };
  // a workspace of this run's own, so nothing is left in prove-version's
  const ws = path.join(HERE, `ws-${V}`); fs.rmSync(ws, { recursive: true, force: true }); fs.mkdirSync(path.join(ws, ".claude"), { recursive: true });
  fs.copyFileSync(path.join(s.ws, ".claude", "mendix-project.json"), path.join(ws, ".claude", "mendix-project.json"));
  const env = { ...process.env, CLAUDE_PROJECT_DIR: ws, MENDIX_WORKSPACE: ws, CLAUDE_CODE_ENTRYPOINT: "cli", MENDIX_AUTONOMOUS_RUN: "" };
  let n = 0;
  const hook = (suite, file, tool, input, id, ev = "PreToolUse") => { const t0 = Date.now(); const r = spawnSync(process.execPath, [`${suite}/hooks/${file}`], { cwd: ws, env, encoding: "utf8", windowsHide: true, input: JSON.stringify({ hook_event_name: ev, session_id: "live", tool_use_id: id, cwd: ws, tool_name: `mcp__mendix__${tool}`, tool_input: input }) }); return { ms: Date.now() - t0, out: r.stdout ? JSON.parse(r.stdout).hookSpecificOutput : {}, err: r.stderr }; };
  const run = (...a) => { const r = spawnSync(process.execPath, a, { cwd: ws, env, encoding: "utf8", windowsHide: true }); return `exit ${r.status}\n${r.stdout}${r.stderr}`; };
  const upd = (documentName, ...operations) => ({ documentType: PT, documentName, operations }), set = (p, value) => ({ path: p, operation: { type: "set", value } });
  const records = (name) => { try { const d = path.join(ws, ".claude/state/pages", name); return fs.readdirSync(d).filter((f) => !f.endsWith(".after.json")).sort().map((f) => path.join(d, f)); } catch { return []; } };
  // one write as a session makes it: the hook before, the call unless refused, the hook after
  const write = async (what, input, tool = "ped_update_document") => { const id = `w${++n}`; const pre = hook(NEW, "pre-write.mjs", tool, input, id); say(`== ${what}: ${JSON.stringify(input).slice(0, 300)}`); say(`   before (${pre.ms} ms): ${pre.out.permissionDecision ?? "passes"} ${pre.out.permissionDecisionReason ?? pre.out.additionalContext ?? "(no word)"}${pre.err ? ` STDERR ${pre.err}` : ""}`); if (pre.out.permissionDecision === "deny") return "refused"; await step("sent", () => s.call(tool, input)); const post = hook(NEW, "after-page-write.mjs", tool, input, id, "PostToolUse"); say(`   after (${post.ms} ms): ${post.out.additionalContext ?? "(no word)"}`); };
  const langs = async (name) => (await w.unit(PT, name)).title.translations.map((t) => `${t.languageCode}=${t.text}`).join(" | ");
  takeTurn(s, (m) => { throw new Error(m); });
  let base = null;
  try {
    await putBackLeft(s); base = s.baseline(); fs.writeFileSync(baselineFile(s), JSON.stringify(base));
    say(`Studio Pro ${V}: opened in ${await s.open()} s; tools: ${s.names.join(", ")}`);
    const src = (await s.model.list(PT)).find((u) => u.$QualifiedName === "Administration.Account_Overview"), copy = async (name) => { await s.model.create({ ...again(await s.model.get(src.$ID)), name, url: "", allowedRoles: ["MyFirstModule.User"] }, "MyFirstModule"); await wait(4); };
    const G = "MyFirstModule.ZZ_Grid", O = "MyFirstModule.Order_Page"; await step("copy ZZ_Grid", () => copy("ZZ_Grid")); await step("copy ZZ_T", () => copy("ZZ_T"));
    // what each read gives
    const pg = await step("pg_read_page", async () => { const t = await s.call("pg_read_page", { moduleName: "MyFirstModule", pageName: "ZZ_Grid", depth: 200 }), p = JSON.parse(t); say(`   ${t.length} characters; keys ${Object.keys(p).join(", ")}; title ${JSON.stringify(p.title)}; appearance ${JSON.stringify(p.appearance)}; roles ${JSON.stringify(p.allowedRoles)}`); return "read"; });
    for (const a of [{ paths: ["/title"] }, { paths: ["/title"], depth: 3 }, { paths: ["/title/translations/0", "/title/translations/1"] }]) await step(`ped_read_document ${JSON.stringify(a)}`, () => s.call("ped_read_document", { documentType: PT, documentName: G, ...a }));
    await step("ped_read_document, its own settings by path", () => s.call("ped_read_document", { documentType: PT, documentName: G, paths: ["documentation", "excluded", "canvasWidth", "canvasHeight", "popupCloseAction", "popupWidth", "popupHeight", "popupResizable", "markAsUsed", "url", "autofocus", "allowedRoles", "appearance/class", "appearance/style", "appearance/dynamicClasses"].map((x) => `/${x}`) }));
    // SPB-317: kept, compared, put back
    await write("address", upd(G, set("/url", "zz-grid"))); await write("pop-up width and class", upd(G, set("/popupWidth", 640), set("/appearance/class", "zz")));
    await write("a role added", upd(G, { path: "/allowedRoles", operation: { type: "add", value: "MyFirstModule.Manager" } })); await write("a role taken away", upd(G, { path: "/allowedRoles", operation: { type: "remove", index: 0 } }));
    await write("a widget removed", upd(G, { path: "/layoutCall/arguments/0/widgets", operation: { type: "remove", index: 0 } }));
    const first = records(G)[0], last = records(G).at(-1); say(`records of ${G}: ${records(G).length}`);
    say(`page-guard check, against the first record: ${run(`${S}/page-guard.mjs`, "check", G, first)}`);
    const back = run(`${S}/page-guard.mjs`, "revert", first, "--over-later-changes"); say(`page-guard revert: ${back}`);
    for (const l of back.split("\n").filter((x) => x.startsWith("{"))) { const c = JSON.parse(l); await step(`put back ${l.slice(0, 200)}`, () => s.call(c.patches ? "pg_patch_page" : "ped_update_document", c)); }
    say(`page-guard check after the put-back: ${run(`${S}/page-guard.mjs`, "check", G, first)}`);
    say(`page-guard revert, the last write alone: ${run(`${S}/page-guard.mjs`, "revert", last).slice(0, 1500)}`);
    await write("a page of the app's own", upd(O, set("/documentation", "zz"))); say(`role-visibility check: ${run(`${S}/role-visibility.mjs`, "check", "--since", "2000-01-01", "--allow-stale")}`);
    // SPB-318
    const TT = "MyFirstModule.ZZ_T"; say(`title of ZZ_T: ${await langs(TT)}`);
    await write("the title whole", upd(TT, set("/title", { $Type: "Texts$Text", text: "People" }))); say(`title now: ${await langs(TT)}`);
    await write("one language's text", upd(TT, set("/title/translations/1/text", "Mensen"))); say(`title now: ${await langs(TT)}`); await write("the other's", upd(TT, set("/title/translations/0/text", "People"))); say(`title now: ${await langs(TT)}`);
    await write("a language taken out by its number", upd(TT, { path: "/title/translations", operation: { type: "remove", index: 1 } })); await wait(2); say(`title now: ${await langs(TT)}`);
    await step("copy ZZ_U", () => copy("ZZ_U")); await step("the refused write, sent past the hook on another copy", () => s.call("ped_update_document", upd("MyFirstModule.ZZ_U", set("/title", { $Type: "Texts$Text", text: "People" })))); await wait(2); say(`title of ZZ_U: ${await langs("MyFirstModule.ZZ_U")}`);
    await step("copy ZZ_V", () => copy("ZZ_V")); await step("pg_patch_page on /title of another copy", () => s.call("pg_patch_page", { moduleName: "MyFirstModule", pageName: "ZZ_V", patches: [{ op: "replace", path: "/title", value: "People" }] })); await wait(2); say(`title of ZZ_V: ${await langs("MyFirstModule.ZZ_V")}`);
    await step("renamed by /name", () => s.call("ped_update_document", upd("MyFirstModule.ZZ_V", set("/name", "ZZ_W")))); say(`pages: ${(await s.model.list(PT)).map((x) => x.$QualifiedName).filter((x) => /ZZ_/.test(x)).join(", ")}`);
    // the time per write: the suite before this change and with it, in turn
    for (const [what, tool, input] of [["a page with a data grid (ZZ_Grid)", "ped_update_document", upd(G, set("/documentation", "t"))], ["a plain page (Order_Page)", "ped_update_document", upd(O, set("/documentation", "t"))], ["a microflow", "ped_update_document", { documentType: "Microflows$Microflow", documentName: "MyFirstModule.SUB_Order_Target", operations: [set("/documentation", "t")] }]]) {
      const t = { old: [], now: [], after: [] };
      for (let i = 0; i < 9; i++) { t.old.push(hook(OLD, "pre-write.mjs", tool, input, `t${++n}`).ms); const id = `t${++n}`; t.now.push(hook(NEW, "pre-write.mjs", tool, input, id).ms); t.after.push(hook(NEW, "after-page-write.mjs", tool, input, id, "PostToolUse").ms); }
      say(`TIME ${what}: before the write, median of 9: ${med(t.old)} ms without, ${med(t.now)} ms with (+${med(t.now) - med(t.old)}); after it: ${med(t.after)} ms (was none). All: ${JSON.stringify(t)}`);
    }
  } catch (e) { bad = 1; say(`STOPPED: ${e.stack}`); }
  try { if (base) { say(`closed: ${s.close()}`); say(await s.restore(base)); s.portBack(); fs.rmSync(baselineFile(s), { force: true }); } } catch (e) { bad = 1; say(`NOT PUT BACK: ${e.message}`); }
}
process.exit(bad);
