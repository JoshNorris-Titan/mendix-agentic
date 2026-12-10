// screen-demo: where things are. The workspace, what is recorded (the local app after the work, or a deployed
// environment, from screenDemo.target), each target's URL and its checks, where recordings go, and where Playwright
// and its Chromium are installed for the suite.
import { createRequire } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { findWorkspace, readProject } from "../../../studio-pro-authoring/scripts/lib/workspace.mjs";

export { findWorkspace, readProject };

// "app": the local run after the work (the default). "deployed": a deployed environment (development, sandbox or
// test) at screenDemo.deployed.url, once the change is deployed.
export const TARGETS = ["app", "deployed"];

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

/** The app's URL: explicit, else MX_APP_URL, else the address the last local run answered on (stateUrl, from
 * <workspace>/.claude/state/app-url, as run-unit-tests.mjs reads it), else localAppUrl, else :8080. Throws unless it
 * is this machine. Without the state file a run on another port (8082, SPB-076) was looked for on 8080. */
export function resolveBase(explicit, project = {}, env = process.env, stateUrl = null) {
  return localOnly(explicit || env.MX_APP_URL || stateUrl || project.localAppUrl || "http://localhost:8080", "the local app");
}

/** <workspace>/.claude/state/app-url (written by app-run.mjs and run-app.ps1 when the app answers), or null. */
export function stateAppUrl(root) {
  try {
    const f = root ? join(root, ".claude", "state", "app-url") : null;
    return f && existsSync(f) ? readFileSync(f, "utf8").trim() || null : null;
  } catch { return null; }
}

/** The deployed environment's settings: screenDemo.deployed. */
export function deployedSettings(project = {}) {
  const sd = project.screenDemo || {};
  return sd.deployed && typeof sd.deployed === "object" ? { ...sd.deployed } : {};
}

/**
 * A deployed environment: screenDemo.deployed.url and nothing else. An explicit base must be that same address.
 * Refused: no address set, plain http, this machine, a user name or password in it, and anything that may be
 * production. A Mendix Cloud environment other than production is <subdomain>-<environment>.mendixcloud.com, where
 * <subdomain> is the project's cloud.subdomain (required for a mendixcloud.com address: without it production, which
 * is <subdomain>.mendixcloud.com, can't be told apart, since an app name may itself hold a dash) and <environment> is
 * not production or prod. A free sandbox is <app>-sandbox.mxapps.io. A custom domain can't be told apart from
 * production, so it is refused. The address is used as its origin: any path, query or fragment is dropped.
 */
const PRODUCTION_ENV = /^(production|prod|prd|live)$/;
export function resolveDeployedBase(explicit, project = {}) {
  const set = deployedSettings(project).url;
  if (!set) throw new Error('NO-DEPLOYED-URL: set "screenDemo": { "deployed": { "url": "https://<app>-<env>.mendixcloud.com" } } in .claude/mendix-project.json.');
  const u = parse(String(set).trim());
  const shown = String(set).trim();
  if (u.protocol !== "https:") throw new Error(`REFUSED: ${shown} is not https.`);
  // a user name or password in the address (https://evil.com@app-dev.mendixcloud.com) hides where it really goes
  if (u.username || u.password) throw new Error(`REFUSED: ${shown} carries a user name or password; give the plain address.`);
  const base = u.origin;
  const host = hostOf(u);
  if (LOCAL.includes(host)) throw new Error(`REFUSED: ${base} is this machine; that is target "app".`);
  const cloud = host.endsWith(".mendixcloud.com") ? host.slice(0, -".mendixcloud.com".length) : null;
  const sandbox = host.endsWith(".mxapps.io") ? host.slice(0, -".mxapps.io".length) : null;
  if (cloud !== null) {
    const sub = String(project.cloud?.subdomain ?? "").toLowerCase();
    if (!sub) throw new Error(`REFUSED: ${base} may be production: set "cloud": { "subdomain": "<app>" } in .claude/mendix-project.json, so a deployed environment (<app>-<environment>.mendixcloud.com) can be told from production (<app>.mendixcloud.com).`);
    if (cloud === sub) throw new Error(`REFUSED: ${base} is production. screen-demo records a deployed development, sandbox or test environment only.`);
    const env = cloud.startsWith(`${sub}-`) ? cloud.slice(sub.length + 1) : null;
    if (!env || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(env)) throw new Error(`REFUSED: ${base} is not one of this app's environments (${sub}-<environment>.mendixcloud.com); it may be production.`);
    if (PRODUCTION_ENV.test(env)) throw new Error(`REFUSED: ${base} names a production environment ("${env}").`);
  } else if (sandbox === null || !/^[a-z0-9][a-z0-9-]*-sandbox$/.test(sandbox) || /--/.test(sandbox)) {
    throw new Error(`REFUSED: ${base} is not a non-production Mendix Cloud address (<app>-<environment>.mendixcloud.com, or <app>-sandbox.mxapps.io); it may be production.`);
  }
  if (explicit) {
    let other = null;
    try { other = new URL(String(explicit)).origin; } catch {}
    if (other !== base) throw new Error(`REFUSED: target "deployed" records ${base} only, not ${explicit}.`);
  }
  return base;
}

/** What to record: the call's target, else the project's screenDemo.target, else "app". */
export function chooseTarget(requested, project = {}) {
  const target = requested || project.screenDemo?.target || "app";
  if (!TARGETS.includes(target)) throw new Error(`REFUSED: target must be ${TARGETS.map((t) => `"${t}"`).join(" or ")}, not ${requested || project.screenDemo?.target}.`);
  return target;
}

/** Kebab-case, so file names stay predictable. */
export function checkName(kind, value) {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(String(value))) throw new Error(`${kind} must be kebab-case: ${value}`);
  return value;
}

/** Desktop\artifacts\recordings\<project>\<ticket>\ (private to Josh; never attached or posted). */
export function recordingsDir(project, ticket, home = homedir()) {
  const slug = String(project.name || "app").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const base = join(home, "Desktop", "artifacts", "recordings");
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
