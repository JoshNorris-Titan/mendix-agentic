// SPB-317 / SPB-318 live: the suite's own hooks run as Claude Code runs them, against Studio Pro on a test app, the review findings with the fixed hooks and put-back, and who-sees-what after a rebuild (11.15.0).
//   node live.mjs <version>...      (through the screen queue)
import crypto from "node:crypto"; import fs from "node:fs"; import path from "node:path"; import { spawnSync } from "node:child_process"; import { pathToFileURL } from "node:url";
const REPO = "C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic", TREE = `${REPO}/.claude/worktrees/agent-afababfa402efc4f1`, T = `${TREE}/planning/tools/prove-version/`, OUT = `${REPO}/planning/reviews/spb-317-evidence`, HERE = import.meta.dirname;
const imp = (f) => import(pathToFileURL(f)), { Session, wait } = await imp(T + "session.mjs"), { Writer } = await imp(T + "writer.mjs"), { takeTurn, baselineFile, putBackLeft } = await imp(T + "turn.mjs");
const NEW = `${TREE}/plugins/mendix-agentic`, OLD = `${REPO}/plugins/mendix-agentic`, PT = "Pages$Page", S = `${NEW}/skills/studio-pro-authoring/scripts`;
fs.mkdirSync(OUT, { recursive: true });
const again = (u) => { const m = new Map(); const walk = (o) => { if (Array.isArray(o)) return o.map(walk); if (o && typeof o === "object") return Object.fromEntries(Object.entries(o).filter(([k]) => !["$UnitID", "$BaseTypes", "$ModuleName", "$QualifiedName"].includes(k)).map(([k, v]) => [k, walk(v)])); if (typeof o === "string" && /^[0-9a-f]{8}-[0-9a-f-]{27}$/.test(o)) { if (!m.has(o)) m.set(o, crypto.randomUUID()); return m.get(o); } return o; }; return walk(u); };
const med = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const { runSettings } = await imp(T + "parts/screen.mjs");
let bad = 0;
for (const V of process.argv.slice(2)) {
  const s = new Session(V), w = new Writer(s), log = path.join(OUT, `live8-${V}.txt`); fs.writeFileSync(log, "");
  const say = (m) => { const l = `${new Date().toISOString().slice(11, 19)} ${m}`; console.log(l.slice(0, 400)); fs.appendFileSync(log, l + "\n"); };
  const step = async (n, f) => { try { const r = await f(); say(`-- ${n}: ok ${typeof r === "string" ? r : JSON.stringify(r) ?? ""}`); return r ?? true; } catch (e) { say(`-- ${n}: FAIL ${e.message}`); return null; } };
  // a workspace of this run's own, so nothing is left in prove-version's
  const ws = path.join(HERE, `ws-${V}`); fs.rmSync(ws, { recursive: true, force: true }); fs.mkdirSync(path.join(ws, ".claude"), { recursive: true });
  fs.copyFileSync(path.join(s.ws, ".claude", "mendix-project.json"), path.join(ws, ".claude", "mendix-project.json"));
  const env = { ...process.env, CLAUDE_PROJECT_DIR: ws, MENDIX_WORKSPACE: ws, CLAUDE_CODE_ENTRYPOINT: "cli", MENDIX_AUTONOMOUS_RUN: "" };
  let n = 0, last = "";
  const hook = (suite, file, tool, input, id, ev = "PreToolUse") => { const t0 = Date.now(); const r = spawnSync(process.execPath, [`${suite}/hooks/${file}`], { cwd: ws, env, encoding: "utf8", windowsHide: true, input: JSON.stringify({ hook_event_name: ev, session_id: "live", tool_use_id: id, cwd: ws, tool_name: `mcp__mendix__${tool}`, tool_input: input }) }); return { ms: Date.now() - t0, out: r.stdout ? JSON.parse(r.stdout).hookSpecificOutput : {}, err: r.stderr }; };
  const run = (...a) => { const r = spawnSync(process.execPath, a, { cwd: ws, env, encoding: "utf8", windowsHide: true }); return `exit ${r.status}\n${r.stdout}${r.stderr}`; };
  const upd = (documentName, ...operations) => ({ documentType: PT, documentName, operations }), set = (p, value) => ({ path: p, operation: { type: "set", value } });
  const records = (name) => { try { const d = path.join(ws, ".claude/state/pages", name); return fs.readdirSync(d).filter((f) => !f.endsWith(".after.json")).sort().map((f) => path.join(d, f)); } catch { return []; } };
  // one write as a session makes it: the hook before, the call unless refused, the hook after
  const write = async (what, input, tool = "ped_update_document") => { const id = `w${++n}`; const pre = hook(NEW, "pre-write.mjs", tool, input, id); say(`== ${what}: ${JSON.stringify(input).slice(0, 300)}`); say(`   before (${pre.ms} ms): ${pre.out.permissionDecision ?? "passes"} ${pre.out.permissionDecisionReason ?? pre.out.additionalContext ?? "(no word)"}${pre.err ? ` STDERR ${pre.err}` : ""}`); if (pre.out.permissionDecision === "deny") return "refused"; await step("sent", () => s.call(tool, input)); const post = hook(NEW, "after-page-write.mjs", tool, input, id, "PostToolUse"); last = post.out.additionalContext ?? ""; say(`   after (${post.ms} ms): ${post.out.additionalContext ?? "(no word)"}`); };
  const langs = async (name) => (await w.unit(PT, name)).title.translations.map((t) => `${t.languageCode}=${t.text}`).join(" | ");
  takeTurn(s, (m) => { throw new Error(m); });
  let base = null;
  try {
    await putBackLeft(s); base = s.baseline(); fs.writeFileSync(baselineFile(s), JSON.stringify(base));
    say(`Studio Pro ${V}: opened in ${await s.open()} s; tools: ${s.names.join(", ")}`);
    const src = await s.model.get((await s.model.list(PT)).find((u) => u.$QualifiedName === "Administration.Account_Overview").$ID), M = "MyFirstModule", ped = s.names.includes("ped_update_document"), bare = V === "11.12.6" || V === "11.15.0";
    const make = async (name, texts = [["en_US", "Accounts"], ["nl_NL", "Gebruikers"]]) => { const p = again(src), t = p.title.translations[0]; p.title.translations = texts.map(([languageCode, text]) => ({ ...t, $ID: crypto.randomUUID(), languageCode, text })); await s.model.create({ ...p, name, url: name.toLowerCase(), documentation: "kept?", allowedRoles: [`${M}.User`], appearance: { ...p.appearance, class: "app-kept" } }, M); await wait(4); };
    const pg = (n, ...patches) => ({ moduleName: M, pageName: n, patches }), readPg = async (n) => JSON.parse(await s.call("pg_read_page", { moduleName: M, pageName: n, depth: 200 }));
    const lines = (t) => t.split("\n").filter((x) => x.startsWith("{")).map((x) => JSON.parse(x));
    const send = async (c) => { const tool = c.patches ? "pg_patch_page" : c.script ? "lisp_run_script" : "ped_update_document"; const pre = hook(NEW, "pre-write.mjs", tool, c, `s${++n}`); say(`   sending ${JSON.stringify(c).slice(0, 220)} -> hook ${pre.out.permissionDecision ?? "passes"} ${pre.out.permissionDecisionReason ?? ""}`); if (pre.out.permissionDecision !== "deny") await step("sent", () => s.call(tool, c)); };
    const back = async (name, rec, ...flags) => { for (let i = 0; i < 4; i++) { const out = run(`${S}/page-guard.mjs`, "revert", rec, ...(i ? ["--over-later-changes"] : flags)); say(`revert, round ${i + 1}: ${out.replace(/("widgets":).{400,}/g, "$1...")}`); const c = lines(out); if (!c.length) break; for (const x of c) await send(x); await wait(1.5); } if (!bare || ped) say(`check: ${run(`${S}/page-guard.mjs`, "check", name, rec)}`); say(`title: ${await langs(name)}`); };
    const A = `${M}.ZZ_A`, cls = async (name) => { const p = await readPg(name); return p.layoutCall ? "/layoutCall/arguments/0/widgets/0/appearance/class" : "/widgets/0/widgets/0/appearance/class"; };
    if (V === "11.15.0") await step("who sees what, after a rebuild", async () => {
      // Administration is an imported module: its pages can't be changed. So a page of the app's own, with a button that calls a flow only Administrators may run
      let from = null; for (const x of (await s.model.list("Microflows$Microflow")).sort((a, b) => (b.$ModuleName === M) - (a.$ModuleName === M))) { const u = await s.model.get(x.$ID); if (!JSON.stringify(u).includes("MicroflowParameter")) { from = u; say(`   flow copied: ${x.$QualifiedName}`); break; } }
      const roles = (await w.unit("Security$ModuleSecurity", "Administration")).moduleRoles.map((r) => `Administration.${r.name}`); for (const [n, r] of [["ZZ_M1", ["Administration.Administrator"]], ["ZZ_M2", roles]]) await s.model.create({ ...again(from), name: n, allowedModuleRoles: r }, "Administration");
      const own = await w.unit(PT, `${M}.Order_Page`), donor = await w.unit(PT, "Administration.Account_New"); let btn = null; const find = (o) => { if (btn || !o || typeof o !== "object") return; if (o.$Type === "Pages$ActionButton" && o.action?.microflowSettings?.microflow) { btn = o; return; } Object.values(o).forEach(find); }; find(donor);
      const b = again(btn), p = again(own); b.name = "zzGo"; b.action.microflowSettings.microflow = "Administration.ZZ_M1"; b.action.microflowSettings.parameterMappings = []; p.layoutCall.arguments[0].widgets.push(b); const at = `/layoutCall/arguments/0/widgets/${p.layoutCall.arguments[0].widgets.length - 1}/action/microflowSettings/microflow`;
      await s.model.create({ ...p, name: "ZZ_P", url: "" }, M); say(`   roles of the page ${JSON.stringify(own.allowedRoles)}`); const { port } = await runSettings(s); await wait(5);
      const app = (...a) => { const r = s.node(path.join(S, "app-run.mjs"), ["--mcp-port", String(s.port), "--wait", "unittests", ...a], { timeout: 700 }); say(`   app run on ${port}: exit ${r.status} ${r.out.slice(-900)}`); return r.status; };
      try {
        if (app() !== 0) throw new Error("the app didn't start");
        const t0 = Date.now(); await write("the button calls a flow every role may run", upd(`${M}.ZZ_P`, set(at, "Administration.ZZ_M2"))); say(`   who could see it, kept in the record: ${JSON.stringify(JSON.parse(fs.readFileSync(records(`${M}.ZZ_P`)[0], "utf8")).build)}`); await s.toDisk(t0);
        say(`   check before the rebuild: ${run(`${S}/role-visibility.mjs`, "check")}`); app("--restart"); say(`   check after it: ${run(`${S}/role-visibility.mjs`, "check")}`);
      } finally { const r = await s.raw("execute_handler", { name: "mendix_app", payload: { action: "stop" } }); say(`   app stopped: ${r.text.slice(0, 200)}`); }
    });
  } catch (e) { bad = 1; say(`STOPPED: ${e.stack}`); }
  try { if (base) { say(`closed: ${s.close()}`); say(await s.restore(base)); s.portBack(); fs.rmSync(baselineFile(s), { force: true }); } } catch (e) { bad = 1; say(`NOT PUT BACK: ${e.message}`); }
}
process.exit(bad);
