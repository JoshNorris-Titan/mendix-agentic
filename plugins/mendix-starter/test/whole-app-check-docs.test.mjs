// SPB-075: on 11.12.x the starter's whole-app error check (Sitting B3 and B4, the final pass, the scaffold checks) is
// `mx check` on the saved model through the suite's mx-check.mjs, not a sweep of every document over the connection,
// which stays only as the fallback when mx can't run. Run with: node --test plugins/mendix-starter/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (...p) => fs.readFileSync(path.join(root, "skills", ...p), "utf8");
const SUITE_SCRIPT = path.join(root, "..", "mendix-agentic", "skills", "studio-pro-authoring", "scripts", "mx-check.mjs");

test("manual-steps.md: 11.12.x runs mx-check.mjs through suite.mjs; the sweep is only its fallback", () => {
  const t = read("new-mendix-project", "reference", "manual-steps.md");
  const sect = t.slice(t.indexOf("## The whole-app error check"), t.indexOf("## Parking during the run"));
  assert.match(sect, /`node "\$\{CLAUDE_PLUGIN_ROOT\}\/scripts\/suite\.mjs" skills\/studio-pro-authoring\/scripts\/mx-check\.mjs`/);
  assert.ok(fs.existsSync(SUITE_SCRIPT), "the suite has the script suite.mjs is told to run");
  assert.ok(sect.indexOf("mx-check.mjs") < sect.indexOf("read-unit.mjs"), "mx-check.mjs comes before the sweep");
  assert.match(sect, /\*\*Only when it can't run\*\* \(`MX MISSING`, `MX FAILED`\)/);
  assert.match(sect, /B3 for `CE0066`/);
  assert.match(sect, /B4 for `CE0463`/);
  assert.match(sect, /`NOT SAVED`/);
  // B3, B4 and the final pass name the check, not the connection's call
  for (const row of ["| B3 |", "| B4 |"]) {
    const line = t.split(/\r?\n/).find((l) => l.startsWith(row));
    assert.match(line, /the whole-app error check \(by version, below; on 11\.12\.x `mx check` flags it as `CE0(066|463)`\)/, row);
  }
  assert.match(t, /Then: the whole-app error check \(below\), app/);
});

test("the scaffold skills' whole-app checks name mx-check.mjs on 11.12.x, never every document named", () => {
  const files = [
    ["scaffold-model-structure", "SKILL.md"],
    ["scaffold-security", "SKILL.md"],
    ["scaffold-verification", "SKILL.md"],
    ["scaffold-verification", "reference", "unit-testing-module.md"],
  ];
  for (const f of files) {
    const t = read(...f);
    assert.match(t, /mx-check\.mjs/, f.join("/"));
    assert.doesNotMatch(t, /11\.12\.x:? every\s+document named/, f.join("/"));
    assert.doesNotMatch(t, /whole-app `ped_check_errors` \(by version/, f.join("/"));
  }
});
