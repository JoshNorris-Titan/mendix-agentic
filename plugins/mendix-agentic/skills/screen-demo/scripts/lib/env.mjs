// screen-demo: where things are. The workspace, what is recorded (the local app after the work, or a deployed
// environment, from screenDemo.target), each target's URL and its checks, where recordings go, and where Playwright
// and its Chromium are installed for the suite.
import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { findWorkspace, readProject } from "../../../studio-pro-authoring/scripts/lib/workspace.mjs";

export { findWorkspace, readProject };

// "app": the local run after the work (the default). "deployed": a deployed environment (development, sandbox or
// test) at screenDemo.deployed.url, once the change is deployed (SPB-267).
export const TARGETS = ["app", "deployed"];
// Old names still read: "dev" was the deployed environment's old name; "mirror" was the design mirror, retired with
// SPB-265 (2026-11-13), and is read as the local app (the workspace doctor says to change it).
export const TARGET_ALIASES = { dev: "deployed", mirror: "app" };

const LOCAL = ["localhost", "127.0.0.1", "::1"];
const hostOf = (u) => u.hostname.replace(/^\[|\]$/g, "").toLowerCase();
const parse = (base) => {
  try { return new URL(base); } catch { throw new Error(`REFUSED: not a URL: ${base}`); }
};

/** A URL on this machine, without a trailing slash; anything else is refused. */
function localOnly(raw, what) {
  const base = String(raw).replace(/\/+$/, "");
  const u = parse(base);
  if (!LOCAL.includes(hostOf(u)) || !/^https?:$/.test(u.protocol)) {
    throw new Error(`REFUSED: ${base} is not this machine. screen-demo records ${what} only on this machine.`);
  }
  return base;
}

/** The app's URL: explicit, else MX_APP_URL, else localAppUrl, else :8080. Throws unless it is this machine. */
export function resolveBase(explicit, project = {}, env = process.env) {
  return localOnly(explicit || env.MX_APP_URL || project.localAppUrl || "http://localhost:8080", "the local app");
}

/** The deployed environment's settings: screenDemo.deployed, else the old screenDemo.dev (an unnormalised project). */
export function deployedSettings(project = {}) {
  const sd = project.screenDemo || {};
  return { ...(sd.dev && typeof sd.dev === "object" ? sd.dev : {}), ...(sd.deployed && typeof sd.deployed === "object" ? sd.deployed : {}) };
}

/**
 * A deployed environment: screenDemo.deployed.url and nothing else. An explicit base must be that same address.
 * Refused: no address set, plain http, this machine, and anything that may be production. A Mendix Cloud environment
 * other than production is <app>-<environment>.mendixcloud.com (development, test, acceptance); a free sandbox is
 * <app>-sandbox.mxapps.io. Production is <app>.mendixcloud.com or a custom domain, so only those shapes are accepted:
 * a custom domain can't be told apart from production.
 */
