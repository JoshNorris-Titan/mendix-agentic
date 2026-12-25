// lib/studio-pro-versions.mjs (SPB-254): the proven versions answer as they did in 3.1.0, a version with no row is unknown
// everywhere, and no other live file decides by a Studio Pro version number.
// Run with: node --test plugins/mendix-agentic/test/studio-pro-versions.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { VERSIONS, fact, factsFor, release, unprovenNote, versionsWith, listed } from "../lib/studio-pro-versions.mjs";
import { connectionKind, errorCheckShape, writesSaveThemselves } from "../hooks/lib.mjs";
import { provenVersion } from "../lib/vc-connection.mjs";
import { sideBySide } from "../skills/open-studio-pro/scripts/launch.mjs";
import { versionCaps } from "../skills/studio-pro-authoring/scripts/lib/access-rules-core.mjs";
import { unsavedEditsNote } from "../skills/studio-pro-authoring/scripts/lib/checkout.mjs";
import { canUpdate } from "../skills/marketplace-update/scripts/core.mjs";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const answers = (v) => [connectionKind(v), errorCheckShape(v), writesSaveThemselves(v), !!unsavedEditsNote(v), sideBySide(v), versionCaps(v).level, provenVersion(v), fact(v, "handsOff") === true, canUpdate(v)];

test("the versions proven first answer as in 3.1.0, the others as their own runs found them, a build number or not", () => {
  const was = {
    "11.12.2": ["documents", "documents", false, true, true, "retire", false, true, false],
    // 11.12.3 to 11.12.9 (SPB-257): saving by itself began in 11.12.5, changing a rule in place in 11.12.4; side by side
    // is on only where a run has shown it
    "11.12.3": ["documents", "documents", false, true, true, "retire", false, false, false],
    "11.12.4": ["documents", "documents", false, true, true, "full", false, false, false],
    "11.12.5": ["documents", "documents", true, false, true, "full", false, false, false],
    "11.12.6": ["documents", "documents", true, false, true, "full", false, true, false],
    "11.12.7": ["documents", "documents", true, false, true, "full", false, false, false],
    "11.12.8": ["documents", "documents", true, false, true, "full", false, false, false],
    "11.12.9": ["documents", "documents", true, false, true, "full", false, false, false],
    // SPB-260: both behind 11.12.6 in saving, 11.13.0 in access rules too
    "11.13.0": ["documents", "documents", false, true, true, "retire", false, false, false],
    "11.14.0": ["documents", "documents", false, true, true, "full", false, false, false],
    "11.15.0": ["documents", "filters", true, false, true, "full", false, false, false],
    "11.16.0": ["documents", "filters", true, false, true, "full", false, false, false],
    "11.16.1": ["documents", "filters", true, false, true, "full", false, false, false],
    "11.17.0": ["script", "script", true, false, true, "script", true, true, true],
    "11.17.1": ["script", "script", true, false, true, "script", true, false, false],
    "11.18.0": ["script", "script", true, false, true, "script", true, false, false],
  };
  assert.deepEqual(Object.keys(VERSIONS), Object.keys(was));
  for (const [v, want] of Object.entries(was)) for (const x of [v, `${v}.12345`]) assert.deepEqual(answers(x), want, x);
});

test("a version with no row is unknown and careful everywhere, next to a proven one or newer than all", () => {
  for (const v of ["11.12.1", "11.12.99", "11.13.99", "11.14.99", "11.15.99", "11.16.99", "11.17.99", "11.18.99", "12.0.0", "10.24.0"]) {
    assert.equal(factsFor(v), null, v);
    assert.deepEqual(answers(v), [null, null, null, true, false, "untested", false, false, false], v);
    assert.match(unprovenNote(v), new RegExp(`Studio Pro ${v.replaceAll(".", "\\.")} isn't one`), v);
  }
  for (const v of ["", null, undefined, "11.12", "x", "Mendix 11.12.6", "constructor"]) assert.equal(factsFor(v), null, String(v));
});

// the forms mf-build sends, and whether a retrieve takes a range (SPB-257, SPB-259, SPB-260)
test("each version's microflow form is its own run's answer", () => {
  const form = Object.fromEntries(Object.entries(VERSIONS).map(([v, r]) => [v, [r.returnType, r.position, r.retrieveRange]]));
  const object = ["object", "relativeMiddlePoint"], string = ["string", "xy"], script = [null, null];
  assert.deepEqual(form, {
    "11.12.2": [...object, false], "11.12.3": [...object, false], "11.12.4": [...object, true], "11.12.5": [...object, true], "11.12.6": [...object, true],
    "11.12.7": [...object, true], "11.12.8": [...object, true], "11.12.9": [...object, true], "11.13.0": [...string, false], "11.14.0": [...string, true],
    "11.15.0": [...string, true], "11.16.0": [...string, true], "11.16.1": [...string, true], "11.17.0": [...script, true], "11.17.1": [...script, true], "11.18.0": [...script, true],
  });
});

test("every row has every fact and its evidence; a misspelt fact throws", () => {
  const names = Object.keys(VERSIONS["11.17.0"]).sort();
  for (const [v, row] of Object.entries(VERSIONS)) {
    assert.deepEqual(Object.keys(row).sort(), names, v);
    assert.match(row.evidence, /SPB-\d+/, v);
  }
  assert.throws(() => fact("11.12.6", "sidebyside"), /no such Studio Pro fact/);
  assert.throws(() => fact("11.19.0", "sidebyside"), /no such Studio Pro fact/);
  assert.equal(release("11.12.6.12345"), "11.12.6");
  assert.equal(release("11.12.60"), "11.12.60");
  assert.equal(listed(versionsWith("sideBySide")), "11.12.2, 11.12.3, 11.12.4, 11.12.5, 11.12.6, 11.12.7, 11.12.8, 11.12.9, 11.13.0, 11.14.0, 11.15.0, 11.16.0, 11.16.1, 11.17.0, 11.17.1 and 11.18.0");
});

