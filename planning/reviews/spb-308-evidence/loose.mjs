// LOOSE_HANDLERS (11.15.0, 11.17.0): does a translation job change documents there, and do the suite's hooks, with that
// exception gone (the worktree's code), hold the session for it and let go after a check of the whole app? No AI and no outside service is asked: reset_translations only.
import assert from "node:assert/strict"; import crypto from "node:crypto"; import fs from "node:fs"; import path from "node:path";
import { SUITE, AUTO, wait } from "file:///C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/spb-308-version-questions/planning/tools/prove-version/session.mjs";
export default async ({ s, w, say, step }) => {
  const id = () => crypto.randomUUID();
  say(`JOBS ${[...(await s.call("query_handlers", { operation: "list" })).matchAll(/"name"\s*:\s*"([^"]+)"/g)].map((m) => m[1]).join(", ")}`);
  // a second language, with one text of its own in it
  const st = await s.model.get((await s.model.list("Settings$ProjectSettings"))[0].$ID), lang = st.settingsParts.find((x) => x.$Type === "Settings$LanguageSettings");
  say(`languages: ${lang.languages.map((l) => l.code)}; default ${lang.defaultLanguageCode}`);
  if (!lang.languages.some((l) => l.code === "nl_NL")) {
    const el = { ...lang.languages[0], $ID: id(), code: "nl_NL" }; delete el.$UnitID; delete el.$BaseTypes;
    await step("add Dutch", () => s.model.ops(st.$ID, [{ type: "createElement", element: el }, { type: "insertElement", unitId: st.$ID, targetId: lang.$ID, propertyName: "languages", index: lang.languages.length, elementId: el.$ID }]).then(() => "ok"));
  }
  const P = "MyFirstModule.Order_Page", page = () => w.unit("Pages$Page", P), titles = async () => (await page()).title.translations.map((t) => `${t.languageCode}=${t.text}`).join("; ");
  const u = await page(), tr = { $ID: id(), $Type: "Texts$Translation", languageCode: "nl_NL", text: "Bestellingen" };
  await step("a Dutch title", () => s.model.ops(u.$ID, [{ type: "createElement", element: tr }, { type: "insertElement", unitId: u.$ID, targetId: u.title.$ID, propertyName: "translations", index: u.title.translations.length, elementId: tr.$ID }]).then(() => "ok"));
  await wait(3); say(`titles before: ${await titles()}`);
  await step("check_translation_status", () => s.call("execute_handler", { name: "check_translation_status", payload: { destinationLanguageCode: "nl_NL" } }));
  fs.writeFileSync(path.join(s.ws, ".mcp.json"), JSON.stringify({ mcpServers: { mendix: { type: "http", url: `http://localhost:${s.port}/mcp` } } }));
  const state = path.join(s.ws, ".claude", "state"); fs.rmSync(state, { recursive: true, force: true }); fs.mkdirSync(state);
  const hook = (name, event) => { const r = s.node(path.join(SUITE, "hooks", `${name}.mjs`), [], { input: JSON.stringify({ session_id: "prove-version", cwd: s.ws, ...event }) }); return r; };
  const through = async (name, args) => {
    const e = { tool_name: `mcp__mendix__${name}`, tool_input: args, tool_use_id: `t${Date.now()}` }, pre = hook("pre-write", { hook_event_name: "PreToolUse", ...e });
    if (/"(deny|ask)"/.test(pre.out)) throw new Error(`stopped before the call: ${pre.out}`);
    const text = await s.call(name, args), post = hook("after-tool", { hook_event_name: "PostToolUse", ...e, tool_response: [{ type: "text", text }] }); assert.equal(post.status, 0, post.out); return { text, told: `${pre.out} ${post.out}` };
  };
  const finish = () => hook("error-gate", { hook_event_name: "Stop", stop_hook_active: false }).out;
  hook("session-start", { hook_event_name: "SessionStart", source: "startup" });
  await step("a job that only reads owes nothing", async () => { await through("execute_handler", { name: "check_translation_status", payload: { destinationLanguageCode: "nl_NL" } }); const g = finish(); assert.doesNotMatch(g, /"block"/, g); return "the session may finish"; });
  const t0 = Date.now(), did = await step("reset_translations through the hooks", () => through("execute_handler", { name: "reset_translations", payload: { languageCode: "nl_NL" } }));
  await wait(3); say(`titles after: ${await titles()}`);
  for (let i = 0; i < 20 && s.disk().newest <= t0; i++) await wait(1); say(`on disk by itself: ${s.disk().newest > t0}`); say(`git status: ${s.git("status", "--porcelain").split("\n").length} files changed`);
  if (did) { const log = path.join(state, "checkpoints.log"); say(`restore point kept: ${fs.readdirSync(state).join(", ")}${fs.existsSync(log) ? ` | ${fs.readFileSync(log, "utf8").trim().slice(-300)}` : ""}`); }
  await step("the session is held", async () => { const g = finish(); assert.match(g, /"block"/, `it let the session finish: ${g}`); return g; });
  await step("a whole-app check lets go", async () => {
    for (let n = 1; ; n++) {
      const r = await through(...(w.script ? ["lisp_run_script", { script: "(check-errors)" }] : ["ped_check_errors", {}])), g = finish();
      if (!/"block"/.test(g)) return `let go after ${n} check(s); the check said ${r.text.slice(0, 160)}`;
      if (n >= 8) throw new Error(`still held: ${r.text.slice(0, 300)} | ${r.told} | ${g}`);
      say(`   check ${n}: ${r.text.slice(0, 120)} | ${r.told.trim().slice(0, 300)}`); await wait(/in half a minute/.test(r.told) ? 30 : 2);
    }
  });
};
