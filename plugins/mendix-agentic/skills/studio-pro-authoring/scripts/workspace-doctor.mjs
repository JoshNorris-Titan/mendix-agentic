// One health check for a mendix-agentic workspace. Read-only.
//   node workspace-doctor.mjs
// Checks:
//   ports       the project's own ports are unique and not reserved (Mendix's own defaults,
//               plus any the project lists in "reservedPorts")
//   connection  .mcp.json's mendix server points at mcpPort
//   widgets     which widgets the suite builds with: the default, or standard Mendix mode (standardMendixMode)
//   checkout    the checkout and its .mpr exist, and no agent settings sit inside it
//               (a marker the project declares in identity.marker is allowed, and so are the files
//               it lists in keepInCheckout and any the checkout's git ignores: those are shown, not warned)
//   settings    retired or renamed settings still in .claude/mendix-project.json (SPB-267): the mirror's, the
//               per-project step names, gate1.output, git.freeRepos, and the old spellings the suite still reads; one WARN
//               each, naming exactly what to delete or rename
//   git ask     the suite's git ask rules (lib/git-ask.mjs; SPB-283, SPB-286) are all in .claude/settings.json's
//               permissions.ask: git reset, checkout, restore, clean, stash and switch, for Bash and PowerShell;
//               one WARN naming the missing ones, and one naming any of them still in permissions.deny, where they
//               can't be approved at the prompt (the upgrade moves them); an info line names the project's own deny
//               rules for a form of the six (they still refuse it outright). Only the shared .claude/settings.json
//               counts; settings.local.json and user settings are not read for this
//   app         which app the connection serves (which-app.mjs)
// Exit 0 all clear, 1 any warning.
import fs from "node:fs";
import path from "node:path";
import { findWorkspace, readProject } from "./lib/workspace.mjs";
import { normalize, keptInCheckout, retiredSettings } from "../../../lib/settings.mjs";
import { readClaudeSettings, missingAskRules, leftoverDenyRules, ASK_RULES, ASKED_GIT } from "../../../lib/git-ask.mjs";
import { pathToFileURL } from "node:url";
import { proveApp, mprPath } from "./lib/app-identity.mjs";
import { branchWarning } from "./lib/checkout.mjs";
import { execFileSync } from "node:child_process";

// The ports a locally run Mendix app takes by default (app 8080, admin 8090); a connection or
// review port on one of these collides the first time the app runs.
export const MENDIX_RESERVED = [8080, 8090];
// Agent settings that must never live inside the app's own folder.
export const STRAYS = ["CLAUDE.md", "AGENTS.md", ".claude", ".mcp.json", ".ai-context", ".cursor", ".cursorrules", ".github/copilot-instructions.md"];

