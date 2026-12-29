// SPB-316: the starter's own page (java-helpers.md), followed word for word by a script, on a version's test app or on a new app.
//   node lib.mjs throwaway <version>      the version's test app, put back after
//   node lib.mjs new <version>            a new app from that version's own `mx create-project` (Mendix's Blank template), kept in ~/Mendix/spb-316-new-app-proof
import fs from "node:fs"; import path from "node:path"; import crypto from "node:crypto"; import { execFileSync } from "node:child_process"; import { pathToFileURL } from "node:url";
const S = import.meta.dirname, R = path.join(S, "repo"), P = path.join(R, "planning/tools/prove-version"), url = (...p) => pathToFileURL(path.join(...p)).href;
const { Session, AUTHOR, SUITE, wait } = await import(url(P, "session.mjs")), { Writer } = await import(url(P, "writer.mjs")), { takeTurn, baselineFile, putBackLeft } = await import(url(P, "turn.mjs"));
const { fact } = await import(url(SUITE, "lib/studio-pro-versions.mjs"));
const [mode, V] = process.argv.slice(2), NEW = mode === "new", T = "JavaActions$JavaAction", MF = "Microflows$Microflow", ST = path.join(R, "plugins/mendix-starter/skills"), id = () => crypto.randomUUID();
const log = path.join(S, `${mode}-${V}.txt`); fs.writeFileSync(log, "");
const say = (m) => { const l = `${new Date().toISOString().slice(11, 19)} ${m}`; console.log(l.slice(0, 1500)); fs.appendFileSync(log, l + "\n"); };
let failed = 0; const step = async (n, f) => { try { const r = await f(); say(`-- ${n}: ok ${r === undefined ? "" : typeof r === "string" ? r : JSON.stringify(r)}`); return r ?? true; } catch (e) { failed++; say(`-- ${n}: FAIL ${e.message}`); return null; } };
const need = async (n, f) => { const r = await step(n, f); if (r === null) throw new Error(`can't go on without: ${n}`); return r; };
// answers go through a file: mx leaves a Gradle process behind that keeps a pipe open
const sh = (exe, ...a) => { const f = path.join(S, `out-${id()}.txt`), fd = fs.openSync(f, "w"); try { execFileSync(exe, a, { timeout: 600000, windowsHide: true, stdio: ["ignore", fd, fd] }); return fs.readFileSync(f, "utf8"); } catch (e) { e.message += `: ${fs.readFileSync(f, "utf8").slice(-600)}`; throw e; } finally { fs.closeSync(fd); fs.rmSync(f, { force: true }); } };

// ---- the new app ----
const HOME = path.join(process.env.USERPROFILE, "Mendix"), APP = "spb-316-new-app-proof", DIR = path.join(HOME, APP), REMOTE = `${DIR}-remote.git`, MPR = path.join(DIR, "SPB Starter New.mpr"), CONFIG = path.join(R, "planning/tools/apps.json");
class NewApp extends Session {
  constructor(v) { super(v); Object.assign(this, { app: APP, dir: DIR, remote: REMOTE, mpr: MPR, port: 7855, ws: path.join(S, "new-ws") }); this.entry = { ...this.entry, mpr: MPR, port: 7855, modelPort: 8855, hosts: undefined };
    const cfg = JSON.parse(fs.readFileSync(CONFIG, "utf8")); cfg.apps[APP] = this.entry; fs.writeFileSync(CONFIG, JSON.stringify(cfg, null, 1));
    fs.mkdirSync(path.join(this.ws, ".claude/state"), { recursive: true });
    fs.writeFileSync(path.join(this.ws, ".claude/mendix-project.json"), JSON.stringify({ name: APP, checkout: DIR, mpr: path.basename(MPR), mcpPort: 7855, studioProVersion: v, allowRunApp: true, autonomous: { app: APP, modelPort: 8855, reviewPort: 8955 } }, null, 1));
    this.env = { ...process.env, CLAUDE_PROJECT_DIR: this.ws, MENDIX_WORKSPACE: this.ws }; }
}
function commit(m) { const g = (...a) => sh("git", "-C", DIR, ...a); g("add", "-A"); g("commit", "-q", "-m", m); g("notes", "--ref=mx_metadata", "add", "-f", "-m", JSON.stringify({ BranchName: "", ModelerVersion: V, ModelChanges: [], RelatedStories: [], SolutionVersion: "", MPRFormatVersion: "Version2", HasModelerVersion: true }), "HEAD"); }
function own() { for (const d of [DIR, REMOTE]) sh("icacls", d, "/setowner", `${process.env.USERDOMAIN}\\${process.env.USERNAME}`, "/T", "/Q"); }
function makeNew(mx) {
  for (const d of [DIR, REMOTE]) if (fs.existsSync(d)) throw new Error(`${d} is already there; look at it first`);
  const said = sh(mx, "create-project", "--app-name", "SPB Starter New", "--output-dir", DIR).trim().split(/\r?\n/);
  fs.copyFileSync(path.join(HOME, `throwaway-${V}`, ".gitignore"), path.join(DIR, ".gitignore"));
  sh("git", "init", "-q", "-b", "main", DIR); sh("git", "-C", DIR, "config", "core.autocrlf", "false"); sh("git", "-C", DIR, "config", "core.longpaths", "true"); commit("New app from the Blank template");
  sh("git", "init", "-q", "--bare", "-b", "main", REMOTE); sh("git", "-C", DIR, "remote", "add", "origin", REMOTE); sh("git", "-C", DIR, "push", "-q", "-u", "origin", "main", "refs/notes/mx_metadata"); own();
  return `${said[0]} ... ${said.at(-1)} ${sh(mx, "check", MPR).match(/The app contains: .*/)[0]}`;
}

