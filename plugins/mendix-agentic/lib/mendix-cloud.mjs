// The one Mendix Cloud connection the cloud skills share (release-runbook, deployment-summary,
// check-logs, and cloud-dev-proof through release-runbook's reader). Read-only by construction.
//
// - Token: Josh's one token for the machine (lib/mendix-token.mjs): the encrypted copy, else MENDIX_PAT.
//   Never printed: every error message goes through redact(). It may be allowed to change things; this client isn't.
//   Changes go only through lib/portal.mjs.
// - The only HTTP verb this client sends is GET, and only to the Deploy API hosts (or, for tests, a
//   stand-in on this machine named by MENDIX_CLOUD_V4 / MENDIX_CLOUD_V1). It sends the token as
//   "Authorization: MxToken <token>". It never deploys and never calls Mendix's hosted deploy MCP server.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { NO_TOKEN_MESSAGE, readToken } from "./mendix-token.mjs";

export { NO_TOKEN_MESSAGE, readToken };

const LOCAL = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/;
function base(envName, real) {
  const o = process.env[envName];
  if (!o) return real;
  if (!LOCAL.test(o)) throw new Error(`${envName} may only name this machine (tests).`);
  return o.replace(/\/+$/, "");
}

/** The Deploy API bases: { v1, v4 }. Throws if a test override names another machine. */
export function apiBases() {
  return {
    v4: base("MENDIX_CLOUD_V4", "https://cloud.home.mendix.com/api/v4"),
    v1: base("MENDIX_CLOUD_V1", "https://deploy.mendix.com/api/1"),
  };
}

/**
 * A GET-only Deploy API client. `token` defaults to readToken(); it is read lazily, on the first call,
 * and a missing token throws an Error with code "NO-TOKEN".
 * Errors read "GET <url> -> <status> (<hint>): <body start>", with the token redacted.
 */
export function createClient({ token } = {}) {
  const bases = apiBases();
  const hosts = new Set([new URL(bases.v1).host, new URL(bases.v4).host]);
  let tok = token ?? null;
  const getToken = () => {
    if (tok) return tok;
    tok = readToken();
    if (!tok) { const e = new Error(NO_TOKEN_MESSAGE); e.code = "NO-TOKEN"; throw e; }
    return tok;
  };
  const redact = (s) => (tok ? String(s).split(tok).join("<token>") : String(s));

  async function get(url) {
    const host = new URL(url).host;
    if (!hosts.has(host)) throw new Error(`refused: ${host} is not the Deploy API`);
    const res = await fetch(url, { method: "GET", headers: { Authorization: `MxToken ${getToken()}`, Accept: "application/json" }, signal: AbortSignal.timeout(60000) });
    const text = await res.text();
    if (!res.ok) {
      const hint = res.status === 401 ? " (token missing, expired or wrong)"
        : res.status === 403 ? " (the token's account lacks access to this app or environment, or the token lacks mx:deployment:read)" : "";
      const e = new Error(redact(`GET ${url} -> ${res.status}${hint}: ${text.slice(0, 300)}`));
      e.status = res.status;
      throw e;
    }
    return text ? JSON.parse(text) : null;
  }

  return { ...bases, get, redact, token: getToken };
}

// ---- which app: never another project's (SPB-265) ----
export const appInRemote = (url) => String(url ?? "").match(/^https:\/\/(?:[^@/]*@)?git\.api\.mendix\.com\/([0-9a-f-]{36})(?:\.git)?\/?$/i)?.[1]?.toLowerCase() ?? null;
/** The app ID in the checkout's own repository address, or null (no checkout, or one kept elsewhere, as a proof copy's). */
export function checkoutApp(project) {
  const dir = project?.checkoutDir;
  // the checkout itself, not a repository further up (a workspace's own) that happens to hold the folder
  if (!dir || !fs.existsSync(path.join(dir, ".git"))) return null;
  try { return appInRemote(execFileSync("git", ["-C", dir, "remote", "get-url", "origin"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 15000, windowsHide: true }).trim()); } catch { return null; }
}
/** The app ID the project's settings name: cloud.appId, else docs/environments.md's "project ID" row; null if none. */
export function settingsAppId(workspace, project) {
  if (project && project.cloud && project.cloud.appId) return project.cloud.appId;
  const doc = path.join(workspace, "docs", "environments.md");
  if (fs.existsSync(doc)) {
    const m = fs.readFileSync(doc, "utf8").match(/project ID\s*\|\s*`?([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i);
    if (m) return m[1];
  }
  return null;
}
const otherApp = (asked, mine) => { const e = new Error(`REFUSED: ${asked} is not this project's app (${mine}), so nothing was sent. Read another project's app from that project.`); e.code = "NO-APP"; return e; };
/** The project's app ID: explicit override, else the settings', else the checkout's; null if none. An override for another
 *  app than the checkout's is refused (code "NO-APP"). */
export function findProjectId(workspace, project, override) {
  const mine = checkoutApp(project);
  const asked = typeof override === "string" ? override : settingsAppId(workspace, project);
  if (asked && mine && asked.toLowerCase() !== mine) throw otherApp(asked, mine);
  return asked ?? mine;
}

/**
 * The v1 app id (subdomain): explicit override, else cloud.subdomain, else looked up from the project ID.
 * Throws an Error with code "NO-APP" when there is nothing to go on.
 */
export async function resolveSubdomain(client, workspace, project, { subdomain, app } = {}) {
  if (typeof subdomain === "string") {
    const mine = project?.cloud?.subdomain ?? (checkoutApp(project) ? (await client.get(`${client.v4}/apps/${checkoutApp(project)}`))?.subdomain : null);
    if (mine && mine.toLowerCase() !== subdomain.toLowerCase()) throw otherApp(subdomain, mine);
    return subdomain;
  }
  if (project && project.cloud && project.cloud.subdomain) return project.cloud.subdomain;
  const noApp = (msg) => { const e = new Error(msg); e.code = "NO-APP"; return e; };
  const id = findProjectId(workspace, project, app);
  if (!id) throw noApp("NO-APP: pass --subdomain <app subdomain> or --app <project ID>, or fill cloud.appId in .claude/mendix-project.json.");
  const a = await client.get(`${client.v4}/apps/${encodeURIComponent(id)}`);
  if (!a || !a.subdomain) throw noApp("NO-APP: the Deploy API returned no subdomain for that project ID.");
  return a.subdomain;
}