// Whether the checkout's own git ignores a path and tracks nothing under it: such a file can't ship with a
// commit. Only the checkout's own repo counts: a checkout with no .git of its own (SVN, unversioned) sitting in
// a workspace repo that ignores the whole checkout would otherwise read as "ignored" while its files ship.
// Not its own git repo, or git missing: false, so the file is still warned about.
const sameDir = (a, b) => {
  const norm = (p) => { try { p = fs.realpathSync.native(p); } catch {} return path.resolve(p).replace(/[\\/]+$/, "").toLowerCase(); };
  return norm(a) === norm(b);
};
export function gitIgnored(checkoutDir, rel) {
  const git = (...a) => execFileSync("git", ["-C", checkoutDir, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  try {
    if (!sameDir(git("rev-parse", "--show-toplevel").trim(), checkoutDir)) return false;
    git("check-ignore", "-q", rel); // throws (exit 1) when not ignored
    // a directory pattern can match while files inside are force-added and tracked: those ship
    return git("ls-files", "--", rel).trim() === "";
  } catch {
    return false;
  }
}

export function doctor(root, project) {
  // settings straight from the file get the shared reader's defaults (checkoutDir among them)
  if (!project.checkoutDir) project = normalize(project, root);
  const lines = [];
  let bad = 0;
  const ok = (t) => lines.push(`  ok    ${t}`);
  const warn = (t) => { lines.push(`  WARN  ${t}`); bad++; };
  const info = (t) => lines.push(`  --    ${t}`);

  lines.push("== ports ==");
  const ports = [["mcpPort", project.mcpPort]];
  const auto = project.autonomous || {};
  for (const k of ["reviewPort", "modelPort"]) if (auto[k]) ports.push([`autonomous.${k}`, auto[k]]);
  try { const u = new URL(project.localAppUrl || ""); if (u.port) ports.push(["localAppUrl", Number(u.port)]); } catch {}
  const reserved = [...MENDIX_RESERVED, ...(Array.isArray(project.reservedPorts) ? project.reservedPorts : [])];
  if (!project.mcpPort) warn("no mcpPort in .claude/mendix-project.json");
  const seen = new Map();
  for (const [k, p] of ports) {
    if (!p) continue;
    if (seen.has(p)) warn(`${k} ${p} is the same port as ${seen.get(p)}`);
    seen.set(p, k);
    if (k !== "localAppUrl" && reserved.includes(p)) warn(`${k} ${p} is a reserved port`);
  }
  if (!bad) ok(`ports ${ports.filter(([, p]) => p).map(([k, p]) => `${k} ${p}`).join(", ") || "(none)"} are unique and not reserved`);

  lines.push("== connection settings ==");
  const mcpFile = path.join(root, ".mcp.json");
  if (!fs.existsSync(mcpFile)) warn(".mcp.json missing: sessions here have no Studio Pro connection");
  else {
    try {
      const m = JSON.parse(fs.readFileSync(mcpFile, "utf8"));
      const url = m.mcpServers && m.mcpServers.mendix && m.mcpServers.mendix.url;
      const want = `http://localhost:${project.mcpPort}/mcp`;
      if (url === want) ok(`mendix server -> ${url}`);
      else warn(`.mcp.json's mendix server is ${url || "(missing)"}, mcpPort says ${want}`);
    } catch (e) {
      warn(`.mcp.json does not parse: ${e.message}`);
    }
  }

  // Which widgets the suite builds with (SPB-149). A wrong value fell back to off; say so.
  lines.push("== widgets ==");
  const modeProblem = (project.problems || []).find((p) => /^standardMendixMode /.test(p));
  if (modeProblem) warn(modeProblem);
  else if (project.standardMendixMode === true) info("widgets: standard Mendix mode (standardMendixMode: true): Data grid 2 for tables and Mendix's stock widgets; the Data grid 2 styling checks still run");
  else ok("widgets: the suite's default: hand-built tables (grid-tables.md); set standardMendixMode to true for Mendix's own widgets");

  lines.push("== checkout ==");
  const checkoutDir = project.checkoutDir;
  if (!fs.existsSync(checkoutDir)) warn(`checkout ${checkoutDir} is missing`);
  else {
    const mpr = mprPath(checkoutDir, project.mpr);
    if (mpr && fs.existsSync(mpr)) ok(`mpr: ${path.basename(mpr)}`);
    else warn(`no .mpr in ${checkoutDir}${project.mpr ? ` (mpr says ${project.mpr})` : ""}`);
    const marker = project.identity && project.identity.marker && project.identity.marker.path;
    // A file the project keeps there on purpose (keepInCheckout, SPB-143) is shown, not warned; so is one the
    // checkout's git ignores, which no commit can carry. Any other is a stray.
    const found = STRAYS.filter((s) => fs.existsSync(path.join(checkoutDir, s)));
    const strays = [];
    for (const s of found) {
      if (keptInCheckout(project, s)) info(`kept inside the checkout on purpose: ${s} (keepInCheckout)`);
      else if (gitIgnored(checkoutDir, s)) info(`agent settings inside the checkout, ignored by its git so they don't ship: ${s}`);
      else strays.push(s);
    }
    if (strays.length) for (const s of strays) warn(`agent settings inside the checkout: ${s} (they would ship with the app; move them to the workspace, or list them in keepInCheckout if the project keeps them there on purpose)`);
    else ok(found.length ? "no stray agent settings inside the checkout" : "no agent settings inside the checkout");
    if (marker) info(`declared marker inside the app: ${marker} (allowed)`);
    // The branch only (SPB-112); whether it is current with the server is checkout-current's job.
    let branch = null;
    try { branch = execFileSync("git", ["-C", checkoutDir, "rev-parse", "--abbrev-ref", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch {}
    const wrong = branchWarning(branch, project.branch || "main");
    if (wrong) warn(wrong);
    else if (branch) ok(`on branch ${branch}`);
  }

  // Settings the suite retired or renamed (SPB-267): the suite reads past them, so nothing fails, but each is named
  // here with exactly what to do, so the project's file says what the suite does.
  lines.push("== settings ==");
  const retired = project.retired || retiredSettings(project.raw || project);
  for (const r of retired) warn(`.claude/mendix-project.json: ${r.line}`);
  if (!retired.length) ok("no retired or renamed settings in .claude/mendix-project.json");

  // The git commands that throw away uncommitted model work wait for approval by permission rules, not a hook
  // (SPB-283; ask rather than deny since SPB-286, so Josh can approve one at the prompt).
  lines.push("== git ask rules ==");
  const cs = readClaudeSettings(root);
  if (cs.error) warn(`.claude/settings.json ${cs.error}, so the git ask rules can't be checked`);
  else {
    const missing = missingAskRules(cs.doc);
    const leftover = leftoverDenyRules(cs.doc);
    if (missing.length) warn(`.claude/settings.json is missing ${missing.length} of the suite's ${ASK_RULES.length} git ask rules (permissions.ask): ${missing.join(", ")}. Only this shared file counts, because it is what everyone working in the project gets: rules in .claude/settings.local.json or user settings don't. Run the upgrade (upgrade-suite) to add them; it keeps what the project already has`);
    if (leftover.length) warn(`.claude/settings.json still denies ${leftover.length} of the suite's git rules (permissions.deny): ${leftover.join(", ")}. A deny can't be approved at the prompt, so those commands are refused outright. Run the upgrade (upgrade-suite) to move them to permissions.ask; it takes out only these and keeps every other deny entry`);
    if (!missing.length && !leftover.length) ok(`.claude/settings.json asks before git reset, checkout, restore, clean, stash and switch (Bash and PowerShell)`);
    // The project's own deny rules for a form of the six (say `Bash(git reset --hard:*)`): a project rule, kept by
    // the upgrade, that still refuses that form outright with no prompt. Shown, not warned.
    const own = (Array.isArray(cs.doc.permissions && cs.doc.permissions.deny) ? cs.doc.permissions.deny : [])
      .filter((x) => typeof x === "string" && !ASK_RULES.includes(x) && new RegExp(`^(Bash|PowerShell)\\(git (${ASKED_GIT.join("|")})\\b`, "i").test(x.trim()));
    if (own.length) info(`.claude/settings.json's own deny rules still refuse these outright, with no prompt (the project's rule, kept by the upgrade): ${own.join(", ")}`);
  }
  return { lines, bad, checkoutDir };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const root = findWorkspace();
  if (!root) {
    console.error("No .claude/mendix-project.json found from here up.");
    process.exit(1);
  }
  const project = readProject(root);
  const r = doctor(root, project);
  console.log(`# ${project.name || root}`);
  for (const l of r.lines) console.log(l);
  console.log("== app ==");
  project.checkoutDir = r.checkoutDir;
  const proof = await proveApp(project);
  for (const l of proof.lines) console.log(`  ${l}`);
  let bad = r.bad;
  if (proof.status === "wrong") bad++;
  console.log(bad ? `${bad} warning(s).` : "All clear.");
  process.exit(bad ? 1 : 0);
}
