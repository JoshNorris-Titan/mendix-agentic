// SPB-256, round two: the jobs that come up less often. The ones that take the mouse are at the end of the file.
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { runJobs } from "../../../../plugins/mendix-agentic/skills/autonomous/scripts/jobs.mjs";
import { createMappings, createStructure } from "../../../../plugins/mendix-agentic/skills/autonomous/scripts/json.mjs";
import { applyChecked, makePlan } from "../../../../plugins/mendix-agentic/skills/autonomous/scripts/restructure.mjs";
import { AUTO, SUITE, TOOLS, wait } from "../session.mjs";
import { NotPossible, NotRun, Refused } from "../core.mjs";
import { checksOf, client, fresh } from "./everyday.mjs";
import { colleague, file as put, onServer, vc, vcOnce } from "./screen.mjs";
import { fact } from "../../../../plugins/mendix-agentic/lib/studio-pro-versions.mjs";

const need = (v, what) => { if (v === undefined) throw new NotRun(`needs ${what}, which didn't work`); return v; };
const MF = "Microflows$Microflow", TARGET = "MyFirstModule.SUB_Order_Target";
// Studio Pro's own ways of saying a document type is out of the connection's reach; anything else it says is a fail
const CANT = /cannot be created|is not supported|read-only|No API registered|Unknown document type|is not a document type|not (?:currently )?supported/i;
const orCant = async (fn) => { try { return await fn(); } catch (e) { if (e instanceof Refused && CANT.test(e.message)) throw new NotPossible(e.message); throw e; } };

export const background = {
  id: "background", title: "Background work: queues and timed jobs",
  checks: { queue: "Makes and changes a queue", use: "Puts a call on it with a retry, and takes it off", event: "Makes and changes a timed job", remove: "Deletes both; the flow that used the queue stays", clean: "No errors afterwards" },
  async run({ s, w }, check) {
    const m = client(s), Q = "MyFirstModule.ZZ_PV_Q", E = "MyFirstModule.ZZ_PV_E", CALLER = "MyFirstModule.ACT_Order_Caller";
    const restructure = async (action, target, { to, replaceWith } = {}) => { const P = await makePlan(m, s.dir, { action, target, to, replaceWith }); assert.deepEqual(P.report.stops, []); await applyChecked(m, P, s.dir, () => {}, checksOf(s, w)); assert.equal(P.outcome, "clean", P.why); return 0; };
    const job = async (...args) => { const log = []; const r = await runJobs(m, args, { restructure, log: (l) => log.push(l) }); assert.equal(r, 0, log.join(" ")); return log.join(" "); };
    const setting = async () => (await m.byName(MF, CALLER)).objectCollection.objects.find((o) => o.action?.$Type === "Microflows$MicroflowCallAction").action.microflowCall.queueSettings;
    const q = await check("queue", async () => { await job("queue-new", Q, "--parallel", "2"); const said = await job("queue-set", Q, "--parallel", "4", "--cluster-wide", "true"); const c = (await m.byName("Queues$Queue", Q)).config; assert.deepEqual([c.parallelismExpression, c.clusterWide], ["4", true]); return { said }; });
    await check("use", async () => {
      need(q, "a queue"); await job("queue-use", CALLER, "--call", TARGET, "--queue", Q, "--retry", "fixed", "--retries", "5", "--interval", "30");
      const on = await setting(); assert.equal(on?.queue, Q); assert.equal(on.retry?.$Type, "Queues$QueueFixedRetry"); await job("queue-off", CALLER, "--call", TARGET); assert.equal(await setting(), null);
      await job("queue-use", CALLER, "--call", TARGET, "--queue", Q); return { said: JSON.stringify(on.retry) };
    });
    const e = await check("event", async () => { await job("event-new", E, TARGET, "--daily", "03:30"); const said = await job("event-set", E, "--hourly", "2", "--enabled", "true"); const u = await m.byName("ScheduledEvents$ScheduledEvent", E); assert.equal(u.enabled, true); assert.match(u.schedule.$Type, /Hour/); return { said }; });
    await check("remove", async () => {
      need(q, "a queue"); need(e, "a timed job"); await job("delete", "event", E); await job("delete", "queue", Q);
      assert.equal(await w.unit("Queues$Queue", Q), null); assert.equal(await w.unit("ScheduledEvents$ScheduledEvent", E), null); assert.equal(await setting(), null); return { said: "both gone" };
    });
    await check("clean", async () => { need(q, "a queue"); need(e, "a timed job"); await s.settle(w); const r = w.check([`Microflow:${CALLER}`]); assert.ok(r.clean, r.out); const x = s.mxCheck(); assert.equal(x.errors.length, 0, x.errors.join("; ")); return { said: x.summary }; });
  },
};

