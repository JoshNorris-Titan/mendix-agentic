#!/usr/bin/env node
// The Mendix Portal from a session (SPB-265). See ../SKILL.md. Run from the workspace.
//
//   access [--json]                      what Josh's token can do for this project's app: every listed read is tried
//   people [--json]                      the team with its roles, and what each may do per environment
//   actions                              the fixed list: what can be read, what can be changed
//   read <action> [--env <Name>] [--<arg> <value>]   one listed read, as JSON, values that may be secret hidden
//   plan <action> [--env <Name>] [--<arg> <value>]   works out one listed change and shows it; changes nothing
//   run <code>                           makes exactly that change, once (hooks/guard-portal.mjs wants Josh's own words
//                                        when it must, and adds the one-time key)
//                                        `create` (a new project) may also be planned and run in the new app's own empty folder
//   last                                 how far the newest change got, step by step
//   token status                         where the token is kept on this machine, never the token
//   token store <text file> | token store --from-setting      keeps it encrypted for this Windows user
//   token tidy [--setting]               deletes the readable copies that hold the same token: the text files, and with
//                                        --setting also the Windows setting MENDIX_PAT
//
// Exit: 0 done, 1 Mendix refused or couldn't be reached, or a change wasn't confirmed, 2 refused here, before anything was sent.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { findWorkspace, readProject, parseArgs } from "../../studio-pro-authoring/scripts/lib/workspace.mjs";
import { ACTIONS } from "../../../lib/portal-actions.mjs";
import { people, peopleSay } from "../../../lib/portal-project.mjs";
import { Refused, isProduction, journal, open, planFile, portalDir } from "../../../lib/portal.mjs";
import { hide } from "../../../lib/portal-hide.mjs";
import { hideAddresses, noContent } from "../../../lib/portal-environment.mjs";
import { decryptFrom, encryptTo, tokenFile, tokenInTextFile, windowsSetting } from "../../../lib/mendix-token.mjs";

const say = (s = "") => console.log(s);

// ---- the token ----
const TEXT_FILES = () => ["deployment-pat.txt", "marketplace-pat.txt"].map((f) => path.join(os.homedir(), ".mendix", f)).filter((f) => fs.existsSync(f));
const sameAs = (t, f) => { try { return tokenInTextFile(f) === t; } catch { return false; } };
function token(what, arg, opts) {
  if (what === "store") {
    const t = opts["from-setting"] ? windowsSetting() || process.env.MENDIX_PAT?.trim() : tokenInTextFile(arg);
    if (!t) throw new Refused("there is no MENDIX_PAT setting to take it from.");
    let had = null;
    try { had = decryptFrom(tokenFile()); } catch { /* unreadable: replaced */ }
    if (opts["from-setting"] && had && had !== t) throw new Refused("a different token is already stored here, and it may be the newer one, so it was kept. To replace it, store the new one from a text file.");
    encryptTo(tokenFile(), t);
    if (had && had !== t) say("This replaces a different token that was stored here.");
    say("Stored, encrypted for this Windows user. Every project on this machine uses it from suite 3.1.0 on.");
    return 0;
  }
  let t = null, broken = false;
  try { t = decryptFrom(tokenFile()); } catch { broken = true; }
  if (what === "tidy") {
    if (!t) throw new Refused("there is no encrypted copy yet, so the readable ones stay. Store it first.");
    for (const f of TEXT_FILES()) {
      if (sameAs(t, f)) { fs.unlinkSync(f); say(`Deleted ${f}`); } else say(`Kept ${f}: it doesn't hold the same token.`);
    }
    if (opts.setting) {
      const w = windowsSetting();
      if (!w) say("There is no Windows setting MENDIX_PAT.");
      else if (w !== t) say("Kept the Windows setting MENDIX_PAT: it isn't the same token.");
      else { execFileSync("reg", ["delete", "HKCU\\Environment", "/v", "MENDIX_PAT", "/f"], { stdio: "ignore" }); say("Deleted the Windows setting MENDIX_PAT. Programs already open keep it until they are closed."); }
    }
    return 0;
  }
  if (what !== "status") throw new Refused("usage: portal.mjs token status | store <text file> | store --from-setting | tidy [--setting]");
  say(t ? "Encrypted copy: yes. This is the one used." : broken ? "Encrypted copy: there, but Windows can't decrypt it. Store the token again." : "Encrypted copy: none.");
  const w = windowsSetting();
  say(`Windows setting MENDIX_PAT (readable): ${!w ? "none" : !t ? "yes. This is the one used." : w === t ? "yes, the same token. Projects on a suite before 3.1.0 still read it." : "yes, but a DIFFERENT token. Only suites before 3.1.0 use it."}`);
  const files = TEXT_FILES();
  say(files.length ? "Readable text files:" : "Readable text files: none");
  for (const f of files) say(`  ${f}${t ? (sameAs(t, f) ? " (the same token)" : " (a different token)") : ""}`);
  return 0;
}

