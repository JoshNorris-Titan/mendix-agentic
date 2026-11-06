// SPB-133: the hands-off run's mirror review page (skills/autonomous/scripts/page.mjs mirror) carries no link into
// the mirror's dev server: nothing serves it while the page waits for approval, so a link would lead nowhere. The
// page's path in the mirror is shown as text, and the before/after screenshots are the evidence.
// Run with: node --test plugins/mendix-agentic/test/mirror-page.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PAGE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "autonomous", "scripts", "page.mjs");
// the smallest valid PNG (1x1)
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");

test("SPB-133: the mirror page shows each page's mirror path as text, with no dead 'Open it in the mirror' link", () => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-mirror-page-"));
  try {
    fs.mkdirSync(path.join(ws, ".claude"));
    fs.mkdirSync(path.join(ws, "main"));
    fs.writeFileSync(path.join(ws, "main", "Demo.mpr"), "");
    fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({
      name: "Demo", studioProVersion: "11.12.6", autonomous: { app: "Demo", reviewPort: 7799, modelPort: 7798 },
    }));
    const shots = path.join(ws, "shots");
    fs.mkdirSync(shots);
    fs.writeFileSync(path.join(shots, "before.png"), PNG);
    fs.writeFileSync(path.join(shots, "after.png"), PNG);
    const manifest = path.join(ws, "TT-1-mirror.json");
    fs.writeFileSync(manifest, JSON.stringify({
      ticket: "TT-1", title: "A change", changed: "One plain paragraph.", cannotShow: ["Nothing."],
      pages: [{ page: "Orders", role: "Admin", path: "/p/orders", before: "shots/before.png", after: "shots/after.png" }],
    }));
    const r = spawnSync(process.execPath, [PAGE, "mirror", manifest], { encoding: "utf8", cwd: ws, env: { ...process.env, MENDIX_WORKSPACE: ws } });
    assert.equal(r.status, 0, r.stderr);
    const html = fs.readFileSync(path.join(ws, ".claude", "state", "autonomous", "served", "TT-1", "mirror.html"), "utf8");
    assert.doesNotMatch(html, /Open it in the mirror/);
    assert.doesNotMatch(html, /undefined/);
    assert.match(html, /In the mirror at <code>\/p\/orders<\/code> \(not served while this page waits\)/);
    assert.match(html, /<img src="before-1\.png"/);
    assert.match(html, /<img src="after-1\.png"/);
  } finally { fs.rmSync(ws, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }
});