export const json = {
  id: "json", title: "JSON structures and mappings",
  checks: { structure: "Makes a JSON structure from a sample", mappings: "Makes the import and export mappings, with their entities", clean: "Studio Pro's own check finds no errors" },
  async run({ s, w }, check) {
    const M = "ZZ_PV3", m = client(s), S = `${M}.JSON_Order`; await w.module(M);
    const made = await check("structure", async () => ({ said: `${(await createStructure(m, S, JSON.stringify({ orderNumber: "A-100", id: 7, placed: "2026-01-01T10:00:00Z", total: 12.5, paid: true, customer: { name: "Ann" }, lines: [{ sku: "X1", quantity: 2 }] }))).fields.length} fields` }));
    const maps = await check("mappings", async () => {
      need(made, "the structure"); const x = await createMappings(m, S, { importName: `${M}.IMM_Order`, exportName: `${M}.EMM_Order` });
      for (const [t, n] of [["ImportMappings$ImportMapping", "IMM_Order"], ["ExportMappings$ExportMapping", "EMM_Order"]]) assert.ok(await w.unit(t, `${M}.${n}`), `${n} isn't in the model`);
      return { said: x.entities.map((e) => e.name).join(", ") };
    });
    await check("clean", async () => {
      need(maps, "the mappings"); await s.settle(w); const f = await w.unit("ImportMappings$ImportMapping", `${M}.IMM_Order`), at = path.join(s.dir, "mprcontents", f.$ID.slice(0, 2), f.$ID.slice(2, 4), `${f.$ID}.mxunit`);
      assert.ok(fs.existsSync(at), "the mapping isn't on disk, so the command line didn't check it");
      const x = s.mxCheck(); assert.equal(x.errors.length, 0, x.errors.join("; ")); return { said: x.summary };
    });
  },
};

