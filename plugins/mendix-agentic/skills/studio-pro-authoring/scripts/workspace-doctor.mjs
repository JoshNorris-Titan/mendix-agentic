// One health check for a mendix-agentic workspace. Read-only.
//   node workspace-doctor.mjs
// Checks:
//   ports       the project's own ports are unique and not reserved (Mendix's own defaults,
//               plus any the project lists in "reservedPorts"), and no other workspace this machine knows
//               (beside this one, or listed by setup.mjs or serve.mjs) clashes with its review port, or has a
//               review port on one of its ports
//   connection  .mcp.json's mendix server points at mcpPort
//   widgets     which widgets the suite builds with: the default, or standard Mendix mode (standardMendixMode)
//   checkout    the checkout and its .mpr exist, and no agent settings sit inside it (no checkout folder, with
//               mpr empty or only spaces and the starter's ledger work/setup.md there, is a new app the starter is
//               still waiting for: said as "app not created yet", SPB-229)
//               (a marker the project declares in identity.marker is allowed, and so are the files
//               it lists in keepInCheckout and any the checkout's git ignores: those are shown, not warned;
//               so is a folder with no file anywhere in it in a checkout that is its own git repo, which git
//               can't commit (SPB-218; SVN versions empty folders, so there it still warns))
//   git ask     the suite's git ask rules (lib/git-ask.mjs) are all in .claude/settings.json's
//               permissions.ask: git reset, checkout, restore, clean, stash and switch, for Bash and PowerShell;
//               one WARN naming the missing ones, and one naming any of them still in permissions.deny, where they
//               can't be approved at the prompt (the upgrade moves them); an info line names the project's own deny
//               rules for a form of the six (they still refuse it outright). Only the shared .claude/settings.json
//               counts; settings.local.json and user settings are not read for this
//   trust       whether the workspace is trusted in Claude Code (~/.claude.json, read only; lib/workspace-trust.mjs),
//               and whether trustWorkspace opts it out: its own false, or a proof copy (the throwaway, a *-proof
//               copy) with it unset (SPB-115). Opted out but still trusted warns (the suite never takes trust
//               away); not trusted yet is shown, not warned, since kickoff trusts it before a hands-off run
//   Windows     a Windows question open on the screen, which stops the suite driving Studio Pro (warned), and installed
//               Java or Node programs Windows would still ask about (shown); windows-prompt.ps1, SPB-273
//   app         which app the connection serves (which-app.mjs)
// Exit 0 all clear, 1 any warning.
import fs from "node:fs";
import path from "node:path";
import { findWorkspace, readProject } from "./lib/workspace.mjs";
import { normalize, keptInCheckout, readSettings } from "../../../lib/settings.mjs";
import { claudeConfigFile, trustKey, trustState, optOutReason, stillTrustedNote } from "../../../lib/workspace-trust.mjs";
import { otherWorkspaces, reviewPortClashes } from "../../autonomous/scripts/setup-ids.mjs";
import { readClaudeSettings, missingAskRules, leftoverDenyRules, ASK_RULES, ASKED_GIT } from "../../../lib/git-ask.mjs";
import { pathToFileURL } from "node:url";
import { proveApp, mprPath, portOwner, NETSH_SLOW_MS } from "./lib/app-identity.mjs";
import { branchWarning } from "./lib/checkout.mjs";
import { execFileSync } from "node:child_process";
import { checkPrompt } from "../../../lib/windows-prompt.mjs";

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
const gitIn = (dir, ...a) => execFileSync("git", ["-C", dir, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
// Whether the checkout is its own git repo (not a folder inside a workspace repo, not SVN). Git missing: false.
export function ownGitRepo(checkoutDir) {
  try { return sameDir(gitIn(checkoutDir, "rev-parse", "--show-toplevel").trim(), checkoutDir); } catch { return false; }
}
export function gitIgnored(checkoutDir, rel) {
  const git = (...a) => gitIn(checkoutDir, ...a);
  try {
    if (!ownGitRepo(checkoutDir)) return false;
    git("check-ignore", "-q", rel); // throws (exit 1) when not ignored
    // a directory pattern can match while files inside are force-added and tracked: those ship
    return git("ls-files", "--", rel).trim() === "";
  } catch {
    return false;
  }
}

// Whether a path is a file, or a folder with a file (or link) anywhere under it. In a git checkout a folder tree with
// no file in it is nothing git can commit (SPB-218: Claude Code makes an empty .claude/agent-memory/<agent>/ in a
// checkout a session ran from). A path it can't read counts as holding files, so it is still warned about. It walks
// with its own list, not recursion, so a very deep tree can't overflow the stack (review of SPB-218).
export function holdsFiles(p) {
  const todo = [p];
  while (todo.length) {
    const cur = todo.pop();
    let st;
    try { st = fs.lstatSync(cur); } catch { return true; }
    if (!st.isDirectory()) return true;
    let entries;
    try { entries = fs.readdirSync(cur); } catch { return true; }
    for (const e of entries) todo.push(path.join(cur, e));
  }
  return false;
}
export const EMPTY_FOLDER_NOTE = "no file in it, so git ships nothing yet. A file written there would ship: when a session runs from the checkout instead of the workspace folder, Claude Code makes the model reviewer's memory folder (.claude/agent-memory/) here. Run sessions from the workspace folder; the empty folder can be deleted";

// The trust section's lines (SPB-115): [kind, text], kind "ok", "warn" or "info". s: the workspace's settings as
// settings.mjs reads them; file: Claude Code's config. Reads only.
export function trustLines(root, s, { file = claudeConfigFile(), platform = process.platform } = {}) {
  const key = trustKey(root);
  const st = trustState(root, { file, platform });
  // a settings file that doesn't parse: kickoff's trust step refuses (lib/workspace-trust.mjs runStep, exit 1), so say that
  if (s && s.error) {
    const now = st.missing || st.error ? "" : st.trusted ? ` It is ${stillTrustedNote(st, file)}` : " It isn't trusted in Claude Code.";
    return [["warn", `kickoff won't trust ${key}: ${s.error}. Fix the file first.${now}`]];
  }
  const why = optOutReason(s);
  if (st.missing) return [["info", `no Claude Code config at ${file}, so ${key} isn't trusted in Claude Code yet${why ? `; it opts out (${why})` : "; kickoff trusts it before a hands-off run"}`]];
  if (st.error) return [["info", `couldn't read whether ${key} is trusted in Claude Code: ${st.error}${why ? `; it opts out (${why})` : ""}`]];
  const by = st.trusted && st.by !== key ? ` (through ${st.by})` : "";
  if (why && st.trusted) return [["warn", `${key} opts out (${why}), but it is ${stillTrustedNote(st, file)} Or set "trustWorkspace": true to keep it trusted`]];
  // the proof-copy default: the file says nothing, so this is the suite's reading of the folder name, shown as such
  if (why && s.trustWorkspaceFrom === "proof copy") return [["info", `${key} is treated as a proof copy by its folder name ("${path.basename(root)}"), so it isn't trusted in Claude Code and the project's permissions.allow doesn't apply to a hands-off session there. If it's a real project, set "trustWorkspace": true in .claude/mendix-project.json`]];
  if (why) return [["ok", `${key} isn't trusted in Claude Code, as its settings ask: it opts out (${why}). The project's permissions.allow doesn't apply to a hands-off session there`]];
  const from = s && s.trustWorkspaceFrom === "setting" ? "trustWorkspace is true" : "trustWorkspace is unset (on by default)";
  if (st.trusted) return [["ok", `${key} is trusted in Claude Code${by}; ${from}`]];
  return [["info", `${key} isn't trusted in Claude Code yet; ${from}, so kickoff trusts it before a hands-off run (or run node lib/workspace-trust.mjs)`]];
}

// localAppData: where the machine's list of workspaces is (tests pass their own); claudeConfig: Claude Code's config
export function doctor(root, project, { localAppData = process.env.LOCALAPPDATA, claudeConfig = claudeConfigFile() } = {}) {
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

  for (const c of reviewPortClashes(project, otherWorkspaces(root, localAppData))) {
    warn(`${c.key} ${c.port} is also ${c.with}: the two can't run at the same time. Give one of them another port in its .claude/mendix-project.json`);
  }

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

  // Which widgets the suite builds with. A wrong value fell back to off; say so.
  lines.push("== widgets ==");
  const modeProblem = (project.problems || []).find((p) => /^standardMendixMode /.test(p));
  if (modeProblem) warn(modeProblem);
  else if (project.standardMendixMode === true) info("widgets: standard Mendix mode (standardMendixMode: true): Data grid 2 for tables and Mendix's stock widgets; the Data grid 2 styling checks still run");
  else ok("widgets: the suite's default: hand-built tables (grid-tables.md); set standardMendixMode to true for Mendix's own widgets");

  lines.push("== checkout ==");
  const checkoutDir = project.checkoutDir;
  // A new app the starter set up before the app existed: mpr is "" in the file (the starter writes the name once the
  // app is there; the shared reader turns "" into its default, so the file's own value is read) and there is no
  // checkout folder yet (SPB-229); the starter's ledger, work/setup.md, says the starter made the workspace. A checkout
  // that went missing from a project with a named or unset mpr, or with no ledger, is still "missing".
  const fileMpr = (project.raw && typeof project.raw === "object" ? project.raw : project).mpr;
  const starterWaits = typeof fileMpr === "string" && !fileMpr.trim() && fs.existsSync(path.join(root, "work", "setup.md"));
  if (!fs.existsSync(checkoutDir) && starterWaits) warn(`app not created yet: no checkout ${checkoutDir} and mpr is empty in .claude/mendix-project.json, so the new-app starter is waiting for the checkout. Create the app in Studio Pro with its project directory ${checkoutDir}, then run /new-mendix-project in this workspace: it resumes from its ledger (work/setup.md), records the app's .mpr and carries on`);
  else if (!fs.existsSync(checkoutDir)) warn(`checkout ${checkoutDir} is missing`);
  else {
    const mpr = mprPath(checkoutDir, project.mpr);
    if (mpr && fs.existsSync(mpr)) ok(`mpr: ${path.basename(mpr)}`);
    else warn(`no .mpr in ${checkoutDir}${project.mpr ? ` (mpr says ${project.mpr})` : ""}`);
    const marker = project.identity && project.identity.marker && project.identity.marker.path;
    // A file the project keeps there on purpose (keepInCheckout) is shown, not warned; so is one the
    // checkout's git ignores, which no commit can carry. Any other is a stray.
    const found = STRAYS.filter((s) => fs.existsSync(path.join(checkoutDir, s)));
    const strays = [];
    const git = found.length ? ownGitRepo(checkoutDir) : false;
    for (const s of found) {
      if (keptInCheckout(project, s)) info(`kept inside the checkout on purpose: ${s} (keepInCheckout)`);
      else if (gitIgnored(checkoutDir, s)) info(`agent settings inside the checkout, ignored by its git so they don't ship: ${s}`);
      // only in a git checkout: SVN versions empty folders, so there an empty one can ship
      else if (git && !holdsFiles(path.join(checkoutDir, s))) info(`empty agent settings folder inside the checkout: ${s} (${EMPTY_FOLDER_NOTE})`);
      else strays.push(s);
    }
    if (strays.length) for (const s of strays) warn(`agent settings inside the checkout: ${s} (they would ship with the app; move them to the workspace, or list them in keepInCheckout if the project keeps them there on purpose)`);
    else ok(found.length ? "no stray agent settings inside the checkout" : "no agent settings inside the checkout");
    if (marker) info(`declared marker inside the app: ${marker} (allowed)`);
    // The branch only; whether it is current with the server is checkout-current's job.
    let branch = null;
    try { branch = execFileSync("git", ["-C", checkoutDir, "rev-parse", "--abbrev-ref", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch {}
    const wrong = branchWarning(branch, "main");
    if (wrong) warn(wrong);
    else if (branch) ok(`on branch ${branch}`);
  }

  // The git commands that throw away uncommitted model work wait for approval by permission rules, not a hook
  // (ask rather than deny, so Josh can approve one at the prompt).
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

  // Whether Claude Code trusts the workspace, and whether its settings opt it out (SPB-115). Read from the
  // workspace's own file, as kickoff's trust step reads it (one that doesn't parse is what that step refuses); with
  // no file (a project passed in by a caller), from the project given, read again for this workspace so the
  // proof-copy default holds whatever it was read for before.
  lines.push("== Claude Code trust ==");
  const fromFile = readSettings(root);
  // what the file said: settings read before (raw and problems), perhaps more than once, unwrapped to the file's own
  let given = project;
  while (given && given.raw && typeof given.raw === "object" && Array.isArray(given.problems) && given.raw !== given) given = given.raw;
  const trustSettings = fromFile ?? normalize(given, root);
  for (const [kind, t] of trustLines(root, trustSettings, { file: claudeConfig })) ({ ok, warn, info })[kind](t);
  return { lines, bad, checkoutDir };
}

// The Windows section's lines, [kind, text] as trustLines; c: checkPrompt's answer
export function promptLines(c) {
  const out = c.blocked ? [["warn", c.blocked]] : c.error ? [["info", `couldn't look for an open Windows question: ${c.error}`]] : [["ok", "no Windows question is open on the screen"]];
  if (c.note) out.push(["info", c.note]);
  return out;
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
  console.log("== Windows ==");
  let bad = r.bad;
  for (const [kind, t] of promptLines(checkPrompt())) { console.log(`  ${{ ok: "ok   ", warn: "WARN ", info: "--   " }[kind]} ${t}`); if (kind === "warn") bad++; }
  console.log("== app ==");
  project.checkoutDir = r.checkoutDir;
  // the listener table can take ~25 s on studio-box (SPB-096); a check Josh runs can wait for it
  const proof = await proveApp(project, { owner: (port) => portOwner(port, undefined, NETSH_SLOW_MS) });
  for (const l of proof.lines) console.log(`  ${l}`);
  if (proof.status === "wrong") bad++;
  console.log(bad ? `${bad} warning(s).` : "All clear.");
  process.exit(bad ? 1 : 0);
}
