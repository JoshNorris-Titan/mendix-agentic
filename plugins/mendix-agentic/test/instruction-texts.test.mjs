// Instruction texts that must stay true for every project: the Studio Pro version and the argument shapes the
// suite's own manuals give, and the seven roles' texts. Each test names the ticket that fixed the text.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import { fact, versionsWith } from "../lib/studio-pro-versions.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(PLUGIN, rel), "utf8");

// every place that tells a session how to call ped_check_errors gives both shapes (documents and filters),
// each call shaped right and labelled with what the check takes, or the versions that take it, and no whole-app check is given as
// `{}` alone. (The hook's and check-all's calls are checked by running them: hooks.test.mjs, check-all.test.mjs.)
const DOCS_CALL = /\bdocuments"?\s*:\s*\[/;
// Each inline code span that is an error-check call, with the shape its label names: right after the span ("where the check
// takes `filters`") when there is one, else the last versions before it. Table rows are left to the table check.
function calls(text) {
  const out = [];
  const lines = text.split("\n");
  const prose = lines.map((l) => (l.trimStart().startsWith("|") ? " ".repeat(l.length) : l)).join("\n")
    .replace(/```[\s\S]*?```/g, (b) => b.replace(/[^\n]/g, " ")); // fenced blocks are payloads, not calls
  for (const m of prose.matchAll(/`([^`]+)`/g)) {
    const span = m[1];
    if (!DOCS_CALL.test(span) && !/documentNamePrefix/.test(span)) continue;
    const rest = prose.slice(m.index + m[0].length);
    const after = rest.match(/^[\s,]*where (?:the check|it)\s+takes `(\w+)`/)?.[1], first = rest.match(/^[\s,]*on\s+\**(\d+\.\d+\.\d+)/)?.[1] ?? [...prose.slice(0, m.index).matchAll(/\b(\d+\.\d+\.\d+) to \d+\.\d+\.\d+/g)].at(-1)?.[1];
    out.push({ span, label: after ?? fact(first, "errorCheck") });
  }
  return out;
}
const isDocumentsCall = (s) => DOCS_CALL.test(s) && /documentType/.test(s) && /documentName\b/.test(s) && !/documentNamePrefix|filters/.test(s);
const isFiltersCall = (s) => /filters/.test(s) && /documentNamePrefix/.test(s) && !DOCS_CALL.test(s);

test("error-check instructions give both argument shapes, each right for its version", () => {
  for (const rel of [
    "skills/studio-pro-authoring/SKILL.md",
    "agents/model-reviewer.md",
    "skills/studio-pro-authoring/reference/domain-model.md",
    "skills/studio-pro-authoring/reference/microflows.md",
  ]) {
    const found = calls(read(rel));
    const docs = found.filter((c) => DOCS_CALL.test(c.span));
    const filt = found.filter((c) => !DOCS_CALL.test(c.span));
    assert.ok(docs.length && filt.length, `${rel}: both shapes given`);
    for (const c of docs) { assert.ok(isDocumentsCall(c.span), `${rel}: ${c.span}`); assert.equal(c.label, "documents", `${rel}: ${c.span} labelled ${c.label}`); }
    for (const c of filt) { assert.ok(isFiltersCall(c.span), `${rel}: ${c.span}`); assert.equal(c.label, "filters", `${rel}: ${c.span} labelled ${c.label}`); }
  }
  // the reference table: the filters column holds only filters calls (or `{}`), the documents column only documents calls
  const t = read("skills/studio-pro-authoring/reference/expressions-and-errors.md");
  const rows = t.split("\n").filter((l) => l.startsWith("|"));
  const head = rows[0].split("|").map((c) => c.trim());
  assert.match(head[2], /^It takes `filters`/);
  assert.match(head[3], /^It takes `documents`/);
  const cell = (label, col) => rows.find((r) => r.startsWith(`| ${label} |`)).split("|")[col].trim();
  for (const label of ["One document", "A domain model"]) {
    assert.ok(isFiltersCall(cell(label, 2)), cell(label, 2));
    assert.ok(isDocumentsCall(cell(label, 3)), cell(label, 3));
  }
  assert.equal(cell("The whole app", 2), "`{}` (no filter)");
  assert.doesNotMatch(cell("The whole app", 3), /`\{\}`/);
  assert.match(t, /Proven with `filters` on 11\.15\.0 to 11\.16\.1 and with `documents` on 11\.12\.2 to 11\.14\.0; 11\.17\.0 to\s+11\.18\.0 have no `ped_check_errors`[\s\S]{0,160}On any other version, or with\s+none set, read the tool's own input schema/);
  // the gate's message comes from errorCheckCalls in hooks/lib.mjs, which only names a shape for a tested version
  assert.deepEqual([versionsWith("errorCheck", "filters"), versionsWith("errorCheck", "documents"), versionsWith("errorCheck", "script")], [["11.15.0", "11.16.0", "11.16.1"], ["11.12.2", "11.12.3", "11.12.4", "11.12.5", "11.12.6", "11.12.7", "11.12.8", "11.12.9", "11.13.0", "11.14.0"], ["11.17.0", "11.17.1", "11.18.0"]]);
  assert.match(read("skills/studio-pro-authoring/reference/view-entities-oql.md"), /The whole-app check by mx check/);
  assert.match(read("skills/studio-pro-authoring/reference/expressions-and-errors.md"), /\*\*The whole-app check by mx check\*\* \(where/);
});

// SPB-073: QA's whole-app check is the local build and start, not a ped_check_errors sweep of every document
// (on 11.12.6 that sweep timed out batch after batch). Where the app can't be run it falls back: one {} call
// where the check takes filters, the plan's documents where it takes documents, with "the whole app was not checked". The Developer's check stays.
test("QA's error check is the local build, with a fallback that says what it didn't check", () => {
  const t = read("skills/qa-tester/SKILL.md");
  const step1 = t.slice(t.indexOf("## 1. Error check"), t.indexOf("## 2. Unit tests"));
  assert.match(step1, /^## 1\. Error check: the local build$/m);
  assert.match(step1, /whole-app check/);
  assert.match(step1, /whether or not the project has unit\s+tests/);
  assert.match(step1, /app-run\.mjs --restart/);
  assert.match(step1, /run-app\.ps1 -Action stop` then `-Action start`/);
  assert.match(step1, /`allowRunApp: true`/);
  assert.match(step1, /\*\*A hands-off run\*\*, whatever the project's rules say: `autonomous\/scripts\/run-app\.ps1 -Action\s+start`/);
  assert.match(step1, /`app-run\.mjs` answering `REFUSED`/);
  assert.match(read("skills/studio-pro-authoring/scripts/app-run.mjs"), /stop\(2, "REFUSED: allowRunApp is not true/);
  // the hands-off reference starts the app once, at qa-tester step 1, and calls that start the error check
  const run = read("skills/autonomous/reference/run.md");
  assert.match(run, /That\s+start is QA's whole-app error check \(`qa-tester` step 1\)/);
  assert.match(run, /`qa-tester` step 1, its error check; don't start it again/);
  assert.match(step1, /Where that answers `NO HANDLER`/);
  assert.match(step1, /needs the workspace's\s+`autonomous` block/);
  assert.match(step1, /look for errors\s+first/);
  assert.match(step1, /"contains errors" refusal is an\s+error result/);
  assert.match(step1, /a start that fails is a red QA result/);
  assert.match(step1, /`gate-result\.mjs qa-tester red "<reason>"`, and the run parks/);
  assert.match(step1, /\*\*In a hands-off run\*\* there is no fallback/);
  assert.match(step1, /a session Josh drives only/);
  for (const tag of ["NO CONNECTION", "NO PORT", "HANDLER CHANGED"]) {
    assert.ok(step1.includes(tag), `step 1 names ${tag}`);
    assert.match(read("skills/studio-pro-authoring/scripts/app-run.mjs"), new RegExp("stop\\(2, [\"`]" + tag), tag);
  }
  // the outputs step 1 names are ones the scripts print (in a say()/stop() call or an output line, not a comment)
  const appRun = read("skills/studio-pro-authoring/scripts/app-run.mjs");
  const runApp = read("skills/autonomous/scripts/run-app.ps1");
  assert.match(step1, /`BUILD     fresh files under\s+deployment\/`/);
  assert.match(appRun, /say\(`BUILD     fresh files under deployment\//);
  assert.match(appRun, /stop\(1, "NOT STARTED:/);
  assert.match(appRun, /stop\(1, `TIMEOUT:/);
  assert.match(appRun, /stop\(2, `FAILED: /);
  assert.match(appRun, /stop\(2, `NO HANDLER: /);
  assert.match(appRun, /say\(`RUNNING   /);
  assert.match(appRun, /say\(`URL=\$\{url\}`\)/);
  assert.match(appRun, /say\("WARNING   [^"]*previous build/);
  for (const tag of ["NOT STARTED", "TIMEOUT", "FAILED:", "NO HANDLER", "RUNNING", "URL=", "previous build"]) assert.ok(step1.includes(tag), `step 1 names ${tag}`);
  assert.match(step1, /`started: <url> answered 200`/);
  assert.match(runApp, /"started: \$url answered 200 after/);
  assert.match(runApp, /\[Console\]::Out\.WriteLine\("FAILED: \$msg"\)/);
  assert.match(step1, /Fix each error this change\s+caused/);
  // the fallback: with filters its one call; with documents it checks the plan's documents and says the whole app wasn't checked
  assert.match(step1, /\*\*It takes `filters`:\*\* one call with no filter \(`\{\}`\)/);
  assert.match(step1, /\*\*It takes `documents`:\*\* every document in the plan's\s+documents\s+list/);
  assert.match(step1, /the\s+whole\s+app\s+was\s+not\s+checked/);
  assert.match(step1, /Check ID/);
  // no sweep of every document at QA, and no pointer to the sweep
  assert.doesNotMatch(t, /The whole-app check by mx check/);
  assert.doesNotMatch(t, /the whole app clean, not only the\s+documents in the plan/);
  assert.doesNotMatch(t, /every document is\s+named/);
  assert.doesNotMatch(t, /every document of every module/);
  assert.doesNotMatch(t, /read-unit\.mjs" --list/);
  // unit tests use step 1's build rather than starting the app themselves; the report line names the build
  const step2 = t.slice(t.indexOf("## 2. Unit tests"), t.indexOf("## 3."));
  assert.match(step2, /the build and start at step 1/);
  assert.match(t, /^ERROR CHECK  <the build: .*where it takes `documents`, the whole app was not checked/m);
  // the reference says QA doesn't use the sweep; the Developer's after-write check is untouched
  assert.match(read("skills/studio-pro-authoring/reference/expressions-and-errors.md"), /\*\*QA doesn't use this sweep\.\*\*/);
  assert.match(read("skills/developer/SKILL.md"), /Each document ends with `ped_check_errors` filtered to it\./);
});

// The builder and the build step name the screen check's newer findings: field events under ACTION,
// EDITABLE, and the `{1}` a text shows under BINDING / CAPTION. Every finding they name is one pages.md's table has.
test("builder and build-step texts name events, editability and {1} among the page-check findings", () => {
  const table = read("skills/studio-pro-authoring/reference/pages.md");
  const tags = new Set([...table.matchAll(/^\| `([A-Z-]+)` \|/gm)].map((m) => m[1]));
  for (const t of ["ACTION", "EDITABLE", "BINDING", "CAPTION"]) assert.ok(tags.has(t), t);
  for (const rel of ["agents/model-builder.md", "skills/developer/SKILL.md"]) {
    const t = read(rel);
    assert.doesNotMatch(t, /widgets, captions, bindings, actions,\s+order, styling/, rel);
    for (const tag of ["ACTION", "EDITABLE", "BINDING", "CAPTION"]) assert.match(t, new RegExp("`" + tag + "`"), `${rel}: ${tag}`);
    assert.match(t, /on-change/, rel);
    assert.match(t, /\{1\}/, rel);
    // every finding tag the text names is one the screen check reports
    for (const m of t.matchAll(/`([A-Z][A-Z-]{3,})`/g)) assert.ok(tags.has(m[1]), `${rel}: ${m[1]} is not a finding in pages.md`);
  }
});

test("SPB-276: a temporary check is documents of its own, never on an existing page, and deleted before a commit", () => {
  for (const f of ["skills/solution-architect/SKILL.md", "skills/qa-tester/SKILL.md"]) {
    const t = read(f).replace(/\s+/g, " ");
    assert.match(t, /\*\*A temporary check\*\*[^#]*documents of its own, never[^#]*existing page, flow or menu/, f);
    assert.match(t, /\*\*A temporary check\*\*[^#]*deleted (before anything is committed|as soon as it has run)/, f);
    assert.match(t, /\*A temporary check in the running app\*/, f);
  }
  for (const f of ["skills/qa-tester/SKILL.md", "skills/studio-pro-authoring/reference/unit-tests.md"]) assert.match(read(f).replace(/\s+/g, " "), /A hands-off run makes none/, f);
  assert.match(read("skills/solution-architect/SKILL.md"), /For a hands-off run plan none/);
  assert.match(read("skills/solution-architect/templates/plan.md"), /\*\*Temporary check:\*\*[\s\S]*nothing added to an existing page, flow or menu; deleted before/);
  assert.match(read("skills/studio-pro-authoring/reference/unit-tests.md"), /## A temporary check in the running app[\s\S]*check it can be deleted[\s\S]*mx\.data\.action[\s\S]*before anything is\s+committed[\s\S]*DELETED ALONG WITH IT/);
});
