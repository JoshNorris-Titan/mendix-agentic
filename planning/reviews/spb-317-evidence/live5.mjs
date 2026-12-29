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
  const s = new Session(V), w = new Writer(s), log = path.join(OUT, `live5-${V}.txt`); fs.writeFileSync(log, "");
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
    await make("ZZ_A"); say(`title: ${await langs(A)}`);
    await write("a widget's class, with pg_patch_page", pg("ZZ_A", { op: "replace", path: await cls("ZZ_A"), value: "zz-new" }), "pg_patch_page"); say(`title now: ${await langs(A)}`);
    for (const c of lines(last)) await send(c); say(`title after what the check printed: ${await langs(A)}`);
    say(`own title kept in the record: ${JSON.stringify(JSON.parse(fs.readFileSync(records(A)[0], "utf8")).own?.title)}`);
    await back(A, records(A)[0], "--over-later-changes");
    await write("the whole page, in en_US only", pg("ZZ_A", { op: "replace", path: "", value: { ...(await readPg("ZZ_A")), title: bare ? "Accounts" : { $Type: "Texts$Text", translations: V === "11.18.0" ? [["en_US", "People"]] : [{ $Type: "Texts$Translation", languageCode: "en_US", text: "People" }] } } }), "pg_patch_page"); say(`title now: ${await langs(A)}`);
    for (const c of lines(last)) await send(c); say(`title after what the check printed: ${await langs(A)}`);
    await write("the whole page as read", pg("ZZ_A", { op: "replace", path: "", value: await readPg("ZZ_A") }), "pg_patch_page"); for (const c of lines(last)) await send(c); say(`title now: ${await langs(A)}`);
    if (ped) {
      await make("ZZ_N", [["nl_NL", "Gebruikers"]]); await write("a widget's class, on a page in nl_NL only", pg("ZZ_N", { op: "replace", path: await cls("ZZ_N"), value: "zz-new" }), "pg_patch_page"); say(`title now: ${await langs(`${M}.ZZ_N`)}`); for (const c of lines(last)) await send(c); say(`title after what the check printed: ${await langs(`${M}.ZZ_N`)}`);
      await write("a language added", upd(A, { path: "/title/translations", operation: { type: "add", value: { $Type: "Texts$Translation", languageCode: "de_DE", text: "Konten" } } })); say(`title now: ${await langs(A)}`); await back(A, records(A).at(-1));
      // the page gone (its name given away), so the put-back is a whole-page one that makes it again
      await write("documentation", upd(A, set("/documentation", "changed"))); const rec = records(A).at(-1); await s.call("ped_update_document", upd(A, set("/name", "ZZ_Gone"), set("/url", "zz-gone"))); await wait(2); await back(A, rec);
    } else {
      const own = await w.root(PT, A), t = await s.call("lisp_run_script", { script: `(read (Pages$Page ${A} :depth 5))` }), tid = t.match(/Translation \(id \\?"(\w+)\\?"\) \\?"en_US/)?.[1];
      await write("the title whole, by a script", { script: `(update Pages$Page ${A} (set (id "${own}") :title (Texts$Text "People")))` }, "lisp_run_script"); say(`title now: ${await langs(A)}`);
      await write("one language's text, by a script", { script: `(update Pages$Page ${A} (set (id "${tid}") :text "People"))` }, "lisp_run_script"); say(`title now: ${await langs(A)}`); await back(A, records(A).at(-1));
      const add = V === "11.18.0" ? ["de_DE", "Konten"] : { $Type: "Texts$Translation", languageCode: "de_DE", text: "Konten" }, fr = V === "11.18.0" ? ["fr_FR", "Comptes"] : { $Type: "Texts$Translation", languageCode: "fr_FR", text: "Comptes" };
      const rec = async () => records(A).at(-1); await write("a language added", pg("ZZ_A", { op: "add", path: "/title/translations/-", value: add }), "pg_patch_page"); const first = await rec(); await write("another", pg("ZZ_A", { op: "add", path: "/title/translations/-", value: fr }), "pg_patch_page"); say(`title now: ${await langs(A)}`); await back(A, first, "--over-later-changes");
    }
    if (V === "11.15.0") await step("who sees what, after a rebuild", async () => {
      const page = "Administration.ActiveSessions", u = await w.unit(PT, page); let at = null;
      const find = (o, p) => { if (at || !o || typeof o !== "object") return; if (o.microflowSettings?.microflow && /Action$/.test(o.$Type ?? "")) { at = { p: `${p}/microflowSettings/microflow`, mf: o.microflowSettings.microflow }; return; } for (const [k, v] of Object.entries(o)) if (v && typeof v === "object") find(v, `${p}/${k}`); }; find(u.layoutCall, "/layoutCall");
      if (!at) throw new Error("no button that calls a microflow"); say(`   ${page}: ${at.p} = ${at.mf}`);
      const mf = await w.unit("Microflows$Microflow", at.mf), mod = at.mf.split(".")[0], roles = (await w.unit("Security$ModuleSecurity", mod)).moduleRoles.map((r) => `${mod}.${r.name}`); say(`   its roles ${JSON.stringify(mf.allowedModuleRoles)}, of ${roles.join(", ")}`);
      await s.model.create({ ...again(mf), name: "ZZ_MF", allowedModuleRoles: roles }, mod); const { port } = await runSettings(s); await wait(4);
      const t0 = Date.now(); await write("the button's microflow, now one every role may run", upd(page, set(at.p, `${mod}.ZZ_MF`))); await s.toDisk(t0);
      say(`   check before the rebuild: ${run(`${S}/role-visibility.mjs`, "check")}`);
      try { const r = s.node(path.join(S, "app-run.mjs"), ["--mcp-port", String(s.port), "--wait", "unittests"], { timeout: 700 }); say(`   app run on ${port}: exit ${r.status} ${r.out.slice(-600)}`); say(`   check after it: ${run(`${S}/role-visibility.mjs`, "check")}`); }
      finally { const r = await s.raw("execute_handler", { name: "mendix_app", payload: { action: "stop" } }); say(`   app stopped: ${r.text.slice(0, 200)}`); }
    });
  } catch (e) { bad = 1; say(`STOPPED: ${e.stack}`); }
  try { if (base) { say(`closed: ${s.close()}`); say(await s.restore(base)); s.portBack(); fs.rmSync(baselineFile(s), { force: true }); } } catch (e) { bad = 1; say(`NOT PUT BACK: ${e.message}`); }
}
process.exit(bad);
