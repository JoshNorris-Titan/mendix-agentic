import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { VERSIONS, addEntries, entryFor } from "./make-version-app.mjs";
import { APPS_JSON } from "./apps.mjs";

test("every version has ports of its own, clear of every other app's in apps.json", () => {
  const mine = VERSIONS.flatMap((v) => { const e = entryFor(v, "x"); return [e.port, e.modelPort]; });
  assert.equal(new Set(mine).size, VERSIONS.length * 2);
  const others = Object.entries(JSON.parse(fs.readFileSync(APPS_JSON, "utf8")).apps)
    .filter(([k]) => !VERSIONS.some((v) => k === `throwaway-${v}`)).flatMap(([, a]) => [a.port, a.modelPort]);
  assert.deepEqual(mine.filter((p) => others.includes(p)), []);
});
test("a version that isn't listed is refused", () => assert.throws(() => entryFor("11.99.0", "x"), /isn't in VERSIONS/));
test("entries are added together, other apps kept, a second machine added to hosts, line endings kept", () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mva-")), "apps.json");
  fs.writeFileSync(f, JSON.stringify({ machines: { A: "a", B: "b" }, apps: { other: { port: 1 } } }, null, 2).replace(/\n/g, "\r\n") + "\r\n");
  addEntries(["11.12.3", "11.18.0"], f, "A"); addEntries(["11.12.3"], f, "B");
  const text = fs.readFileSync(f, "utf8"), { apps } = JSON.parse(text);
  assert.deepEqual(Object.keys(apps), ["other", "throwaway-11.12.3", "throwaway-11.18.0"]);
  assert.deepEqual(apps["throwaway-11.12.3"].hosts, ["a", "b"]);
  assert.ok(!/[^\r]\n/.test(text));
  assert.throws(() => addEntries(["11.12.3"], f, "C"), /isn't in apps.json's machines/);
});