// ---- the page ----
const page = fs.readFileSync(path.join(ST, "scaffold-core-module/reference/java-helpers.md"), "utf8").replaceAll("\r", "");
const blocks = (l) => [...page.matchAll(new RegExp("```" + l + "\\n([\\s\\S]*?)```", "g"))].map((m) => m[1].trim());
const rows = [...page.matchAll(/^\| `Core\.(JA_\w+)` \| `([^`]+)` \| ([^|]+) \| ([^|]+) \| (\w+) \| `([^`]+)` \|$/gm)].map((m) => ({ name: m[1], folder: m[2], tp: m[3].trim(), ret: m[5], code: path.join(ST, "scaffold-core-module/reference", m[6]) }));
async function pageSteps(s, w) {
  say(`the page: ${rows.length} actions, ${blocks("lisp").length} script blocks, ${blocks("json").length} calls; compile_java is one of the connection's tools: ${s.names.includes("compile_java")}`);
  const readIds = (n) => s.node(path.join(AUTHOR, "read-unit.mjs"), [`Core.${n}`, "--ids"]);
  if (w.script) {
    const [creates, insert] = blocks("lisp");
    for (const line of creates.split("\n")) await need(`1. ${line.slice(0, 110)}…`, () => w.lisp(line).then((r) => r.join(" ")));
    const full = await need("1. the type parameter's full id, from read-unit.mjs --ids", async () => { for (let i = 0; ; i++) { const r = readIds("JA_GetObjectKey"); try { return JSON.parse(r.stdout).unit.TypeParameters.find((x) => x.$ID).$ID; } catch (e) { if (i > 10) throw new Error(`${e.message}: ${r.out.slice(0, 300)}`); } await wait(3); } });
    const act = (await w.lisp(`(read (${T} Core.JA_GetObjectKey :depth 3))`))[0].match(/\(id "(\w+)"\)/)[1];
    await need("1. its parameter", async () => { const q = insert.replace("<action id>", act).replace("<full id>", full); say(`   ${q}`); const r = (await w.lisp(q)).join(" "); if (/error/i.test(r)) throw new Error(r.slice(0, 400)); return r; });
  } else {
    const [create, add] = blocks("json").map((x) => JSON.parse(x));
    for (const a of rows) await need(`1. create ${a.name}`, () => { const c = structuredClone(create), d = c.documents[0]; d.documentName = d.documentContent.name = a.name; d.folderPath = a.folder; d.documentContent.returnType.type = a.ret; if (a.tp === "none") delete d.documentContent.typeParameters; return s.call("ped_create_document", c); });
    await need("1. its parameter", () => s.call("ped_update_document", add));
  }
  for (const a of rows) await need(`1. ${a.name} read back, and checked`, async () => {
    const u = await w.unit(T, `Core.${a.name}`), p = u.actionParameters.map((x) => `${x.name}:${x.actionParameterType.type?.$Type}${x.actionParameterType.type?.typeParameter === u.actionTypeParameters[0]?.$ID ? " of " + u.actionTypeParameters[0]?.name : ""}`).join(), ret = u.actionReturnType.$Type;
    if (!ret.includes(a.ret) || (a.tp === "none" ? u.actionParameters.length : p !== "Record:CodeActions$ParameterizedEntityType of RecordType")) throw new Error(`${ret} ${p}`);
    const c = w.check([`${T}:Core.${a.name}`]); if (!c.clean) throw new Error(`check: ${c.out.slice(0, 400)}`);
    const on = s.node(path.join(AUTHOR, "read-unit.mjs"), [`Core.${a.name}`]); return `${ret} [${p}] folder ${on.out.match(/"folder": "([^"]*)"/)?.[1]}; ${c.out.trim().split("\n").at(-1).slice(0, 120)}`;
  });
  await wait(5);
  say(`the whole app before the start, by mx check: ${s.mxCheck().summary}`);
  const dir = path.join(s.dir, "javasource/core/actions"), there = () => (fs.existsSync(dir) ? fs.readdirSync(dir).join(", ") : "no folder");
  say(`java files before the start: ${there()}`);
  await need("2. the app started once and stopped", async () => { const r = run(s); if (r.status !== 0) throw new Error(r.out.slice(-900)); return `${r.out.slice(-230)} | ${await stop(s)}`; }); await wait(8);
  say(`java files after it: ${there()}`);
  await need("3. the handler and the three blocks of code", () => {
    const impl = path.join(s.dir, "javasource/core/impl"); fs.mkdirSync(impl, { recursive: true }); fs.copyFileSync(path.join(ST, "scaffold-verification/templates/java/TestProofHandler.java"), path.join(impl, "TestProofHandler.java"));
    return rows.map((a) => { const f = path.join(dir, `${a.name}.java`), t = fs.readFileSync(f, "utf8"), body = fs.readFileSync(a.code, "utf8").match(/---- BEGIN USER CODE[^\n]*\n([\s\S]*?)\/\/ ---- END USER CODE/)[1], now = t.replace(/(\/\/ BEGIN USER CODE\r?\n)[\s\S]*?([ \t]*\/\/ END USER CODE)/, (_, x, y) => x + body + y); if (now === t) throw new Error(`${a.name}: no block`); fs.writeFileSync(f, now); return `${a.name} ${body.trim().split("\n").length} lines`; }).join(", ");
  });
  await need("4. compile_java", async () => { for (let i = 0; ; i++) { try { const t = (await s.raw("compile_java", {})).text; if (!/Compilation succeeded/.test(t)) throw new Error(t.slice(0, 900)); return t.replace(/\s+/g, " ").slice(0, 120); } catch (e) { if (i > 1 || !/timed? ?out/i.test(e.message)) throw e; say(`   ${e.message.slice(0, 120)}; again`); } } });
}
const run = (s, ...x) => s.node(path.join(AUTHOR, "app-run.mjs"), ["--mcp-port", String(s.port), ...x], { timeout: 700 });
const stop = (s) => s.call("execute_handler", { name: "mendix_app", payload: { action: "stop" } });

