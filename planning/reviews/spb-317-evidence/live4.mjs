// SPB-317 / SPB-318 live: the suite's own hooks run as Claude Code runs them, review findings: what Studio Pro itself does, no hooks in between.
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
  const s = new Session(V), w = new Writer(s), log = path.join(OUT, `facts-${V}.txt`); fs.writeFileSync(log, "");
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
    const src = await s.model.get((await s.model.list(PT)).find((u) => u.$QualifiedName === "Administration.Account_Overview").$ID), M = "MyFirstModule";
    const LOOK = ["documentation", "url", "canvasWidth", "popupWidth", "autofocus", "allowedRoles"], ped = s.names.includes("ped_update_document");
    const make = (name, texts = [["en_US", "Accounts"], ["nl_NL", "Gebruikers"]], from = src) => { const p = again(from), t = p.title.translations[0]; p.title.translations = texts.map(([languageCode, text]) => ({ ...t, $ID: crypto.randomUUID(), languageCode, text })); return s.model.create({ ...p, name, url: name.toLowerCase(), documentation: "kept?", allowedRoles: [`${M}.User`], appearance: { ...p.appearance, class: "app-kept" } }, M); };
    const look = async (name) => { const u = await w.unit(PT, `${M}.${name}`); return u ? { title: u.title?.translations?.map((t) => `${t.languageCode}=${t.text}`).join(" | ") ?? null, ...Object.fromEntries(LOOK.map((k) => [k, u[k]])), class: u.appearance?.class, design: JSON.stringify(u.appearance?.designProperties)?.slice(0, 200) } : null; };
    const EN = V === "11.12.6" || V === "11.15.0" ? "People" : { $Type: "Texts$Text", translations: [V === "11.18.0" ? ["en_US", "People"] : { $Type: "Texts$Translation", languageCode: "en_US", text: "People" }] };
    const tr = (languageCode, text) => (V === "11.18.0" ? [languageCode, text] : { $Type: "Texts$Translation", languageCode, text }), whole = (...l) => ({ $Type: "Texts$Text", translations: l.map(([a, b]) => tr(a, b)) });
    const readPg = async (n) => JSON.parse(await s.call("pg_read_page", { moduleName: M, pageName: n, depth: 200 }));
    const pg = async (n, ...patches) => s.raw("pg_patch_page", { moduleName: M, pageName: n, patches }), up = async (n, operations, documentType = PT) => s.raw("ped_update_document", { documentType, documentName: `${M}.${n}`, operations });
    const root = async (n, p, f) => { const v = await readPg(n); f(v); return pg(n, { op: "replace", path: p, value: v }); };
    const sc = (script) => s.raw("lisp_run_script", { script }), ids = async (n) => { const t = await s.call("lisp_run_script", { script: `(read (Pages$Page ${M}.${n} :depth 5))` }); return t; };
    const NL = [["nl_NL", "Gebruikers"]], tries = [
      ["pg root \"\", title in en_US only", (n) => root(n, "", (v) => { v.title = EN; })],
      ["pg root \"/\", title in en_US only", (n) => root(n, "/", (v) => { v.title = EN; })],
      ["pg root \"\", no title in the value", (n) => root(n, "", (v) => { delete v.title; })],
      ["pg root \"\", title whole with both languages", (n) => root(n, "", (v) => { v.title = whole(["en_US", "People"], ["nl_NL", "Mensen"]); })],
      ["pg root \"\", the value as read", (n) => root(n, "", () => {})],
      ["pg /title bare", (n) => pg(n, { op: "replace", path: "/title", value: "Mensen" })],
      ["pg /title bare, page in nl_NL only", (n) => pg(n, { op: "replace", path: "/title", value: "Mensen" }), NL],
      ["pg /title whole en_US, page in nl_NL only", (n) => pg(n, { op: "replace", path: "/title", value: whole(["en_US", "People"]) }), NL],
      ["pg /title whole, nl_NL empty", (n) => pg(n, { op: "replace", path: "/title", value: whole(["en_US", "People"], ["nl_NL", ""]) })],
      ["pg add array at /title/translations", (n) => pg(n, { op: "add", path: "/title/translations", value: [tr("en_US", "People")] })],
      ["pg add de_DE at /title/translations/-", (n) => pg(n, { op: "add", path: "/title/translations/-", value: tr("de_DE", "Konten") })],
      ["pg /Title", (n) => pg(n, { op: "replace", path: "/Title", value: EN })],
      ["pg title (no slash)", (n) => pg(n, { op: "replace", path: "title", value: EN })],
      ["pg patches as a JSON string", (n) => s.raw("pg_patch_page", { moduleName: M, pageName: n, patches: JSON.stringify([{ op: "replace", path: "/title", value: EN }]) })],
      ["pg patches as one object", (n) => s.raw("pg_patch_page", { moduleName: M, pageName: n, patches: { op: "replace", path: "/title", value: EN } })],
      ...(ped ? [
        ["ped /title whole, nl_NL empty", (n) => up(n, [set("/title", whole(["en_US", "People"], ["nl_NL", ""]))])],
        ["ped /title {text}, page in nl_NL only", (n) => up(n, [set("/title", { $Type: "Texts$Text", text: "Mensen" })]), NL],
        ["ped path \"\" {title}", (n) => up(n, [set("", { title: { $Type: "Texts$Text", text: "People" } })])],
        ["ped path \"/\" {title}", (n) => up(n, [set("/", { title: { $Type: "Texts$Text", text: "People" } })])],
        ["ped path \"/\" {$Type,title}", (n) => up(n, [set("/", { $Type: PT, title: { $Type: "Texts$Text", text: "People" } })])],
        ["ped /Title", (n) => up(n, [set("/Title", { $Type: "Texts$Text", text: "People" })])],
        ["ped title (no slash)", (n) => up(n, [set("title", { $Type: "Texts$Text", text: "People" })])],
        ["ped operations as a JSON string", (n) => up(n, JSON.stringify([set("/title", { $Type: "Texts$Text", text: "People" })]))],
        ["ped operations as a JSON string, documentation", (n) => up(n, JSON.stringify([set("/documentation", "changed")]))],
        ["ped operations as one object", (n) => up(n, set("/title", { $Type: "Texts$Text", text: "People" }))],
        ["ped operations as one object, documentation", (n) => up(n, set("/documentation", "changed"))],
        ["ped documentType Page", (n) => up(n, [set("/documentation", "changed")], "Page")],
        ["ped documentType Forms$Page", (n) => up(n, [set("/documentation", "changed")], "Forms$Page")],
        ["ped documentType pages$page", (n) => up(n, [set("/documentation", "changed")], "pages$page")],
        ["ped set list at /title/translations", (n) => up(n, [set("/title/translations", [tr("en_US", "People")])])],
        ["ped add de_DE at /title/translations", (n) => up(n, [{ path: "/title/translations", operation: { type: "add", value: { $Type: "Texts$Translation", languageCode: "de_DE", text: "Konten" } } }])],
        ["ped add nl_NL back, page in en_US only", (n) => up(n, [{ path: "/title/translations", operation: { type: "add", value: { $Type: "Texts$Translation", languageCode: "nl_NL", text: "Gebruikers" } } }]), [["en_US", "Accounts"]]],
        ["ped set /appearance/designProperties object", (n) => up(n, [set("/appearance/designProperties", { "Zz": "On" })])],
        ["ped add /appearance/designProperties", (n) => up(n, [{ path: "/appearance/designProperties", operation: { type: "add", value: { $Type: "Pages$DesignPropertyValue", key: "Zz", value: { $Type: "Pages$OptionDesignPropertyValue", option: "On" } } } }])],
      ] : [
        ["script :title (Texts$Text \"People\")", async (n) => sc(`(update Pages$Page ${M}.${n} (set (id "${await w.root(PT, `${M}.${n}`)}") :title (Texts$Text "People")))`)],
        ["script :title (Texts$Text \"Mensen\"), page in nl_NL only", async (n) => sc(`(update Pages$Page ${M}.${n} (set (id "${await w.root(PT, `${M}.${n}`)}") :title (Texts$Text "Mensen")))`), NL],
        ["script :title \"People\"", async (n) => sc(`(update Pages$Page ${M}.${n} (set (id "${await w.root(PT, `${M}.${n}`)}") :title "People"))`)],
        ["script :title (Text \"People\")", async (n) => sc(`(update Pages$Page ${M}.${n} (set (id "${await w.root(PT, `${M}.${n}`)}") :title (Text "People")))`)],
        ["script :title (Texts$Text :translations pairs)", async (n) => sc(`(update Pages$Page ${M}.${n} (set (id "${await w.root(PT, `${M}.${n}`)}") :title (Texts$Text :translations (("en_US" "People") ("nl_NL" "Mensen")))))`)],
        ["script :title (Texts$Text :translations (Translation ..))", async (n) => sc(`(update Pages$Page ${M}.${n} (set (id "${await w.root(PT, `${M}.${n}`)}") :title (Texts$Text :translations ((Texts$Translation "en_US" "People") (Texts$Translation "nl_NL" "Mensen")))))`)],
        ["script, the title's own :translations", async (n) => { const t = await ids(n), id = t.match(/\((?:Texts\$)?Text \(id \\?"(\w+)/)?.[1]; say(`   title id ${id}`); return sc(`(update Pages$Page ${M}.${n} (set (id "${id}") :translations ((Texts$Translation "en_US" "People"))))`); }],
        ["script, the title's own :translations, let", async (n) => sc(`(update Pages$Page ${M}.${n} (let ((t (Texts$Text "People"))) (set (id "${await w.root(PT, `${M}.${n}`)}") :title t)))`)],
        ["script, one translation's :text", async (n) => { const t = await ids(n), id = t.match(/Translation \(id \\?"(\w+)\\?"\) \\?"en_US/)?.[1]; say(`   translation id ${id}`); return sc(`(update Pages$Page ${M}.${n} (set (id "${id}") :text "People"))`); }],
        ["script, add nl_NL back, page in en_US only", async (n) => { const t = await ids(n), id = t.match(/\((?:Texts\$)?Text \(id \\?"(\w+)/)?.[1]; return sc(`(update Pages$Page ${M}.${n} (insert (into (id "${id}") translations) (Texts$Translation "nl_NL" "Gebruikers")))`); }, [["en_US", "Accounts"]]],
      ])];
    for (const [i, t] of tries.entries()) await make(`ZZ_${i}`, t[2]);
    await wait(8);
    say(`title as pg_read_page gives it: ${JSON.stringify((await readPg("ZZ_0")).title)}`);
    if (ped) { for (const p of [["/appearance"], ["/appearance/designProperties"], ["/title"]]) await step(`read ${p}`, () => s.call("ped_read_document", { documentType: PT, documentName: `${M}.ZZ_0`, paths: p })); await step("schema of Pages$Appearance", () => s.call("ped_get_schema", { elementTypes: ["Pages$Appearance"] })); }
    else { const t = await ids("ZZ_0"); say(`read by script: ${t.slice(0, 1500)}`); await step("describe", () => s.call("lisp_run_script", { script: "(describe Texts$Text Texts$Translation)" })); }
    for (const [i, [what, f]] of tries.entries()) {
      const n = `ZZ_${i}`, before = await look(n);
      let r; try { r = await f(n); } catch (e) { r = { error: true, text: `THREW ${e.message}` }; }
      await wait(1.5); const after = await look(n), diff = Object.keys(before).filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after?.[k])).map((k) => `${k}: ${JSON.stringify(before[k])} -> ${JSON.stringify(after?.[k])}`);
      say(`## ${what}\n   answer${r.error ? " (error)" : ""}: ${String(r.text).slice(0, 500)}\n   ${diff.length ? diff.join("\n   ") : "nothing changed"}`);
    }
  } catch (e) { bad = 1; say(`STOPPED: ${e.stack}`); }
  try { if (base) { say(`closed: ${s.close()}`); say(await s.restore(base)); s.portBack(); fs.rmSync(baselineFile(s), { force: true }); } } catch (e) { bad = 1; say(`NOT PUT BACK: ${e.message}`); }
}
process.exit(bad);
