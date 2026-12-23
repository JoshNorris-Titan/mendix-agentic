#!/usr/bin/env node
// Read-only Mendix Cloud reader for mendix-agentic workspaces.
//
// Uses the Deploy API v4 (environments and the package each one runs) and the GET endpoints of
// the Deploy API v1 (an environment's constants and scheduled events), authenticated with a
// personal access token (mx:deployment:read; it may allow more, this file doesn't). It never deploys,
// never changes an environment and never calls Mendix's hosted deploy MCP server: the only HTTP
// verb this file can send is GET.
//
// Token and HTTP: the suite's shared Mendix Cloud client (lib/mendix-cloud.mjs): Josh's saved token, GET only,
// Deploy API hosts only, token never printed.
//
// Usage (run from the workspace root, or pass --workspace):
//   node cloud-read.mjs envs                       environments, state, URL, running package
//   node cloud-read.mjs settings <Environment>      constants and scheduled events (secrets masked)
//   node cloud-read.mjs check-register [<Env>...]   docs/environment-register.md vs the Portal,
//                                                   plus headers and -doc restrictions per URL
//   node cloud-read.mjs release [--env <Name>] [--from <sha>] [--to <ref>] [--out <file>]
//                                                   facts for a release runbook
//   node cloud-read.mjs wait --env <Name> --commit <sha> [--timeout <s>] [--interval <s>]
//                                                   wait until that environment is running a build of
//                                                   that commit or a later one (proof on dev, after a deploy)
// Options: --workspace <dir>  --app <Mendix Cloud project ID (UUID)>
// Exit codes: 0 ok, 1 error, 2 no token, 3 findings (check-register found differences),
// 4 wait timed out.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { projectSettings } from "../../../lib/settings.mjs";
import { createClient, findProjectId } from "../../../lib/mendix-cloud.mjs";
import { cellMeans, mayBeSecret, sameCell } from "../../../lib/portal-hide.mjs";

// MENDIX_CLOUD_V4 / MENDIX_CLOUD_V1 point the client at a local stand-in for tests; anything not on
// this machine is refused.
let client;
try { client = createClient(); } catch (e) { process.stderr.write(e.message + "\n"); process.exit(1); }
const V4 = client.v4, V1 = client.v1;
const DOC_PATHS = ["/rest-doc/", "/odata-doc/", "/ws-doc/", "/api-doc/"];

// ---------- arguments ----------
const argv = process.argv.slice(2);
const opts = { _: [] };
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a.startsWith("--")) opts[a.slice(2)] = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : true;
  else opts._.push(a);
}
const cmd = opts._.shift();
const workspace = path.resolve(opts.workspace || process.env.CLAUDE_PROJECT_DIR || process.cwd());

function fail(msg, code = 1) {
  process.stderr.write(msg + "\n");
  process.exit(code);
}

// ---------- HTTP (GET only, through the shared client) ----------
const redact = (s) => client.redact(s);
async function apiGet(url) {
  try { return await client.get(url); } catch (e) { if (e.code === "NO-TOKEN") fail(e.message, 2); throw e; }
}
// Anonymous GET against the app itself: never sends the token.
async function appGet(url) {
  try {
    const res = await fetch(url, { method: "GET", redirect: "manual" });
    return { status: res.status, headers: Object.fromEntries(res.headers.entries()) };
  } catch (e) {
    return { status: 0, error: e.message };
  }
}

// ---------- workspace facts ----------
const project = projectSettings(workspace);
function projectId() {
  let id;
  try { id = findProjectId(workspace, project, opts.app); } catch (e) { fail(e.message, 1); }
  if (id) return id;
  fail("No Mendix Cloud project ID: pass --app <uuid>, or fill the 'Mendix Cloud project ID' row in docs/environments.md (Portal → app → General → App ID / Project ID).");
}
const checkoutDir = () => project.checkoutDir;