// ---- settings and calls, for the run that proves they work ----
const settings = async (s) => { const st = await s.model.get((await s.model.list("Settings$ProjectSettings"))[0].$ID); return [st, st.settingsParts.find((x) => x.$Type === "Settings$ConfigurationSettings").configurations.find((c) => c.name === "Default"), st.settingsParts.find((x) => x.$Type === "Settings$RuntimeSettings")]; };
async function ports(s) { const port = s.port + 400, [st, c] = await settings(s); await s.model.ops(st.$ID, [["runtimePortNumber", port], ["adminPortNumber", port + 100], ["applicationRootUrl", `http://localhost:${port}/`]].map(([propertyName, value]) => ({ type: "setProperty", unitId: st.$ID, targetId: c.$ID, propertyName, value }))); await wait(3); return port; }
async function override(s, constant, value) { const [st, c] = await settings(s), had = c.constantValues.find((x) => x.constant === constant), el = { $ID: id(), $Type: "Settings$ConstantValue", constant, sharedOrPrivateValue: { $ID: id(), $Type: "Settings$SharedValue", value } };
  await s.model.ops(st.$ID, had ? [{ type: "setProperty", unitId: st.$ID, targetId: had.sharedOrPrivateValue.$ID, propertyName: "value", value }] : [{ type: "createElement", element: el }, { type: "insertElement", unitId: st.$ID, targetId: c.$ID, propertyName: "constantValues", index: 0, elementId: el.$ID }]); }
