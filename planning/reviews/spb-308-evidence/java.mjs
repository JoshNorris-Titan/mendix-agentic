// The starter's three Java actions (Sitting A4 to A6) made, coded, compiled, called and run by Claude alone, on 11.16 (documents) or 11.17 up (script).
import fs from "node:fs"; import path from "node:path"; import crypto from "node:crypto";
import { AUTHOR, SUITE, wait } from "file:///C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/spb-308-version-questions/planning/tools/prove-version/session.mjs";
import { runSettings } from "file:///C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/spb-308-version-questions/planning/tools/prove-version/parts/screen.mjs";
import { fact } from "file:///C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/spb-308-version-questions/plugins/mendix-agentic/lib/studio-pro-versions.mjs";
const T = "JavaActions$JavaAction", ST = path.resolve(SUITE, "../mendix-starter/skills"), id = () => crypto.randomUUID();
const ACTIONS = [["JA_GetApplicationRootUrl", "998. Configuration", "String"], ["JA_GetObjectKey", "993. Change Log", "String"], ["JA_TestProof_Register", "995. Unit Tests", "Boolean"]];
const slim = (o) => JSON.stringify(o, (k, v) => (/^\$(ID|UnitID|BaseTypes)$/.test(k) ? undefined : v));
export default async ({ s, w, say, step, V }) => {
  await step("module Core", () => w.module("Core"));
  const consts = await s.model.list("Constants$Constant"), like = await s.model.get(consts.find((c) => c.$QualifiedName === "UnitTesting.RemoteApiEnabled").$ID);
  await step("constant Core.CONST_IsTestEnv", () => s.model.create({ $ID: id(), $Type: "Constants$Constant", name: "CONST_IsTestEnv", type: { $ID: id(), $Type: like.type.$Type }, defaultValue: "true" }, "Core").then(() => "made"));
  if (w.script) for (const t of ["JavaActions$JavaAction", "JavaActions$JavaActionParameter", "Microflows$JavaActionCallAction"]) await step(`describe ${t}`, () => w.lisp(`(describe ${t})`).then((r) => r.join(" ").slice(0, 3500)));
  for (const [n, folder, ret] of ACTIONS) {
    const tp = n === "JA_GetObjectKey";
    if (w.script) {
      await step(`create ${n}`, () => w.lisp(`(create ${T} Core "${folder}" (JavaAction "${n}" :returnName "Result" :returnType (:type "${ret}")${tp ? ' :typeParameters ("RecordType")' : ""} :documentation "Starter step"))`).then((r) => r.join(" ")));
      if (tp) await step("its parameter", async () => { const t = (await w.lisp(`(read (${T} Core.${n} :depth 3))`))[0]; say(`READ ${t}`); const act = t.match(/\(id "(\w+)"\)/)[1], p = t.match(/TypeParameter \(id "(\w+)"\)/)?.[1]; return (await w.lisp(`(update ${T} Core.${n} (insert (into (id "${act}") actionParameters) (JavaActionParameter "Record" (:type "Object" :typeParameterId "${p}"))))`)).join(" "); });
    } else {
      await step(`create ${n}`, () => s.call("ped_create_document", { documents: [{ documentType: T, moduleName: "Core", documentName: n, folderPath: folder, documentContent: { $Type: T, name: n, returnName: "Result", returnType: { type: ret }, documentation: "Starter step", ...(tp ? { typeParameters: ["RecordType"] } : {}) } }] }));
      if (tp) {
        await step("read it", () => s.call("ped_read_document", { documentType: T, documentName: `Core.${n}`, paths: ["/"], depth: 5 }));
        const u = await w.unit(T, `Core.${n}`), tpId = u?.actionTypeParameters?.[0]?.$ID;
        for (const [how, ref] of [["$id(/actionTypeParameters/0)", "$id(/actionTypeParameters/0)"], ["its own id", tpId]]) if (await step(`its parameter, by ${how}`, () => s.call("ped_update_document", { documentType: T, documentName: `Core.${n}`, operations: [{ path: "/actionParameters", operation: { type: "add", value: { $Type: "JavaActions$JavaActionParameter", name: "Record", type: { type: "Object", typeParameterId: ref } } } }] }))) break;
      }
    }
    say(`${n} in the model: ${slim(await w.unit(T, `Core.${n}`))}`);
  }
  await wait(6); const dir = path.join(s.dir, "javasource/core/actions"), there = () => (fs.existsSync(dir) ? fs.readdirSync(dir).join(", ") : "no folder");
  say(`java files after the create: ${there()}`);
  const compile = async (what) => step(`compile_java, ${what}`, async () => { for (let i = 0; ; i++) { try { return (await s.raw("compile_java", {})).text.slice(0, 900); } catch (e) { if (i) throw e; say(`   ${e.message.slice(0, 160)}; again`); } } });
  await compile("before any start"); say(`java files after that: ${there()}`);
  const { port } = await runSettings(s), run = (...x) => { const r = s.node(path.join(AUTHOR, "app-run.mjs"), ["--mcp-port", String(s.port), ...x], { timeout: 700 }); say(`app-run ${x.join(" ")}: exit ${r.status} ${r.out.slice(-350)}`); return r.status; }, stop = () => step("stop", () => s.call("execute_handler", { name: "mendix_app", payload: { action: "stop" } }));
  await wait(4); run(); say(`java files after a start: ${there()}`); await stop(); await wait(8);
  const code = { JA_GetApplicationRootUrl: "scaffold-core-module/templates/java", JA_GetObjectKey: "scaffold-core-module/templates/java", JA_TestProof_Register: "scaffold-verification/templates/java" };
  fs.mkdirSync(path.join(s.dir, "javasource/core/impl"), { recursive: true }); fs.copyFileSync(path.join(ST, "scaffold-verification/templates/java/TestProofHandler.java"), path.join(s.dir, "javasource/core/impl/TestProofHandler.java"));
  for (const [n] of ACTIONS) await step(`user code of ${n}`, async () => {
    const f = path.join(dir, `${n}.java`), t = fs.readFileSync(f, "utf8"), body = fs.readFileSync(path.join(ST, code[n], `${n}.java`), "utf8").match(/---- BEGIN USER CODE[^\n]*\n([\s\S]*?)\/\/ ---- END USER CODE/)[1];
    const now = t.replace(/(\/\/ BEGIN USER CODE\r?\n)[\s\S]*?([ \t]*\/\/ END USER CODE)/, (_, a, b) => a + body + b); if (now === t) throw new Error("no USER CODE block"); fs.writeFileSync(f, now); return `${body.split("\n").length} lines; fields: ${(t.match(/private final [^;]+;/g) ?? []).join(" ")}`;
  });
  await compile("with the starter's code");
  await step("a mistake in the code is reported", async () => { const f = path.join(dir, "JA_GetApplicationRootUrl.java"), t = fs.readFileSync(f, "utf8"); fs.writeFileSync(f, t.replace("String url = ", "Strin url = ")); try { return (await s.raw("compile_java", {})).text.slice(0, 500); } finally { fs.writeFileSync(f, t); } });
  await compile("put right");
  // a flow that calls all three and logs what they gave, as the app's start-up flow
  const form = fact(V, "returnType") === null ? V : "11.15.0", spec = { name: "ASU_Proof", module: "Core", folder: "", documentation: "proof", params: [], returnType: "Boolean", returnValue: "true", steps: [
    { kind: "create", entity: "MyFirstModule.Order", out: "Rec", commit: "No", items: {} }, { kind: "log", level: "Info", node: "'SPB308'", text: "url={1} key={2} registered={3}", args: ["'a'", "'b'", "'c'"] }] };
  await step("the flow", async () => { await w.microflow(spec, form); return "built"; });
  const mk = (n, out, maps) => ({ n, out, maps }), calls = [mk("JA_GetApplicationRootUrl", "Url", []), mk("JA_GetObjectKey", "Key", [["RecordType", "entity", "MyFirstModule.Order"], ["Record", "value", "$Rec"]]), mk("JA_TestProof_Register", "Registered", [])];
  await step("the three calls, over the connection", () => connectionCalls({ s, w, say, calls }));
  await step("the log line's arguments", async () => { const u = await w.unit("Microflows$Microflow", "Core.ASU_Proof"), log = u.objectCollection.objects.find((o) => /LogMessage/.test(o.action?.$Type ?? "")); const ps = log.action.messageTemplate.arguments ?? log.action.messageTemplate.parameters; await s.model.ops(u.$ID, ps.map((p, i) => ({ type: "setProperty", unitId: u.$ID, targetId: p.$ID, propertyName: "expression", value: ["$Url", "$Key", "toString($Registered)"][i] }))); return "set"; });
  await step("checks", async () => { await s.settle(w); const x = s.mxCheck(); return `${x.summary} ${x.errors.join("; ")}`; });
  const st = await s.model.get((await s.model.list("Settings$ProjectSettings"))[0].$ID), rt = st.settingsParts.find((x) => x.$Type === "Settings$RuntimeSettings");
  await step("start-up flow", () => s.model.ops(st.$ID, [{ type: "setProperty", unitId: st.$ID, targetId: rt.$ID, propertyName: "afterStartupMicroflow", value: "Core.ASU_Proof" }]).then(() => "Core.ASU_Proof")); await wait(5);
  if (run() === 0) {
    await step("the log", async () => { let t = ""; try { t = await s.call("read_file", { path: "/app-logs/app.log" }); } catch (e) { t = e.message; } const at = t.split("\n").filter((l) => /SPB308|Test-proof endpoint/.test(l)); if (at.length) return at.join(" | "); throw new Error(`no line of ours: ${t.slice(-600)}`); });
    for (const p of ["test-proof/unit-tests", "nothing-here/x"]) await step(`GET ${p}`, async () => { const r = await fetch(`http://localhost:${port}/${p}`); return `${r.status} ${(await r.text()).slice(0, 80)}`; });
  }
  await stop();
};
async function connectionCalls({ s, w, say, calls }) {
  const F = "Core.ASU_Proof", MF = "Microflows$Microflow", said = [];
  if (w.script) {
    for (const c of calls) {
      const t = (await w.lisp(`(read (${MF} ${F} :depth 3))`))[0], u = await w.unit(MF, F), before = c === calls[0] ? null : null;
      const maps = c.maps.map(([p, k, v]) => `(JavaActionParameterMapping "Core.${c.n}.${p}" ${k === "entity" ? `(EntityTypeCodeActionParameterValue "${v}")` : `(BasicCodeActionParameterValue "${v}")`})`).join(" ");
      if (c === calls[0]) say(`FLOW ${t.slice(0, 2500)}`);
      const flow = t.match(/\(SequenceFlow \(id "(\w+)"\)/g)?.map((x) => x.match(/"(\w+)"/)[1]), root = t.match(/\(id "(\w+)"\)/)[1], act = `(ActionActivity (JavaActionCallAction :javaAction "Core.${c.n}" :outputVariableName "${c.out}" :parameterMappings (${maps})))`;
      said.push(await insertBeforeLog({ s, w, F, act, root, flow, t }));
    }
    return said.join(" | ");
  }
  for (const c of calls) {
    const u = await w.unit(MF, F), os = u.objectCollection.objects, log = os.find((o) => /LogMessage/.test(o.action?.$Type ?? "")), li = os.indexOf(log), fi = u.flows.findIndex((f) => f.destination === log.$ID), from = os.findIndex((o) => o.$ID === u.flows[fi].origin), n = os.length;
    said.push(await s.call("ped_update_document", { documentType: MF, documentName: F, operations: [
      { path: "/objectCollection/objects", operation: { type: "add", value: { $Type: "Microflows$ActionActivity", x: 400, y: 100 } } }] }));
    const at = (await w.unit(MF, F)).objectCollection.objects.findIndex((o) => o.$Type === "Microflows$ActionActivity" && !os.some((x) => x.$ID === o.$ID));
    said.push(await s.call("ped_update_document", { documentType: MF, documentName: F, operations: [{ path: `/objectCollection/objects/${at}/action`, operation: { type: "set", value: { $Type: "Microflows$JavaActionCallAction", javaAction: `Core.${c.n}`, outputVariableName: c.out } } }] }));
    for (const [p, k, v] of c.maps) said.push(await s.call("ped_update_document", { documentType: MF, documentName: F, operations: [{ path: `/objectCollection/objects/${at}/action/parameterMappings`, operation: { type: "add", value: { $Type: "Microflows$JavaActionParameterMapping", parameter: `Core.${c.n}.${p}`, parameterValue: k === "entity" ? { $Type: "Microflows$EntityTypeCodeActionParameterValue", entity: v } : { $Type: "Microflows$BasicCodeActionParameterValue", argument: v } } } }] }));
    const now = await w.unit(MF, F), i = (oid) => now.objectCollection.objects.findIndex((o) => o.$ID === oid), f = now.flows.findIndex((x) => x.destination === log.$ID);
    said.push(await s.call("ped_update_document", { documentType: MF, documentName: F, operations: [{ path: "/flows", operation: { type: "remove", index: f } }, { path: "/flows", operation: { type: "add", value: { $Type: "Microflows$SequenceFlow", originId: `$id(/objectCollection/objects/${i(now.flows[f].origin)})`, destinationId: `$id(/objectCollection/objects/${at})` } } }, { path: "/flows", operation: { type: "add", value: { $Type: "Microflows$SequenceFlow", originId: `$id(/objectCollection/objects/${at})`, destinationId: `$id(/objectCollection/objects/${i(log.$ID)})` } } }] }));
    say(`   ${c.n}: ${slim((await w.unit(MF, F)).objectCollection.objects[at].action)}`);
  }
  return said.join(" | ").slice(0, 1200);
}
// script form: the new step goes between the step before the log line and the log line
async function insertBeforeLog({ s, w, F, act, root }) {
  const u = await w.unit("Microflows$Microflow", F), hex = (g) => g; void hex;
  const r = (await w.lisp(`(read (Microflows$Microflow ${F} :depth 4))`))[0];
  const log = r.match(/\(ActionActivity \(id "(\w+)"\)(?:(?!\(ActionActivity).)*?LogMessageAction/s)?.[1], fl = [...r.matchAll(/\(SequenceFlow \(id "(\w+)"\)[^()]*(?:\(id "(\w+)"\))[^()]*(?:\(id "(\w+)"\))/g)].map((m) => [m[1], m[2], m[3]]), mine = fl.find((x) => x[2] === log);
  if (!log || !mine) throw new Error(`the read isn't in the shape expected: ${r.slice(0, 1800)}`);
  return (await w.lisp(`(let ((a ${act})) (update Microflows$Microflow ${F} (insert (into (id "${root}") objects) a) (delete (id "${mine[0]}")) (insert (into (id "${root}") flows) (SequenceFlow (id "${mine[1]}") (id a))) (insert (into (id "${root}") flows) (SequenceFlow (id a) (id "${log}")))))`)).join(" ");
}