export const design = {
  id: "design", title: "Pages, layouts, snippets, Java actions, nanoflows and rules",
  checks: { page: "Changes a page, and keeps the rest of it as it was", snippet: "Makes a snippet over the connection", layout: "Makes a layout over the connection", java: "Makes a Java action over the connection", nanoflow: "Makes a nanoflow over the connection, with a step in it", rule: "Makes a rule over the connection", clean: "No errors afterwards" },
  async run({ s, w }, check) {
    const M = "MyFirstModule", P = { moduleName: M, pageName: "Order_Page" }, done = [];
    const page = await check("page", async () => {
      const read = async () => { const t = await s.call("pg_read_page", { ...P, depth: 30 }); return JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)); };
      const before = await read(), title = before.title; assert.ok(title, `no title in the read: ${JSON.stringify(before).slice(0, 300)}`);
      const T = "Orders, changed", next = typeof title === "string" ? T : { ...title, translations: title.translations.map((t) => (Array.isArray(t) ? [t[0], T] : { ...t, text: T })) }; // 11.18 gives [language, text] pairs
      const said = await s.call("pg_patch_page", { ...P, patches: [{ op: "replace", path: "/title", value: next }] }), after = await read();
      assert.match(JSON.stringify(after.title), /Orders, changed/, `it said "${said.slice(0, 200)}", but the title is ${JSON.stringify(after.title)}`);
      assert.deepEqual({ ...after, title: 0 }, { ...before, title: 0 }, "more than the title changed"); done.push(`Page:${M}.Order_Page`); return { said };
    });
    // the documents connection's create takes its own argument shape; its schema decides, so a wrong shape is a fail, not "can't"
    const create = async (type, name, script, content) => {
      const send = w.script ? async () => (await w.lisp(script)).join(" ") : () => s.call("ped_create_document", createArgs(s, type, M, name, content));
      return orCant(async () => { const said = await send(); const u = await w.until(`${type} ${name}`, () => w.unit(type, `${M}.${name}`)); return { said, value: u }; });
    };
    await check("snippet", () => create("Pages$Snippet", "ZZ_PV_Snippet", `(create Pages$Snippet ${M} "" (Snippet "ZZ_PV_Snippet" "proof" () "Web" () ()))`));
    // Studio Pro wants exactly one placeholder "Main" in a layout, and makes one without it all the same (CE0848)
    await check("layout", async () => { const r = await create("Pages$Layout", "ZZ_PV_Layout", `(create Pages$Layout ${M} "" (Layout "ZZ_PV_Layout" :content (WebLayoutContent :layoutType "Responsive" :widgets ((Placeholder :name "Main")))))`,
      { content: { $Type: "Pages$WebLayoutContent", layoutType: "Responsive", widgets: [{ $Type: "Pages$Placeholder", name: "Main" }] } });
      assert.deepEqual(r.value.content?.widgets?.map((x) => `${x.$Type} ${x.name}`), ["Pages$Placeholder Main"], "the layout doesn't have exactly one placeholder, Main"); return r; });
    await check("java", () => create("JavaActions$JavaAction", "ZZ_PV_Java", `(create JavaActions$JavaAction ${M} "" (JavaAction "ZZ_PV_Java" :returnName "Result" :returnType (:type "String") :documentation "proof"))`));
    // 11.18 brought these two; the versions before it say they are no document type
    await check("nanoflow", async () => {
      const N = "ZZ_PV_Nano", r = await create("Microflows$Nanoflow", N, `(create Microflows$Nanoflow ${M} "" (let ((s (StartEvent)) (a (ActionActivity (ShowMessageAction (:text "proof")))) (e (EndEvent))) (Nanoflow "${N}" :objects (s a e) :flows ((SequenceFlow (id s) (id a)) (SequenceFlow (id a) (id e))))))`);
      assert.match(JSON.stringify(await w.unit("Microflows$Nanoflow", `${M}.${N}`)), /ShowMessageAction/, "its step isn't in the model"); done.push(`Nanoflow:${M}.${N}`); return r;
    });
    await check("rule", () => create("Microflows$Rule", "ZZ_PV_Rule", `(create Microflows$Rule ${M} "" (let ((s (StartEvent)) (e (EndEvent "true"))) (Rule "ZZ_PV_Rule" :returnType "Boolean" :objects (s e) :flows ((SequenceFlow (id s) (id e))))))`));
    // the command-line check covers the whole app, whatever of these was made
    await check("clean", async () => { need(page, "a changed page"); await s.settle(w); const r = w.check([M, ...done]); assert.ok(r.clean, r.out); const x = s.mxCheck(); assert.equal(x.errors.length, 0, x.errors.join("; ")); return { said: x.summary }; });
  },
};
// ped_create_document's arguments, in whichever of its two shapes this version's schema has
function createArgs(s, documentType, moduleName, name, content = {}) {
  const t = s.tools.find((x) => x.name === "ped_create_document"), props = t?.inputSchema?.properties ?? {}; if (!t) throw new NotPossible(`no ped_create_document: ${s.names.join(", ")}`);
  const doc = { documentType, moduleName, documentName: name, name, documentContent: { $Type: documentType, name, ...content } }, pick = (p) => Object.fromEntries(Object.keys(p).filter((k) => k in doc).map((k) => [k, doc[k]]));
  return props.documents ? { documents: [pick(props.documents.items?.properties ?? doc)] } : pick(props);
}