// ---------- API reads ----------
let appCache = null;
async function app() {
  if (!appCache) appCache = await apiGet(`${V4}/apps/${projectId()}`);
  return appCache;
}
async function environments() {
  const out = await apiGet(`${V4}/apps/${projectId()}/environments?expand=package`);
  return (out.Environments || out.environments || [])   // Mendix answers with a capital; its docs say otherwise
    .map((e) => ({
    name: e.name, id: e.id, state: e.state, isProduction: !!e.isProduction, url: e.url, plan: e.planName,
    package: e.package ? {
      modelVersion: e.package.modelVersion, runtimeVersion: e.package.runtimeVersion,
      createdOn: e.package.createdOn, description: e.package.description, fileName: e.package.fileName,
    } : null,
  }));
}
async function settings(envName, secretNames = new Set()) {
  const sub = (await app()).subdomain;
  if (!sub) throw new Error("The app has no subdomain in the Deploy API; v1 settings cannot be read.");
  const raw = await apiGet(`${V1}/apps/${encodeURIComponent(sub)}/environments/${encodeURIComponent(envName)}/settings`);
  const mask = (c) => secretNames.has(c.Name) || mayBeSecret(c.Name, c.Value, false, c.DataType) || mayBeSecret(c.Name, c.DeployedValue, false, c.DataType);
  const withRaw = (o, raw) => Object.defineProperty(o, "raw", { value: raw });   // to compare with; never printed
  return {
    constants: (raw.Constants || []).map((c) => mask(c)
      ? withRaw({ name: c.Name, type: c.DataType, secret: true, value: c.Value ? "(set)" : "(blank)", deployed: c.DeployedValue ? "(set)" : "(blank)", pendingRestart: c.Value !== c.DeployedValue }, c.Value)
      : { name: c.Name, type: c.DataType, value: c.Value, deployed: c.DeployedValue, pendingRestart: c.Value !== c.DeployedValue }),
    scheduledEvents: (raw.ScheduledEvents || []).map((s) => ({ name: s.Name, value: s.Value, deployed: s.DeployedValue, pendingRestart: s.Value !== s.DeployedValue })),
    customSettings: (raw.CustomSettings || []).map((s) => ({ name: s.Name, value: mayBeSecret(s.Name, s.Value, false, "custom") ? "(masked)" : s.Value })),
  };
}

// ---------- register ----------
function tableAfter(md, heading) {
  const lines = md.split(/\r?\n/);
  let i = lines.findIndex((l) => l.trim().toLowerCase() === `## ${heading}`.toLowerCase());
  if (i < 0) return null;
  const rows = [];
  for (i++; i < lines.length && !lines[i].startsWith("## "); i++) {
    const l = lines[i].trim();
    if (l.startsWith("|")) rows.push(l.replace(/^\||\|$/g, "").split("|").map((c) => c.trim().replace(/^`|`$/g, "")));
    else if (rows.length) break;
  }
  if (rows.length < 2) return { header: rows[0] || [], rows: [] };
  return { header: rows[0], rows: rows.slice(2).filter((r) => r.some((c) => c && !/^\{\{.*\}\}$/.test(c))) };
}
function readRegister() {
  const p = path.join(workspace, "docs", "environment-register.md");
  if (!fs.existsSync(p)) fail(`No register at ${p}. Run the starter's environments step (new-mendix-project step 9) first.`);
  const md = fs.readFileSync(p, "utf8");
  const shape = (t, fixed) => {
    if (!t) return { envs: [], rows: [] };
    const envs = t.header.filter((h) => !fixed.includes(h.toLowerCase()));
    const rows = t.rows.map((r) => Object.fromEntries(t.header.map((h, i) => [h, r[i] ?? ""])));
    return { envs, rows };
  };
  return {
    constants: shape(tableAfter(md, "Constants"), ["constant", "type", "secret", "model default", "notes"]),
    events: shape(tableAfter(md, "Scheduled events"), ["scheduled event", "flow", "runs", "notes"]),
    headers: shape(tableAfter(md, "HTTP headers"), ["header", "value", "notes"]),
  };
}
const exact = (v) => String(v ?? "").trim().replace(/^`|`$/g, ""), norm = (v) => exact(v).toLowerCase();
const isYes = (v) => /^(yes|y|true|x)$/i.test(String(v).trim());

