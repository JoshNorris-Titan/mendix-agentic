// SPB-302: a mouse hint of Studio Pro's (a window with no title and no owner, in front) isn't taken for its main window.
// Real windows, off the screen and never activated, in a process that is named studiopro for the test's sake only.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
test("a nameless window in front isn't the main window, for Studio Pro; another program keeps .NET's answer", { skip: process.platform !== "win32" }, () => {
  const r = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-STA", "-File", path.join(HERE, "fixtures", "main-window-harness.ps1"), "-Uia", path.join(HERE, "..", "skills", "autonomous", "scripts", "uia.ps1")], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stdout + r.stderr); const o = JSON.parse(r.stdout);
  assert.equal(o.alone, o.main, "only the main window"); assert.equal(o.net, o.hint, "the harness shows the fault: .NET takes the hint");
  assert.equal(o.withHint, o.main); assert.equal(o.refreshed, o.main, "after Refresh, and for a process looked up again");
  assert.equal(o.fromHint, o.main, ".NET's answer is the hint"); assert.equal(o.noTitled, o.hint, "nothing better: .NET's answer"); assert.equal(o.other, o.hint, "not Studio Pro");
});
