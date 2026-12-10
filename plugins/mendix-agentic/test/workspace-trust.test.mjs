// SPB-084: a hands-off run's unattended sessions get their tools from kickoff's --allowedTools only. An untrusted
// workspace's permissions.allow is dropped by claude and the rest of its settings still apply
// (planning/reviews/spb-084-evidence/finding.md); the suite never trusts a workspace or bypasses permissions for a run.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const AUTO = path.join(PLUGIN, "skills", "autonomous");
const kickoff = fs.readFileSync(path.join(AUTO, "scripts", "kickoff.ps1"), "utf8");

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name === "test") continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(mjs|js|cjs|ps1|sh|json)$/.test(e.name)) out.push(p);
  }
  return out;
}

test("no suite script trusts a workspace or writes Claude Code's global ~/.claude.json", () => {
  for (const f of walk(PLUGIN)) {
    const src = fs.readFileSync(f, "utf8");
    assert.doesNotMatch(src, /hasTrustDialogAccepted/, `${path.relative(PLUGIN, f)} sets workspace trust`);
  }
  const code = kickoff.split(/\r?\n/).filter((l) => !/^\s*#/.test(l)).join("\n");
  assert.doesNotMatch(code, /\.claude\.json/, "kickoff.ps1 touches ~/.claude.json");
});

test("a run's sessions never bypass permissions: --allowedTools is the only grant", () => {
  const code = kickoff.split(/\r?\n/).filter((l) => !/^\s*#/.test(l)).join("\n");
  assert.doesNotMatch(code, /dangerously-skip-permissions|bypassPermissions|--permission-mode|--settings\b|--setting-sources/);
  assert.match(code, /@\('--allowedTools', \$allowed,/);
  assert.match(kickoff, /Never trust the workspace from here/);
});

test("run.md tells the session its tools are the run's list and a refusal outside it is a refusal", () => {
  const md = fs.readFileSync(path.join(AUTO, "reference", "run.md"), "utf8").replace(/\s+/g, " ");
  assert.match(md, /Your tools are the run's own list:\*\*/);
  assert.match(md, /Ignoring … permissions\.allow entries/);
  assert.match(md, /The project's ask and deny rules and the hooks always apply\./);
  const allowed = kickoff.match(/\$allowed = '([^']+)'/)[1].split(",");
  for (const t of ["mcp__mendix", "Bash", "PowerShell"]) assert.ok(allowed.includes(t) && md.includes(t), t);
});
