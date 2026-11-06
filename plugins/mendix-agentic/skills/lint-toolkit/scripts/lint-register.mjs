#!/usr/bin/env node
// Keep the lint register honest: every rule a project turned off, and every finding it accepted on
// purpose, is written down with its reason. And catch a lint run that reports nothing because it
// couldn't see (a fast-mode catalog leaves access rules out, so the security rules find nothing).
//
//   node lint-register.mjs [--workspace <dir>] [--output <saved lint output>]
//   node lint-register.mjs [--workspace <dir>] --command     the lint command for this project, and nothing else
//                                                             (one line: a full-catalog build, then the lint)
//
// The register is `lint.register` in .claude/mendix-project.json (default docs/lint-register.md),
// relative to the workspace. Its shape (the template is in ../reference/lint-register.md):
//
//   ## Turned-off rules
//   | Rule | File | Reason |
//   ## Accepted findings
//   | Rule | Element | Reason |
//
// Turned-off rules are the project's .claude/lint-rules/*.star.off files, in the folder mxcli reads: beside the
// app file (the checkout). Rules only in the workspace's .claude/lint-rules are reported MISPLACED (exit 1).
// --output is the text output of `mxcli lint` saved to a file (`mxcli lint -p <app>.mpr > out.txt`).
// With it, each finding is matched against the accepted ones, and the catalog line is checked.
// Modules in `lint.exclude` (default System, Mendix's own) are left out of the run (--exclude in the command)
// and out of the count: a finding in one is not the project's, and is reported as EXCLUDED, not FINDING.
//
// Exit codes: 0 the register is complete and every finding is accepted; 1 the register is
// missing a rule or a reason, or the lint run can't be trusted; 3 findings not in the register
// (fix each, or accept it in the register with its reason); 2 bad usage.

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { projectSettings } from "../../../lib/settings.mjs";

const argv = process.argv.slice(2);
const opts = {};
for (let i = 0; i < argv.length; i++) if (argv[i].startsWith("--")) opts[argv[i].slice(2)] = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : true;
const ws = resolve(typeof opts.workspace === "string" ? opts.workspace : process.env.CLAUDE_PROJECT_DIR || process.cwd());
const settings = projectSettings(ws);
const regRel = settings.lint.register;
const exclude = settings.lint.exclude;

if (opts.command) {
  if (!settings.mprPath) { console.log(`NO APP    no .mpr found in the checkout (${settings.checkoutDir}); set \`mpr\` in .claude/mendix-project.json`); process.exit(1); }
  // mxcli can't open a Windows path written with backslashes ("unable to open database file"): forward slashes.
  // Its catalog cache is keyed on that path string, so the search and the lint use the same one.
  const mpr = settings.mprPath.replace(/\\/g, "/");
  // `mxcli lint` builds a FAST catalog when the cache is stale or missing, and fast mode leaves access rules out:
  // a BLIND RUN (SPB-182). A search needs a full catalog, so it builds one first, and the lint then loads it.
  // One line joined with `;`, which Bash and PowerShell both run in order; a redirect added at the end
  // (`> lint.txt 2>&1`) catches the lint's output, its catalog line included.
  console.log(`mxcli search "anything" -q --format names -p "${mpr}"; mxcli lint -p "${mpr}"${exclude.map((m) => ` --exclude ${m}`).join("")}`);
  process.exit(0);
}
const regPath = resolve(ws, regRel);
// mxcli loads a project's own rules only from .claude/lint-rules beside the app file (the checkout), never the
// workspace's (SPB-129: WebCoQuote's sat in its workspace, so only Mendix's built-in rules ran). The register
// reads the folder mxcli reads; rules found only in the workspace are a problem, since lint then can't see them.
const wsRules = join(ws, ".claude", "lint-rules");
const appRules = settings.mprPath ? join(dirname(settings.mprPath), ".claude", "lint-rules") : null;
const rulesDir = appRules && existsSync(appRules) ? appRules : wsRules;

let problems = 0;
const out = (tag, msg) => console.log(`${(tag + " ").padEnd(10)}${msg}`);

// ---- the register ----
function table(md, heading) {
  const lines = md.split(/\r?\n/);
  const i = lines.findIndex((l) => l.trim().toLowerCase() === `## ${heading}`);
  if (i < 0) return null;
  const rows = [];
  for (let j = i + 1; j < lines.length && !lines[j].startsWith("## "); j++) {
    const l = lines[j].trim();
    if (!l.startsWith("|")) { if (rows.length) break; continue; }
    rows.push(l.replace(/^\||\|$/g, "").split("|").map((c) => c.trim().replace(/^`|`$/g, "")));
  }
  return rows.slice(2); // header and divider
}
const reg = existsSync(regPath) ? readFileSync(regPath, "utf8") : null;
const off = reg ? table(reg, "turned-off rules") : null;
const accepted = reg ? table(reg, "accepted findings") : null;
if (!reg) { out("NO REGISTER", `${regRel} does not exist. Start it from the template in the lint toolkit (reference/lint-register.md).`); problems++; }
else {
  if (!off) { out("MALFORMED", `${regRel} has no "## Turned-off rules" table`); problems++; }
  if (!accepted) { out("MALFORMED", `${regRel} has no "## Accepted findings" table`); problems++; }
}
if (appRules && !existsSync(appRules) && existsSync(wsRules) && resolve(appRules).toLowerCase() !== resolve(wsRules).toLowerCase()) {
  out("MISPLACED", `the project's lint rules are in ${wsRules}, but mxcli loads them only from beside the app, ${appRules}: a lint run there sees only Mendix's built-in rules. Copy the folder there (keep it out of the app's history, for example with /.claude/ in the checkout's .git/info/exclude). The shell may write there only when checkoutWrites.allowedPaths lists .claude/lint-rules; otherwise Josh copies it.`);
  problems++;
}
const noReason = (r) => !r || !r.trim() || /^(tbd|todo|-|\?)$/i.test(r.trim());

