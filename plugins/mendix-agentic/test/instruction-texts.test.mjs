// Instruction texts that must stay true for every project: the Studio Pro version and the argument shapes the
// suite's own manuals give, and the six gates' texts. Each test names the ticket that fixed the text.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(PLUGIN, rel), "utf8");

// SPB-190: every place that tells a session how to call ped_check_errors gives the 11.12.x shape (documents) beside
// 11.15.x's (filters), each call shaped right and labelled with its own version, and no whole-app check is given as
// `{}` alone. (The hook's and check-all's calls are checked by running them: hooks.test.mjs, check-all.test.mjs.)
const DOCS_CALL = /\bdocuments"?\s*:\s*\[/;
// Each inline code span that is an error-check call, with the version written nearest it: right after the span
// (" on 11.12.x") when there is one, else the last one before it. Table rows are left to the table check.
function calls(text) {
  const out = [];
  const lines = text.split("\n");
  const prose = lines.map((l) => (l.trimStart().startsWith("|") ? " ".repeat(l.length) : l)).join("\n")
    .replace(/```[\s\S]*?```/g, (b) => b.replace(/[^\n]/g, " ")); // fenced blocks are payloads, not calls
  for (const m of prose.matchAll(/`([^`]+)`/g)) {
    const span = m[1];
    if (!DOCS_CALL.test(span) && !/documentNamePrefix/.test(span)) continue;
    const after = prose.slice(m.index + m[0].length, m.index + m[0].length + 16).match(/^[\s,]*on\s+\**(11\.1[25])/);
    const before = [...prose.slice(0, m.index).matchAll(/11\.1[25]/g)].at(-1);
    out.push({ span, version: after ? after[1] : before ? before[0] : null });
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
    for (const c of docs) { assert.ok(isDocumentsCall(c.span), `${rel}: ${c.span}`); assert.equal(c.version, "11.12", `${rel}: ${c.span} labelled ${c.version}`); }
    for (const c of filt) { assert.ok(isFiltersCall(c.span), `${rel}: ${c.span}`); assert.equal(c.version, "11.15", `${rel}: ${c.span} labelled ${c.version}`); }
  }
  // the reference table: the 11.15.x column holds only filters calls (or `{}`), the 11.12.x column only documents calls
  const t = read("skills/studio-pro-authoring/reference/expressions-and-errors.md");
  const rows = t.split("\n").filter((l) => l.startsWith("|"));
  const head = rows[0].split("|").map((c) => c.trim());
  assert.match(head[2], /^11\.15\.x: it takes `filters`/);
  assert.match(head[3], /^11\.12\.x: it takes `documents`/);
  const cell = (label, col) => rows.find((r) => r.startsWith(`| ${label} |`)).split("|")[col].trim();
  for (const label of ["One document", "A domain model"]) {
    assert.ok(isFiltersCall(cell(label, 2)), cell(label, 2));
    assert.ok(isDocumentsCall(cell(label, 3)), cell(label, 3));
  }
  assert.equal(cell("The whole app", 2), "`{}` (no filter)");
  assert.doesNotMatch(cell("The whole app", 3), /`\{\}`/);
  assert.match(t, /Only 11\.12\.x and 11\.15\.x are tested: on any other version, or with\s+none set, read the tool's own input schema/);
  // the gate's message comes from errorCheckCalls in hooks/lib.mjs, which only names a shape for a tested version
  assert.match(read("hooks/lib.mjs"), /if \(maj === 11 && min === 15\) return "filters";/);
  for (const rel of ["skills/gate-5-prove/SKILL.md", "skills/studio-pro-authoring/reference/view-entities-oql.md"]) {
    assert.match(read(rel), /The whole-app check on 11\.12\.x/, rel);
  }
  assert.match(read("skills/studio-pro-authoring/reference/expressions-and-errors.md"), /\*\*The whole-app check on 11\.12\.x\*\* \(where/);
});

// SPB-200: the builder and the build step name the screen check's newer findings: field events under ACTION,
// EDITABLE, and the `{1}` a text shows under BINDING / CAPTION. Every finding they name is one pages.md's table has.
test("builder and build-step texts name events, editability and {1} among the page-check findings", () => {
  const table = read("skills/studio-pro-authoring/reference/pages.md");
  const tags = new Set([...table.matchAll(/^\| `([A-Z-]+)` \|/gm)].map((m) => m[1]));
  for (const t of ["ACTION", "EDITABLE", "BINDING", "CAPTION"]) assert.ok(tags.has(t), t);
  for (const rel of ["agents/model-builder.md", "skills/gate-3-build/SKILL.md"]) {
    const t = read(rel);
    assert.doesNotMatch(t, /widgets, captions, bindings, actions,\s+order, styling/, rel);
    for (const tag of ["ACTION", "EDITABLE", "BINDING", "CAPTION"]) assert.match(t, new RegExp("`" + tag + "`"), `${rel}: ${tag}`);
    assert.match(t, /on-change/, rel);
    assert.match(t, /\{1\}/, rel);
    // every finding tag the text names is one the screen check reports
    for (const m of t.matchAll(/`([A-Z][A-Z-]{3,})`/g)) assert.ok(tags.has(m[1]), `${rel}: ${m[1]} is not a finding in pages.md`);
  }
});