// ---- what can be done here ----
const RIGHTS = { canAccessAPI: "use the token here", canDeployApp: "deploy", canManageBackups: "manage backups", canViewLogs: "read logs", canManagePrivileges: "change permissions", canViewAlerts: "see alerts" };
const yes = (x) => x === true || x === "true";
// How an answer from Mendix reads: "refused" (it said no), "missing" (not there for this app) or "unknown" (couldn't tell)
export function reasonFor(e) {
  if (e instanceof Refused) return { kind: "unknown", why: e.message };
  if (/SANDBOX_NOT_ALLOWED/.test(e.body || "")) return { kind: "refused", why: "Mendix doesn't allow it for a free app" };
  if (e.odd) return { kind: "unknown", why: "Mendix answered with a page instead of data" };
  if (e.status === 401) return { kind: "refused", why: "the token wasn't accepted: wrong, deleted or expired" };
  if (e.status === 403) return { kind: "refused", why: "your account or the token isn't allowed" };
  if (e.status === 404 || e.status === 400) return { kind: "missing", why: "Mendix has nothing here for this app" };
  return { kind: "unknown", why: e.status ? `Mendix answered ${e.status}` : "no answer from Mendix" };
}
// a listed read; Mendix's "no content" for tags means there are none
const readOne = async (portal, id, given, env) => { try { return await portal.read(id, given, env); } catch (e) { if (id === "tags" && noContent(e)) return []; throw e; } };
export async function access(portal, { actions = ACTIONS, email = null } = {}) {
  const rows = [], rights = [];
  const attempt = async (id, a, env) => {
    try {
      const j = await readOne(portal, id, a.tried ?? {}, env?.name);
      rows.push({ id, title: a.title, scope: a.scope, env: env?.name ?? null, kind: "works" });
      if (id === "permissions" && env) {
        const mine = email ? (j?.permissions ?? []).find((p) => String(p.member?.userId).toLowerCase() === email.toLowerCase()) : null;
        rights.push({ env: env.name, production: isProduction(env), mine: mine ? Object.fromEntries(Object.entries(RIGHTS).map(([k, w]) => [w, mine[k] === undefined || mine[k] === null ? null : yes(mine[k])])) : null, ...(j?.more ? { more: j.more } : {}) });
      }
    } catch (e) {
      if (e.code === "NO-TOKEN") throw e;
      rows.push({ id, title: a.title, scope: a.scope, env: env?.name ?? null, ...reasonFor(e) });
    }
  };
  let envs = [];
  try { envs = await portal.environments(); } catch (e) { if (e.code === "NO-TOKEN") throw e; }
  // one that asks about a particular thing can't be tried without it
  const reads = Object.entries(actions).filter(([, a]) => a.risk === "read" && !Object.values(a.args ?? {}).some((x) => x.required));
  await Promise.all(reads.flatMap(([id, a]) => (a.scope === "env" ? envs.map((e) => attempt(id, a, e)) : [attempt(id, a)])));
  if (!envs.length) for (const [id, a] of reads.filter(([, x]) => x.scope === "env")) rows.push({ id, title: a.title, scope: a.scope, env: null, kind: "unknown", why: "the environments couldn't be listed" });
  const order = new Map(reads.map(([id], i) => [id, i]));
  rows.sort((x, y) => order.get(x.id) - order.get(y.id) || String(x.env).localeCompare(String(y.env)));
  rights.sort((x, y) => x.env.localeCompare(y.env));
  return { rows, rights, environments: envs.map((e) => ({ name: e.name, production: isProduction(e), state: e.state })), changes: Object.entries(actions).filter(([, a]) => a.risk === "change").map(([id, a]) => ({ id, title: a.title })) };
}
function printAccess(name, r) {
  say(`What your token can do in the Mendix Portal for ${name}`);
  say(`Environments: ${r.environments.map((e) => `${e.name} (${[e.state, e.production ? "Production" : ""].filter(Boolean).join(", ")})`).join(", ") || "none found"}`);
  // one line per action: its environments together when they agree
  const lines = (kind) => {
    const by = new Map();
    for (const x of r.rows.filter((x) => x.kind === kind)) { const k = `${x.title}|${x.why ?? ""}`; by.set(k, [...(by.get(k) ?? []), x]); }
    return [...by.values()].map((xs) => `  - ${xs[0].title}${xs[0].env && xs.length < r.environments.length ? ` (${xs.map((x) => x.env).join(", ")})` : ""}${xs[0].scope === "company" ? " [whole company]" : ""}${xs[0].why ? `: ${xs[0].why}` : ""}`);
  };
  const named = (o, v) => Object.entries(o).filter(([, x]) => x === v).map(([k]) => k).join(", ");
  const part = (title, ls) => { if (ls.length) { say(); say(title); ls.forEach((l) => say(l)); } };
  part("Works (tried just now):", lines("works"));
  part("Mendix refuses:", lines("refused"));
  part("Not there for this app:", lines("missing"));
  part("Your rights per environment:", r.rights.map((x) => (x.mine
    ? `  - ${x.env}: ${named(x.mine, true) || "none"}${named(x.mine, false) ? ` (not: ${named(x.mine, false)})` : ""}${named(x.mine, null) ? ` (unknown: ${named(x.mine, null)})` : ""}`
    : `  - ${x.env}: unknown; ${x.more ? `the email this checkout commits with isn't in the list, but ${x.more}` : "the list doesn't have the email this checkout commits with"}`)));
  part("Couldn't be checked by looking:", [...lines("unknown"),
    "  - Whether the token may make changes. Its own page shows that: https://user-settings.mendix.com > Developer Settings > Personal Access Tokens.",
    "  - Mendix pipelines: they can only be asked about a run that exists."]);
  say(); say(r.changes.length ? `Changes this suite can make: ${r.changes.map((c) => c.title).join("; ")}.` : "Changes this suite can make: none.");
}

export { hide };
const planOf = (dir, code) => { try { return JSON.parse(fs.readFileSync(planFile(dir, code), "utf8")); } catch { return null; } };   // only to see which kind it is; run checks it
const gitEmail = (dir) => { try { return execFileSync("git", ["-C", dir, "config", "user.email"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], windowsHide: true }).trim() || null; } catch { return null; } };

export async function main(argv, { actions = ACTIONS, ...opts2 } = {}) {
  const { opts, rest } = parseArgs(argv, ["json", ...(argv[0] === "token" ? ["from-setting", "setting"] : [])]);
  const [cmd, first] = rest;
  try {
    if (cmd === "token") return token(rest[1], rest[2], opts);
    if (cmd === "actions") {
      for (const risk of ["read", "change"]) { say(risk === "read" ? "Can be read:" : "Can be changed:"); const l = Object.entries(actions).filter(([, a]) => a.risk === risk); l.forEach(([id, a]) => say(`  ${id.padEnd(15)} ${a.title}${a.scope === "env" ? " (--env)" : a.scope === "new" ? " [a new project]" : a.scope === "company" ? " [whole company]" : ""}`)); if (!l.length) say("  nothing yet"); }
      return 0;
    }
    if (!["access", "people", "read", "plan", "run", "last"].includes(cmd)) { say("usage: portal.mjs access [--json] | people [--json] | actions | read <action> | plan <action> | run <code> | last | token status|store|tidy"); return 2; }
    let workspace = findWorkspace();
    const here = workspace ?? process.cwd();
    const creating = cmd === "plan" ? Object.hasOwn(actions, first ?? "") && actions[first].scope === "new" : cmd === "run" && planOf(here, first)?.creating === true;
    if (!workspace && (creating || (cmd === "last" && fs.existsSync(portalDir(here))))) workspace = here;
    if (!workspace) throw new Refused("this isn't a suite project: no .claude/mendix-project.json here or above.");
    const project = readProject(workspace);
    if (project.problems?.some((p) => /JSON|parse/i.test(p))) throw new Refused(project.problems[0]);
    if (cmd === "last") {
      const log = journal(workspace);
      const mine = log.filter((l) => l.code === log.at(-1)?.code);
      if (!mine.length) { say("No change has been made from this project yet."); return 0; }
      say(`${mine[0].says[0]} (${mine[0].where})`);
      for (const l of mine) say(`${l.at.slice(0, 19).replace("T", " ")} UTC  ${l.step ? `${l.step}: ` : ""}${l.result}${l.line ? `\n${l.line}` : ""}`);
      if (mine.at(-1).step || /^(started|sending)$/.test(mine.at(-1).result)) say("It didn't report an end: it is still running, or it was cut off. Look at the environment before doing anything else.");
      return 0;
    }
    const portal = open({ workspace, project, creating, actions, tell: (m) => say(`${new Date().toISOString().slice(11, 19)} ${m}`), ...(opts2.pauseMs ? { pauseMs: opts2.pauseMs } : {}) });
    const { app, env, json, ...given } = opts;
    if (creating && app !== undefined) throw new Refused("a new project has no app yet; nothing is sent about an existing one.");
    if (app !== undefined && String(app).toLowerCase() !== portal.app.id) throw new Refused(`this project's app is ${portal.app.id}; nothing is sent about another one.`);
    if (env === true) throw new Refused("--env needs an environment's name.");
    if (cmd === "access") {
      const r = await access(portal, { actions, email: gitEmail(project.checkoutDir) });
      let name = project.name || "this app";
      try { name = (await portal.cloudApp())?.name || name; } catch { /* the rows say why */ }
      if (json) say(JSON.stringify({ app: { ...portal.app, name }, ...r }, null, 2));
      else { printAccess(name, r); if (!portal.app.mayChange) say("This checkout isn't linked to the app's own repository, so the app can be looked at but not changed."); }
      return r.rows.some((x) => x.kind === "works") ? 0 : 1;
    }
    if (cmd === "people") { const r = await people(portal); if (json) say(JSON.stringify(r, null, 2)); else peopleSay(r).forEach((l) => say(l)); return 0; }
    if (cmd === "read") {
      let answer;
      try { answer = await readOne(portal, first, given, env); } catch (e) {
        if (e.refuse) throw new Refused(e.message);   // values that don't go together; nothing was sent
        if (!(e.status >= 400)) throw e;
        const a = actions[first];   // who can do it, and what was never tried (lib/portal-company.mjs)
        e.message = [e.message, e.status === 401 && `The token is probably wrong, deleted or expired${a.needs ? `; it may also have been made without ${a.needs}` : ""}`, e.status === 403 && a.refused, a.untried?.(e.status, given)].filter(Boolean).join(". ");
        throw e;
      }
      const a = actions[first];
      let shown = first === "webhooks" ? hideAddresses(answer) : answer;
      if (a.show) try { shown = a.show(answer, given); } catch (e) { e.message = `${a.title}: ${e.message}`; throw e; }
      say(JSON.stringify(hide(shown), null, 2));
      return 0;
    }
    if (cmd === "plan") {
      const { code, plan } = await portal.plan(first, given, env);
      say(`PLANNED, nothing changed yet: ${plan.title}`); say(`Where: ${plan.where}`); plan.says.forEach((s) => say(`- ${s}`));
      say(plan.why ? plan.final ? "It can't be undone, so it waits for Josh's plain yes. Run it once: it is refused and shown to him. Run it again after his yes." : `It goes only because Josh asked for it, since ${plan.why}. Add --asked "<a few of the words he asked with, exactly>" to the command.` : "It runs without a question once Josh has asked for it.");
      say(`Run it on its own: node "${path.resolve(process.argv[1])}" run ${code}`);
      return 0;
    }
    const { plan, seen } = await portal.run(first, rest[2]);
    say(`${seen.ok ? "DONE" : "NOT CONFIRMED"}: ${plan.title} (${plan.where})`); say(seen.line);
    return seen.ok ? 0 : 1;
  } catch (e) {
    const refused = e instanceof Refused;
    console.error(e.code === "NO-TOKEN" ? e.message : `${refused ? "REFUSED" : "FAILED"}: ${e.message}`);
    return refused || e.code === "NO-TOKEN" ? 2 : 1;
  }
}
if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) process.exitCode = await main(process.argv.slice(2));