// ---- turned-off rules: every .star.off has a row with a reason; no row for a rule that is on ----
const offFiles = existsSync(rulesDir) ? readdirSync(rulesDir).filter((f) => f.endsWith(".star.off")) : [];
const onFiles = existsSync(rulesDir) ? readdirSync(rulesDir).filter((f) => f.endsWith(".star")) : [];
for (const f of offFiles) {
  const row = (off || []).find((r) => r[1] === f || r[1] === `.claude/lint-rules/${f}`);
  if (!row) { out("UNRECORDED", `${f} is turned off with no row in ${regRel}`); problems++; }
  else if (noReason(row[2])) { out("NO REASON", `${row[0]} (${f}) is turned off without a reason`); problems++; }
  else out("OFF", `${row[0]} (${f}) -- ${row[2]}`);
}
for (const r of off || []) {
  const file = String(r[1]).split("/").pop();
  if (!offFiles.includes(file)) { out("STALE", `${r[0]} (${file}) is in the register as turned off, but ${onFiles.includes(file.replace(/\.off$/, "")) ? "it is on again" : "no such file exists"}; remove the row`); problems++; }
}
for (const r of accepted || []) if (noReason(r[2])) { out("NO REASON", `accepted finding ${r[0]} on ${r[1]} has no reason`); problems++; }

// ---- a saved lint run ----
let unaccepted = 0;
if (typeof opts.output === "string") {
  if (!existsSync(opts.output)) { console.log(`NO OUTPUT ${opts.output}`); process.exit(2); }
  const text = readFileSync(opts.output, "utf8");
  // Only a catalog line saying full mode is trusted: fast mode leaves access rules out, and output
  // with no catalog line (stderr not saved, a cached catalog reused silently) can't be told apart.
  if (/catalog[^\n]*fast mode/i.test(text)) { out("BLIND RUN", "the catalog was built in fast mode, which leaves access rules out: the security rules report nothing. Rebuild it in full mode and lint again."); problems++; }
  else if (!/catalog[^\n]*full mode/i.test(text)) { out("NO MODE", "no catalog line says full mode, so whether the security rules could see access rules is unknown. Save the run with 2>&1, with the catalog in full mode."); problems++; }
  const findings = [];
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/\[([A-Z]+\d+)\]\s*$/);
    if (!m) continue;
    const at = (lines[i + 1] || "").match(/^\s*at\s+(\S+)/);
    findings.push({ rule: m[1], element: at ? at[1] : "", text: lines[i].trim() });
  }
  const summary = text.match(/(\d+) issues?:/);
  if (!findings.length && !(summary && summary[1] === "0")) {
    out("NO RESULT", "the output has no findings and no \"0 issues\" line: the run may not have happened, or its format changed. Don't count it as clean.");
    problems++;
  }
  const isAccepted = (f) => (accepted || []).some((r) => r[0] === f.rule && (r[1] === f.element || r[1] === "*" || (r[1].endsWith("*") && f.element.startsWith(r[1].slice(0, -1)))));
  const excluded = (f) => exclude.includes(f.element.split(".")[0]);
  const left = findings.filter(excluded);
  if (left.length) out("EXCLUDED", `${left.length} finding(s) in ${[...new Set(left.map((f) => f.element.split(".")[0]))].join(", ")}, which lint.exclude leaves out: not counted. Run lint with ${exclude.map((m) => `--exclude ${m}`).join(" ")} (--command prints it).`);
  let ok = 0;
  for (const f of findings) {
    if (excluded(f)) continue;
    if (isAccepted(f)) { ok++; continue; }
    out("FINDING", `${f.rule} ${f.element} -- ${f.text}`);
    unaccepted++;
  }
  out("RUN", `${findings.length - left.length} finding(s): ${ok} accepted in the register, ${unaccepted} not`);
}

console.log(problems ? "RESULT    the register or the run needs attention (lines above)"
  : unaccepted ? "RESULT    fix each finding above, or accept it in the register with its reason"
  : "RESULT    the register is complete" + (opts.output ? " and every finding is accepted" : ""));
process.exit(problems ? 1 : unaccepted ? 3 : 0);