export function resolveDeployedBase(explicit, project = {}) {
  const set = deployedSettings(project).url;
  if (!set) throw new Error('NO-DEPLOYED-URL: set "screenDemo": { "deployed": { "url": "https://<app>-<env>.mendixcloud.com" } } in .claude/mendix-project.json.');
  const base = String(set).replace(/\/+$/, "");
  const u = parse(base);
  if (u.protocol !== "https:") throw new Error(`REFUSED: ${base} is not https.`);
  // a user name or password in the address (https://evil.com@app-dev.mendixcloud.com) hides where it really goes
  if (u.username || u.password || /@/.test(base.replace(/^https:\/\//, "").split("/")[0])) throw new Error(`REFUSED: ${base} carries a user name or password; give the plain address.`);
  const host = hostOf(u);
  if (LOCAL.includes(host)) throw new Error(`REFUSED: ${base} is this machine; that is target "app".`);
  const cloud = host.endsWith(".mendixcloud.com") ? host.slice(0, -".mendixcloud.com".length) : null;
  const sandbox = host.endsWith(".mxapps.io") ? host.slice(0, -".mxapps.io".length) : null;
  const label = cloud ?? sandbox;
  // <app>-<environment>: an app name and an environment name, each at least one letter or digit
  const ok = cloud ? /^[a-z0-9][a-z0-9-]*-[a-z0-9]+$/.test(cloud) && !/^-|--/.test(cloud) : sandbox ? /^[a-z0-9][a-z0-9-]*-sandbox$/.test(sandbox) : false;
  if (!label || !ok) {
    throw new Error(`REFUSED: ${base} is not a non-production Mendix Cloud address (<app>-<environment>.mendixcloud.com, or <app>-sandbox.mxapps.io); it may be production.`);
  }
  const sub = project.cloud?.subdomain;
  if (sub && label === String(sub).toLowerCase()) throw new Error(`REFUSED: ${base} is production. screen-demo records a deployed development, sandbox or test environment only.`);
  if (explicit && String(explicit).replace(/\/+$/, "") !== base) throw new Error(`REFUSED: target "deployed" records ${base} only, not ${explicit}.`);
  return base;
}

/** What to record: the call's target, else the project's screenDemo.target, else "app". "dev" reads as "deployed", "mirror" as "app". */
export function chooseTarget(requested, project = {}) {
  const pick = (t) => TARGET_ALIASES[t] ?? t;
  const target = pick(requested || project.screenDemo?.target || "app");
  if (!TARGETS.includes(target)) throw new Error(`REFUSED: target must be ${TARGETS.map((t) => `"${t}"`).join(" or ")}, not ${requested || project.screenDemo?.target}.`);
  return target;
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

// The Playwright version the suite records with (the one the retired mirror pinned, proven with these scripts).
export const PLAYWRIGHT_VERSION = "1.61.1";

/** Where the suite's Playwright lives: MENDIX_PLAYWRIGHT_DIR, else %LOCALAPPDATA%\mendix-agentic\playwright (one for every project). */
export function playwrightDir(env = process.env, home = homedir()) {
  if (env.MENDIX_PLAYWRIGHT_DIR) return env.MENDIX_PLAYWRIGHT_DIR;
  return join(env.LOCALAPPDATA || join(home, "AppData", "Local"), "mendix-agentic", "playwright");
}

/** The commands that install Playwright and its Chromium into dir, for the NO-PLAYWRIGHT stop. */
export function installHint(dir) {
  return `Install it once, in PowerShell: New-Item -ItemType Directory -Force "${dir}"; Set-Location "${dir}"; npm init -y; npm install playwright@${PLAYWRIGHT_VERSION}; npx playwright install chromium`;
}

/** chromium from the suite's Playwright folder (playwrightDir). The workspace argument is kept for callers; it isn't needed. */
export function loadChromium(_root, env = process.env) {
  const dir = playwrightDir(env);
  const pkg = join(dir, "package.json");
  if (!existsSync(pkg) || !existsSync(join(dir, "node_modules", "playwright"))) {
    throw new Error(`NO-PLAYWRIGHT: screen-demo needs Playwright and its Chromium in ${dir} (or the folder MENDIX_PLAYWRIGHT_DIR names). ${installHint(dir)}`);
  }
  return createRequire(pkg)("playwright").chromium;
}

// Words on a button (its caption, label, title or widget name) that change data. In a deployed environment, a click
// on a control that reads like this, or that has no caption at all (an icon: it can't be told apart), is refused
// unless the signed-in account is one of screenDemo.deployed.changeAccounts. A seatbelt, not a sandbox: d.page bypasses it.
export const CHANGE_WORDS = /\b(approve|submit|reject|decline|accept|save|delete|remove|export|import|upload|send|process|confirm|complete|post|publish|forgot|reset|register|sign up|new|create|add|update|apply|generate|run|execute|clock|close|cancel|yes|proceed|assign|unassign|archive|restore|deactivate|activate|lock|unlock|copy|duplicate|merge|move|pay|order|book)\b/i;

/** A widget name's words: "btnApproveWeek" -> "btn approve week". */
export const nameWords = (name) => String(name || "").replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_\-.]+/g, " ").toLowerCase();

/** Whether a click in a deployed environment may go ahead: a change account, or a captioned control whose caption and name don't read as a change. */
export function deployedClickAllowed(text, account, changeAccounts = [], name = "") {
  if (account && changeAccounts.map((a) => a.toLowerCase()).includes(String(account).toLowerCase())) return true;
  if (!String(text || "").trim()) return false;
  return !CHANGE_WORDS.test(`${text} ${nameWords(name)}`);
}
