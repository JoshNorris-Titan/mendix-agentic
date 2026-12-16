// screen-demo's instructions an agent follows the first time (SPB-175): every ```js example in SKILL.md and
// reference/writing-a-demo.md parses as a module, starts with the one import line, calls only helpers the library
// has, keeps passwords out of the script, and never presses a control that saves on a deployed environment. The
// look-only word list in writing-a-demo.md is the library's own. Pure: no browser. Run with:
//   node --test plugins/mendix-agentic/test/screen-demo-docs.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { readsAsChange, nameWords, CHANGE_BASE, wordForms } from "../skills/screen-demo/scripts/lib/env.mjs";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SKILL = path.join(PLUGIN, "skills", "screen-demo");
const LIB = path.join(SKILL, "scripts", "demo-lib.mjs");
const read = (f) => fs.readFileSync(f, "utf8").replace(/\r\n/g, "\n");
const DOCS = {
  "SKILL.md": read(path.join(SKILL, "SKILL.md")),
  "writing-a-demo.md": read(path.join(SKILL, "reference", "writing-a-demo.md")),
};

// The one import line every example starts with; the docs say to put the expanded ${CLAUDE_PLUGIN_ROOT} in place
// of PLUGIN_ROOT, with forward slashes.
export const IMPORT = 'import { startDemo } from "file:///PLUGIN_ROOT/skills/screen-demo/scripts/demo-lib.mjs";';

/** Every ```js block in a markdown text: [{ code, line }]. */
export function jsBlocks(text) {
  const out = [];
  for (const m of text.matchAll(/^```js\n([\s\S]*?)^```$/gm)) out.push({ code: m[1], line: text.slice(0, m.index).split("\n").length });
  return out;
}

/** The helpers startDemo returns, read from the library: the stoppable ones and the rest of its return. */
export function helperNames(src) {
  const stoppable = src.match(/const stoppable = \{([^}]*)\};/);
  const ret = src.match(/return \{\s*\n\s*(page: p,[^}]*)\};\s*\n\}\s*$/);
  if (!stoppable || !ret) return null;
  const names = new Set(stoppable[1].split(",").map((s) => s.trim()).filter(Boolean));
  for (const part of ret[1].split(",").map((s) => s.trim()).filter(Boolean)) {
    if (part.startsWith("...")) continue;
    names.add(part.split(":")[0].trim());
  }
  return names;
}

// the calls that press, answer, type into or pick in a control, and so could save
const PRESSES = /\b[ds]\.(click|dbl|ok|type|pick|pickNth|radio)\(([^;\n]*)\)/g;

/** What is wrong with one example, as text lines ([] when nothing). */
export function exampleProblems(code, helpers) {
  const out = [];
  const first = code.split("\n").find((l) => l.trim() && !l.trim().startsWith("//"));
  if (first !== IMPORT) out.push(`does not start with the import line (${JSON.stringify(first)})`);
  if (helpers) {
    for (const m of code.matchAll(/\b[ds]\.(\w+)\b/g)) if (!helpers.has(m[1])) out.push(`calls d.${m[1]}, which the library hasn't got`);
  }
  if (/password\s*:\s*["'`]/.test(code)) out.push("writes a password into the script");
  if (/target:\s*["']deployed["']/.test(code)) {
    for (const m of code.matchAll(PRESSES)) {
      const words = [...m[2].matchAll(/"([^"]*)"|'([^']*)'/g)].map((s) => s[1] ?? s[2]);
      if (m[1] === "ok" && !words.length) words.push("OK");
      for (const w of words) if (readsAsChange(nameWords(w)) || readsAsChange(w)) out.push(`d.${m[1]}(${m[2]}) reads as a change ("${w}") on a deployed environment`);
    }
  }
  return out;
}

/** Whether node parses the code as a module (top-level await allowed). Returns "" or node's message. */
export function parseProblem(code, dir) {
  const f = path.join(dir, `example-${Math.random().toString(36).slice(2)}.mjs`);
  fs.writeFileSync(f, code);
  const r = spawnSync(process.execPath, ["--check", f], { encoding: "utf8" });
  return r.status === 0 ? "" : String(r.stderr).trim().split("\n").slice(0, 5).join(" ");
}

test("every js example in the screen-demo docs parses, imports the library, uses real helpers and saves nothing on a deployed environment (SPB-175)", async () => {
  const helpers = helperNames(read(LIB));
  assert.ok(helpers && helpers.has("click") && helpers.has("run") && helpers.has("row"), "the library's helpers can be read");
  // the import line names an export the library has
  const lib = await import(pathToFileURL(LIB).href);
  assert.equal(typeof lib.startDemo, "function");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "screen-demo-docs-"));
  const problems = [];
  let count = 0;
  try {
    for (const [doc, text] of Object.entries(DOCS)) {
      for (const b of jsBlocks(text)) {
        count++;
        const where = `${doc} line ${b.line}`;
        for (const p of exampleProblems(b.code, helpers)) problems.push(`${where}: ${p}`);
        const parse = parseProblem(b.code, dir);
        if (parse) problems.push(`${where}: does not parse: ${parse}`);
      }
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  assert.ok(count >= 6, `found ${count} examples`);
  assert.deepEqual(problems, []);
  // the docs say once what PLUGIN_ROOT stands for
  assert.match(DOCS["writing-a-demo.md"], /`PLUGIN_ROOT`[^\n]*\$\{CLAUDE_PLUGIN_ROOT\}/);
});

test("the checks catch what the old examples did wrong (SPB-175)", () => {
  const helpers = new Set(["click", "run", "signIn", "say"]);
  const old = 'const d = await startDemo({ kind: "tutorial", target: "deployed", name: "x" });\nawait d.click("btnSubmit");\n';
  const p = exampleProblems(old, helpers);
  assert.ok(p.some((x) => /import line/.test(x)), "no import line");
  assert.ok(p.some((x) => /reads as a change \("btnSubmit"\)/.test(x)), "Submit on a deployed environment");
  assert.ok(exampleProblems(`${IMPORT}\nconst d = await startDemo({ name: "x" });\nawait d.zap();\n`, helpers).some((x) => /d\.zap/.test(x)));
  assert.ok(exampleProblems(`${IMPORT}\nawait d.signIn("a", "b", { password: "hunter2" });\n`, helpers).some((x) => /password/.test(x)));
  // the local app may save: the rule is for a deployed environment
  assert.deepEqual(exampleProblems(`${IMPORT}\nconst d = await startDemo({ ticket: "x-1", name: "x" });\nawait d.click("btnSave");\n`, helpers), []);
  assert.match(parseProblem("const x = ;\n", os.tmpdir()), /SyntaxError/);
});

test("writing-a-demo.md lists the whole look-only word list, as the library has it (SPB-175)", () => {
  const t = DOCS["writing-a-demo.md"];
  const section = t.slice(t.indexOf("## Look only"), t.indexOf("\n## ", t.indexOf("## Look only") + 5));
  assert.ok(section.length > 100, "a Look only section");
  for (const w of CHANGE_BASE) assert.ok(new RegExp(`\\b${w.replace(/ /g, "\\s+")}\\b`, "i").test(section), `"${w}" listed`);
  for (const w of ["paid", "sent", "ran", "approval", "removal", "submission", "deletion", "creation", "rejection", "cancellation"]) {
    assert.ok(new RegExp(`\\b${w}\\b`, "i").test(section), `"${w}" listed`);
    assert.ok(readsAsChange(w), `${w} still reads as a change`);
  }
  assert.ok(wordForms("submit").includes("submitted"));
});
