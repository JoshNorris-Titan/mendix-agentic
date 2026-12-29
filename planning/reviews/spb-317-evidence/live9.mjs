// SPB-317 / SPB-318 live: the suite's own hooks run as Claude Code runs them, against Studio Pro on a test app, the second review's findings with the fixed hooks: put-back chains and ids (11.18.0), a title as read (11.16.1), new words on a one-language page (11.15.0), and the time a pg_patch_page's hooks take, before and after.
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
  const s = new Session(V), w = new Writer(s), log = path.join(OUT, `live9-${V}.txt`); fs.writeFileSync(log, "");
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
    const send = async (c) => { const tool = c.patches ? "pg_patch_page" : c.script ? "lisp_run_script" : "ped_update_document"; const pre = hook(NEW, "pre-write.mjs", tool, c, `s${++n}`); say(`   sending ${JSON.stringify(c).slice(0, 220)} -> hook ${pre.out.permissionDecision ?? "passes"} ${pre.out.permissionDecisionReason ?? pre.out.additionalContext ?? ""}`); if (pre.out.permissionDecision !== "deny") await step("sent", () => s.call(tool, c)); };
    const back = async (name, rec, ...flags) => { for (let i = 0; i < 4; i++) { const out = run(`${S}/page-guard.mjs`, "revert", rec, ...(i ? ["--over-later-changes"] : flags)); say(`revert, round ${i + 1}: ${out.replace(/("widgets":).{400,}/g, "$1...")}`); const c = lines(out); if (!c.length) break; for (const x of c) await send(x); await wait(1.5); } if (!bare || ped) say(`check: ${run(`${S}/page-guard.mjs`, "check", name, rec)}`); say(`title: ${await langs(name)}`); };
    const A = `${M}.ZZ_A`, cls = async (name) => { const p = await readPg(name); return p.layoutCall ? "/layoutCall/arguments/0/widgets/0/appearance/class" : "/widgets/0/widgets/0/appearance/class"; };
    const time = async () => { const c = pg("ZZ_A", { op: "replace", path: await cls("ZZ_A"), value: "zz-t" }), got = {}; for (let i = 0; i < 7; i++) for (const [k, suite] of [["without", OLD], ["with", NEW]]) for (const [f, ev] of [["pre-write.mjs", "PreToolUse"], ["after-page-write.mjs", "PostToolUse"]]) { const r = hook(suite, f, "pg_patch_page", c, `t${i}${k}`, ev); if (i) (got[`${f} ${k}`] ??= []).push(r.ms); } for (const [k, a] of Object.entries(got)) say(`   TIME ${k}: median ${med(a)} ms (${a.join(", ")})`); };
    const tr = (code, text) => (V === "11.18.0" ? [code, text] : { $Type: "Texts$Translation", languageCode: code, text });
    await step("page made", () => make("ZZ_A")); say(`title: ${await langs(A)}`);
    if (V === "11.18.0") {
      await step("2b: one language for another, then put back", async () => { await write("nl_NL out, de_DE in", pg("ZZ_A", { op: "remove", path: "/title/translations/1" }, { op: "add", path: "/title/translations/-", value: tr("de_DE", "Konten") }), "pg_patch_page"); say(`title now: ${await langs(A)}`); await back(A, records(A)[0]); });
      await step("2a: a page in nl_NL only deleted, made again, put back", async () => { const N = `${M}.ZZ_N`; await make("ZZ_N", [["nl_NL", "Gebruikers"]]); await write("the page deleted", { script: `(delete-document Pages$Page ${N})` }, "lisp_run_script"); await back(N, records(N)[0]); });
      await step("5: a translation by its id", async () => {
        const ids = async () => { const t = await s.call("lisp_run_script", { script: `(read (Pages$Page ${A} :depth 5))` }); return Object.fromEntries([...t.matchAll(/Translation \(id \\?"(\w+)\\?"\) \\?"(\w+)/g)].map((m) => [m[2], m[1]])); };
        let id = await ids(); say(`   ids ${JSON.stringify(id)}`);
        for (const [what, x] of [["relabelled", `(set (id "${id.nl_NL}") :languageCode "de_DE")`], ["emptied", `(set (id "${id.nl_NL}") :text "")`]]) { await write(what, { script: `(update Pages$Page ${A} ${x})` }, "lisp_run_script"); say(`title now: ${await langs(A)}`); }
        await back(A, records(A)[0], "--over-later-changes"); id = await ids(); say(`   ids ${JSON.stringify(id)}`);
        await write("removed", { script: `(update Pages$Page ${A} (remove (id "${id.nl_NL}")))` }, "lisp_run_script"); say(`title now: ${await langs(A)}`); await back(A, records(A)[0], "--over-later-changes");
      });
    }
    if (V === "11.16.1") {
      await step("1: the title as read, with ped_update_document, after a kept record", async () => { await write("the documentation", upd(A, set("/documentation", "changed"))); await write("the title as pg_read_page has it", upd(A, set("/title", (await readPg("ZZ_A")).title))); say(`title now: ${await langs(A)}`); });
      await step("3: a whole page from an older read", async () => { const was = await readPg("ZZ_A"); await write("a language added", upd(A, { path: "/title/translations", operation: { type: "add", value: tr("de_DE", "Konten") } })); await write("the older read, whole", pg("ZZ_A", { op: "replace", path: "", value: was }), "pg_patch_page"); say(`title now: ${await langs(A)}`); });
      await step("a page made with a title of two languages", async () => { const c = pg("ZZ_New", { op: "replace", path: "", value: await readPg("ZZ_A") }); await write("new page", c, "pg_patch_page"); say(`title: ${await langs(`${M}.ZZ_New`)}`); });
      await step("time", time);
    }
    if (V === "11.15.0") {
      const body = await readPg("ZZ_A"), whole = (n, title) => pg(n, { op: "replace", path: "", value: { ...body, title } }), object = { $Type: "Texts$Text", translations: [tr("en_US", "Accounts"), tr("nl_NL", "Gebruikers")] };
      for (const [name, texts] of [["ZZ_N", [["nl_NL", "Gebruikers"]]], ["ZZ_B", [["en_US", "Accounts"], ["nl_NL", "Gebruikers"]]]]) await step(`4: new words on ${name}`, async () => { const N = `${M}.${name}`; await make(name, texts); await write("the whole page, title Mensen", pg(name, { op: "replace", path: "", value: { ...(await readPg(name)), title: "Mensen" } }), "pg_patch_page"); say(`title now: ${await langs(N)}`); for (const c of lines(last)) await send(c); say(`title after what the check printed: ${await langs(N)}`); });
      await step("7: a page in nl_NL only, a widget changed with ped_update_document, put back", async () => { const N = `${M}.ZZ_R`; await make("ZZ_R", [["nl_NL", "Gebruikers"]]); await write("the class", upd(N, set(await cls("ZZ_R"), "zz-new"))); await back(N, records(N)[0]); });
      await step("8: a title object, refused, and what it does without the check", async () => { for (const [what, name, c] of [["add at /title", "ZZ_A", pg("ZZ_A", { op: "add", path: "/title", value: object })], ["a new page with a title object", "ZZ_New", whole("ZZ_New", object)]]) { await write(what, c, "pg_patch_page"); try { await s.call("pg_patch_page", c); } catch (e) { say(`   sent all the same: ${e.message.slice(0, 300)}`); } await wait(2); say(`   sent all the same, title: ${await langs(`${M}.${name}`).catch((e) => e.message)}`); } });
      await step("6: a rename without a slash", async () => { await write("name", upd(`${M}.ZZ_B`, set("name", "ZZ_C"))); await back(`${M}.ZZ_B`, records(`${M}.ZZ_B`).at(-1)); });
      await step("time", time);
    }
  } catch (e) { bad = 1; say(`STOPPED: ${e.stack}`); }
  try { if (base) { say(`closed: ${s.close()}`); say(await s.restore(base)); s.portBack(); fs.rmSync(baselineFile(s), { force: true }); } } catch (e) { bad = 1; say(`NOT PUT BACK: ${e.message}`); }
}
process.exit(bad);