const constant = (s) => s.model.list("Constants$Constant").then(async (all) => { const u = all.find((c) => /Boolean/.test(c.type?.$Type ?? "")) ?? all[0], types = await Promise.all(all.map((c) => s.model.get(c.$ID))), b = types.find((c) => /Boolean/.test(c.type.$Type))?.type.$Type ?? "DataTypes$BooleanType"; await s.model.create({ $ID: id(), $Type: "Constants$Constant", name: "CONST_IsTestEnv", documentation: "Unlocks the test utilities; on only locally and in test environments.", type: { $ID: id(), $Type: b }, defaultValue: "false" }, "Core"); return "Core.CONST_IsTestEnv, default false"; });
const F = "Core.ASU_Core_OnStartup";
async function calls(s, w) {
  const form = fact(V, "returnType") === null ? V : "11.15.0", Q = [["JA_GetApplicationRootUrl", "Url"], ["JA_GetObjectKey", "Key", "$Rec"], ["JA_TestProof_Register", "Registered"]];
  await need("the entity Core.ChangeLog", () => w.entity("Core", "ChangeLog", [["RecordKey", "String"]]));
  const L = (text, args = []) => ({ kind: "log", level: "Info", node: "'Core.Startup'", text, args });
  await need(F, async () => { await w.microflow({ name: "ASU_Core_OnStartup", module: "Core", folder: "998. Configuration", documentation: "Core's start-up", params: [], returnType: "Boolean", returnValue: "true", steps: [{ kind: "create", entity: "Core.ChangeLog", out: "Rec", commit: "No", items: {} }, ...(w.script ? ["1", "2", "3"].map((x) => L(`placeholder ${x}`)) : []), L("SPB316 url={1} key={2} registered={3}", ["'a'", "'b'", "'c'"])] }, form); return "built"; });
  await need("the three calls, over the connection", async () => {
    if (w.script) {
      const t = (await w.lisp(`(read (${MF} ${F} :depth 3))`))[0], ids = [...t.matchAll(/\(ActionActivity \(id "(\w+)"\)/g)].map((m) => m[1]);
      const r = (await w.lisp(`(update ${MF} ${F} ${Q.map(([n, out, rec], i) => `(set (id "${ids[i + 1]}") :action (JavaActionCallAction :javaAction "Core.${n}" :outputVariableName "${out}" :parameterMappings (${rec ? `(JavaActionParameterMapping "Core.${n}.Record" (BasicCodeActionParameterValue "${rec}"))` : ""})))`).join(" ")})`)).join(" "); if (/\(error/.test(r)) throw new Error(r.slice(0, 700)); return r;
    }
    for (const [n, out, rec] of Q) {
      const u = await w.unit(MF, F), os = u.objectCollection.objects, lg = os.find((o) => /LogMessage/.test(o.action?.$Type ?? "")), up = (operations) => s.call("ped_update_document", { documentType: MF, documentName: F, operations });
      await up([{ path: "/objectCollection/objects", operation: { type: "add", value: { $Type: "Microflows$ActionActivity", x: 400, y: 100 } } }]);
      const now = await w.unit(MF, F), at = now.objectCollection.objects.findIndex((o) => !os.some((x) => x.$ID === o.$ID)), ix = (oid) => now.objectCollection.objects.findIndex((o) => o.$ID === oid), f = now.flows.findIndex((x) => x.destination === lg.$ID);
      await up([{ path: `/objectCollection/objects/${at}/action`, operation: { type: "set", value: { $Type: "Microflows$JavaActionCallAction", javaAction: `Core.${n}`, outputVariableName: out } } }]);
      if (rec) await up([{ path: `/objectCollection/objects/${at}/action/parameterMappings`, operation: { type: "add", value: { $Type: "Microflows$JavaActionParameterMapping", parameter: `Core.${n}.Record`, parameterValue: { $Type: "Microflows$BasicCodeActionParameterValue", argument: rec } } } }]);
      await up([{ path: "/flows", operation: { type: "remove", index: f } }, ...[[ix(now.flows[f].origin), at], [at, ix(lg.$ID)]].map(([o, d]) => ({ path: "/flows", operation: { type: "add", value: { $Type: "Microflows$SequenceFlow", originId: `$id(/objectCollection/objects/${o})`, destinationId: `$id(/objectCollection/objects/${d})` } } }))]);
    }
    return "three calls";
  });
  await need("its log line, and an end that is true only if all three gave their value (false stops the start)", async () => { const u = await w.unit(MF, F), lg = u.objectCollection.objects.findLast((o) => /LogMessage/.test(o.action?.$Type ?? "")), ps = lg.action.messageTemplate.arguments ?? lg.action.messageTemplate.parameters, set = (targetId, propertyName, value) => ({ type: "setProperty", unitId: u.$ID, targetId, propertyName, value }); await s.model.ops(u.$ID, [...ps.map((p, i) => set(p.$ID, "expression", ["$Url", "$Key", "toString($Registered)"][i])), set(u.objectCollection.objects.find((o) => o.$Type === "Microflows$EndEvent").$ID, "returnValue", "$Url != empty and startsWith($Url, 'http') and $Key != empty and length($Key) > 5 and $Registered")]); return "set"; });
  let start = F;
  if (NEW) { start = "Main.ASU_App_OnStartup"; await need(start, async () => { await w.microflow({ name: "ASU_App_OnStartup", module: "Main", folder: "", documentation: "The app's start-up", params: [], returnType: "Boolean", returnValue: "$CoreOk", steps: [{ kind: "call", microflow: F, args: {}, out: "CoreOk" }] }, form); return "calls Core's"; }); }
  await need("the overrides and the start-up flow", async () => { await override(s, "Core.CONST_IsTestEnv", "true"); await override(s, "UnitTesting.RemoteApiEnabled", "true"); await override(s, "UnitTesting.RemoteApiPassword", PW); const [st, , rt] = await settings(s); await s.model.ops(st.$ID, [{ type: "setProperty", unitId: st.$ID, targetId: rt.$ID, propertyName: "afterStartupMicroflow", value: start }]); return start; });
  await wait(8);
  if (!NEW) await s.toDisk(Date.now() - 60000);
  await step("the whole app, by mx check", () => { const x = s.mxCheck(); if (!/ 0 errors/.test(x.summary)) throw new Error(`${x.summary} ${x.errors.slice(0, 6).join("; ")}`); return x.summary; });
  if (await step("the app starts with the flow that calls all three", () => { const r = run(s); if (r.status !== 0) throw new Error(r.out.slice(-900)); return r.out.slice(-200); }) === null) return;
  await step("its log", async () => { const t = await s.call("read_file", { path: "/app-logs/app.log" }), at = t.split("\n").filter((l) => /SPB316|Test-proof endpoint/.test(l)); if (!at.length) throw new Error(`no line of ours: ${t.slice(-300)}`); return at.join(" | "); });
  const get = (h) => fetch(`http://localhost:${s.port + 400}/test-proof/unit-tests`, { headers: h }).then(async (r) => [r.status, (await r.text()).slice(0, 200)]);
  await step("the endpoint the third action registered: 200 with the password, 404 without", async () => { const a = await get({ "X-Test-Proof-Password": PW }), b = await get({}); if (a[0] !== 200 || b[0] !== 404) throw new Error(JSON.stringify([a, b])); return JSON.stringify([a, b]); });
  await stop(s);
}
const PW = crypto.randomBytes(9).toString("hex");

const s = NEW ? new NewApp(V) : new Session(V), w = new Writer(s);
takeTurn(s, (m) => { console.error(m); process.exit(2); });
let base;
if (NEW) await need(`the new app, by ${V}'s mx create-project`, () => makeNew(s.mx));
else { await putBackLeft(s); base = s.baseline(); fs.writeFileSync(baselineFile(s), JSON.stringify(base)); }
try {
  say(`Studio Pro ${V}: opened in ${await s.open()} s; tools: ${s.names.join(", ")}`);
  if (NEW) say(`modules: ${(await s.model.list("Projects$Module")).map((m) => m.name ?? m.$ModuleName).join(", ")}`);
  for (const m of NEW ? ["Main", "Core", "SNP_Theme"] : ["Core"]) await need(`module ${m}`, () => w.module(m));
  await need("the test switch", () => constant(s)); await need("ports of its own", () => ports(s));
  await pageSteps(s, w);
  if (NEW) { // the Unit Testing module, offline, from this machine's own test app: the starter installs it later, from the Marketplace
    say(`closed: ${s.close()}`); commit("The starter's first steps and the three Java actions");
    await need("the Unit Testing module put in", () => { const pk = path.join(S, "UnitTesting.mpk"); if (!fs.existsSync(pk)) throw new Error(`no ${pk}`); sh(s.mx, "module-import", pk, MPR); for (const c of ["update-widgets", "rename-design-properties"]) try { sh(s.mx, c, MPR); } catch (e) { say(`   ${c}: ${e.message.slice(0, 500)}`); } own(); commit("Unit Testing module"); return s.mxCheck().summary; });
    say(`opened again in ${await s.open()} s`);
  }
  await calls(s, w);
} catch (e) { failed++; say(`STOPPED: ${e.stack}`); }
try { say(`closed: ${s.close()}`); if (NEW) { commit("Start-up flow that calls the three"); say(`the new app is kept: ${DIR}, ${sh("git", "-C", DIR, "log", "--oneline").trim().replace(/\n/g, " | ")}`); } else { say(await s.restore(base)); fs.rmSync(baselineFile(s)); } s.portBack(); } catch (e) { failed++; say(`NOT PUT BACK: ${e.message}`); }
say(failed ? `DONE with ${failed} failed` : "DONE, all passed"); process.exit(failed ? 1 : 0);
