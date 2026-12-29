// The page guard on pages changed by a script (lisp_run_script, 11.17 and 11.18) and by ped_update_document (before 11.17): the before-record, the comparison
// after, the put-back, and what is refused. The hooks run as Claude Code runs them, against a stand-in for Studio Pro.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pageWrites } from "../lib/lisp.mjs";
import { unchecked } from "../hooks/model-preflight.mjs";
import { asOperations, scriptOperations, titleRefusal } from "../skills/studio-pro-authoring/scripts/lib/page-title.mjs";
import { ownBack } from "../skills/studio-pro-authoring/scripts/lib/page-own.mjs";
import { applyPatches, stable } from "../skills/studio-pro-authoring/scripts/lib/page-revert.mjs";
import { compareFacts, extractFacts } from "../skills/studio-pro-authoring/scripts/lib/page-facts.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const FIX = JSON.parse(fs.readFileSync(new URL("./fixtures/studio-pro-11.18/page-nanoflow-button.json", import.meta.url), "utf8"));
const page = () => structuredClone(FIX), widgets = (p) => p.layoutCall.arguments[0].widgets, btn = (p) => widgets(p).find((w) => w.name === "btnNano");
const MF = { $Type: "Pages$MicroflowClientAction", microflowSettings: { $Type: "Pages$MicroflowSettings", microflow: "MyFirstModule.ACT_Other" } };

test("pageWrites: every page a script updates or deletes, and nothing for a script that touches none", () => {
  const p = (s) => { const r = pageWrites(s); return r.unclear ? "unclear" : [...r.pages.map((x) => x.name + (x.deleted ? " deleted" : "")), ...r.others.map((x) => `other ${x.name}`)].join(","); };
  for (const [script, want] of [
    [`(update Pages$Page Shop.A (set (id "1") :url "x"))`, "Shop.A"],
    [`(update "Pages$Page" "Shop.A" (remove (id "1"))) (update Pages$Page Shop.B (remove (id "2"))) (update Pages$Page Shop.A (remove (id "3")))`, "Shop.A,Shop.B"],
    [`(update Pages$Page Shop.A (let ((b (ActionButton "x"))) (insert (into (id "1") widgets) b)))`, "Shop.A"],
    [`(delete-document Pages$Page Shop.A)`, "Shop.A deleted"],
    [`(delete-document Pages$Page Shop.A) (create Pages$Page Shop "" (Page "A")) (update Pages$Page Shop.A (set (id "1") :url "x"))`, "Shop.A"],
    [`(update Pages$Snippet Shop.S (remove (id "1"))) (update Pages$Layout Shop.L (remove (id "1")))`, "other Shop.S,other Shop.L"],
    // which page can't be told
    [`(update Pages$Page nil (remove (id "1")))`, "unclear"],
    [`(let ((n Shop.A)) (update Pages$Page n (remove (id "1"))))`, "unclear"],
    [`(let ((t Pages$Page)) (update t Shop.A (remove (id "1"))))`, "unclear"],
    [`(update Pages$Page (name-of x) (remove (id "1")))`, "unclear"],
    [`(rewrite Pages$Page Shop.A)`, "unclear"],
    [`(let ((u update)) (u Pages$Page Shop.A (remove (id "1"))))`, "unclear"],
    [`(let ((b "A")) (create Pages$Page Shop "" (Page b)) (update Pages$Page Shop.B (remove (id "1"))))`, "unclear"],
    [`(update Pages$Page Shop/../x.b (remove (id "1")))`, "unclear"],
    [`(update Pages$Page Shop.A (remove (id "1"))) ; tidy`, "unclear"],
    [`(update Pages$Page Shop.A (remove (id "1"))`, "unclear"],
    // no page touched: nothing asked of it, however odd it is
    [`(read (Pages$Page Shop.A :depth 8)) (describe Pages$Page) (check-errors :type Pages$Page)`, ""],
    [`(create Pages$Page Shop "" (Page "A"))`, ""],
    [`(let ((b "A")) (create Pages$Page Shop "" (Page b)))`, ""],
    [`(let ((b "Pages$Page")) (update Microflows$Microflow Shop.ACT_A (set (id "1") :documentation "Pages$Page")))`, ""],
    [`(read (Pages$Page Shop.A)) (update Microflows$Microflow Shop.ACT_A (remove (id "1")))`, ""],
    [`(create Microflows$Microflow Shop "" (Microflow "X" :objects ((ActionActivity (ShowPageAction (Pages$PageSettings :page "Shop.A"))))))`, ""],
    [`(let ((x 1)) (update t n (remove x)))`, ""], [`(rename Microflows$Microflow Shop.A "B")`, ""], [`(update Microflows$Microflow`, ""], ["", ""],
  ]) assert.equal(p(script), want, script);
});

test("who may open a page is compared", () => {
  const now = page(); now.allowedRoles = ["MyFirstModule.Other"];
  assert.match(compareFacts(extractFacts(page()), extractFacts(now)).map((f) => `${f.kind} ${f.text}`).join(), /VISIBILITY \(page\).*MyFirstModule\.Other/);
});