// the constants the register calls a secret in that environment
const secretsIn = (reg, envName) => new Set(reg.constants.rows.filter((r) => isYes(r[Object.keys(r).find((h) => norm(h) === "secret")]) || norm(r[reg.constants.envs.find((h) => norm(h) === norm(envName))]) === "set").map((r) => r.Constant));
async function checkEnvironment(env, reg) {
  const findings = [];
  const secretNames = secretsIn(reg, env.name);
  let s;
  try { s = await settings(env.name, secretNames); } catch (e) { return { environment: env.name, error: e.message, findings }; }
  // the register's cell as it may be shown: a word it uses, or a value that can't be a secret
  const cell = (row, secret, type = row.Type) => (cellMeans(row[env.name]) === "" || /^(set|default)$/.test(norm(row[env.name])) || !mayBeSecret(row.Constant, row[env.name], secret, type) ? row[env.name] : "(hidden)");
  const byName = new Map(s.constants.map((c) => [c.name, c]));
  for (const row of reg.constants.rows) {
    if (!(env.name in row)) continue;
    const want = norm(row[env.name]);
    const c = byName.get(row.Constant);
    if (!c) { findings.push({ kind: "constant-not-in-portal", name: row.Constant, want: cell(row, secretNames.has(row.Constant)), note: "Not deployed to this environment yet; set it in the Portal after the deploy that introduces it." }); continue; }
    byName.delete(row.Constant);
    if (c.pendingRestart) findings.push({ kind: "constant-pending-restart", name: c.name, note: "Portal value differs from the running value; it applies at the next restart." });
    if (secretNames.has(row.Constant)) {
      if (want === "set" && c.value !== "(set)") findings.push({ kind: "secret-blank", name: c.name });
      continue;
    }
    const expected = cellMeans(want === "default" ? row["Model default"] : row[env.name]);
    // one that only looks like a secret is still compared, without showing either side
    if (!sameCell(exact(c.secret ? c.raw : c.value), expected)) findings.push({ kind: "constant-differs", name: c.name, register: cell(row, c.secret, c.type), portal: c.value });
  }
  for (const c of byName.values()) findings.push({ kind: "constant-no-row", name: c.name, portal: c.secret ? c.value : c.value });
  const evByName = new Map(s.scheduledEvents.map((e) => [e.name, e]));
  for (const row of reg.events.rows) {
    if (!(env.name in row)) continue;
    const e = evByName.get(row["Scheduled event"]);
    const want = norm(row[env.name]) === "on" ? "enabled" : "disabled";
    if (!e) { findings.push({ kind: "event-not-in-portal", name: row["Scheduled event"], want: row[env.name] }); continue; }
    evByName.delete(e.name);
    if (norm(e.value) !== want) findings.push({ kind: "event-differs", name: e.name, register: row[env.name], portal: e.value });
    if (e.pendingRestart) findings.push({ kind: "event-pending-restart", name: e.name });
  }
  for (const e of evByName.values()) findings.push({ kind: "event-no-row", name: e.name, portal: e.value });

  // The app itself, anonymously: response headers and the -doc restrictions.
  const web = { url: env.url, headers: [], docPaths: [] };
  if (env.url && env.state === "running") {
    const root = await appGet(env.url);
    for (const row of reg.headers.rows) {
      if (!(env.name in row) || !isYes(row[env.name])) continue;
      const got = root.headers ? root.headers[row.Header.toLowerCase()] : undefined;
      const ok = got !== undefined && norm(got) === norm(row.Value);
      web.headers.push({ header: row.Header, want: row.Value, got: got ?? null, ok });
      if (!ok) findings.push({ kind: "header-missing", name: row.Header, want: row.Value, got: got ?? null });
    }
    for (const p of DOC_PATHS) {
      const r = await appGet(env.url.replace(/\/$/, "") + p);
      const ok = r.status === 403 || r.status === 404;
      web.docPaths.push({ path: p, status: r.status, ok });
      if (!ok) findings.push({ kind: "doc-path-open", name: p, status: r.status, note: "Expected 403 (Deny all access) or 404 (not published)." });
    }
  } else {
    web.skipped = `environment state is ${env.state}`;
  }
  return { environment: env.name, isProduction: env.isProduction, findings, web };
}

// ---------- git (read-only) ----------
function git(dir, args) {
  try { return execFileSync("git", ["-C", dir, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 60000, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } }).trim(); } catch (e) { return null; }
}
function resolveDeployedCommit(dir, version) {
  git(dir, ["fetch", "--quiet", "--tags", "origin"]);
  for (const tag of [version, `v${version}`]) {
    const sha = git(dir, ["rev-parse", "--verify", "--quiet", `refs/tags/${tag}^{commit}`]);
    if (sha) return { sha, via: `tag ${tag}` };
  }
  return null;
}

