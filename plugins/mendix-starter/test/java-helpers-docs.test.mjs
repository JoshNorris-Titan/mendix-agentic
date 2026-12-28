// SPB-316: who makes the starter's three Java actions goes by whether the connection has compile_java, never by a version:
// Claude makes, codes and compiles them there, and Josh is asked (Sitting A4 to A6, unchanged) only elsewhere. These checks
// keep the page, Sitting A's rows, the skills that send the reader there and the code templates saying the same thing.
// Run with: node --test plugins/mendix-starter/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.join(import.meta.dirname, "..", "skills"), SUITE = path.join(root, "..", "..", "mendix-agentic");
const read = (...p) => fs.readFileSync(path.join(root, ...p), "utf8").replaceAll("\r", "");
const flat = (s) => s.replace(/\s+/g, " ");
const page = read("scaffold-core-module", "reference", "java-helpers.md"), manual = read("new-mendix-project", "reference", "manual-steps.md");
const files = fs.readdirSync(root, { recursive: true }).filter((f) => /\.(md|java)$/.test(f));

// what the page's table says of each action
const rows = [...page.matchAll(/^\| `Core\.(JA_\w+)` \| `([^`]+)` \| ([^|]+) \| ([^|]+) \| (\w+) \| `([^`]+)` \|$/gm)].map(([, name, folder, tp, params, ret, code]) => ({ name, folder, tp, params, ret, code }));
const blocks = (lang) => [...page.matchAll(new RegExp("```" + lang + "\\n([\\s\\S]*?)```", "g"))].map((m) => m[1].trim());

test("on a connection that can't make a Java action, Josh's steps A4 to A6 are word for word what they were", () => {
  assert.deepEqual(manual.split("\n").filter((l) => /^\| A[456] \|/.test(l)), [
    "| A4 | Java action `Core.JA_GetApplicationRootUrl` | Folder `998. Configuration`; no parameters; returns String | `ped_read_document` |",
    "| A5 | Java action `Core.JA_GetObjectKey` | Folder `993. Change Log`; type parameter `RecordType`; parameter `Record` of type parameter `RecordType`; returns String | `ped_read_document` |",
    "| A6 | Java action `Core.JA_TestProof_Register` | Folder `995. Unit Tests`; no parameters; returns Boolean | `ped_read_document` |",
  ]);
  assert.match(flat(manual), /Everywhere else all three rows stay as they are above\./);
  assert.match(flat(manual), /Once the actions exist and the app has been built once, Claude writes the user code between `BEGIN USER CODE` \/ `END USER CODE` from the templates\./);
});

