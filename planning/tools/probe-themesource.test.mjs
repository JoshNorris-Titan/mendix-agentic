// SPB-128: the planning proofs remove the themesource folders of the probe modules they made, and nothing else; and both
// proofs pace their module calls through restructure.mjs's paced(). Temporary folders only; opens nothing.
//   node --test planning/tools/probe-themesource.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { removeProbeThemesource, themesourceBefore } from "./probe-themesource.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const mkdir = (...p) => { const d = path.join(...p); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, "main.scss"), "x"); return d; };

test("only the folders the run made, of modules no longer in the model, are removed", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spb128-probe-"));
  const names = ["ZZ_RA", "ZZ_RB", "ZZ_RC"];
  mkdir(dir, "themesource", "zz_ra"); // an older run's leftover: there before
  mkdir(dir, "themesource", "myfirstmodule"); // the app's own
  const before = themesourceBefore(dir, names);
  assert.deepEqual([...before], ["ZZ_RA"]);
  mkdir(dir, "themesource", "zz_rb"); // made by this run, module gone
  mkdir(dir, "themesource", "zz_rc"); // made by this run, module still in the model (a tidy that stalled)
  const removed = removeProbeThemesource(dir, names, before, ["MyFirstModule", "ZZ_RC"]);
  assert.deepEqual(removed, [path.join(dir, "themesource", "zz_rb")]);
  for (const d of ["zz_ra", "zz_rc", "myfirstmodule"]) assert.equal(fs.existsSync(path.join(dir, "themesource", d)), true, `${d} stays`);
  assert.equal(fs.existsSync(path.join(dir, "themesource", "zz_rb")), false);
});

test("a probe name that leads out of themesource is refused, not removed", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spb128-probe-"));
  assert.throws(() => removeProbeThemesource(dir, [".."], new Set(), []), /REFUSED/);
  assert.equal(fs.existsSync(dir), true);
});

// both scripts run against a live Studio Pro, so their wiring is read from the source: module calls go through paced(),
// no fixed 15 s waits between module calls are left, and the themesource clean-up runs
for (const [file, names] of [["prove-restructure.mjs", "ZZ_RA"], ["repro-module-hang.mjs", "ZZ042_M"]]) {
  test(`${file}: module calls are paced through restructure.mjs's paced(), and its probe folders are cleaned up`, () => {
    const src = fs.readFileSync(path.join(here, file), "utf8");
    assert.match(src, /import \{[^}]*\bpaced\b[^}]*\} from "\.\.\/\.\.\/plugins\/mendix-agentic\/skills\/autonomous\/scripts\/restructure\.mjs"/);
    assert.match(src, /paced\(raw/);
    assert.doesNotMatch(src, /await wait\(15\)/, "no hand-made 15 s gap left");
    assert.equal(src.match(/ms\("DELETE", `\/model\/unit\/by-id\/\$\{/g)?.length, 1, "the only delete straight to the service is raw.remove, which paced() wraps");
    assert.match(src, /remove: \(id\) => ms\("DELETE"/);
    assert.match(src, /themesourceBefore\(/);
    assert.match(src, /removeProbeThemesource\(/);
    assert.ok(src.includes(names));
  });
}
