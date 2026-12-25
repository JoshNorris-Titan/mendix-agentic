// SPB-075: where the connection's check takes `documents`, the starter's whole-app error check (Sitting B3 and B4, the final
// pass, the scaffold checks) is `mx check` on the saved model through the suite's mx-check.mjs, not a sweep of every document over the connection,
// which stays only as the fallback when mx can't run. Run with: node --test plugins/mendix-starter/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (...p) => fs.readFileSync(path.join(root, "skills", ...p), "utf8");
const SUITE_SCRIPT = path.join(root, "..", "mendix-agentic", "skills", "studio-pro-authoring", "scripts", "mx-check.mjs");

test("manual-steps.md: a check that takes documents runs mx-check.mjs through suite.mjs; the sweep is only its fallback", () => {
  const t = read("new-mendix-project", "reference", "manual-steps.md");
  const sect = t.slice(t.indexOf("## The whole-app error check"), t.indexOf("## Parking during the run"));
  // the form goes by what the connection takes, each of the three kinds, and no version decides it
  for (const kind of [/^- \*\*It has `lisp_run_script`[^\n]*`\(check-errors\)` with neither filter/m, /^- \*\*`ped_check_errors` takes `filters`:\*\* call it with no filter \(`\{\}`\)/m, /^- \*\*`ped_check_errors` takes `documents`:\*\* there is no whole-app form/m]) assert.match(sect, kind);
  // the two that are done over the connection, word for word, so a sentence added to either is seen
  const bullets = sect.replace(/\r/g, "").split(/\n(?=- )/).filter((b) => b.startsWith("- "));
  assert.equal(bullets.length, 3); assert.deepEqual(bullets.slice(0, 2).map((b) => b.replace(/\s+/g, " ").trim()), [
    "- **It has `lisp_run_script` and no `ped_check_errors`:** the script `(check-errors)` with neither filter, in a call of its own after the last write (the suite's `studio-pro-authoring/reference/studio-pro-11.17.md`).",
    "- **`ped_check_errors` takes `filters`:** call it with no filter (`{}`).",
  ]);
  assert.match(sect, /`node "\$\{CLAUDE_PLUGIN_ROOT\}\/scripts\/suite\.mjs" skills\/studio-pro-authoring\/scripts\/mx-check\.mjs`/);
  assert.ok(fs.existsSync(SUITE_SCRIPT), "the suite has the script suite.mjs is told to run");
  assert.ok(sect.indexOf("mx-check.mjs") < sect.indexOf("read-unit.mjs"), "mx-check.mjs comes before the sweep");
  // the fallback also covers an installed suite without the script (suite.mjs answers REFUSED) (review of 4d9ad7fd)
  assert.match(sect, /\*\*Only when it can't run\*\* \(`MX MISSING`, `MX FAILED`, `UNKNOWN` with the versions matching, `NOT SAVED`\s+after a `save-app\.ps1` "not confirmed" that isn't the greyed-out Save All, or `suite\.mjs` answering\s+`REFUSED` because the installed suite has no `mx-check\.mjs` yet\)/);
  // an unattended run doesn't stall on NOT SAVED: the greyed-out Save All case has --saved-confirmed (review of 56dcab9f)
  assert.match(sect, /because File > Save All is greyed out \(nothing unsaved\), run `mx-check\.mjs --saved-confirmed`/);
  assert.match(sect, /`UNKNOWN`: check that `studioProVersion`/);
  assert.match(fs.readFileSync(path.join(root, "scripts", "suite.mjs"), "utf8"), /REFUSED: \$\{target\} is not a file in the/);
  // CLEAN is the saved model only, Josh's unsaved edits not seen, whatever the version
  assert.match(sect, /`CLEAN` \(exit 0\) is the \*\*saved\*\* model clean, nothing more: an edit not yet saved in Studio Pro\s+isn't in it, Josh's own included \(also where the connection's writes save themselves\)/);
  assert.match(sect, /its silence doesn't prove the\s+model is saved/);
  assert.match(sect, /B3 for `CE0066`/);
  assert.match(sect, /B4 for `CE0463`/);
  assert.match(sect, /`NOT SAVED`/);
  // B3, B4 and the final pass name the check, not the connection's call
  for (const row of ["| B3 |", "| B4 |"]) {
    const line = t.split(/\r?\n/).find((l) => l.startsWith(row));
    assert.match(line, /the whole-app error check \(below; `mx check` flags it as `CE0(066|463)`\)/, row);
  }
  assert.match(t, /Then: the whole-app error check \(below\), app/);
});

test("the scaffold skills' whole-app checks name mx-check.mjs and the one place with the forms, never every document named or a version's own form", () => {
  const files = [
    ["scaffold-model-structure", "SKILL.md"],
    ["scaffold-security", "SKILL.md"],
    ["scaffold-verification", "SKILL.md"],
    ["scaffold-verification", "reference", "unit-testing-module.md"],
  ];
  for (const f of files) {
    const t = read(...f);
    assert.match(t, /mx-check\.mjs/, f.join("/"));
    assert.match(t, /manual-steps\.md`\s*→\s*\*The whole-app error check\*/, f.join("/"));
    assert.doesNotMatch(t, /every\s+document named/, f.join("/"));
    assert.doesNotMatch(t, /whole-app `ped_check_errors` \(by version/, f.join("/"));
  }
});

test("each scaffold skill that names a clean answer names the one its form gives", () => {
  const flat = (...f) => read(...f).replace(/\s+/g, " ");
  assert.ok(flat("scaffold-verification", "SKILL.md").includes("Clean is `No errors found.` from `ped_check_errors`, `CLEAN` from `mx-check.mjs` or `No problems found` from `(check-errors)`; each covers"));
  assert.ok(flat("scaffold-core-module", "SKILL.md").includes("the script `(check-errors)` with neither filter, which is the whole app: `No problems found`."));
  // the suite's own test proves what Studio Pro says; this is the same answer
  assert.match(fs.readFileSync(path.join(root, "..", "mendix-agentic", "skills", "studio-pro-authoring", "reference", "studio-pro-11.17.md"), "utf8"), /No problems found/);
});

test("installing the Unit Testing module goes by the connection's tools, not a version", () => {
  const t = read("scaffold-verification", "reference", "unit-testing-module.md"), how = t.slice(t.indexOf("## Installing it"), t.indexOf("Read its details first"));
  assert.match(how, /Where `install_marketplace_module` is one of them, call it directly/); assert.doesNotMatch(how, /11\.\d/);
});

test("no starter instruction picks the error check's form by a version", () => {
  const files = fs.readdirSync(path.join(root, "skills"), { recursive: true }).filter((f) => f.endsWith(".md"));
  assert.ok(files.length > 10);
  for (const f of files) {
    const t = read(f);
    assert.doesNotMatch(t, /`(?:filters|documents)`\s+\((?:11\.\d+)/, f);
    assert.doesNotMatch(t, /11\.1\d(?:\.x)?:?\s+`(?:ped_check_errors|mx-check\.mjs|mx check)`/, f);
  }
});