test("compile_java among the connection's tools decides, not a version, and then Josh isn't asked", () => {
  const who = page.slice(page.indexOf("## Who makes them"), page.indexOf("## 1. "));
  assert.match(who, /Go by the connection's own tools, not the version/);
  assert.match(flat(who), /\*\*`compile_java` is one of them:\*\* Claude makes all three, below\. Leave A4, A5 and A6 out of Sitting A\./);
  assert.match(flat(who), /\*\*`compile_java` isn't:\*\* all three are Josh's \(Sitting A4 to A6/);
  // one refused create: that one alone, parked, not sent again; the skills that use the actions leave the rule to the page
  assert.match(flat(who), /\*\*It is, but one create is refused:\*\* read that action back\. If it isn't there, that one alone is Josh's: its row stays in Sitting A, it is parked in `work\/setup\.md`, and the create isn't sent again/);
  for (const f of ["scaffold-core-module/SKILL.md", "scaffold-verification/SKILL.md", "scaffold-verification/reference/test-proof-endpoint.md"])
    assert.equal(flat(read(f)).match(/leaves (?:it|the action)? ?to Josh \(no `compile_java`, or that create was refused\)/g)?.length, 1, f);
  assert.doesNotMatch(who, /11\.\d/);
  assert.match(flat(manual), /Where the connection has the tool `compile_java`, Claude has made all three before this sitting, and the checklist leaves those rows out/);
  // Josh's own action is found on a connection with no ped_read_document too
  for (const t of [who, manual]) assert.match(t, /\(read \(JavaActions\$JavaAction Core\.<name> :depth 3\)\)/);
});

test("the run makes them before security and before Sitting A goes out", () => {
  const run = read("new-mendix-project", "SKILL.md"), at = (s) => { const i = run.indexOf(s); assert.ok(i > 0, s); return i; };
  assert.ok(at("| 3 | main |") < at("| 3b | main | The three Java actions, where the connection has `compile_java`"));
  assert.ok(at("| 3b | main |") < at("| 4 | main | Security")); assert.ok(at("| 4 | main | Security") < at("**Hand out Sitting A**"));
  assert.match(run, /`work\/studio-pro-checklist\.md` \(without A4 to A6 where the connection has `compile_java`, but for one whose create was refused\)/);
});

// a sentence (or table row) that sends the reader to Sitting A4, A5 or A6 without saying, in itself, when that applies
const CONDITION = /`?compile_java`?|only where|couldn't make|where that action is Josh's/;
const loose = (text) => text.replaceAll("\r", "").replace(/^\/\/ ?/gm, "").split(/\n(?=\s*(?:\||[-*] |\d+\. |\n))/).flatMap((b) => flat(b).split(/(?<=[.;]\**)\s+(?=[A-Z*`"])/)).filter((s) => /Sitting A[456]\b|\bA[456] to A[456]\b/.test(s) && !CONDITION.test(s));

test("no page or template says, with no condition in the same sentence, that Java actions are Josh's or that the connection refuses them", () => {
  for (const f of files) {
    const t = read(f);
    assert.doesNotMatch(flat(t), /refuses Java action create|Java actions are refused by the connection/, f);
    assert.deepEqual(loose(t), [], f);
  }
  // it catches one beside a compile_java elsewhere in the same file, in running text, a table and a list
  for (const bad of ["The start-up call waits for Sitting A6.", "| x | Definition by Josh (Sitting A6) |", "- Josh makes it (Sitting A4)."])
    assert.equal(loose(`Where the connection has \`compile_java\`, Claude makes it.\n${bad}\nMore.`).length, 1, bad);
});

test("the suite's list of what the connection can't do says where Claude makes a Java action", () => {
  const row = fs.readFileSync(path.join(SUITE, "skills/studio-pro-authoring/reference/unattended-run.md"), "utf8").split(/\r?\n/).filter((l) => /^\| Create or change a Java action/.test(l));
  assert.equal(row.length, 1); assert.match(row[0], /a connection with `compile_java`, 11\.16\.0 and later, makes it\) \| Sitting A \|/);
});

test("the page's calls make what its table says, and the table is Sitting A's", () => {
  assert.equal(rows.length, 3);
  const [creates, insert] = blocks("lisp"), lines = creates.split("\n"); assert.equal(lines.length, 3);
  for (const [i, r] of rows.entries()) {
    const a = manual.split("\n").find((l) => l.includes(`\`Core.${r.name}\``)); assert.ok(a.includes(`Folder \`${r.folder}\``) && a.includes(`returns ${r.ret}`), r.name);
    assert.ok(lines[i].startsWith(`(create JavaActions$JavaAction Core "${r.folder}" (JavaAction "${r.name}" `), lines[i]);
    assert.ok(lines[i].includes(`:returnType (:type "${r.ret}")`), lines[i]);
    assert.equal(lines[i].includes(':typeParameters ("RecordType")'), r.tp !== "none", lines[i]);
    const code = path.join(root, "scaffold-core-module", "reference", r.code); assert.ok(fs.existsSync(code), r.code);
    assert.match(fs.readFileSync(code, "utf8"), new RegExp(`^// Core\\.${r.name} `)); assert.match(fs.readFileSync(code, "utf8"), /---- BEGIN USER CODE[^\n]*\r?\n[\s\S]+?---- END USER CODE/);
  }
  for (const s of [...lines, insert]) { const bare = s.replace(/"[^"]*"/g, ""); assert.equal(bare.split("(").length, bare.split(")").length, `brackets: ${s}`); }
  const calls = blocks("json").map((x) => JSON.parse(x)), add = calls.pop(), text = (l, k) => l.match(new RegExp(`:${k} "([^"]*)"`))[1]; assert.equal(calls.length, 3);
  for (const [i, r] of rows.entries()) { // the same action on either kind of connection
    const [d] = calls[i].documents, c = d.documentContent;
    assert.deepEqual([d.documentType, d.moduleName, d.documentName, d.folderPath, c.name, c.returnType.type, c.typeParameters], ["JavaActions$JavaAction", "Core", r.name, r.folder, r.name, r.ret, r.tp === "none" ? undefined : ["RecordType"]]);
    assert.deepEqual([c.returnName, c.documentation], [text(lines[i], "returnName"), text(lines[i], "documentation")]);
  }
  assert.equal(add.documentName, "Core.JA_GetObjectKey"); assert.equal(add.operations[0].operation.value.type.typeParameterId, "$id(/actionTypeParameters/0)");
  // the code reads the parameter by the name the page gives it
  assert.match(insert, /JavaActionParameter "Record"/); assert.equal(add.operations[0].operation.value.name, "Record");
  assert.match(read("scaffold-core-module", "templates", "java", "JA_GetObjectKey.java"), /this\.Record\b/);
});

test("the start comes before the code, the handler before the compile, and the scripts named are in the suite", () => {
  const at = (s) => { const i = page.indexOf(s); assert.ok(i > 0, s); return i; };
  assert.ok(at("## 2. The files, by one start") < at("## 3. The code")); assert.ok(at("TestProofHandler.java` to") < at("## 4. Compile"));
  assert.match(flat(page), /\*\*Read its text:\*\* `Compilation succeeded\.` is a pass; a failed compile isn't marked as an error/);
  const named = [...page.matchAll(/scripts\/suite\.mjs" (skills\/\S+\.mjs)/g)].map((m) => m[1]); assert.ok(named.length >= 2);
  for (const n of named) assert.ok(fs.existsSync(path.join(SUITE, n)), n);
  // the start: from a stopped app, by the way the connection has, and nothing goes on until the files are there
  const start = page.slice(page.indexOf("## 2. "), page.indexOf("## 3. "));
  assert.match(start, /app-run\.mjs --mcp-port <port> --restart$/m); assert.match(start, /has `execute_handler`:/); assert.match(start, /`NO HANDLER`/);
  assert.deepEqual([...start.matchAll(/run-app\.ps1" -Action (\w+)/g)].map((m) => m[1]), ["stop", "start", "stop"]);
  assert.match(fs.readFileSync(path.join(SUITE, "skills/autonomous/scripts/run-app.ps1"), "utf8"), /ValidateSet\('start', 'stop'\)/);
  assert.match(fs.readFileSync(path.join(SUITE, "skills/studio-pro-authoring/scripts/app-run.mjs"), "utf8"), /NO HANDLER: this Studio Pro's connection has no execute_handler/);
  for (const r of rows) assert.ok(start.slice(start.indexOf("**Then look:**")).includes(`\`${r.name}.java\``), r.name);
  assert.match(fs.readFileSync(path.join(SUITE, "skills/studio-pro-authoring/scripts/read-unit.mjs"), "utf8"), /parseArgs\(process\.argv\.slice\(2\), \["ids", "summary"\]\)/);
});

test("each action's proof is one setup really runs: two first tests and the endpoint's own line, no flow made for it", () => {
  const proof = page.slice(page.indexOf("## 5. ")), first = read("scaffold-verification", "reference", "first-tests.md");
  for (const r of rows) assert.match(proof, new RegExp(`^\\| \`Core\\.${r.name}\` \\| `, "m"));
  const tests = [...proof.matchAll(/`(UT_JA_\w+)`/g)].map((m) => m[1]); assert.equal(tests.length, 2);
  for (const n of tests) assert.match(first, new RegExp(`^\\| \`${n}\` \\|`, "m"));
  assert.match(proof, /prints a `TESTS` line, not `NOT AVAILABLE` after `PROOF`/);
  assert.match(fs.readFileSync(path.join(SUITE, "skills/studio-pro-authoring/scripts/run-unit-tests.mjs"), "utf8"), /`PROOF {5}NOT AVAILABLE[\s\S]*`TESTS {5}/);
  assert.doesNotMatch(page, /start-up flow that calls them/);
});
