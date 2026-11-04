// screen-demo: where things are. The workspace, the local app's URL (localhost only), where
// recordings go, and the Playwright the mirror installed.
import { createRequire } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { findWorkspace, readProject } from "../../../studio-pro-authoring/scripts/lib/workspace.mjs";

export { findWorkspace, readProject };

/** The app's URL: explicit, else MX_APP_URL, else localAppUrl, else :8080. Throws unless it is this machine. */
export function resolveBase(explicit, project = {}, env = process.env) {
  const base = String(explicit || env.MX_APP_URL || project.localAppUrl || "http://localhost:8080").replace(/\/+$/, "");
  let u;
  try { u = new URL(base); } catch { throw new Error(`REFUSED: not a URL: ${base}`); }
  const host = u.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!["localhost", "127.0.0.1", "::1"].includes(host) || !/^https?:$/.test(u.protocol)) {
    throw new Error(`REFUSED: ${base} is not this machine. screen-demo only records the local app.`);
  }
  return base;
}

/** Kebab-case, so file names stay predictable. */
export function checkName(kind, value) {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(String(value))) throw new Error(`${kind} must be kebab-case: ${value}`);
  return value;
}

/** <screenDemo.dir>\<project>\<ticket>\, by default Desktop\artifacts\recordings (private to Josh; never attached or posted). */
export function recordingsDir(project, ticket, home = homedir()) {
  const slug = String(project.name || "app").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const base = (project.screenDemo && project.screenDemo.dir) || join(home, "Desktop", "artifacts", "recordings");
  return join(base, slug, checkName("ticket", ticket)) + "\\";
}

/** chromium from the mirror: <workspace>/mirror (scaffold-mirror installs Playwright and its Chromium), or the
 *  project's own mirror folder when .claude/mendix-project.json names one (workflow.mirror, e.g. Titan Time's ui). */
export function loadChromium(root) {
  // the shared reader resolves it as everything else does, so an absolute workflow.mirror works too
  const dir = root && (readProject(root).mirrorDir || resolve(root, "mirror"));
  const pkg = dir && join(dir, "package.json");
  if (!pkg || !existsSync(join(dir, "node_modules", "playwright"))) {
    throw new Error(`NO-PLAYWRIGHT: expected ${dir ?? "<workspace>/mirror"} with Playwright installed (scaffold-mirror step 3: npm ci, npx playwright install chromium).`);
  }
  return createRequire(pkg)("playwright").chromium;
}
