// The README's list of supported Studio Pro versions is the version table's (SPB-253).
// Run with: node --test planning/tools/supported-versions.test.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { VERSIONS } from "../../plugins/mendix-agentic/lib/studio-pro-versions.mjs";

// "11.12.2 to 11.12.9, 11.13.0" -> each version; a range runs over the last number
const expand = (list) => list.split(",").map((s) => s.trim()).flatMap((s) => {
  const [from, to] = s.split(" to ").map((v) => v.split(".").map(Number));
  if (!to) return [s];
  assert.deepEqual(from.slice(0, 2), to.slice(0, 2), s);
  return Array.from({ length: to[2] - from[2] + 1 }, (_, i) => [...from.slice(0, 2), from[2] + i].join("."));
});
test("the README names the versions in the table: first, last, how many, and each one", () => {
  const readme = fs.readFileSync(path.join(import.meta.dirname, "../../plugins/mendix-agentic/README.md"), "utf8").replace(/\s+/g, " ");
  const m = readme.match(/\*\*Supported Studio Pro versions:\*\* (\S+) to (\S+), all (\d+) releases \(([^)]*)\)/);
  assert.ok(m, "the README's line on supported versions has changed; update this test with it");
  const table = Object.keys(VERSIONS).sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  assert.deepEqual([m[1], m[2], Number(m[3])], [table[0], table.at(-1), table.length]);
  assert.deepEqual(expand(m[4]), table);
});