// ---------- commands ----------
async function main() {
  if (cmd === "envs") return print(await environments());
  if (cmd === "settings") {
    const env = opts._[0] || fail("settings needs an environment name, as the Portal shows it.");
    return print(await settings(env, fs.existsSync(path.join(workspace, "docs", "environment-register.md")) ? secretsIn(readRegister(), env) : undefined));
  }
  if (cmd === "check-register") {
    const reg = readRegister();
    const all = await environments();
    const names = opts._.length ? opts._ : reg.constants.envs.length ? reg.constants.envs : all.map((e) => e.name);
    const results = [];
    for (const n of names) {
      const env = all.find((e) => e.name.toLowerCase() === n.toLowerCase());
      results.push(env ? await checkEnvironment(env, reg) : { environment: n, error: "No Cloud environment with this name; fix the register's column header or the Portal name." });
    }
    print(results);
    if (results.some((r) => r.error || r.findings.length)) process.exitCode = 3;
    return;
  }
  if (cmd === "release") return release();
  if (cmd === "wait") return waitFor();
  fail("Usage: node cloud-read.mjs envs | settings <Env> | check-register [<Env>...] | release [--env <Name>] [--from <sha>] [--to <ref>] [--out <file>] | wait --env <Name> --commit <sha> [--timeout <s>] [--interval <s>]");
}

// Wait until an environment runs a build of the commit, or of a later one. A Mendix Cloud build's
// model version ends in the short hash of the commit it was built from (2.0.120.bcc18893). Polls
// with GET only; never starts a deploy. Run it in the background: it can take a while.
async function waitFor() {
  const name = typeof opts.env === "string" ? opts.env : fail("wait needs --env <Name> (the dev environment, as the Portal shows it).");
  const commit = typeof opts.commit === "string" ? opts.commit.toLowerCase() : fail("wait needs --commit <sha> (the pushed commit).");
  const timeoutS = Number(opts.timeout || 1800), intervalS = Number(opts.interval || 30);
  const dir = checkoutDir();
  const started = Date.now();
  let last = null;
  const fetchedFor = new Set();
  for (;;) {
    let envs;
    try { envs = await environments(); } catch (e) {
      // A token that is wrong or lacks access won't fix itself: stop at once.
      if (/-> 40[13]/.test(e.message)) fail(redact(e.message));
      // A failed or slow read during a deploy is retried at the next poll, until --timeout.
      process.stdout.write(`${new Date().toISOString()}  read failed, retrying: ${redact(e.message).slice(0, 200)}\n`);
      if ((Date.now() - started) / 1000 + intervalS > timeoutS) { process.stdout.write(`TIMEOUT: after ${Math.round((Date.now() - started) / 1000)}s with the last read failing.\n`); process.exitCode = 4; return; }
      await new Promise((r) => setTimeout(r, intervalS * 1000));
      continue;
    }
    const env = envs.find((e) => e.name.toLowerCase() === name.toLowerCase());
    if (!env) fail(`No environment named ${name}.`);
    const mv = env.package && env.package.modelVersion ? String(env.package.modelVersion) : "";
    const last4 = (mv.split(".").pop() || "").toLowerCase();
    // The model version's last part is the short commit hash; a plain build number is not.
    const hash = /^[0-9a-f]{7,40}$/.test(last4) ? last4 : "";
    const running = /^running$/i.test(String(env.state));
    let match = null;
    if (hash && (commit.startsWith(hash) || (commit.length >= 7 && hash.startsWith(commit)))) match = "this commit";
    else if (hash) {
      // A later build counts if it contains the commit; fetch once per build the checkout doesn't have.
      let full = git(dir, ["rev-parse", "--verify", "--quiet", `${hash}^{commit}`]);
      if (!full && !fetchedFor.has(hash)) { fetchedFor.add(hash); git(dir, ["fetch", "--quiet", "origin"]); full = git(dir, ["rev-parse", "--verify", "--quiet", `${hash}^{commit}`]); }
      if (full && git(dir, ["merge-base", "--is-ancestor", commit, full]) !== null) match = `a later commit (${hash})`;
    }
    const line = `${new Date().toISOString()}  ${env.name}: ${env.state}, model version ${mv || "(none)"}${match ? `, built from ${match}` : ""}`;
    if (line.slice(26) !== last) { process.stdout.write(line + "\n"); last = line.slice(26); }
    if (running && match) {
      print({ environment: env.name, state: env.state, modelVersion: mv, commit, builtFrom: match, url: env.url, waitedSeconds: Math.round((Date.now() - started) / 1000) });
      return;
    }
    if ((Date.now() - started) / 1000 + intervalS > timeoutS) {
      process.stdout.write(`TIMEOUT: after ${Math.round((Date.now() - started) / 1000)}s ${env.name} is ${env.state} on ${mv || "no build"}, not a build of ${commit}.\n`);
      process.exitCode = 4;
      return;
    }
    await new Promise((r) => setTimeout(r, intervalS * 1000));
  }
}

