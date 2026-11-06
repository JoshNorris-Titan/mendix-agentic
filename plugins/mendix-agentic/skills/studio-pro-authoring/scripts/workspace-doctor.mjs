// One health check for a mendix-agentic workspace. Read-only.
//   node workspace-doctor.mjs
// Checks:
//   ports       the project's own ports are unique and not reserved (Mendix's own defaults,
//               plus any the project lists in "reservedPorts")
//   connection  .mcp.json's mendix server points at mcpPort
//   checkout    the checkout and its .mpr exist, and no agent settings sit inside it
//               (a marker the project declares in identity.marker is allowed)
//   mirror      the mirror's mendix package is the project's studioProVersion (SPB-159)
//   app         which app the connection serves (which-app.mjs)
// Exit 0 all clear, 1 any warning.
import fs from "node:fs";
import path from "node:path";
import { findWorkspace, readProject } from "./lib/workspace.mjs";
import { normalize } from "../../../lib/settings.mjs";
import { pathToFileURL } from "node:url";
import { proveApp, mprPath } from "./lib/app-identity.mjs";
import { branchWarning } from "./lib/checkout.mjs";
import { execFileSync } from "node:child_process";
import { mendixPackageOf, mendixVersionWarning } from "../../../mirror/engine.mjs";

// The ports a locally run Mendix app takes by default (app 8080, admin 8090); a connection or
// review port on one of these collides the first time the app runs.
export const MENDIX_RESERVED = [8080, 8090];
// Agent settings that must never live inside the app's own folder.
export const STRAYS = ["CLAUDE.md", "AGENTS.md", ".claude", ".mcp.json", ".ai-context", ".cursor", ".cursorrules", ".github/copilot-instructions.md"];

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

  lines.push("== checkout ==");
  const checkoutDir = project.checkoutDir;
  if (!fs.existsSync(checkoutDir)) warn(`checkout ${checkoutDir} is missing`);
  else {
    const mpr = mprPath(checkoutDir, project.mpr);
    if (mpr && fs.existsSync(mpr)) ok(`mpr: ${path.basename(mpr)}`);
    else warn(`no .mpr in ${checkoutDir}${project.mpr ? ` (mpr says ${project.mpr})` : ""}`);
    const marker = project.identity && project.identity.marker && project.identity.marker.path;
    const strays = STRAYS.filter((s) => fs.existsSync(path.join(checkoutDir, s)));
    if (strays.length) for (const s of strays) warn(`agent settings inside the checkout: ${s} (they would ship with the app; move them to the workspace)`);
    else ok("no agent settings inside the checkout");
    if (marker) info(`declared marker inside the app: ${marker} (allowed)`);
    // The branch only (SPB-112); whether it is current with the server is checkout-current's job.
    let branch = null;
    try { branch = execFileSync("git", ["-C", checkoutDir, "rev-parse", "--abbrev-ref", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch {}
    const wrong = branchWarning(branch, project.branch || "main");
    if (wrong) warn(wrong);
    else if (branch) ok(`on branch ${branch}`);
  }

  // The mirror's client must be the app's: engine.mjs upgrade never changes the project's mendix version (SPB-159).
  const mirror = project.mirrorDir;
  if (mirror && fs.existsSync(mirror)) {
    lines.push("== mirror ==");
    const w = mendixVersionWarning(mirror, project.studioProVersion);
    const pkg = mendixPackageOf(mirror);
    if (w) warn(w); // a mismatch, a range, or a studioProVersion that can't be compared
    else if (!project.studioProVersion) info("no studioProVersion in .claude/mendix-project.json: the mirror's mendix package is not checked");
    else if (pkg) ok(`mirror's mendix package ${pkg.installed ?? pkg.spec} = studioProVersion ${project.studioProVersion}`);
    else info("the mirror's package.json names no mendix package");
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