export const session = {
  id: "session", title: "The suite's watch over a live session",
  checks: { start: "A session's start says which app and version it's on", owed: "After a change, the session can't finish until it is checked", paid: "Once checked, it can", other: "A change meant for another app is refused", commit: "A direct commit is let through only where it's proven" },
  async run({ s, w }, check) {
    fs.writeFileSync(path.join(s.ws, ".mcp.json"), JSON.stringify({ mcpServers: { mendix: { type: "http", url: `http://localhost:${s.port}/mcp` } } }));
    fs.rmSync(path.join(s.ws, ".claude", "state"), { recursive: true, force: true }); fs.mkdirSync(path.join(s.ws, ".claude", "state"));
    const hook = (name, event) => s.node(path.join(SUITE, "hooks", `${name}.mjs`), [], { input: JSON.stringify({ session_id: "prove-version", cwd: s.ws, ...event }) });
    const tool = w.script ? "lisp_run_script" : "ped_update_document";
    const input = w.script ? null : { documentType: MF, documentName: TARGET, operations: [{ path: "/documentation", operation: { type: "set", value: "watched" } }] };
    const id = w.script ? (await w.lisp(`(read (${MF} ${TARGET} :depth 1))`))[0].match(/\(id "(\w+)"\)/)[1] : null;
    const write = input ?? { script: `(update ${MF} ${TARGET} (set (id "${id}") :documentation "watched"))` };
    const shape = w.shape(), look = shape === "script" ? ["lisp_run_script", { script: `(check-errors :type ${MF} :document ${TARGET})` }] : ["ped_check_errors", shape === "filters" ? { filters: { documentType: MF, documentNamePrefix: TARGET } } : { documents: [{ documentType: MF, documentName: TARGET }] }];
    // a call as a session makes it: the hook before, the call, the hook after
    const through = async (name, args) => {
      const e = { tool_name: `mcp__mendix__${name}`, tool_input: args, tool_use_id: `t${Date.now()}` }, pre = hook("pre-write", { hook_event_name: "PreToolUse", ...e });
      if (/"(deny|ask)"/.test(pre.out)) throw new Error(`stopped before the call: ${pre.out}`);
      const text = await s.call(name, args), post = hook("after-tool", { hook_event_name: "PostToolUse", ...e, tool_response: [{ type: "text", text }] }); assert.equal(post.status, 0, post.out); return `${pre.out} ${post.out}`;
    };
    const finish = () => hook("error-gate", { hook_event_name: "Stop", stop_hook_active: false });
    await check("start", async () => { const r = hook("session-start", { hook_event_name: "SessionStart", source: "startup" }); assert.equal(r.status, 0, r.out); assert.ok(r.out.includes(s.version) || r.out.includes(s.app), r.out.slice(-600)); return { said: r.out.split("\n").filter((l) => l.includes(s.version) || l.includes(s.app)).join(" ").slice(0, 500) }; });
    const owed = await check("owed", async () => { await through(tool, write); const g = finish(); assert.match(g.out, /"decision":\s*"block"/, `it let the session finish: ${g.out}`); assert.ok(g.out.includes(TARGET), g.out); return { said: g.out.slice(0, 400) }; });
    // as a session does it: a first clean answer after Studio Pro opened can clear nothing yet (SPB-293), and the hook then says
    // to save first or to ask again. Only what it says is done, and six times at most; anything else it says is a fail.
    await check("paid", async () => {
      need(owed, "a change that was held"); await wait(3); let saves = 0;
      for (let n = 1; ; n++) {
        const told = await through(...look), g = finish(); if (!/"block"/.test(g.out)) return { said: `let go after ${n} error check(s)${saves ? ", saved first as told" : ""}${g.out ? `: ${g.out}` : ""}` };
        const again = /run the same error check again/.test(told), save = !again && !saves && /Save first/.test(told);
        if (n === 6 || !(again || save)) throw new Error(`still held after ${n} error check(s): ${told.trim() || "(the hook said nothing)"}; ${g.out}`);
        if (save) { saves++; s.ps(path.join(AUTO, "save-app.ps1"), ["-Mpr", s.mpr, "-StateDir", path.join(s.ws, ".claude/state")]); } else await wait(/in half a minute/.test(told) ? 30 : 1);
      }
    });
    await check("other", async () => {
      const f = path.join(s.ws, ".mcp.json"), was = fs.readFileSync(f, "utf8"), state = path.join(s.ws, ".claude", "state");
      try { fs.writeFileSync(f, was.replace(String(s.port), String(s.port + 1))); fs.rmSync(state, { recursive: true, force: true }); fs.mkdirSync(state); const r = hook("pre-write", { hook_event_name: "PreToolUse", tool_name: `mcp__mendix__${tool}`, tool_input: write, tool_use_id: "t" }); assert.match(r.out, /"deny"/, `it wasn't refused: ${r.out}`); return { said: r.out.slice(0, 400) }; }
      finally { fs.writeFileSync(f, was); }
    });
    await check("commit", async () => {
      const ask = (more) => { const r = hook("guard-handlers", { hook_event_name: "PreToolUse", tool_name: "mcp__mendix__execute_handler", tool_input: { name: "vc_commit", payload: { message: "proof" } }, ...more }); assert.equal(r.status, 0, r.out); return r; };
      assert.match(ask({ agent_id: "a", agent_type: "helper" }).out, /"deny"/, "it let a helper agent commit, which it never may");
      const r = ask({}), { fact } = await import("../../../../plugins/mendix-agentic/lib/studio-pro-versions.mjs");
      assert.equal(!/"deny"/.test(r.out), fact(s.version, "directCommit") === true, r.out); return { said: r.out.slice(0, 400) || "let through" };
    });
  },
};