async function release() {
  const envs = await environments();
  const prod = typeof opts.env === "string" ? envs.find((e) => e.name.toLowerCase() === opts.env.toLowerCase()) : envs.find((e) => e.isProduction);
  if (!prod) fail(`No production environment found${opts.env ? ` named ${opts.env}` : ""}. Environments: ${envs.map((e) => e.name).join(", ")}`);
  const dir = checkoutDir();
  const to = typeof opts.to === "string" ? opts.to : "origin/main";
  const facts = {
    generatedAt: new Date().toISOString(), app: (await app()).name || project.name || null, workspace,
    environments: envs, production: prod.name, deployed: null, range: null, commits: [], changedAreas: {},
    checkout: {}, register: { changesSinceDeploy: null, plansTouched: [] }, portal: [], notes: [],
  };
  if (!prod.package) facts.notes.push(`${prod.name} has no package deployed; treat this as the first release (run the first-deploy hardening).`);
  else {
    facts.deployed = { ...prod.package, commit: null };
    const hit = resolveDeployedCommit(dir, prod.package.modelVersion);
    if (hit) facts.deployed.commit = hit;
    else facts.notes.push(`Could not find a git tag ${prod.package.modelVersion} in the checkout. Ask Josh which commit the ${prod.name} package was built from (Portal → Environments → package details), then rerun with --from <sha>.`);
  }
  const from = typeof opts.from === "string" ? opts.from : facts.deployed && facts.deployed.commit && facts.deployed.commit.sha;
  const toSha = git(dir, ["rev-parse", "--verify", "--quiet", `${to}^{commit}`]);
  if (from && toSha) {
    facts.range = { from, to, toSha };
    const log = git(dir, ["log", "--format=%H%x09%h%x09%aI%x09%an%x09%s", `${from}..${toSha}`]) || "";
    facts.commits = log.split("\n").filter(Boolean).map((l) => { const [sha, short, date, author, subject] = l.split("\t"); return { sha, short, date, author, subject }; });
    const files = (git(dir, ["diff", "--name-only", `${from}..${toSha}`]) || "").split("\n").filter(Boolean);
    for (const f of files) { const top = f.split("/")[0]; facts.changedAreas[top] = (facts.changedAreas[top] || 0) + 1; }
  }
  facts.checkout = {
    dir, branch: git(dir, ["rev-parse", "--abbrev-ref", "HEAD"]),
    uncommittedFiles: (git(dir, ["status", "--porcelain"]) || "").split("\n").filter(Boolean).length,
    aheadOfOrigin: Number(git(dir, ["rev-list", "--count", `${to}..HEAD`]) || 0),
    behindOrigin: Number(git(dir, ["rev-list", "--count", `HEAD..${to}`]) || 0),
  };
  if (facts.checkout.uncommittedFiles) facts.notes.push(`${facts.checkout.uncommittedFiles} uncommitted file(s) in the checkout: they are not in any build until they are committed and pushed.`);
  if (facts.checkout.aheadOfOrigin) facts.notes.push(`${facts.checkout.aheadOfOrigin} local commit(s) not pushed: the Portal builds from the server, so they are not in the build.`);
  const since = facts.deployed && facts.deployed.createdOn;
  if (since) {
    const regLog = git(workspace, ["log", `--since=${since}`, "--format=--- %h %aI %s", "-p", "--", "docs/environment-register.md"]);
    facts.register.changesSinceDeploy = regLog ? regLog.slice(0, 20000) : "";
    const plans = git(workspace, ["log", `--since=${since}`, "--name-only", "--format=", "--", "work/plans"]) || "";
    facts.register.plansTouched = [...new Set(plans.split("\n").filter(Boolean))];
  }
  let reg = null;
  try { reg = readRegister(); } catch { /* reported below */ }
  if (reg) for (const env of envs) facts.portal.push(await checkEnvironment(env, reg));
  else facts.notes.push("No docs/environment-register.md: Portal steps cannot be derived; run the starter's environments step (new-mendix-project step 9).");
  if (typeof opts.out === "string") {
    fs.mkdirSync(path.dirname(path.resolve(opts.out)), { recursive: true });
    fs.writeFileSync(opts.out, JSON.stringify(facts, null, 2));
    process.stdout.write(`facts written: ${path.resolve(opts.out)}\n${facts.commits.length} commit(s) since ${prod.name}'s package; ${facts.notes.length} note(s).\n`);
  } else print(facts);
}

function print(x) { process.stdout.write(JSON.stringify(x, null, 2) + "\n"); }

main().catch((e) => fail(redact(e.stack || e.message)));
