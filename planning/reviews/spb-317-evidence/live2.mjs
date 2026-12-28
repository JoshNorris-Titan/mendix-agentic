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
  const s = new Session(V), w = new Writer(s), log = path.join(OUT, `live2-${V}.txt`); fs.writeFileSync(log, "");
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
    const G = "MyFirstModule.ZZ_Grid", O = "MyFirstModule.Order_Page", put = async (name) => { const out = run(`${S}/page-guard.mjs`, "revert", records(name)[0], "--over-later-changes"); say(`page-guard revert: ${out}`); for (const l of out.split("\n").filter((x) => x.startsWith("{"))) { const c = JSON.parse(l); await step(`put back ${l.slice(0, 200)}`, () => s.call(c.patches ? "pg_patch_page" : "ped_update_document", c)); } await wait(2); say(`page-guard check after the put-back: ${run(`${S}/page-guard.mjs`, "check", name, records(name)[0])}`); };
    await step("copy ZZ_Grid", () => copy("ZZ_Grid"));
    say(`title: ${await langs(G)}`); await write("the title whole, with pg_patch_page", { moduleName: "MyFirstModule", pageName: "ZZ_Grid", patches: [{ op: "replace", path: "/title", value: V === "11.16.1" ? { $Type: "Texts$Text", translations: [{ $Type: "Texts$Translation", languageCode: "en_US", text: "People" }] } : "People" }] }, "pg_patch_page"); say(`title now: ${await langs(G)}`);
    await write("the other language's text", upd(G, set("/title/translations/1/text", "Mensen"))); await write("renamed, with an address", upd(G, set("/name", "ZZ_Q"), set("/url", "zz-q")));
    say(`pages: ${(await s.model.list(PT)).map((x) => x.$QualifiedName).filter((x) => /ZZ_/.test(x)).join(", ")}`); await put(G); say(`title now: ${await langs(G)}`);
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