// ---- these take the mouse ----
export const nanoflows = {
  id: "nanoflows", title: "Turning a microflow into a nanoflow and back", screen: true,
  checks: { there: "A microflow becomes a nanoflow", back: "And a microflow again, with its steps" },
  async run({ s, w }, check) {
    const N = "MyFirstModule.ZZ_PV_Conv", tool = path.join(SUITE, "skills/mendix-nanoflows/convert-flow.mjs"), to = (k) => { const r = s.node(tool, ["--app-dir", s.dir, N, k], { timeout: 600 }); assert.equal(r.status, 0, r.out); return r.out.split("\n").filter(Boolean).at(-1); };
    await s.model.create({ ...(await fresh(s, w, TARGET)), name: "ZZ_PV_Conv" }, "MyFirstModule"); const steps = (u) => u.objectCollection.objects.map((o) => o.action?.$Type ?? o.$Type).sort(), before = steps(await w.unit(MF, N)); await wait(8);
    const ok = await check("there", async () => { const said = to("nanoflow"); assert.ok(await w.unit("Microflows$Nanoflow", N), "no nanoflow in the model"); assert.equal(await w.unit(MF, N), null, "the microflow is still there"); return { said }; });
    await check("back", async () => { need(ok, "the nanoflow"); const said = to("microflow"); assert.deepEqual(steps(await w.unit(MF, N)), before); return { said }; });
  },
};

export const clash = {
  id: "clash", title: "Two people's changes at once", screen: true,
  checks: { combine: "Work on different things is put together and sent", clash: "Work on the same thing is caught: nothing is sent, the file is named, and my change is still here" },
  async run({ s, w }, check) {
    const u = await w.unit(MF, TARGET), rel = path.join("mprcontents", u.$ID.slice(0, 2), u.$ID.slice(2, 4), `${u.$ID}.mxunit`), file = path.join(s.dir, rel);
    const save = async (text) => { const was = fs.readFileSync(file); await w.documentation(MF, TARGET, text); s.ps(path.join(AUTO, "save-app.ps1"), ["-Mpr", s.mpr, "-StateDir", path.join(s.ws, ".claude/state")]); for (let i = 0; i < 20 && fs.readFileSync(file).equals(was); i++) await wait(1); const now = fs.readFileSync(file); assert.ok(!now.equals(was), "the change never reached the disk"); return now; };
    const noneOpen = (out) => { for (const d of ["rebase-merge", "rebase-apply", "MERGE_HEAD"]) assert.ok(!fs.existsSync(path.join(s.dir, ".git", d)), `a ${d} was left open: ${out}`); };
    await check("combine", async () => {
      await save("mine, alone"); const theirs = colleague(s, "Someone else's file", (d) => put(d, "theirs.txt"));
      const r = vc(s, "commit", "Mine, beside theirs"); assert.equal(r.status, 0, r.out); const now = s.git("rev-parse", "HEAD"); assert.equal(onServer(s), now, `not on the server: ${r.out}`);
      s.git("merge-base", "--is-ancestor", theirs, now); assert.ok(fs.existsSync(path.join(s.dir, "resources", "theirs.txt"))); assert.equal((await w.unit(MF, TARGET)).documentation, "mine, alone"); noneOpen(r.out); return { said: r.out.split("\n").slice(-2).join(" | ") };
    });
    await check("clash", async () => {
      const bytes = await save("theirs"); await save("mine"); const theirs = colleague(s, "The same microflow", (d) => fs.writeFileSync(path.join(d, rel), bytes));
      const r = vc(s, "commit", "Mine, against theirs"); assert.notEqual(r.status, 0, `it went through: ${r.out}`); assert.match(r.out, /CLASH/, r.out); assert.match(r.out, /SUB_Order_Target|mxunit/, `it doesn't name what clashed: ${r.out}`);
      assert.equal(onServer(s), theirs, "something was sent"); noneOpen(r.out); assert.equal((await w.unit(MF, TARGET)).documentation, "mine", "my change is gone"); return { said: r.out.split("\n").filter((l) => /CLASH|Sign In|first try/.test(l)).join(" | ") };
    });
  },
};

