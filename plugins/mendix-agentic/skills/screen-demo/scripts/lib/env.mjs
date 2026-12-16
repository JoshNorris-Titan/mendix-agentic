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
 * production, unless the project says it is production (screenDemo.deployed.production: true, SPB-171). A Mendix
 * Cloud environment other than production is <subdomain>-<environment>.mendixcloud.com, where <subdomain> is the
 * project's cloud.subdomain (required for a mendixcloud.com address: without it production, which is
 * <subdomain>.mendixcloud.com, can't be told apart, since an app name may itself hold a dash) and <environment>
 * holds no production word (prod, production, prd, live: "prod-eu" counts). A free sandbox is
 * <app>-sandbox.mxapps.io. A custom domain can't be told apart from production, so it is refused. The address is
 * used as its origin: any path, query or fragment is dropped.
 */
// a production word as a whole part of a name: "prod", "app-prod-eu", "live"; not "product" or "delivery"
const PRODUCTION_WORD = /(^|[^a-z0-9])(production|prod|prd|live)([^a-z0-9]|$)/i;

/**
 * Whether a deployed address is production (SPB-171): the project says so (screenDemo.deployed.production: true),
 * or a production word is a part of the environment's name (screenDemo.deployed.environment, or the part of a
 * mendixcloud.com address after cloud.subdomain) or of the address itself, or it is <cloud.subdomain>.mendixcloud.com.
 * Only a deployed address can be production; this machine never is.
 */
export function isProduction(base, project = {}) {
  const d = deployedSettings(project);
  if (d.production === true) return true;
  if (PRODUCTION_WORD.test(String(d.environment || ""))) return true;
  let host = "";
  try { host = hostOf(new URL(String(base))); } catch { return false; }
  if (!host || LOCAL.includes(host)) return false;
  const sub = String(project.cloud?.subdomain ?? "").toLowerCase();
  if (sub && host.endsWith(".mendixcloud.com")) {
    const name = host.slice(0, -".mendixcloud.com".length);
    if (name === sub) return true;
    // the app's own name may hold a production-looking word; only the environment's part counts
    if (name.startsWith(`${sub}-`)) return PRODUCTION_WORD.test(name.slice(sub.length + 1));
  }
  return PRODUCTION_WORD.test(host);
}

export function resolveDeployedBase(explicit, project = {}) {
  const settings = deployedSettings(project);
  const set = settings.url;
  if (!set) throw new Error('NO-DEPLOYED-URL: set "screenDemo": { "deployed": { "url": "https://<app>-<env>.mendixcloud.com" } } in .claude/mendix-project.json.');
  const u = parse(String(set).trim());
  const shown = String(set).trim();
  if (u.protocol !== "https:") throw new Error(`REFUSED: ${shown} is not https.`);
  // a user name or password in the address (https://evil.com@app-dev.mendixcloud.com) hides where it really goes
  if (u.username || u.password) throw new Error(`REFUSED: ${shown} carries a user name or password; give the plain address.`);
  const base = u.origin;
  const host = hostOf(u);
  if (LOCAL.includes(host)) throw new Error(`REFUSED: ${base} is this machine; that is target "app".`);
  // production only when the project says so: then it is recorded look only, and the name checks run
  if (settings.production !== true) {
    const cloud = host.endsWith(".mendixcloud.com") ? host.slice(0, -".mendixcloud.com".length) : null;
    const sandbox = host.endsWith(".mxapps.io") ? host.slice(0, -".mxapps.io".length) : null;
    if (cloud !== null) {
      const sub = String(project.cloud?.subdomain ?? "").toLowerCase();
      if (!sub) throw new Error(`REFUSED: ${base} may be production: set "cloud": { "subdomain": "<app>" } in .claude/mendix-project.json, so a deployed environment (<app>-<environment>.mendixcloud.com) can be told from production (<app>.mendixcloud.com).`);
      if (cloud === sub) throw new Error(`REFUSED: ${base} is production. screen-demo records a deployed development, sandbox or test environment only, unless "screenDemo": { "deployed": { "production": true } } says it is production.`);
      const env = cloud.startsWith(`${sub}-`) ? cloud.slice(sub.length + 1) : null;
      if (!env || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(env)) throw new Error(`REFUSED: ${base} is not one of this app's environments (${sub}-<environment>.mendixcloud.com); it may be production.`);
      if (PRODUCTION_WORD.test(env)) throw new Error(`REFUSED: ${base} names a production environment ("${env}").`);
    } else if (sandbox === null || !/^[a-z0-9][a-z0-9-]*-sandbox$/.test(sandbox) || /--/.test(sandbox)) {
      throw new Error(`REFUSED: ${base} is not a non-production Mendix Cloud address (<app>-<environment>.mendixcloud.com, or <app>-sandbox.mxapps.io); it may be production.`);
    }
    if (isProduction(base, project)) throw new Error(`REFUSED: ${base} may be production (a production word in its address or screenDemo.deployed.environment).`);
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

// Words on a control (its caption, label, title or widget name) that change data, in their usual forms (SPB-169):
// "Approve" also catches Approved, Approving and Approval; "Pay" catches Paid. In a deployed environment, a click on
// a control that reads like this, or that has no caption at all (an icon: it can't be told apart), is refused unless
// the signed-in account is one of screenDemo.deployed.changeAccounts (never on production). A bare Close or Cancel
// only leaves a screen, so it goes ahead; Close or Cancel followed by a thing ("Close ticket", btnCancelOrder) is a
// change. The network guard (xasChange) stops the client's own saves; a microflow a permitted step starts is guarded
// only by these words (SPB-185).
export const CHANGE_BASE = [
  "approve", "submit", "reject", "decline", "accept", "save", "delete", "remove", "export", "import", "upload", "send",
  "process", "confirm", "complete", "post", "publish", "forgot", "reset", "register", "sign up", "new", "create", "add",
  "update", "apply", "generate", "run", "execute", "clock", "yes", "proceed", "assign", "unassign", "archive", "restore",
  "deactivate", "activate", "lock", "unlock", "copy", "duplicate", "merge", "move", "pay", "order", "book", "commit",
  "rename", "set", "void", "finalize", "finalise", "transfer", "refund",
];
// irregular forms and nouns the rules below don't make
const CHANGE_EXTRA = ["paid", "sent", "ran", "approval", "removal", "submission", "deletion", "creation", "rejection", "cancellation"];

/** A word's forms: approve -> approve, approved, approving; submit -> submitted, submitting; copy -> copied, copies. */
export function wordForms(w) {
  if (/\s/.test(w)) return [w];
  const out = new Set([w]);
  if (/[^aeiou]y$/.test(w)) { out.add(w.slice(0, -1) + "ied"); out.add(w.slice(0, -1) + "ies"); out.add(w + "ing"); }
  else {
    const stem = w.endsWith("e") ? w.slice(0, -1) : w;
    out.add(stem + "ed"); out.add(stem + "ing");
    // a short final syllable doubles its last letter: submitted, running, setting
    if (/[^aeiou][aeiou][bdgklmnprt]$/.test(w)) { out.add(w + w.at(-1) + "ed"); out.add(w + w.at(-1) + "ing"); }
  }
  return [...out];
}

export const CHANGE_WORDS = new RegExp(`\\b(${[...CHANGE_BASE.flatMap(wordForms), ...CHANGE_EXTRA]
  .sort((a, b) => b.length - a.length).map((x) => x.replace(/ /g, "\\s+")).join("|")})\\b`, "i");

/** Whether text (a caption, a widget name's words, a microflow name's words) reads as a change. */
// Close or Cancel followed by a thing: "Close ticket", "btn cancel order" (not "Close", "btn close", "Close popup")
const CLOSE_THING = /\b(closes?|closing|cancels?|cancell?ing)\s+(?!(?:btn|button|popup|pop|up|dialog|window|page|modal|form|x|menu|panel|this|it|and|or|btn\w*)\b)[a-z]/i;
export const readsAsChange = (text) => { const t = String(text || "").replace(/_/g, " "); return CHANGE_WORDS.test(t) || CLOSE_THING.test(t); };

/** A widget name's words: "btnApproveWeek" -> "btn approve week". */
export const nameWords = (name) => String(name || "").replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_\-.]+/g, " ").toLowerCase();

