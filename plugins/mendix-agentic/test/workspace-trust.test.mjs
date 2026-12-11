// SPB-084: a hands-off run's unattended sessions get their tools from kickoff's --allowedTools. An untrusted
// workspace's permissions.allow is dropped by claude and the rest of its settings still apply
// (planning/reviews/spb-084-evidence/finding.md). SPB-105: kickoff now trusts the workspace unless it opts out
// (trustWorkspace: false), through lib/workspace-trust.mjs, the one suite file that writes trust; the suite still
// never bypasses permissions for a run.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPTS = path.join(PLUGIN, "skills", "autonomous", "scripts");
const read = (f) => fs.readFileSync(f, "utf8");

// a file's code with its comments removed (whole-line and trailing), by file type; good enough for these checks
export function code(src, ext) {
  const lines = src.split(/\r?\n/);
  if ([".ps1", ".sh", ".py"].includes(ext)) return lines.map((l) => l.replace(/(^|\s)#.*$/, "")).join("\n");
  if ([".cmd", ".bat"].includes(ext)) return lines.filter((l) => !/^\s*(@?rem\b|::)/i.test(l)).join("\n");
  if ([".mjs", ".js", ".cjs"].includes(ext)) return src.replace(/\/\*[\s\S]*?\*\//g, "").split(/\r?\n/).map((l) => l.replace(/(^|\s)\/\/.*$/, "")).join("\n");
  return src; // .json, .md: no comments to strip
}

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name === "test") continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(mjs|js|cjs|ps1|sh|py|cmd|bat|json|md)$/i.test(e.name)) out.push(p);
  }
  return out;
}