// Two more copies of the test app, made here and deleted here. The second is opened beside the first by the suite's own
// launcher, from a workspace of its own, as a project is; the third names the first's port and must be refused.
export const together = {
  id: "together", title: "Two apps open at once", screen: true,
  checks: { beside: "The suite's own launcher opens a second app beside the first", own: "Each keeps its own port and its own app", taken: "An app whose port is taken isn't opened, and both apps still answer as themselves", swapped: "With the other app's Studio Pro on this app's port, the suite's commit and push over the connection send nothing; on its own port they go through", after: "The first still answers when the second is closed", first: "The second still answers, as itself, when the first is closed" },
  async run({ s, w }, check) {
    const no = (text) => Object.assign(new Error(text), { facts: { sideBySide: false } });
    // a change made only in the first app is read in the first and not in the second, both ways in, and the suite finds each on its own port
    const themselves = async (b) => {
      const text = `only in the first ${Date.now()}`; await w.documentation(MF, TARGET, text); await wait(3);
      const got = { first: await s.textIn(s.first, MF, TARGET), second: await s.textIn(b, MF, TARGET) };
      if (Object.values(got.first).some((v) => v !== text) || Object.values(got.second).some((v) => v === text)) throw no(`a change made only in the first app reads as ${JSON.stringify(got)}`);
      for (const o of [s.first, b]) itself(o);
      return text;
    };
    const itself = (o) => {
      const r = s.whichApp(o); if (r.status === 0 && /^PROVEN$/m.test(r.out)) return;
      // only its own words are a no: it also ends with 1 when it breaks off, and that says nothing about the app
      if (/^WRONG APP/m.test(r.out)) throw no(`${o.app} on port ${o.port}: ${r.out}`);
      if (r.status === 0) throw new Error(`which-app.mjs ended well without saying PROVEN for ${o.app} on port ${o.port}: ${r.out.slice(-600)}`);
      throw new NotRun(`which app is on port ${o.port} couldn't be told: ${r.out.slice(-600)}`);
    };
    // closed by the close, not found gone: "not open" is an app that ended by itself, a crash with the other one open
    const closed = (said, app) => { assert.match(said, /^(discarded and )?closed: /m, `${app} wasn't closed, it was gone already: ${said}`); return said.split("\n").at(-1); };
    // ended from here, or no answer in time, may only be slow; Windows not saying whose port it is says nothing either
    const unsure = (out) => /ETIMEDOUT|GB of memory is free|MCP server on \d+ didn't answer with the app open|listener table couldn't be read, so whether port|Timed out after \d+ s \(lock wait|held its launch lock/.test(out);
    try {
      const [b, c] = s.makeOthers();
      const openSecond = async () => {
        const r = await s.openAsProject(b), said = r.out.slice(-1200);
        if (r.status === 0 && !s.heldOpen(b)) throw new Error(`the launcher ended well, but no Studio Pro has ${b.app} open: ${said}`);
        if (r.status === 0) return { said: `the suite's launcher${s.turnedOn ? ", from a copy whose only change is that this version may run side by side," : ""} opened ${b.app} on port ${b.port}` };
        if (unsure(r.out)) throw new NotRun(said);
        // it opened, and its port turned out to be another's: that is the answer, not a failure of the test
        if (/isn't served by the Studio Pro that opened/.test(r.out)) throw Object.assign(new NotPossible(said), { facts: { sideBySide: false } });
        throw new Error(said);
      };
      const beside = await check("beside", openSecond);
      const own = await check("own", async () => { need(beside, "the second app"); await themselves(b); return { said: `ports ${s.port} and ${b.port}, each with its own app (which-app: PROVEN for both)` }; });
      const taken = await check("taken", async () => {
        need(own, "two apps, each its own"); const was = s.portNow(), r = await s.openAsProject(c), said = r.out.slice(-1200);
        assert.notEqual(r.status, 0, `it was opened though port ${c.port} is ${s.app}'s: ${said}`);
        if (/ETIMEDOUT|held its launch lock/.test(r.out)) throw new NotRun(said);
        const why = r.out.match(new RegExp(`REFUSE\\s+(port ${c.port} is already listening[^\\r\\n]*)`))?.[1]; assert.ok(why, `it wasn't refused over its port: ${said}`);
        assert.equal(s.heldOpen(c), false, `${c.app} is open all the same`);
        // the setting is one for every Studio Pro of the version, so another that is open (Titan Time's) may write its own port
        // there meanwhile; the refused launch could only have written the port of the app it was opening
        const now = s.portNow(), other = now !== was && now !== c.port ? `; the version's port setting went from ${was} to ${now} meanwhile, which isn't ${c.app}'s port, so another Studio Pro of the version wrote it` : "";
        if (!other) assert.equal(s.portNow(), was, "the refused launch changed Studio Pro's port setting");
        await themselves(b); return { said: `refused: ${why.slice(0, 200)}; both apps still answer as themselves${other}` };
      });
      // SPB-300: the settings, and the connection a session here uses, name the port of the other app's Studio Pro, as when two swapped
      await check("swapped", async () => {
        need(own, "two apps, each its own"); if (fact(s.version, "directCommit") !== true) throw new NotPossible(`the suite commits through Studio Pro's window on ${s.version}, which goes by the app's lock file`);
        const f = path.join(s.ws, ".claude", "mendix-project.json"), was = fs.readFileSync(f, "utf8"), mcp = path.join(s.ws, ".mcp.json"), mine = fs.existsSync(mcp) ? fs.readFileSync(mcp, "utf8") : null, heads = () => [s.dir, b.dir].map((d) => execFileSync("git", ["-C", d, "rev-parse", "HEAD"], { encoding: "utf8" }).trim());
        const servers = () => [s.remote, b.remote].map((d) => execFileSync("git", ["-C", d, "rev-parse", "main"], { encoding: "utf8" }).trim()), before = [heads(), servers()], said = [];
        for (const d of [s.dir, b.dir]) put(d, "swapped.txt");
        const refused = (r) => { assert.notEqual(r.status, 0, r.out); assert.match(r.out, new RegExp(`port ${b.port} is served by another Studio Pro`), r.out); assert.deepEqual([heads(), servers()], before, r.out); said.push(r.out.match(/(?:REFUSED|BLOCKED): [^\n]*?Nothing was \w+/)?.[0] ?? r.out.slice(-300)); };
        try {
          fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(was), mcpPort: b.port }, null, 1)); fs.writeFileSync(mcp, JSON.stringify({ mcpServers: { mendix: { type: "http", url: `http://localhost:${b.port}/mcp` } } })); refused(vcOnce(s, "commit", "Proof commit on the other app's port"));
          const claude = (name, payload) => { const g = s.node(path.join(SUITE, "hooks/guard-handlers.mjs"), [], { input: JSON.stringify({ session_id: "prove-version", cwd: s.ws, hook_event_name: "PreToolUse", tool_name: "mcp__mendix__execute_handler", tool_use_id: "swapped", tool_input: { name, payload } }) }); assert.match(g.out, /"deny"/, g.out); refused({ ...g, status: 1 }); };
          claude("vc_commit", { message: "Proof commit on the other app's port" });
          s.git("commit", "-q", "--allow-empty", "-m", "Made earlier, to be pushed"); before[0][0] = heads()[0]; claude("vc_push", {}); refused(vcOnce(s, "push"));
        } finally { fs.writeFileSync(f, was); fs.rmSync(mcp, { force: true }); if (mine !== null) fs.writeFileSync(mcp, mine); }
        const r = vcOnce(s, "commit", "Proof commit on its own port"); assert.equal(r.status, 0, r.out); assert.equal(heads()[0], servers()[0], r.out); assert.notEqual(heads()[0], before[0][0]); assert.deepEqual([heads()[1], servers()[1]], [before[0][1], before[1][1]], "the other app was committed");
        return { said: `${said.join(" | ")}. On its own port: ${r.out.trim().split("\n").slice(-3).join(" ")}` };
      });
      const after = await check("after", async () => { need(own, "two apps, each its own"); const said = closed(s.close(b.app, ["-Config", b.config]), b.app); await s.connect(); assert.match(await s.call("list_modules", {}), /MyFirstModule/); return { said }; });
      // the other way round, with the second opened again beside the first. Last, so nothing after it needs the first
      await check("first", async () => {
        need(after, "the second closed and the first answering"); await openSecond(); const text = await themselves(b), said = closed(s.aside(), s.app);
        assert.ok(s.heldOpen(b), `${b.app} went with it: ${said}`); const got = await s.textIn(b, MF, TARGET);
        if (Object.values(got).some((v) => v === text)) throw no(`with the first closed, the second reads the first's change: ${JSON.stringify(got)}`);
        itself(b); return { said: `${said}; ${b.app} still answers on port ${b.port}, as itself`, ...(taken && { facts: { sideBySide: true } }) };
      });
    } finally { s.dropOthers(); }
  },
};