/** Whether a click in a deployed environment may go ahead: a change account, or a captioned control whose caption and name don't read as a change. */
export function deployedClickAllowed(text, account, changeAccounts = [], name = "") {
  if (account && changeAccounts.map((a) => a.toLowerCase()).includes(String(account).toLowerCase())) return true;
  if (!String(text || "").trim()) return false;
  return !readsAsChange(`${text} ${nameWords(name)}`);
}

/**
 * What a request to the Mendix runtime (/xas/, a JSON body) would change, or "" when it only reads (SPB-169,
 * SPB-185). A commit, a delete, or an offline sync carrying changes or deletes always changes. A call to a named
 * microflow does when its name reads as a change (ACT_Week_Save, OCH_Note_Save).
 *
 * Mendix 10 and 11 send every server call as runtimeOperation with an operation id and no name, in two shapes (read
 * from the client, mxui's yd and Ls, and seen on Titan Time dev): a data source's read carries `options`; a microflow
 * call carries `validationGuids` or `asyncid` instead. A read always goes ahead. A microflow call can't be read, so it
 * goes ahead only when `recentAction` says a step of the script, already checked for change words, has just started
 * it (a click, a pick, a page opening); one nobody started (a timer, a stray handler) is refused. What a microflow
 * does on the server can't be seen from the browser. A body that isn't JSON goes ahead.
 */
export function xasChange(body, { recentAction = false } = {}) {
  let j;
  try { j = JSON.parse(String(body || "")); } catch { return ""; }
  if (!j || typeof j !== "object") return "";
  const action = String(j.action || "");
  if (/^(commit|delete|remove|deleteobject|commitobject)$/i.test(action)) {
    const what = j.params?.entity || j.params?.objects?.[0]?.objectType || j.objects?.[0]?.objectType || "";
    return `${action}${what ? ` ${what}` : ""}`;
  }
  if (/^synchronize_objects$/i.test(action) && ((j.changes && Object.keys(j.changes).length) || (Array.isArray(j.deletes) && j.deletes.length))) {
    return "synchronize_objects (offline changes)";
  }
  if (/^runtimeoperation$/i.test(action) && j.operationId && !("options" in j) && !j.params?.actionname && !j.params?.name && !j.operationName) {
    return recentAction ? "" : `runtimeOperation ${j.operationId} (a microflow call no step started)`;
  }
  if (/^(executeaction|executemicroflow|runtimeoperation|callmicroflow)$/i.test(action)) {
    const name = String(j.params?.actionname || j.params?.name || j.operationName || "");
    if (name && readsAsChange(nameWords(name.split(".").pop()))) return `${action} ${name}`;
  }
  return "";
}