// A workspace whose Studio Pro is a stand-in here: pages held in memory. ped: the connection from before 11.17, whose
// ped_read_document answers a path from `own`.
async function world({ ped = false, delTool = false } = {}) {
  const box = fs.mkdtempSync(path.join(os.tmpdir(), "mx-pgs-")), ws = path.join(box, "ws"), app = path.join(ws, "app"), git = (...a) => execFileSync("git", a, { stdio: "ignore" });
  fs.mkdirSync(path.join(ws, ".claude"), { recursive: true });
  git("init", "-q", "-b", "main", app); fs.writeFileSync(path.join(app, "Demo.mpr"), "x");
  git("-C", app, "config", "user.email", "t@example.com"); git("-C", app, "config", "user.name", "T"); git("-C", app, "add", "-A"); git("-C", app, "commit", "-qm", "one");
  git("clone", "-q", "--bare", app, path.join(ws, "server.git")); git("-C", app, "remote", "add", "origin", path.join(ws, "server.git")); git("-C", app, "fetch", "-q"); git("-C", app, "branch", "-u", "origin/main");
  const pages = {}, own = {}, calls = [], sent = [];
  // a script's read of a page's own settings, and where a page is
  const q = JSON.stringify, lisp = (script) => {
    const [, what, n] = /^\((read \(Pages\$Page|find-document Pages\$Page) (\S+?)(?: :depth 4)?\)+$/.exec(script) ?? [], o = own[n];
    if (what?.startsWith("find") && !n.includes(".")) return `(${q(`(documents ${Object.keys(own).filter((p) => p.startsWith(`${n}.`)).map((p) => `(${p} "Orders/Edit")`).join(" ")})`)})`;
    if (!o) return `(${q(`error: there is no Pages$Page named ${n}`)})`;
    return `(${q(`(read-result (Pages$Page ${n} :depth 4) (Page (id ${q(o.id)}) ${q(n.split(".")[1])} ${q(o.url)} ${o.width} (Appearance (id "ap") ${q(o.class)} "{}") (${o.close ?? "CancelChangesClientAction"} (id "cl") true) ()${o.ids ? ` (Texts$Text (id "32c3") (${o.ids.map(([i, c, x]) => `(Texts$Translation (id ${q(i)}) ${q(c)} ${q(x)})`).join(" ")}))` : ""}))
(stored-element-shapes ((signature Pages$Page (name url popupWidth appearance popupOnCloseAction variables${o.ids ? " title" : ""}))${o.ids ? " (signature Texts$Text (translations)) (signature Texts$Translation (languageCode text))" : ""} (signature Pages$Appearance (class designProperties)) (signature Pages$CancelChangesClientAction (closePage))))`)})`;
  };
  const server = http.createServer((req, res) => {
    let body = ""; req.on("data", (d) => (body += d)); req.on("end", () => {
      const m = body ? JSON.parse(body) : {}, a = m.params?.arguments ?? {}; let result = {};
      if (m.method === "tools/list") result = { tools: [{ name: ped ? "ped_read_document" : "lisp_run_script" }, { name: "pg_read_page" }, { name: "pg_patch_page" }, ...(delTool ? [{ name: "ped_delete_document" }] : [])] };
      if (m.method === "tools/call") {
        calls.push(m.params.name); if (a.script) sent.push(a.script);
        const p = pages[`${a.moduleName}.${a.pageName}`];
        const at = (path) => path.split("/").filter(Boolean).reduce((v, k) => v?.[k], own[a.documentName]);
        result = { content: [{ type: "text", text: m.params.name === "ped_read_document" ? JSON.stringify({ results: a.paths.map((path) => (at(path) === undefined ? { path, error: "no such property" } : { path, result: at(path) })) }) : m.params.name === "pg_read_page" ? (typeof p === "string" ? p : p ? JSON.stringify(p) : "Page not found")
          : lisp(a.script) }] };
      }
      res.setHeader("content-type", "application/json"); res.end(m.id ? JSON.stringify({ jsonrpc: "2.0", id: m.id, result }) : "");
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "Demo", checkout: "app", mpr: "Demo.mpr", mcpPort: server.address().port, studioProVersion: "11.18.0" }));
  const env = { ...process.env, CLAUDE_PROJECT_DIR: ws, CLAUDE_CONFIG_DIR: box, LOCALAPPDATA: path.join(box, "l"), CLAUDE_CODE_ENTRYPOINT: "cli", MENDIX_AUTONOMOUS_RUN: "" };
  const node = (args, input) => new Promise((resolve, reject) => {
    const c = spawn(process.execPath, args, { env, cwd: ws }); let out = "", err = "";
    c.stdout.on("data", (d) => (out += d)); c.stderr.on("data", (d) => (err += d)); c.on("error", reject); c.on("close", (code) => resolve({ code, out, err })); c.stdin.end(input ?? "");
  });
  const hook = async (file, tool, input, id, ev = "PreToolUse") => {
    const r = await node([path.join(ROOT, "hooks", file)], JSON.stringify({ hook_event_name: ev, session_id: "s", tool_use_id: id, cwd: ws, tool_name: `mcp__mendix__${tool}`, tool_input: input }));
    assert.equal(r.code, 0, r.err); return r.out ? JSON.parse(r.out).hookSpecificOutput : {};
  };
  return { ws, pages, own, calls, sent, node, hook, records: (n) => { try { return fs.readdirSync(path.join(ws, ".claude", "state", "pages", n)).filter((f) => !f.endsWith(".after.json")).map((f) => path.join(ws, ".claude", "state", "pages", n, f)); } catch { return []; } },
    done: () => { server.close(); fs.rmSync(box, { recursive: true, force: true }); } };
}

test("a script that changes pages: each kept before, compared after, put back; an unclear one refused; others left alone", async () => {
  const w = await world();
  try {
    const guard = path.join(ROOT, "skills", "studio-pro-authoring", "scripts", "page-guard.mjs");
    const script = `(update Pages$Page M.P (set (id "04e3") :action (NoClientAction))) (update Pages$Page M.Q (remove (id "1")))`;
    w.pages["M.P"] = page(); w.pages["M.Q"] = page();
    const pre = await w.hook("pre-write.mjs", "lisp_run_script", { script }, "t1");
    assert.notEqual(pre.permissionDecision, "deny", pre.permissionDecisionReason);
    assert.deepEqual([w.records("M.P").length, w.records("M.Q").length], [1, 1]);
    btn(w.pages["M.P"]).action = MF; widgets(w.pages["M.Q"]).pop();
    for (const ev of ["PostToolUse", "PostToolUseFailure"]) {
      const said = (await w.hook("after-page-write.mjs", "lisp_run_script", { script }, "t1", ev)).additionalContext;
      assert.match(said, /Page check on M\.P[\s\S]*ACTION: btnNano[\s\S]*ZZ_NACT[\s\S]*ACT_Other[\s\S]*Page check on M\.Q[\s\S]*LOST/);
    }
    for (const [n, op] of [["M.P", "replace"], ["M.Q", "add"]]) {
      const back = await w.node([guard, "revert", w.records(n)[0]]), { patches } = JSON.parse(back.out.trim().split("\n").at(-1));
      assert.deepEqual(patches.map((o) => o.op), [op], back.err); assert.equal(stable(applyPatches(w.pages[n], patches)), stable(page()));
    }
    w.pages["M.P"] = page(); assert.match((await w.node([guard, "revert", w.records("M.P")[0]])).out, /already matches/);

    // a delete: the record stays, and says so
    const del = { script: "(delete-document Pages$Page M.Q)" };
    await w.hook("pre-write.mjs", "lisp_run_script", del, "t2"); delete w.pages["M.Q"];
    assert.match((await w.hook("after-page-write.mjs", "lisp_run_script", del, "t2", "PostToolUse")).additionalContext, /M\.Q is gone, as this write asked/);

    const no = await w.hook("pre-write.mjs", "lisp_run_script", { script: "(let ((n M.P)) (update Pages$Page n (remove (id \"1\"))))" }, "t3");
    assert.equal(no.permissionDecision, "deny"); assert.match(no.permissionDecisionReason, /which page can't be told.*nothing was sent.*\(update Pages\$Page Module\.Page/s);
    assert.match((await w.hook("pre-write.mjs", "lisp_run_script", { script: "(update Pages$Snippet M.S (remove (id \"1\")))" }, "t4")).additionalContext, /No before-record of M\.S \(Pages\$Snippet\)/);

    // a script that touches no page reads none, before or after
    w.calls.length = 0; const mf = { script: "(update Microflows$Microflow M.ACT (remove (id \"1\")))" };
    assert.notEqual((await w.hook("pre-write.mjs", "lisp_run_script", mf, "t5")).permissionDecision, "deny");
    // when it went out, for the wait on a slow write (lib/mpr-settle.mjs); the one refused above never did
    const sent = fs.readFileSync(path.join(w.ws, ".claude", "state", "sent.log"), "utf8"); assert.match(sent, /^t5\t\d+$/m); assert.doesNotMatch(sent, /^t3\t/m);
    assert.deepEqual(await w.hook("after-page-write.mjs", "lisp_run_script", mf, "t5", "PostToolUse"), {});
    // a write that can't be put in the list of what owes a check, nor beside it: Claude is told what it owes (SPB-329)
    const full = `data:text/javascript,${encodeURIComponent('import fs from "node:fs"; const was = fs.writeFileSync; fs.writeFileSync = (f, ...a) => { if (/ledger/.test(f)) throw Object.assign(new Error("disk full"), { code: "ENOSPC" }); return was(f, ...a); };')}`;
    const lost = JSON.parse((await w.node(["--import", full, path.join(ROOT, "hooks", "pre-write.mjs")], JSON.stringify({ hook_event_name: "PreToolUse", session_id: "s", tool_use_id: "t6", cwd: w.ws, tool_name: "mcp__mendix__lisp_run_script", tool_input: mf }))).out).hookSpecificOutput;
    assert.notEqual(lost.permissionDecision, "deny"); assert.match(lost.additionalContext, /ledger\.json: disk full.*The whole app owes one: run the error check over all of it/);
    assert.deepEqual(w.calls, []);
  } finally { w.done(); }
});

test("every write tool that can change a page runs the page check after a call, a failed one too", () => {
  const h = JSON.parse(fs.readFileSync(path.join(ROOT, "hooks", "hooks.json"), "utf8")).hooks;
  for (const ev of ["PostToolUse", "PostToolUseFailure"]) {
    const m = h[ev].find((g) => g.hooks.some((x) => x.command.includes("after-page-write"))).matcher;
    for (const t of ["pg_patch_page", "ped_update_document", "lisp_run_script"]) assert.ok(new RegExp(m).test(`mcp__mendix__${t}`), `${ev} ${t}`);
  }
});

const GUARD = path.join(ROOT, "skills", "studio-pro-authoring", "scripts", "page-guard.mjs");
const OWN = () => ({ id: "aa3d", url: "", width: 0, class: "" });
const jsons = (out) => out.split("\n").filter((l) => l.startsWith("{")).map((l) => JSON.parse(l));

test("the page's own settings a script changes: kept, compared and put back, also the ones pg_read_page leaves out", async () => {
  const w = await world();
  try {
    w.pages["M.P"] = page(); w.own["M.P"] = OWN();
    const script = `(update Pages$Page M.P (set (id "aa3d") :url "a" :popupWidth 300))`;
    await w.hook("pre-write.mjs", "lisp_run_script", { script }, "o1");
    Object.assign(w.pages["M.P"], { popupWidth: 300, excluded: true, url: 'say "a"' }); // 11.18's read has an address only when there is one
    w.pages["M.P"].appearance.class = "zz"; Object.assign(w.own["M.P"], { url: "say \"a\"", width: 300, class: "zz" });
    const said = (await w.hook("after-page-write.mjs", "lisp_run_script", { script }, "o1", "PostToolUse")).additionalContext;
    for (const k of ["url was \"\"", "popupWidth was 0, now 300", "excluded was false, now true", "appearance.class was \"\", now \"zz\""]) assert.ok(said.includes(`PAGE: the page's own ${k}`), `${k}: ${said}`);
    assert.ok(!/exactly/.test(said));
    // pg_patch_page puts back what pg_read_page gives, a script the rest
    const [own, patch] = jsons((await w.node([GUARD, "revert", w.records("M.P")[0]])).out);
    assert.equal(own.script, '(update Pages$Page M.P (set (id "aa3d") :url "" :popupWidth 0))');
    assert.deepEqual(patch.patches.map((o) => o.path), ["/appearance/class", "/excluded"]); // never the whole page, which wouldn't clear the address
    w.pages["M.P"] = page();
    const only = (await w.node([GUARD, "revert", w.records("M.P")[0]])).out;
    assert.match(only, /changed again after the write/); // half put back: said, not hidden
    assert.deepEqual(jsons((await w.node([GUARD, "revert", w.records("M.P")[0], "--over-later-changes"])).out), [{ script: '(update Pages$Page M.P (set (id "aa3d") :url "" :popupWidth 0))' }]);
    w.own["M.P"] = OWN(); assert.match((await w.node([GUARD, "revert", w.records("M.P")[0]])).out, /already matches/);
    // not readable: said before the write, and the page itself is kept
    delete w.own["M.P"]; assert.match((await w.hook("pre-write.mjs", "lisp_run_script", { script }, "o2")).additionalContext, /M\.P is kept, but not its own settings.*won't cover them/);
  } finally { w.done(); }
});

test("ownBack: 11.17's page, whose read has none of its own settings", () => {
  const was = { $Type: "Pages$Page", $id: "r", name: "P", url: "it's \"a\"", autofocus: "Off", excluded: false, appearance: { $Type: "Pages$Appearance", $id: "a1", class: "x", designProperties: "{}" }, popupOnCloseAction: { $Type: "Pages$CancelChangesClientAction", $id: "c1", closePage: true }, other: [1] };
  const now = { ...was, $id: "r2", name: "Q", url: "", excluded: true, appearance: { ...was.appearance, $id: "a2", class: "y", designProperties: "{1}" }, popupOnCloseAction: { $Type: "Pages$NoClientAction", $id: "c2" }, other: [] };
  const b = ownBack("M.Q", was, now, { title: "", widgets: [] });
  assert.equal(b.script, '(update Pages$Page M.Q (set (id "a2") :class "x") (set (id "r2") :name "P" :url "it\'s \\"a\\"" :excluded false :popupOnCloseAction (Pages$CancelChangesClientAction :closePage true)))');
  assert.deepEqual(b.hand.map((h) => h.split(" ")[0]), ["appearance.designProperties", "other"]);
  assert.deepEqual(ownBack("M.P", was, { ...was, $id: "other" }, {}), { script: null, hand: [], values: ["name", "url", "autofocus", "excluded"] });
});

test("a page renamed by a script is followed, and its name put back", async () => {
  const w = await world();
  try {
    w.pages["M.P"] = page(); w.own["M.P"] = OWN(); w.pages["M.Same"] = page(); w.own["M.Same"] = { ...OWN(), id: "bb" };
    const s = { script: `(update Pages$Page M.P (set (id "aa3d") :name "Q") (set (id "1") :name "Same"))` };
    await w.hook("pre-write.mjs", "lisp_run_script", s, "r1");
    w.pages["M.Q"] = w.pages["M.P"]; w.own["M.Q"] = w.own["M.P"]; delete w.pages["M.P"]; delete w.own["M.P"]; widgets(w.pages["M.Q"]).pop();
    assert.match((await w.hook("after-page-write.mjs", "lisp_run_script", s, "r1", "PostToolUse")).additionalContext, /renamed M\.P to M\.Q[\s\S]*LOST[\s\S]*name was "P", now "Q"/);
    const [own, patch] = jsons((await w.node([GUARD, "revert", w.records("M.P")[0]])).out);
    assert.equal(own.script, '(update Pages$Page M.Q (set (id "aa3d") :name "P"))'); assert.equal(patch.pageName, "P");
    // gone, and no page of the script's names is it
    w.pages["M.P"] = page(); w.own["M.P"] = OWN(); await w.hook("pre-write.mjs", "lisp_run_script", s, "r2"); delete w.pages["M.P"]; w.own["M.Q"].id = "cc";
    assert.match((await w.hook("after-page-write.mjs", "lisp_run_script", s, "r2", "PostToolUse")).additionalContext, /M\.P isn't there any more.*may have been renamed/);
  } finally { w.done(); }
});

test("a delete goes ahead only with the page kept, or when there is no such page", async () => {
  const w = await world(), del = { script: "(delete-document Pages$Page M.P)" };
  try {
    for (const answer of ["Error executing tool pg_read_page: Studio Pro is busy", "Error executing tool pg_read_page: Unknown error", "Studio Pro does not exist in this state", '{"title":"cut']) {
      w.pages["M.P"] = answer; const n = w.calls.length;
      const no = await w.hook("pre-write.mjs", "lisp_run_script", del, "d"); assert.equal(no.permissionDecision, "deny", answer); assert.ok(no.permissionDecisionReason.includes(answer.slice(0, 40)), answer); assert.ok(w.calls.length > n);
      const up = await w.hook("pre-write.mjs", "lisp_run_script", { script: '(update Pages$Page M.P (remove (id "1")))' }, "u"); assert.notEqual(up.permissionDecision, "deny"); assert.match(up.additionalContext, /No before-record of M\.P/, answer);
    }
    // deleted and made again in one script: still a delete
    assert.equal((await w.hook("pre-write.mjs", "lisp_run_script", { script: `${del.script} (create Pages$Page M "" (Page "P")) (update Pages$Page M.P (remove (id "1")))` }, "d")).permissionDecision, "deny");
    delete w.pages["M.P"]; assert.notEqual((await w.hook("pre-write.mjs", "lisp_run_script", del, "d")).permissionDecision, "deny");
  } finally { w.done(); }
});

test("putting back a deleted page: made again in its folder, then filled; a long name is known as gone too", async () => {
  const w = await world(), N = "M.Order_NewEdit_With_A_Long_Name", del = { script: `(delete-document Pages$Page ${N})` };
  try {
    w.pages[N] = page(); w.own[N] = { ...OWN(), url: "orders" };
    await w.hook("pre-write.mjs", "lisp_run_script", del, "x"); delete w.pages[N]; delete w.own[N];
    assert.match((await w.hook("after-page-write.mjs", "lisp_run_script", del, "x", "PostToolUse")).additionalContext, /is gone, as this write asked/);
    const file = w.records(N)[0], one = (await w.node([GUARD, "revert", file])).out, [make] = jsons(one);
    assert.match(one, /isn't there. Make it again/); assert.match(make.script, /^\(create Pages\$Page M "Orders\/Edit" \(Page "Order_NewEdit_With_A_Long_Name" .*:allowedRoles \("MyFirstModule\./);
    assert.deepEqual(pageWrites(make.script).pages, []);
    // made again, empty: filled without asking; with something in it, not
    const empty = page(); empty.layoutCall.arguments = []; empty.title.translations = [["en_US", "x"]];
    w.pages[N] = empty; w.own[N] = OWN();
    const [own, patch] = jsons((await w.node([GUARD, "revert", file])).out);
    assert.match(own.script, /:url "orders"/); assert.equal(stable(applyPatches(empty, patch.patches)), stable(page()));
    w.pages[N] = page(); widgets(w.pages[N]).pop();
    const no = await w.node([GUARD, "revert", file]); assert.equal(no.code, 1); assert.match(no.out, /made after the delete, and it holds/); assert.deepEqual(jsons(no.out), []);
  } finally { w.done(); }
});

test("a put-back stops when the page changed again after that write", async () => {
  const w = await world(), s = { script: '(update Pages$Page M.P (remove (id "1")))' };
  try {
    w.pages["M.P"] = page(); w.own["M.P"] = OWN();
    await w.hook("pre-write.mjs", "lisp_run_script", s, "l1"); widgets(w.pages["M.P"]).pop(); await w.hook("after-page-write.mjs", "lisp_run_script", s, "l1", "PostToolUse");
    const file = w.records("M.P")[0]; assert.equal(jsons((await w.node([GUARD, "revert", file])).out).length, 1);
    w.pages["M.P"].title.translations[0][1] = "SOMEONE'S TITLE"; widgets(w.pages["M.P"]).push({ $Type: "Pages$DynamicText", name: "txtLater" }); w.own["M.P"].url = "later";
    for (const extra of [[], ["--root"]]) {
      const no = await w.node([GUARD, "revert", file, ...extra]); assert.equal(no.code, 1); assert.deepEqual(jsons(no.out), []);
      assert.match(no.out, /changed again after the write[\s\S]*SOMEONE'S TITLE[\s\S]*url was "", now "later"[\s\S]*txtLater[\s\S]*--over-later-changes/);
    }
    assert.equal(jsons((await w.node([GUARD, "revert", file, "--over-later-changes"])).out).length, 2);
    // a record whose after-read is in the older form, and one with none
    const later = file.replace(/\.json$/, ".after.json"), { page: p } = JSON.parse(fs.readFileSync(later, "utf8"));
    fs.writeFileSync(later, JSON.stringify(p)); assert.equal((await w.node([GUARD, "revert", file])).code, 1);
    fs.rmSync(later); const r = await w.node([GUARD, "revert", file]); assert.match(r.out, /can't be told: its after-record is missing/); assert.equal(jsons(r.out).length, 2);
  } finally { w.done(); }
});

test("a script of very many pages that runs out of time is told to split", () => {
  const src = fs.readFileSync(path.join(ROOT, "hooks", "model-preflight.mjs"), "utf8");
  assert.match(unchecked("x", "This script changes 30 pages").reason, /nothing was written\. This script changes 30 pages If it is refused/); assert.match(unchecked("x").reason, /Try the same write once more\./);
  assert.equal(src.match(/, next\(\)\)\);/g).length, 2);
});

const T = (...l) => ({ $Type: "Texts$Text", translations: l.map(([languageCode, text]) => ({ $Type: "Texts$Translation", languageCode, text })) });
// SPB-317: before 11.17 a page is changed with ped_update_document too
const PED = () => ({ name: "P", title: T(["en_US", "Orders"], ["nl_NL", "Bestellingen"]), documentation: "", url: "orders", popupWidth: 0, popupResizable: true, allowedRoles: ["M.User", "M.Boss"], appearance: { class: "a", style: "" } });
const upd = (operations, documentName = "M.P", documentType = "Pages$Page") => ({ documentType, documentName, operations });
const set = (path, value) => ({ path, operation: { type: "set", value } });
// a page as pg_read_page gives it there: without those
const pedPage = () => { const p = page(); for (const k of Object.keys(PED())) delete p[k]; p.title = "Orders"; return p; };

test("a page changed with ped_update_document: kept before, compared after, put back", async () => {
  const w = await world({ ped: true });
  try {
    w.pages["M.P"] = pedPage(); w.own["M.P"] = PED();
    const ops = upd([set("/url", "x")]);
    const pre = await w.hook("pre-write.mjs", "ped_update_document", ops, "p1"); assert.notEqual(pre.permissionDecision, "deny", pre.permissionDecisionReason); assert.doesNotMatch(pre.additionalContext ?? "", /own settings/);
    assert.equal(w.records("M.P").length, 1); assert.deepEqual(JSON.parse(fs.readFileSync(w.records("M.P")[0], "utf8")).operations, ops.operations);
    btn(w.pages["M.P"]).action = MF; widgets(w.pages["M.P"]).shift();
    Object.assign(w.own["M.P"], { url: "x", popupWidth: 640, allowedRoles: ["M.User", "M.New"], appearance: { class: "b", style: "" }, title: T(["en_US", "Orders"], ["nl_NL", "Anders"]) });
    for (const ev of ["PostToolUse", "PostToolUseFailure"]) {
      const said = (await w.hook("after-page-write.mjs", "ped_update_document", ops, "p1", ev)).additionalContext;
      for (const re of [/Page check on M\.P/, /LOST/, /ACTION: btnNano[\s\S]*ACT_Other/, /title was "en_US: Orders \| nl_NL: Bestellingen", now "en_US: Orders \| nl_NL: Anders"/, /own url was "orders", now "x"/, /own popupWidth was 0, now 640/, /appearance\.class was "a", now "b"/, /VISIBILITY: \(page\).*M\.Boss, M\.User -> M\.New, M\.User/]) assert.match(said, re);
    }
    const out = (await w.node([GUARD, "revert", w.records("M.P")[0]])).out, sent = jsons(out), patch = sent.pop(), title = ["/title/translations/1/text", { type: "set", value: "Bestellingen" }];
    assert.match(out, /Send each line with ped_update_document, one at a time/); assert.equal(stable(applyPatches(w.pages["M.P"], patch.patches)), stable(pedPage()));
    assert.deepEqual(sent.map((c) => [c.documentName, c.operations[0].path, c.operations[0].operation]), [["/popupWidth", { type: "set", value: 0 }], ["/url", { type: "set", value: "orders" }], ["/appearance/class", { type: "set", value: "a" }],
      ["/allowedRoles", { type: "remove", index: 1 }], ["/allowedRoles", { type: "add", value: "M.Boss" }]].map((x) => ["M.P", ...x]));
    // the title waits: that pg_patch_page call would take its other language again
    assert.match(out, /leaves a page's title in en_US only, and from a shell no check says so\. Once it is sent, run this command again with --over-later-changes/);
    // only its own settings left to put back, then nothing
    w.pages["M.P"] = pedPage(); const rest = jsons((await w.node([GUARD, "revert", w.records("M.P")[0], "--over-later-changes"])).out); assert.equal(rest.length, 6); assert.deepEqual([rest[5].operations[0].path, rest[5].operations[0].operation], title);
    w.own["M.P"] = PED(); assert.match((await w.node([GUARD, "revert", w.records("M.P")[0]])).out, /already matches/);
    assert.match((await w.node([GUARD, "check", "M.P", w.records("M.P")[0]])).out, /No losses/);
  } finally { w.done(); }
});

test("a page renamed with ped_update_document is followed, and its name put back first", async () => {
  const w = await world({ ped: true });
  try {
    w.pages["M.P"] = pedPage(); w.own["M.P"] = PED(); const o = upd([set("/name", "Q"), set("/url", "x")]);
    await w.hook("pre-write.mjs", "ped_update_document", o, "r1");
    w.pages["M.Q"] = w.pages["M.P"]; w.own["M.Q"] = { ...PED(), name: "Q", url: "x" }; delete w.pages["M.P"]; delete w.own["M.P"];
    assert.match((await w.hook("after-page-write.mjs", "ped_update_document", o, "r1", "PostToolUse")).additionalContext, /renamed M\.P to M\.Q[\s\S]*name was "P", now "Q"/);
    assert.deepEqual(jsons((await w.node([GUARD, "revert", w.records("M.P")[0]])).out).map((c) => [c.documentName, c.operations[0].path, c.operations[0].operation.value]), [["M.Q", "/name", "P"], ["M.P", "/url", "orders"]]);
    // a whole-page replace takes the title's other languages and the page's settings along: said, and listed by the next run
    delete w.pages["M.Q"]; delete w.own["M.Q"]; assert.match((await w.node([GUARD, "revert", w.records("M.P")[0]])).out, /without its own settings.*leaves the title in one language\..*run this command again/);
    w.pages["M.P"] = pedPage(); w.own["M.P"] = { ...PED(), allowedRoles: [], title: T(["en_US", "Orders"]) };
    const rest = (await w.node([GUARD, "revert", w.records("M.P")[0], "--over-later-changes"])).out; assert.deepEqual(jsons(rest).map((c) => c.operations[0].operation.value), ["M.User", "M.Boss", { $Type: "Texts$Translation", languageCode: "nl_NL", text: "Bestellingen" }]);
  } finally { w.done(); }
});

test("who sees what: a page changed with ped_update_document is in the check", async () => {
  const w = await world({ ped: true });
  try {
    const at = (...p) => path.join(w.ws, "app", "deployment", ...p), build = (role) => { fs.mkdirSync(at("web", "pages"), { recursive: true }); fs.mkdirSync(at("model"), { recursive: true });
      fs.writeFileSync(at("web", "pages", "M.P.js"), `$widgetId={"p.M.P.btnA$visibility"}, visible={ "name": "_hasSomeRole", "parameters": [{"value": "${role}"}] }`); fs.writeFileSync(at("model", "model.mdp"), "x"); };
    build("HR"); w.pages["M.P"] = pedPage(); w.own["M.P"] = PED();
    await w.hook("pre-write.mjs", "ped_update_document", upd([set("/appearance/class", "x")]), "v1"); build("Everyone");
    const r = await w.node([path.join(ROOT, "skills", "studio-pro-authoring", "scripts", "role-visibility.mjs"), "check", "--since", "2000-01-01", "--allow-stale"]);
    assert.equal(r.code, 1, r.out + r.err); assert.match(r.out, /pages written since[^\n]*M\.P/); assert.match(r.out, /ROLES\s+M\.P :: btnA/);
  } finally { w.done(); }
});

test("ped_update_document on anything but a page reads no page and says nothing new", async () => {
  const w = await world({ ped: true });
  try {
    for (const [name, type] of [["M.ACT", "Microflows$Microflow"], ["M", "DomainModels$DomainModel"], ["M.S", "Pages$Snippet"], ["M.L", "Pages$Layout"], [undefined, "Settings$ProjectSettings"], ["../x", "Pages$Page"]]) {
      const o = upd([set("/title", "x")], name, type), pre = await w.hook("pre-write.mjs", "ped_update_document", o, `n-${type}`);
      assert.notEqual(pre.permissionDecision, "deny", type); assert.doesNotMatch(pre.additionalContext ?? "", /before-record/);
      assert.deepEqual(await w.hook("after-page-write.mjs", "ped_update_document", o, `n-${type}`, "PostToolUse"), {});
    }
    assert.deepEqual(w.calls, []); assert.ok(!fs.existsSync(path.join(w.ws, ".claude", "state", "pages")));
  } finally { w.done(); }
});

test("ped_update_document keeps a data grid's styling: no warning before, and the put-back says how to keep it", async () => {
  const w = await world({ ped: true });
  try {
    const grid = () => { const p = pedPage(); widgets(p).push({ $Type: "CustomWidgets$CustomWidget", name: "dg", widgetId: "com.mendix.widget.web.datagrid.Datagrid", object: { columns: [{ $Type: "CustomWidgets$WidgetObject", content: [{ $Type: "Pages$DynamicText", name: "txtBold", appearance: { class: "", designProperties: { Weight: "Bold" } } }] }] } }); return p; };
    w.pages["M.P"] = grid(); w.own["M.P"] = PED(); const patch = { moduleName: "M", pageName: "P", patches: [] };
    assert.match((await w.hook("pre-write.mjs", "pg_patch_page", patch, "g0")).additionalContext, /txtBold/);
    const o = upd([set("/layoutCall/arguments/0/widgets/0/appearance/class", "x")]);
    assert.doesNotMatch((await w.hook("pre-write.mjs", "ped_update_document", o, "g1")).additionalContext ?? "", /txtBold/);
    widgets(w.pages["M.P"]).shift();
    const file = w.records("M.P").find((f) => fs.readFileSync(f, "utf8").includes('"operations"')); assert.match((await w.node([GUARD, "revert", file])).out, /made with ped_update_document, which keeps that styling.*\/layoutCall\/arguments\/0\/widgets\/0\/appearance\/class/);
  } finally { w.done(); }
});

// SPB-318
const two = () => T(["en_US", "Accounts"], ["nl_NL", "Gebruikers"]), whole = (v) => set("/title", v), en = { $Type: "Texts$Text", text: "People" };
// a connection whose ped_read_document gives this title
const giving = (title) => async () => ({ kind: async () => "documents", json: async () => ({ results: [{ path: "/title", result: title }] }) });

test("which languages a title write drops: named, one translation's own change passes", async () => {
  const drops = (codes) => new RegExp(`drop th\\w+ languages? from the title of M\\.P, with no error: ${codes.map((c) => `${c} \\("\\w+"\\)`).join(", ")}\\. Nothing was sent.*0 is en_US, 1 is nl_NL`), tr = (...l) => T(...l).translations;
  const both = T(["nl_NL", "a"], ["en_US", "b"]), removal = { note: "This write takes nl_NL out of the title of M.P." };
  // ped_update_document: a whole title keeps its `text`, and given translations nothing (11.15.0, 11.16.1). `read`: as pg_read_page gives the title
  for (const read of [two(), "Accounts"]) {
    const say = (...ops) => titleRefusal("M.P", ops, read, giving(two()));
    for (const [ops, lost] of [[[whole(en)], ["nl_NL"]], [[whole("People")], ["nl_NL"]], [[set("title", en)], ["nl_NL"]], [[set("/popupWidth", 3), whole(en)], ["nl_NL"]], [[whole({ ...en, languageCode: "nl_NL" })], ["en_US"]], [[whole({ ...en, languageCode: "de_DE" })], ["en_US", "nl_NL"]],
      [[whole(both)], ["en_US", "nl_NL"]], [[set("/title/translations/1", { languageCode: "de_DE", text: "x" })], ["nl_NL"]], [[set("/title/translations/1/languageCode", "de_DE")], ["nl_NL"]]]) assert.match((await say(...ops)).refuse ?? "", drops(lost), JSON.stringify(ops));
    // one language's text, one more language, or no title at all: without a word
    for (const ops of [[set("/title/translations/0/text", "People")], [set("/title/translations/1/text", "Mensen")], [{ path: "/title/translations", operation: { type: "add", value: { languageCode: "de_DE", text: "Leute" } } }], [set("/layoutCall/arguments/0/widgets/0/title", "x")], []]) assert.deepEqual(await say(...ops), {}, JSON.stringify(ops));
    for (const op of [{ path: "/title/translations", operation: { type: "remove", index: 1 } }, set("/title/translations/1/text", "")]) assert.deepEqual(await say(op), removal);
  }
  // pg_patch_page from 11.16, and with 11.18's pairs: the title, or the whole page, replaces the languages with the ones it holds
  const patch = (title, ...patches) => titleRefusal("M.P", asOperations(patches), title, giving(two()), { tool: "pg_patch_page" }), at = (path, value, op = "replace") => ({ op, path, value });
  for (const [now, form] of [[two(), (...l) => T(...l)], [{ translations: [["en_US", "Accounts"], ["nl_NL", "Gebruikers"]] }, (...l) => ({ translations: l })]]) {
    for (const p of [at("/title", form(["en_US", "x"])), at("/title", form(["en_US", "x"], ["nl_NL", ""])), at("", { title: form(["en_US", "x"]) }), at("/title/translations", form(["en_US", "x"]).translations)]) assert.match((await patch(now, p)).refuse ?? "", drops(["nl_NL"]), JSON.stringify(p));
    assert.match((await patch(now, at("", { widgets: [] }))).refuse, drops(["en_US", "nl_NL"])); assert.match((await patch(now, at("", { title: form(["en_US", "x"]) }))).refuse, /give it the title as pg_read_page has it/);
    for (const p of [at("", { title: form(["en_US", "x"], ["nl_NL", "y"]) }), at("/title", form(["nl_NL", "a"], ["en_US", "b"])), at("/title/translations/0/text", "x"), at("/title/translations/0/1", "x"), at("/title/translations/-", ["de_DE", "x"], "add"), at("/widgets/0", {})]) assert.deepEqual(await patch(now, p), {}, JSON.stringify(p));
    assert.deepEqual(await patch(now, at("/title/translations/1", undefined, "remove")), removal);
  }
  // up to 11.15 it writes the page's title as one bare text, whatever it was sent for: said, with what puts the rest back
  for (const p of [at("/widgets/0/name", "x"), at("", { title: "Accounts" })]) assert.match((await patch("Accounts", p)).note, /takes nl_NL \("Gebruikers"\) from the title of M\.P\. The check after it gives the calls/);
  assert.match((await patch("Accounts", at("/title", "People"))).refuse, /nl_NL.*with ped_update_document: \/title/);
  for (const p of [at("/title", two()), at("", { widgets: [] })]) assert.match((await patch("Accounts", p)).refuse, /takes a page's title as one bare text.*"Accounts"/);
  assert.match((await titleRefusal("M.P", asOperations([at("/widgets/0/name", "x")]), "Accounts", async () => { throw new Error("no connection"); }, { tool: "pg_patch_page" })).note, /couldn't be read \(no connection\)/);
  // one language, or a second one that is empty: nothing to lose
  for (const t of [T(["en_US", "Accounts"]), T(["en_US", "Accounts"], ["nl_NL", ""]), T()]) { assert.deepEqual(await titleRefusal("M.P", [whole(en)], t), {}); assert.deepEqual(await titleRefusal("M.P", asOperations([at("/title", "x")]), "Accounts", giving(t), { tool: "pg_patch_page" }), {}); }
  // its languages can't be read: refused, since the other way always works
  for (const c of [giving({ translations: [{ $stub: true }, { $stub: true }] }), async () => { throw new Error("no connection"); }]) assert.match((await titleRefusal("M.P", [whole(en)], "Accounts", c)).refuse, /couldn't be read.*\/title\/translations\/<n>\/text/);
});

test("a script that sets a page's title: the languages it drops, and another element's title left alone", async () => {
  const say = (script, id = "04e3") => titleRefusal("M.P", scriptOperations(script, "M.P", id && { $id: id, $title: { $id: "32c3", translations: [{ $id: "2ea6", languageCode: "en_US" }, { $id: "1957", languageCode: "nl_NL" }] } }).operations, two(), null, { tool: "lisp_run_script" }), up = (x, page = "M.P") => `(update Pages$Page ${page} ${x})`;
  for (const [s, lost] of [[up(`(set (id "04e3") :title (Texts$Text "People"))`), "nl_NL"], [up(`(set (id "04e3") :url "x" :title (Text :text "People"))`), "nl_NL"], [up(`(let ((t (Texts$Text "People"))) (set (id "04e3") :title t))`), "nl_NL"], [up(`(let ((p (id "04e3"))) (set p :title (Texts$Text "People")))`), "nl_NL"],
    [up(`(set (id "04e3") :title (Texts$Text "Mensen" "nl_NL"))`), "en_US"], [up(`(set (id "04e3") :title (Texts$Text :text "Mensen" :languageCode "nl_NL"))`), "en_US"], [up(`(set (id "6f1c2a58-0b1d-4c7e-9a55-1f2e3d4c5b6a") :title (Texts$Text "People"))`), "nl_NL"]])
    assert.match((await say(s)).refuse ?? "", new RegExp(`no error: ${lost} \\(.*:text "\\.\\.\\."\\)\\)`), s);
  for (const s of [up(`(set (id "77aa") :title (Texts$Text "A box's title"))`), up(`(set (id "2ea6") :text "People")`), up(`(set (id "04e3") :url "x")`), up(`(set (id "04e3") :title (Texts$Text "x"))`, "M.Q"), `(read (Pages$Page M.P :depth 5))`, "(update"]) assert.deepEqual(await say(s), {}, s);
  // the page's own id isn't known: any :title may be the page's
  assert.match((await say(up(`(set (id "77aa") :title (Texts$Text "x"))`), null)).refuse, /nl_NL/);
  const w = await world();
  try {
    w.pages["M.P"] = { ...page(), title: { $Type: "Texts$Text", translations: [["en_US", "Accounts"], ["nl_NL", "Gebruikers"]] } }; w.own["M.P"] = { id: "04e3", url: "x", width: 0, class: "a" };
    const no = await w.hook("pre-write.mjs", "lisp_run_script", { script: up(`(set (id "04e3") :title (Texts$Text "People"))`) }, "s1"); assert.equal(no.permissionDecision, "deny"); assert.match(no.permissionDecisionReason, /nl_NL \("Gebruikers"\)/); assert.deepEqual(w.records("M.P"), []);
    // the whole page with one language: refused; with both, it passes; from an older read, it drops the language added since, and no kept record lets it
    const root = (...l) => ({ moduleName: "M", pageName: "P", patches: [{ op: "replace", path: "", value: { ...page(), title: { $Type: "Texts$Text", translations: l } } }] }), was = [["en_US", "Accounts"], ["nl_NL", "Gebruikers"]];
    assert.equal((await w.hook("pre-write.mjs", "pg_patch_page", root(["en_US", "People"]), "s2")).permissionDecision, "deny"); assert.notEqual((await w.hook("pre-write.mjs", "pg_patch_page", root(...was), "s3")).permissionDecision, "deny"); assert.equal(w.records("M.P").length, 1);
    w.pages["M.P"].title.translations.push(["de_DE", "Konten"]); assert.match((await w.hook("pre-write.mjs", "pg_patch_page", root(...was), "s4")).permissionDecisionReason, /de_DE \("Konten"\)/); assert.equal((await w.hook("pre-write.mjs", "pg_patch_page", root(["en_US", "Accounts"]), "s5")).permissionDecision, "deny");
    // a page that isn't there is made
    delete w.pages["M.P"]; assert.notEqual((await w.hook("pre-write.mjs", "pg_patch_page", root(["en_US", "People"]), "s6")).permissionDecision, "deny");
  } finally { w.done(); }
});

test("up to 11.15 a pg_patch_page leaves the title in one language: said before, put back after, and no put-back is one that would be refused", async () => {
  const w = await world({ ped: true });
  try {
    const at = { ...PED(), title: two() }, mine = () => ({ ...pedPage(), title: "Accounts" }), root = { moduleName: "M", pageName: "P", patches: [{ op: "replace", path: "", value: mine() }] }, one = (c) => [c.operations[0].path, c.operations[0].operation];
    w.pages["M.P"] = mine(); w.own["M.P"] = structuredClone(at);
    const pre = await w.hook("pre-write.mjs", "pg_patch_page", root, "g1"); assert.notEqual(pre.permissionDecision, "deny"); assert.match(pre.additionalContext, /takes nl_NL \("Gebruikers"\) from the title of M\.P/);
    Object.assign(w.own["M.P"], { title: T(["en_US", "Accounts"]), allowedRoles: ["M.User"], appearance: { class: "", style: "" } });
    const add = ["/title/translations", { type: "add", value: { $Type: "Texts$Translation", languageCode: "nl_NL", text: "Gebruikers" } }];
    const said = (await w.hook("after-page-write.mjs", "pg_patch_page", root, "g1", "PostToolUse")).additionalContext;
    assert.deepEqual(jsons(said).map(one), [add]); for (const re of [/title was "en_US: Accounts \| nl_NL: Gebruikers", now "Accounts"/, /M\.Boss, M\.User -> M\.User/, /appearance\.class was "a", now ""/]) assert.match(said, re);
    const file = w.records("M.P")[0], back = await w.node([GUARD, "revert", file]); assert.doesNotMatch(back.out, /already matches/); assert.deepEqual(jsons(back.out).map(one), [["/appearance/class", { type: "set", value: "a" }], ["/allowedRoles", { type: "add", value: "M.Boss" }], add]);
    // styling inside a grid that no call can put back doesn't hold the title up
    const grid = (dp) => ({ $Type: "CustomWidgets$CustomWidget", name: "dg", widgetId: "com.mendix.widget.web.datagrid.Datagrid", object: { columns: [{ $Type: "CustomWidgets$WidgetObject", content: [{ $Type: "Pages$DynamicText", name: "txtBold", appearance: { class: "", designProperties: dp } }] }] } });
    const kept = JSON.parse(fs.readFileSync(file, "utf8")), styled = file.replace(/\.json$/, "g.json"); widgets(kept.before).push(grid({ Weight: "Bold" })); fs.writeFileSync(styled, JSON.stringify(kept)); widgets(w.pages["M.P"]).push(grid({}));
    assert.deepEqual(one(jsons((await w.node([GUARD, "revert", styled, "--over-later-changes"])).out).at(-1)), add); widgets(w.pages["M.P"]).pop(); fs.rmSync(styled);
    // the page changed too: its own call first, then the title. A whole-page put-back says the same
    widgets(w.pages["M.P"]).pop(); for (const flag of ["--over-later-changes", "--root"]) { const { out } = await w.node([GUARD, "revert", file, "--over-later-changes", flag]); assert.match(out, /any pg_patch_page leaves a page's title in en_US only, and from a shell no check says so\. Once it is sent, run this command again/, flag); assert.ok(jsons(out).at(-1).patches); assert.doesNotMatch(out, /"path":"\/title/); assert.notEqual((await w.hook("pre-write.mjs", "pg_patch_page", jsons(out).at(-1), `g-${flag}`)).permissionDecision, "deny", flag); }
    // the title's words changed since: its own path, which isn't refused, from a record that holds the page alone too
    w.pages["M.P"] = { ...mine(), title: "People" }; w.own["M.P"] = { ...structuredClone(at), title: T(["en_US", "People"], ["nl_NL", "Gebruikers"]) };
    const { own, ...old } = JSON.parse(fs.readFileSync(file, "utf8")), older = file.replace(/\.json$/, "x.json"); fs.writeFileSync(older, JSON.stringify(old));
    for (const f of [file, older]) { const calls = jsons((await w.node([GUARD, "revert", f, "--over-later-changes"])).out); assert.deepEqual(calls.map(one), [["/title/translations/0/text", { type: "set", value: "Accounts" }]]); assert.notEqual((await w.hook("pre-write.mjs", "ped_update_document", calls[0], "g3")).permissionDecision, "deny"); }
  } finally { w.done(); }
});

test("a language added to a title is taken out again, and a path nothing compares is named", async () => {
  const w = await world({ ped: true });
  try {
    w.pages["M.P"] = { ...pedPage(), title: "Accounts" }; w.own["M.P"] = { ...PED(), title: two() };
    const o = upd([{ path: "/title/translations", operation: { type: "add", value: { languageCode: "de_DE", text: "Konten" } } }, { path: "/appearance/designProperties", operation: { type: "add", value: {} } }]);
    await w.hook("pre-write.mjs", "ped_update_document", o, "a1"); w.own["M.P"].title.translations.push(...T(["de_DE", "Konten"]).translations);
    const said = (await w.hook("after-page-write.mjs", "ped_update_document", o, "a1", "PostToolUse")).additionalContext; assert.match(said, /now "de_DE: Konten \| en_US: Accounts/); assert.match(said, /named \/appearance\/designProperties on M\.P, which isn't among what is kept and compared/);
    const file = w.records("M.P")[0], out = (await w.node([GUARD, "revert", file])).out; assert.deepEqual(jsons(out).map((c) => c.operations), [[{ path: "/title/translations", operation: { type: "remove", index: 2 } }]]); assert.match(out, /also named \/appearance\/designProperties/);
    w.own["M.P"].title = two(); assert.match((await w.node([GUARD, "revert", file, "--over-later-changes"])).out, /already matches the record of \S+ in all that is compared[\s\S]*also named \/appearance\/designProperties/);
    assert.match((await w.node([GUARD, "check", "M.P", file])).out, /Not compared, look at it yourself: \/appearance\/designProperties/);
  } finally { w.done(); }
});

test("a title write that drops a language is refused before it is sent, and no record says it was made", async () => {
  const w = await world({ ped: true });
  try {
    const send = (op, id) => w.hook("pre-write.mjs", "ped_update_document", upd([op]), id);
    w.pages["M.P"] = { ...pedPage(), title: "Accounts" }; w.own["M.P"] = { ...PED(), title: two() };
    const no = await send(whole(en), "t1"); assert.equal(no.permissionDecision, "deny"); assert.match(no.permissionDecisionReason, /nl_NL \("Gebruikers"\)/); assert.deepEqual(w.records("M.P"), []);
    assert.deepEqual(await send(set("/title/translations/0/text", "People"), "t2"), {}); assert.equal(w.records("M.P").length, 1);
    assert.equal((await w.hook("pre-write.mjs", "pg_patch_page", { moduleName: "M", pageName: "P", patches: [{ op: "replace", path: "/title", value: "People" }] }, "t4")).permissionDecision, "deny");
    delete w.pages["M.P"]; assert.notEqual((await send(whole(en), "t3")).permissionDecision, "deny");   // no such page: Studio Pro's to refuse
  } finally { w.done(); }
});

test("a script that takes a translation out by its id, or relabels or empties it: said or refused, as the same ped_update_document is", async () => {
  const own = { $id: "04e3", $title: { $id: "32c3", translations: [{ $id: "2ea6", languageCode: "en_US" }, { $id: "1957", languageCode: "nl_NL" }] } };
  const say = (x, o = own) => { const { operations, unsure } = scriptOperations(`(update Pages$Page M.P ${x})`, "M.P", o); return titleRefusal("M.P", operations, two(), null, { tool: "lisp_run_script", unsure }); };
  const out = /^This write takes nl_NL out of the title of M\.P/;
  for (const x of ['(remove (id "1957"))', '(set (id "1957") :text "")', '(let ((t (id "1957"))) (remove t))', '(let ((n "Mensen")) ((set (id "2ea6") :text n) (remove (id "1957"))))']) assert.match((await say(x)).note ?? "", out, x);
  for (const x of ['(set (id "1957") :languageCode "de_DE")', '(remove (id "32c3"))']) assert.match((await say(x)).refuse ?? "", /nl_NL \("Gebruikers"\)/, x);
  // both gone, the second by the number it had before the first
  assert.match((await say('(remove (id "2ea6")) (remove (id "1957"))')).note, /takes en_US, nl_NL out/);
  // taken out and put in again, one more, a widget
  for (const x of ['(remove (id "1957")) (insert (into (id "32c3") translations) (Texts$Translation "nl_NL" "Mensen"))', '(insert (after (id "1957")) (Texts$Translation "de_DE" "Konten"))', '(remove (id "77aa"))', '(set (id "77aa") :text "")']) assert.deepEqual(await say(x), {}, x);
  // the title's ids couldn't be read: said, never refused
  assert.match((await say('(remove (id "77aa"))', null)).note, /nl_NL \("Gebruikers"\).*couldn't be told/);
  const w = await world();
  try {
    w.pages["M.P"] = { ...page(), title: { $Type: "Texts$Text", translations: [["en_US", "Accounts"], ["nl_NL", "Gebruikers"]] } }; w.own["M.P"] = { id: "04e3", url: "x", width: 0, class: "a", ids: [["2ea6", "en_US", "Accounts"], ["1957", "nl_NL", "Gebruikers"]] };
    const send = (x, id) => w.hook("pre-write.mjs", "lisp_run_script", { script: `(update Pages$Page M.P ${x})` }, id);
    assert.match((await send('(remove (id "1957"))', "i1")).additionalContext, /takes nl_NL out of the title/); assert.equal((await send('(set (id "1957") :languageCode "de_DE")', "i2")).permissionDecision, "deny");
  } finally { w.done(); }
});

test("a put-back passes only as the very call revert printed, for an hour, and says what it takes", async () => {
  const w = await world();
  try {
    const title = (...l) => ({ $Type: "Texts$Text", translations: l }), en = ["en_US", "Accounts"], nl = ["nl_NL", "Gebruikers"], de = ["de_DE", "Konten"], state = path.join(w.ws, ".claude", "state", "page-put-backs.json");
    const pg = (...patches) => ({ moduleName: "M", pageName: "P", patches }), send = (c, id) => w.hook("pre-write.mjs", "pg_patch_page", c, id);
    // one language swapped for another, then put back
    w.pages["M.P"] = { ...page(), title: title(en, nl) }; w.own["M.P"] = { id: "04e3", url: "x", width: 0, class: "a" };
    const swap = pg({ op: "remove", path: "/title/translations/1" }, { op: "add", path: "/title/translations/-", value: de }); assert.match((await send(swap, "p1")).additionalContext, /takes nl_NL out/);
    w.pages["M.P"].title = title(en, de); await w.hook("after-page-write.mjs", "pg_patch_page", swap, "p1", "PostToolUse");
    const back = jsons((await w.node([GUARD, "revert", w.records("M.P")[0]])).out).at(-1), kept = fs.readFileSync(state, "utf8");
    const ok = await send(back, "p2"); assert.notEqual(ok.permissionDecision, "deny"); assert.match(ok.additionalContext, /put-back page-guard\.mjs printed.*takes de_DE \("Konten"\) out/);
    // the same title written another way, by another tool, or after the hour: checked like any other
    assert.equal((await send(pg({ op: "replace", path: "/title", value: title(en, nl) }), "p3")).permissionDecision, "deny");
    fs.writeFileSync(state, JSON.stringify(JSON.parse(kept).map((e) => ({ ...e, at: e.at - 3700000 })))); assert.equal((await send(back, "p4")).permissionDecision, "deny");
    // a deleted page in one other language: made again, then filled
    w.pages["M.D"] = { ...page(), title: title(nl) }; w.own["M.D"] = { id: "04e4", url: "x", width: 0, class: "a" };
    await w.hook("pre-write.mjs", "lisp_run_script", { script: "(delete-document Pages$Page M.D)" }, "d1"); const file = w.records("M.D")[0];
    w.pages["M.D"] = { ...page(), title: title(["en_US", "D"]) }; const fill = jsons((await w.node([GUARD, "revert", file, "--over-later-changes"])).out).at(-1);
    assert.match(JSON.stringify(fill.patches), /nl_NL/); const d = await send(fill, "d2"); assert.notEqual(d.permissionDecision, "deny", d.permissionDecisionReason); assert.match(d.additionalContext, /takes en_US \("D"\) out/);
  } finally { w.done(); }
});

test("from 11.16 ped_update_document with the title as pg_read_page gave it stays refused once a record is kept", async () => {
  const w = await world({ ped: true, delTool: true });
  try {
    w.pages["M.P"] = { ...page(), title: two() }; w.own["M.P"] = { ...PED(), title: two() };
    await w.hook("pre-write.mjs", "ped_update_document", upd([set("/url", "x")], "M.P"), "k1"); assert.equal(w.records("M.P").length, 1);
    assert.match((await w.hook("pre-write.mjs", "ped_update_document", upd([set("/title", two())], "M.P"), "k2")).permissionDecisionReason, /en_US \("Accounts"\), nl_NL \("Gebruikers"\)/);
    // a page made with a title object: 11.16 keeps its languages
    assert.notEqual((await w.hook("pre-write.mjs", "pg_patch_page", { moduleName: "M", pageName: "New", patches: [{ op: "replace", path: "", value: { ...page(), title: two() } }] }, "k3")).permissionDecision, "deny");
  } finally { w.done(); }
});

test("up to 11.15: new title words stay in the page's own language, a title object is refused on a new page too, a rename without a slash is followed, and a put-back says what it costs", async () => {
  const w = await world({ ped: true });
  try {
    const pg = (value, pageName = "P") => ({ moduleName: "M", pageName, patches: [{ op: "replace", path: "", value }] });
    const go = async (was, words, id) => {
      const [shown] = [was.find(([c]) => c === "en_US") ?? was[0]]; w.pages["M.P"] = { ...pedPage(), title: shown[1] }; w.own["M.P"] = { ...PED(), title: T(...was) };
      const c = pg({ ...pedPage(), title: words }); await w.hook("pre-write.mjs", "pg_patch_page", c, id); w.pages["M.P"].title = words; w.own["M.P"].title = T(["en_US", words]);
      return jsons((await w.hook("after-page-write.mjs", "pg_patch_page", c, id, "PostToolUse")).additionalContext).map((x) => x.operations[0].operation);
    };
    const nl = (text) => ({ type: "add", value: { $Type: "Texts$Translation", languageCode: "nl_NL", text } });
    assert.deepEqual(await go([["nl_NL", "Gebruikers"]], "Mensen", "n1"), [nl("Mensen"), { type: "remove", index: 0 }]);
    assert.deepEqual(await go([["en_US", "Accounts"], ["nl_NL", "Gebruikers"]], "People", "n2"), [nl("Gebruikers")]);
    for (const c of [{ moduleName: "M", pageName: "P", patches: [{ op: "add", path: "/title", value: two() }] }, pg({ ...pedPage(), title: two() }, "New"), pg({ ...pedPage(), title: undefined }, "New")]) assert.match((await w.hook("pre-write.mjs", "pg_patch_page", c, "n3")).permissionDecisionReason ?? "", /one bare text/);
    assert.notEqual((await w.hook("pre-write.mjs", "pg_patch_page", pg({ ...pedPage(), title: "New" }, "New"), "n4")).permissionDecision, "deny");
    // a page in nl_NL only, and a record from before the languages were kept
    w.pages["M.R"] = { ...pedPage(), title: "Gebruikers" }; w.own["M.R"] = { ...PED(), title: T(["nl_NL", "Gebruikers"]) }; const u = upd([set("/layoutCall/arguments/0/widgets/0/name", "x")], "M.R");
    await w.hook("pre-write.mjs", "ped_update_document", u, "r1"); widgets(w.pages["M.R"])[0].name = "x"; await w.hook("after-page-write.mjs", "ped_update_document", u, "r1", "PostToolUse");
    const file = w.records("M.R")[0]; assert.match((await w.node([GUARD, "revert", file])).out, /title in en_US only.*run this command again/);
    const old = JSON.parse(fs.readFileSync(file, "utf8")); delete old.own; fs.writeFileSync(file, JSON.stringify(old));
    assert.match((await w.node([GUARD, "revert", file, "--over-later-changes"])).out, /The page's title now has nl_NL \("Gebruikers"\)/);
    widgets(w.pages["M.R"])[0].name = widgets(old.before)[0].name; assert.match((await w.node([GUARD, "revert", file, "--over-later-changes"])).out, /already matches[\s\S]*Which languages its title had isn't in this record/);
    const n = upd([set("name", "S")], "M.R"); await w.hook("pre-write.mjs", "ped_update_document", n, "r2"); w.pages["M.S"] = w.pages["M.R"]; w.own["M.S"] = { ...w.own["M.R"], name: "S" }; delete w.pages["M.R"]; delete w.own["M.R"];
    assert.match((await w.hook("after-page-write.mjs", "ped_update_document", n, "r2", "PostToolUse")).additionalContext, /renamed M\.R to M\.S/);
  } finally { w.done(); }
});
