// screen-demo: where things are. The workspace, what is recorded (the local app, the design mirror or
// cloud dev, from screenDemo.target), each target's URL and its checks, where recordings go, and the
// Playwright the mirror installed.
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { findWorkspace, readProject } from "../../../studio-pro-authoring/scripts/lib/workspace.mjs";

export { findWorkspace, readProject };

export const TARGETS = ["app", "mirror", "dev"];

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

/** The mirror's dev server: explicit, else MIRROR_URL, else 127.0.0.1:<screenDemo.mirrorPort>. This machine only. */
export function resolveMirrorBase(explicit, project = {}, env = process.env) {
  const port = project.screenDemo?.mirrorPort || 5173;
  return localOnly(explicit || env.MIRROR_URL || `http://127.0.0.1:${port}`, "the design mirror");
}

/**
 * Cloud dev: screenDemo.dev.url and nothing else. An explicit base must be that same address. Refused: no
 * address set, plain http, this machine, and the production address of cloud.subdomain.
 */
export function resolveDevBase(explicit, project = {}) {
  const set = project.screenDemo?.dev?.url;
  if (!set) throw new Error('NO-DEV-URL: set "screenDemo": { "dev": { "url": "https://<app>-<env>.mendixcloud.com" } } in .claude/mendix-project.json.');
  const base = String(set).replace(/\/+$/, "");
  const u = parse(base);
  if (u.protocol !== "https:") throw new Error(`REFUSED: ${base} is not https.`);
  const host = hostOf(u);
  if (LOCAL.includes(host)) throw new Error(`REFUSED: ${base} is this machine; that is target "app".`);
  // A Mendix Cloud environment other than production is <app>-<environment>.mendixcloud.com; production is
  // <app>.mendixcloud.com or a custom domain. So only the first shape is accepted: a custom domain can't be
  // told apart from production.
  const label = host.endsWith(".mendixcloud.com") ? host.slice(0, -".mendixcloud.com".length) : null;
  if (!label || label.includes(".") || !label.includes("-")) {
    throw new Error(`REFUSED: ${base} is not a non-production Mendix Cloud address (<app>-<environment>.mendixcloud.com); it may be production.`);
  }
  const sub = project.cloud?.subdomain;
  if (sub && label === String(sub).toLowerCase()) throw new Error(`REFUSED: ${base} is production. screen-demo records cloud dev only.`);
  if (explicit && String(explicit).replace(/\/+$/, "") !== base) throw new Error(`REFUSED: target "dev" records ${base} only, not ${explicit}.`);
  return base;
}

/**
 * What to record. The project's screenDemo.target unless the call names one. Recording the local app on a
 * project set to the mirror is something Josh asked for and was asked about first: askedFirst must say so.
 */
export function chooseTarget(requested, project = {}, { askedFirst = false } = {}) {
  const set = project.screenDemo?.target || "app";
  const target = requested || set;
  if (!TARGETS.includes(target)) throw new Error(`REFUSED: target must be ${TARGETS.map((t) => `"${t}"`).join(", ")}, not ${target}.`);
  if (target === "app" && set === "mirror" && !askedFirst) {
    throw new Error("ASK-FIRST: this project's demos record the design mirror. Ask Josh before recording the real app, then pass askedFirst: true.");
  }
  return target;
}

const norm = (s) => String(s ?? "").replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();

/** The mirror's provenance (checkout it renders), or null when base doesn't answer as a mirror. */
export async function readProvenance(base, fetchImpl = fetch) {
  try {
    const res = await fetchImpl(`${base}/@mirror-app/provenance.json`, { signal: AbortSignal.timeout(5000) });
    if (res.ok && (res.headers.get("content-type") ?? "").includes("json")) return await res.json();
  } catch {}
  return null;
}

/**
 * Throws unless base answers the mirror's provenance route AND renders this project's checkout. The route
 * tells the mirror from the Mendix app on the same machine; the checkout tells it from another project's
 * mirror on the same port (WebCoQuote's was found on Titan Time's :5173, 2026-10-26).
 */
export function checkProvenance(prov, base, project) {
  const start = project.mirrorDir ? ` Start this project's from ${project.mirrorDir} (npm run dev -- --port <free port> --strictPort) and pass MIRROR_URL.` : "";
  if (!prov) throw new Error(`NOT-THE-MIRROR: ${base}/@mirror-app/provenance.json did not answer as a mirror.${start}`);
  if (!project.checkoutDir || norm(prov.checkout?.path) !== norm(project.checkoutDir)) {
    throw new Error(`WRONG-MIRROR: ${base} renders ${prov.checkout?.path ?? "an unknown checkout"}, not ${project.checkoutDir}.${start}`);
  }
}

/**
 * The mirror at base, started here when nothing answers there and the project has a mirror folder.
 * Returns { started } where started is the server process to stop afterwards (stopMirror), or null.
 */
export async function ensureMirror(base, project, { fetchImpl = fetch, timeoutMs = 120000 } = {}) {
  let prov = await readProvenance(base, fetchImpl);
  if (prov) { checkProvenance(prov, base, project); return { started: null }; }
  const answering = await fetchImpl(base, { signal: AbortSignal.timeout(5000) }).then(() => true, () => false);
  if (answering || !project.mirrorDir || !existsSync(join(project.mirrorDir, "package.json"))) checkProvenance(null, base, project);
  const port = new URL(base).port || "80";
  const child = spawn("npm", ["run", "dev", "--", "--port", port, "--strictPort"], { cwd: project.mirrorDir, shell: true, stdio: "ignore", windowsHide: true });
  const until = Date.now() + timeoutMs;
  while (Date.now() < until && child.exitCode === null) {
    await new Promise((r) => setTimeout(r, 2000));
    prov = await readProvenance(base, fetchImpl);
    if (prov) break;
  }
  if (!prov) { stopMirror(child); checkProvenance(null, base, project); }
  try { checkProvenance(prov, base, project); } catch (e) { stopMirror(child); throw e; }
  return { started: child };
}

/** Stop a mirror dev server this run started (the whole process tree: npm, then vite). */
export function stopMirror(child) {
  if (!child || child.exitCode !== null) return;
  if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  else child.kill();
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

// Words on a button (its caption, label, title or widget name) that change data. On dev, a click on a control
// that reads like this, or that has no caption at all (an icon: it can't be told apart), is refused unless the
// signed-in account is one of screenDemo.dev.changeAccounts. A seatbelt, not a sandbox: d.page bypasses it.
export const CHANGE_WORDS = /\b(approve|submit|reject|decline|accept|save|delete|remove|export|import|upload|send|process|confirm|complete|post|publish|forgot|reset|register|sign up|new|create|add|update|apply|generate|run|execute|clock|close|cancel|yes|proceed|assign|unassign|archive|restore|deactivate|activate|lock|unlock|copy|duplicate|merge|move|pay|order|book)\b/i;

/** A widget name's words: "btnApproveWeek" -> "btn approve week". */
export const nameWords = (name) => String(name || "").replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_\-.]+/g, " ").toLowerCase();

/** Whether a dev click may go ahead: a change account, or a captioned control whose caption and name don't read as a change. */
export function devClickAllowed(text, account, changeAccounts = [], name = "") {
  if (account && changeAccounts.map((a) => a.toLowerCase()).includes(String(account).toLowerCase())) return true;
  if (!String(text || "").trim()) return false;
  return !CHANGE_WORDS.test(`${text} ${nameWords(name)}`);
}