const TRUST_WRITE = /hasTrustDialogAccepted["']?\s*[:=]\s*\$?true/i;
const kickoff = read(path.join(SCRIPTS, "kickoff.ps1"));
const kickoffCode = code(kickoff, ".ps1");
const sessionCode = code(read(path.join(SCRIPTS, "session.ps1")), ".ps1");

test("the comment stripper and the trust-write pattern do what the checks below rely on", () => {
  assert.equal(code("a # note\n# whole\nb", ".ps1").trim(), "a\n\nb");
  assert.equal(code("x = 1 // note\n/* block */y", ".mjs"), "x = 1\ny");
  assert.equal(code("REM hi\n:: hi\necho", ".cmd"), "echo");
  for (const w of ['"hasTrustDialogAccepted": true', "hasTrustDialogAccepted = true", "j.hasTrustDialogAccepted=true", "$p.hasTrustDialogAccepted = $true"]) assert.match(w, TRUST_WRITE, w);
  assert.doesNotMatch("a run never sets hasTrustDialogAccepted", TRUST_WRITE);
});

const TRUST_LIB = path.join(PLUGIN, "lib", "workspace-trust.mjs");
test("only lib/workspace-trust.mjs trusts a workspace; kickoff runs it and never touches ~/.claude.json itself", () => {
  assert.match(code(read(TRUST_LIB), ".mjs"), TRUST_WRITE, "workspace-trust.mjs is the trust writer");
  for (const f of walk(PLUGIN)) {
    if (f === TRUST_LIB) continue;
    assert.doesNotMatch(code(read(f), path.extname(f).toLowerCase()), TRUST_WRITE, `${path.relative(PLUGIN, f)} grants workspace trust`);
  }
  assert.doesNotMatch(kickoffCode, /\.claude\.json/, "kickoff.ps1 touches ~/.claude.json");
});

test("kickoff's --allowedTools is the run's only grant, and it is exactly this list", () => {
  const m = kickoffCode.match(/\$allowed = '([^']+)'/);
  assert.ok(m);
  assert.deepEqual(m[1].split(","), ["mcp__mendix", "Bash", "PowerShell", "Read", "Edit", "Write", "Glob", "Grep", "WebSearch", "Workflow(mendix-agentic:model-review)"]);
  // SPB-104: WebSearch is granted by the run's own list (an untrusted workspace's allow list can't); WebFetch is not
  assert.ok(m[1].split(",").includes("WebSearch"));
  assert.ok(!m[1].split(",").includes("WebFetch"));
  assert.equal(kickoffCode.match(/--allowedTools/g).length, 1, "one --allowedTools");
  assert.match(kickoffCode, /@\('--allowedTools', \$allowed,/);
  const widen = /dangerously-skip-permissions|bypassPermissions|--permission-mode|--settings\b|--setting-sources|--allowed-tools|--add-dir/;
  assert.doesNotMatch(kickoffCode, widen, "kickoff.ps1");
  assert.doesNotMatch(sessionCode, widen, "session.ps1");
  assert.doesNotMatch(sessionCode, /--allowedTools/, "session.ps1 adds no grant of its own");
  // SPB-105: the trust step runs workspace-trust.mjs on the workspace, after MCP answers and before the session starts
  const step = kickoffCode.indexOf("workspace-trust.mjs");
  assert.ok(step > 0, "kickoff runs workspace-trust.mjs");
  assert.match(kickoffCode, /ProcessStartInfo 'node'/);
  assert.match(kickoffCode, /\.Arguments = "--no-warnings `"\$trustScript`" --workspace `"\$\(\$cfg\.workspace\)`""/);
  // it can never hang a run: 60 s, then it is stopped and kickoff goes on with a warning
  assert.match(kickoffCode, /if \(-not \$tproc\.WaitForExit\(60000\)\) \{\s+try \{ \$tproc\.Kill\(\) \} catch \{\}/);
  assert.ok(step > kickoffCode.indexOf('"mcp: $ping"') && step < kickoffCode.indexOf("$allowed = ") && step < kickoffCode.indexOf("Start-Process $wt"), "trust comes after MCP and before either session start");
  assert.match(kickoff, /reversing SPB-084's\s+# "never trust from here"/);
  // the WebFetch comment says a trusted workspace's own allow list can still grant it
  assert.match(kickoff, /A trusted workspace whose own allow list has WebFetch \(the starter's\s+# settings\.json does\) still grants it/);
});

test("run.md tells the session its tools are the run's list, that the project's allow list may not apply, and what to do", () => {
  const md = read(path.join(PLUGIN, "skills", "autonomous", "reference", "run.md")).replace(/\s+/g, " ");
  const start = md.indexOf("**Your tools are the run's own list:**");
  assert.ok(start > 0, "the rule is there");
  const rule = md.slice(start, md.indexOf(" - **", start + 5));
  const allowed = kickoffCode.match(/\$allowed = '([^']+)'/)[1].split(",");
  // every tool the rule names is on kickoff's list
  assert.ok(rule.includes("(`mcp__mendix`)") && allowed.includes("mcp__mendix"));
  assert.ok(rule.includes("Bash, PowerShell") && allowed.includes("Bash") && allowed.includes("PowerShell"));
  assert.ok(rule.includes("model-review workflow") && allowed.includes("Workflow(mendix-agentic:model-review)"));
  // the warning is placed where it appears (kickoff's output), and what isn't on the list may be refused
  assert.match(rule, /never trusted in Claude Code/);
  assert.match(rule, /Kickoff trusts the workspace in Claude Code first/);
  assert.match(rule, /opts out \(`trustWorkspace: false`\)/);
  assert.match(rule, /kickoff's output \(not your session's log\)/);
  // SPB-105 review: the sentence reads plainly (it was garbled)
  assert.match(rule, /It doesn't when the project opts out \(`trustWorkspace: false`\) or kickoff couldn't trust the workspace, and the workspace was never trusted in Claude Code before\./);
  assert.match(rule, /permissions\.allow entries are being ignored/);
  assert.ok(rule.includes("WebSearch") && allowed.includes("WebSearch"), "WebSearch is named on the list and granted");
  assert.match(rule, /such as WebFetch, can be refused/);
  assert.ok(!allowed.includes("WebFetch"), "WebFetch isn't on the list, as the rule says");
  assert.match(rule, /park if the step can't be done without it/);
  assert.match(rule, /ask and deny rules and the hooks always apply/);
});