test("session start says it once for a version with no row, and nothing for a proven one", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sp-versions-"));
  try {
    fs.mkdirSync(path.join(dir, ".claude")); fs.mkdirSync(path.join(dir, "app"));
    const start = (studioProVersion) => {
      fs.writeFileSync(path.join(dir, ".claude", "mendix-project.json"), JSON.stringify({ name: "Demo", checkout: "app", studioProVersion }));
      return spawnSync(process.execPath, [path.join(PLUGIN, "hooks", "session-start.mjs")], { input: JSON.stringify({ source: "startup", cwd: dir }), encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: dir } }).stdout;
    };
    assert.equal(start("11.18.99").match(/isn't one the suite has been proven on/g)?.length, 1);
    assert.doesNotMatch(start("11.12.6"), /isn't one the suite has been proven on/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// ---- no version number decides anything outside the table ----
// Code only: comments, and the text inside strings that is for people, may name a version. What may not be there is a
// version in a comparison, a list, a pattern or a switch, or a version's parts compared with numbers.
const DECIDES = [
  [/(?:[=!<>]==?|[<>]|\bcase|-(?:eq|ne|lt|gt|le|ge|like|match|in|contains|notin)\b)\s*\(?\s*["']1[0-3]\.\d+(?:\.\d+)*["'*]/, "a version in a comparison"],
  [/["']1[0-3]\.\d+(?:\.\d+)*["']\s*(?:[=!<>]=|[<>]|-(?:eq|ne|lt|gt|le|ge)\b)/, "a version in a comparison"],
  [/(?:[[(,:?]|=(?![=>]))\s*["'](?:11\.\d+|1[23]\.\d+\.\d+)(?:\.\d+)*["']/, "a version kept outside the table"],
  [/1[1-3]\\\.(?!\d*\/\/)/, "a version in a pattern"],
  [/\b(?:maj|major|min|minor|patch)\w*\s*(?:[=!<>]==?|[<>])\s*1[0-9]\b/i, "a version's parts compared"],
  [/\[\d\]\)?\s*(?:===?|[<>]=?)\s*1[1-9]\b/, "a version's parts compared"],
  [/\[\s*1[1-3]\s*,\s*\d+\s*(?:,\s*\d+\s*)?\]/, "a version as numbers"],
  [/^\s*["'`](?:11\.\d+|1[23]\.\d+\.\d+)(?:\.\d+)*["'`]\s*(?:,|:|\{|\]|$)/, "a version kept outside the table"],
  [/`1[1-3]\.\d+(?:\.\d+)*`/, "a version in a comparison"],
  [/\bswitch\b.*["']1[1-3]\.\d+/, "a version in a comparison"],
  [/\b(?:maj|major|min|minor|patch)\s*===?\s*\d+\b|\.(?:major|minor|build)\s+-(?:eq|ne|lt|gt|le|ge)\s+\d+/i, "a version's parts compared"],
  [/\[version\]\s*["']1[1-3]\./i, "a version in a comparison"],
];
export const decisions = (text, ps = false) => text.split(/\r?\n/).flatMap((line, i) => {
  const t = line.trim();
  if (ps ? t.startsWith("#") : /^(\/\/|\*|\/\*)/.test(t)) return [];
  const code = ps ? line.replace(/\s#\s.*$/, "") : line.replace(/\s\/\/\s.*$/, "");
  const hit = DECIDES.find(([re]) => re.test(code));
  return hit ? [`${i + 1}: ${hit[1]}: ${t.slice(0, 140)}`] : [];
});
function* live(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (["node_modules", "test", "fixtures", ".git"].includes(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* live(p);
    else if (/\.(mjs|cjs|js|ps1|psm1)$/.test(e.name) && !/\.test\.mjs$/.test(e.name)) yield p;
  }
}
test("the check sees the ways the suite used to decide by version", () => {
  for (const bad of [
    'if (maj === 11 && min === 17) return "script";', 'if (/^11\\.12\\./.test(v)) {', 'const X = ["11.12.6", "11.15.0"];', 'export const FROM = "11.17.0";',
    'const MIN = [11, 17];', 'if (release === "11.12.2" && x)', 'compareVersions(v, "11.12.6") >= 0', 'new Set(["11.12.2"])', 'Number(vm[2]) >= 17', '  "11.17.0",', '  "11.17.0": {', 'if (`11.17.0` === v)', 'minor === 6',
  ]) assert.equal(decisions(bad).length, 1, bad);
  for (const bad of ["switch ($v) { '11.17.0' { 1 } }", "if ($v.Minor -ge 17) {"]) assert.equal(decisions(bad, true).length, 1, bad);
  assert.equal(decisions("if ($v -eq '11.15.0') {", true).length, 1);
  for (const fine of ['// on 11.12.6 it does', 'say("needs Studio Pro 11.16 or newer");', '`on 11.12.x it refuses`', "a.length > 11"]) assert.deepEqual(decisions(fine), [], fine);
});
test("no live file of either plugin decides by a Studio Pro version number", () => {
  const found = [];
  for (const root of [PLUGIN, path.join(PLUGIN, "..", "mendix-starter")]) {
    if (!fs.existsSync(root)) continue;
    for (const f of live(root)) {
      if (path.basename(f) === "studio-pro-versions.mjs") continue;
      for (const d of decisions(fs.readFileSync(f, "utf8"), /\.psm?1$/.test(f))) found.push(`${path.relative(path.join(PLUGIN, ".."), f)}:${d}`);
    }
  }
  assert.deepEqual(found, []);
});
