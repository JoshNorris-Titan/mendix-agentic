// SPB-017 live run on the throwaway (11.12.6, port 7796): first rule on a rule-less entity via
// access-rules.mjs plan --new-rule, then --remove-rule; each call made as printed, then check.
// Usage: node live-run.mjs  (from this folder; writes live-run.log beside it)
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { connect, resultText } from "../../../plugins/mendix-agentic/lib/mcp-rpc.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HELPER = path.join(HERE, "..", "..", "..", "plugins", "mendix-agentic", "skills", "studio-pro-authoring", "scripts", "access-rules.mjs");
const PORT = 7796, MOD = "MyFirstModule", ENT = "ZZ_FirstRule", OTHER = "ZZ_FirstRuleGroup";
const lines = [];
const log = (s) => { console.log(s); lines.push(s); };
const { rpc } = await connect(PORT, { client: "mendix-agentic-spb017", timeoutMs: 180000 });
const call = async (name, args) => { const r = await rpc("tools/call", { name, arguments: args }); return { err: !!r.isError, text: resultText(r) }; };
const dm = { documentType: "DomainModels$DomainModel", documentName: MOD };
const read = async (p) => { const r = await call("ped_read_document", { ...dm, paths: [p] }); return r.text; };
const entNames = async () => [...(await read("/entities")).matchAll(/"name":\s*"([^"]+)"/g)].map((m) => m[1]);

// (a) setup: entity with two attributes, a second entity, an association owned by ZZ_FirstRule; no rules
const findIdx = async (n) => { const t = JSON.parse((await read("/entities")).replace(/^[^\[{]*/, "")); const arr = Array.isArray(t) ? t : (t.results?.[0]?.result ?? Object.values(t)[0]); return arr.findIndex((e) => e.name === n); };
for (const [name, attrs] of [[ENT, [{ name: "Label", type: "String" }, { name: "Amount", type: "Integer" }]], [OTHER, [{ name: "Name", type: "String" }]]]) {
  if ((await findIdx(name)) < 0) { const r = await call("ped_update_document", { ...dm, operations: [{ path: "/entities", operation: { type: "add", value: { $Type: "DomainModels$Entity", name, attributes: attrs } } }] }); log(`setup add ${name}: ${r.text.slice(0, 200)}`); }
}
const ei = await findIdx(ENT), gi = await findIdx(OTHER);
const assoc = `${ENT}_${OTHER}`;
if (!(await read("/associations")).includes(`"${assoc}"`)) {
  const r = await call("ped_update_document", { ...dm, operations: [{ path: "/associations", operation: { type: "add", value: { $Type: "DomainModels$Association", name: assoc, parentEntity: `$id(/entities/${ei})`, childEntity: `$id(/entities/${gi})` } } }] });
  log(`setup add ${assoc}: ${r.text.slice(0, 200)}`);
}
log(`entity ${ENT} at ${ei}; its rules: ${(await read(`/entities/${ei}/accessRules`)).slice(0, 200)}`);
log(`associations (raw read, for the member list): ${(await read("/associations")).slice(0, 1500)}`);

const helper = (...a) => { const r = spawnSync(process.execPath, [HELPER, ...a, "--port", String(PORT), "--version", "11.12.6"], { encoding: "utf8", cwd: HERE }); log(`$ access-rules.mjs ${a.join(" ")}\n${r.stdout}${r.stderr}exit ${r.status}`); return r; };
const runCalls = async (out) => {
  const calls = [...out.matchAll(/--- call \d+ of \d+: ped_update_document\n(.+)/g)].map((m) => JSON.parse(m[1]));
  for (const args of calls) { const r = await call("ped_update_document", args); log(`call: ${JSON.stringify(args.operations)}\n -> ${r.err ? "ERROR " : ""}${r.text.slice(0, 300)}`); }
  return calls.length;
};
const XP = "[Amount > 0]";
// (b) first rule
const snap1 = path.join(HERE, "snapshot-new-rule.json"), snap2 = path.join(HERE, "snapshot-remove-rule.json");
const p1 = helper("plan", "--entity", `${MOD}.${ENT}`, "--new-rule", "--role", `${MOD}.User`, "--xpath", XP, "--member", "Label", "--rights", "ReadOnly", "--out", snap1);
const n1 = p1.status === 0 ? await runCalls(p1.stdout) : 0;
const c1 = helper("check", "--snapshot", snap1);
log(`rule members after: ${(await read(`/entities/${ei}/accessRules/0/memberAccesses`)).slice(0, 1200)}`);
// (c) remove it
const p2 = helper("plan", "--entity", `${MOD}.${ENT}`, "--remove-rule", "--role", `${MOD}.User`, "--xpath-is", XP, "--out", snap2);
const n2 = p2.status === 0 ? await runCalls(p2.stdout) : 0;
const c2 = helper("check", "--snapshot", snap2);
log(`RESULT new-rule plan ${p1.status} calls ${n1} check ${c1.status}; remove-rule plan ${p2.status} calls ${n2} check ${c2.status}`);
fs.writeFileSync(path.join(HERE, "live-run.log"), lines.join("\n") + "\n");
process.exit(0);
