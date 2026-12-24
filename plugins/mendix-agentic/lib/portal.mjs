// The one connection every Mendix Portal skill goes through (SPB-265).
//
// What it holds to, before anything leaves the machine:
//   * Only actions on the fixed list (lib/portal-actions.mjs), with only the arguments each one takes.
//   * Only the project's own app (one read looks further: a named person's number, lib/portal-person.mjs): the one the checkout's repository address names (git.api.mendix.com/<app ID>.git).
//     A cloud.appId in the settings that says otherwise is refused. A checkout with no such address (a proof copy, whose
//     settings still name the real app) can look at the app in its settings, never change it.
//   * Creating a project is the one change without an app (SPB-269). A connection opened for it has none, so it can't reach one.
//   * A change is planned first (plan): the exact request is worked out, shown and kept under a code. run(code) works it
//     out again and refuses unless it is the same. A plan is used once and lasts two hours.
//   * run needs a one-time key that hooks/guard-portal.mjs writes into the command itself, once Josh has
//     typed his yes where one is needed (lib/portal-yes.mjs). Only a fingerprint of the key is on disk. A command that
//     never starts leaves nobody holding its key; a command the guard never saw has none.
//   * A hands-off run (MENDIX_AUTONOMOUS_RUN) only looks.
// These stop mistakes. They are not a wall: the token itself works on every app Josh can open, and a program written to get
// round them (one that makes its own key, or sends its own request) can.
//
// The token goes only to the services listed there, never along a redirect, and never into a message. Every change is
// noted in .claude/state/portal/changes.jsonl.
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { ACTIONS, SERVICES } from "./portal-actions.mjs";
import { checkoutApp, settingsAppId } from "./mendix-cloud.mjs";
import { NO_TOKEN_MESSAGE, readToken } from "./mendix-token.mjs";
import { bare } from "./portal-hide.mjs";
import { planned } from "./portal-yes.mjs";
import { findForbidden, outwardRules } from "../hooks/outward.mjs";

const MAX_FILE = 20e6;
export const MAX_ROWS = 2000, MAX_PAGES = 100;   // of one list that comes in pages
export const PLAN_TTL_MS = 2 * 60 * 60 * 1000;
export class Refused extends Error { constructor(m, code = "REFUSED") { super(m); this.code = code; } }
const refuse = (m, code) => { throw new Refused(m, code); };
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

// ---- where requests may go ----
export function services() {
  const t = process.env.MENDIX_PORTAL_TEST;
  if (!t) return SERVICES;
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(t)) refuse("MENDIX_PORTAL_TEST may only name this machine (tests).");
  return Object.fromEntries(Object.keys(SERVICES).map((k) => [k, `${t}/${k}`]));
}

// ---- which app ----
/** The one app this workspace may touch: { id, mayChange, from }. Throws Refused when there is none or two disagree. */
export function lockedApp(workspace, project) {
  const remote = checkoutApp(project);
  const set = settingsAppId(workspace, project)?.toLowerCase() ?? null;
  if (remote && set && remote !== set) refuse(`this project's settings name the Mendix app ${set}, but its checkout belongs to ${remote}. Nothing is sent until cloud.appId in .claude/mendix-project.json (or docs/environments.md) is right.`, "APP-MISMATCH");
  if (remote) return { id: remote, mayChange: true, from: "the checkout's repository address" };
  if (set && UUID.test(set)) return { id: set, mayChange: false, from: "the project's settings" };
  return refuse("this project doesn't say which Mendix app it is: its checkout has no Mendix repository address and its settings have no cloud.appId.", "NO-APP");
}

// A repository nothing was ever put in: no branch, tag or object, and not one of Mendix's.
// In the newer reftable form refs/heads is a file that only says so. A branch points at an object, so with no object there is none.
function emptyRepository(git) {
  const files = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(path.join(d, f.name)) : [f.name]));
  try { return !fs.existsSync(path.join(git, "packed-refs")) && files(path.join(git, "refs")).every((f) => f === "heads" && fs.existsSync(path.join(git, "reftable", "tables.list"))) && !files(path.join(git, "objects")).length && !/mendix\.com/i.test(fs.readFileSync(path.join(git, "config"), "utf8")); } catch { return false; }
}
/** Where a new project may be made from: a suite workspace, or the new app's own empty folder. Claude Code's settings, what is kept in
 *  .claude/state and an empty repository may be in it: those appear by themselves, also between a plan and its run. */
export function newPlace(folder) {
  if (fs.existsSync(path.join(folder, ".claude", "mendix-project.json"))) return folder;
  const only = (d, ok) => { try { return fs.readdirSync(d).every(ok); } catch { return false; } };
  const empty = only(folder, (f) => (f === ".claude" ? only(path.join(folder, f), (x) => x === "state" || /^settings(\.local)?\.json$/.test(x)) : f === ".git" && emptyRepository(path.join(folder, f))));
  if (!empty) refuse("a new project is made from a suite workspace, or from the new app's own empty folder. This folder has other things in it.", "NO-PLACE");
  return folder;
}

// ---- one request, worked out from the list ----
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
export function action(actions, id) {
  if (!own(actions, id)) refuse(`"${id}" is not on the list of Portal actions.`, "NOT-LISTED");
  return actions[id];
}
/** Checks what the caller gave against the action, and fills the defaults. `env` is for scope "env". */
export function values(a, given = {}) {
  const allowed = a.args ?? {};
  for (const k of Object.keys(given)) if (!own(allowed, k)) refuse(`"${k}" is not something this action takes.`);
  const out = {};
  for (const [k, spec] of Object.entries(allowed)) {
    const v = given[k] ?? (typeof spec.default === "function" ? spec.default() : spec.default);
    if (v === undefined) { if (spec.required) refuse(`this action needs ${k}.`); continue; }
    if (typeof v !== "string" || (spec.pattern && !spec.pattern.test(v))) refuse(`${k} is not a value this action takes.`);
    out[k] = v;
  }
  return out;
}
/** { method, url, body } for an action and its checked values. */
export function request(a, v) {
  const [, service, rest] = a.url.match(/^(\w+):(\/.*)$/) ?? refuse("a listed action has no usable address.");
  const base = services()[service] ?? refuse(`a listed action names an unknown service, ${service}.`);
  const filled = rest.replace(/\{(\w+)\}/g, (_, k) => {
    const x = v[k];
    if (typeof x !== "string" || !x || x === "." || x === "..") refuse(`this action needs ${k}.`);
    return encodeURIComponent(x);
  });
  const u = new URL(base + filled);
  for (const [k, x] of Object.entries(a.query?.(v) ?? {})) if (x !== undefined) u.searchParams.set(k, String(x));
  return { method: a.method, url: u.href, body: a.body ? a.body(v) : undefined };
}

export const isProduction = (env) => env.isProduction !== false || /prod/i.test(env.name);
/** Whether Josh must say yes, and why, in his words (decided 2026-12-22, SPB-263). */
export function needsYes(a, env) {
  if (a.risk === "read") return null;
  const why = [];
  if (env && isProduction(env)) why.push(a.onProduction ?? "it changes Production");
  if (a.scope === "company") why.push("it changes something for the whole company");
  if (a.destroys) why.push("it destroys data");
  if (a.access) why.push("it changes what people may do");
  return why.length ? why.join(", and ") : null;
}

// fetch gives up after five minutes without an answer, whatever limit it is given; this doesn't. It follows no redirect either.
const patient = (url, { method, headers, body, signal }) => new Promise((ok, bad) => {
  const q = (url.startsWith("https:") ? https : http).request(url, { method, signal, headers: { ...headers, ...(body === undefined ? {} : { "Content-Length": Buffer.byteLength(body) }) } }, (r) => {
    const parts = []; r.on("data", (c) => parts.push(c)); r.on("error", bad);
    r.on("end", () => ok({ status: r.statusCode, ok: r.statusCode >= 200 && r.statusCode < 300, text: async () => Buffer.concat(parts).toString("utf8") }));
  });
  q.on("error", bad); q.end(body);
});

// ---- the connection ----
/**
 * open({ workspace, project }) -> { app, read, plan, run, probe, context }.
 * `actions` is for tests; the skills use the list. `creating`: for a new project only, so there is no app.
 */
export function open({ workspace, project, creating = false, actions = ACTIONS, token = null, env: vars = process.env, now = Date.now, pauseMs = 10000, minuteMs = 60000, downloads = path.join(os.homedir(), "Mendix backups"), tell = () => {} }) {
  const app = creating ? { id: null, mayChange: !!newPlace(workspace), from: "nothing: this is for a new project" } : lockedApp(workspace, project);
  let tok = token;
  const redact = (s) => (tok ? String(s).split(tok).join("<token>") : String(s));
  const cache = new Map();

  // A `name` for messages: never the address with its values. Not `redirect: "follow"`: the token stays with the service it is for.
  async function send({ method, url, body }, name, minutes = 1, whole = false, file = false) {
    tok ??= readToken();
    if (!tok) refuse(NO_TOKEN_MESSAGE, "NO-TOKEN");
    let r, text, tooBig = false;
    try {
      r = await (minutes > 4 ? patient : fetch)(url, { method, redirect: "manual", signal: AbortSignal.timeout(minutes * 60000), body: body === undefined ? undefined : JSON.stringify(body),
        headers: { Authorization: `MxToken ${tok}`, Accept: file ? "*/*" : "application/json", ...(body === undefined ? {} : { "Content-Type": "application/json" }) } });
      if (file && r.ok) {   // as bytes: text would spoil it
        const parts = []; let size = 0;
        for await (const c of r.body ?? []) { size += c.length; if (size > MAX_FILE) break; parts.push(c); }   // leaving the loop ends the download
        if (size <= MAX_FILE) return Buffer.concat(parts);
        tooBig = true;
      } else text = await r.text();
    } catch (e) {
      const x = new Error(redact(`${name}: no answer from Mendix (${e.cause?.code || (typeof e.code === "string" ? e.code : e.name)})`)); x.status = 0; throw x;
    }
    if (tooBig) { const x = new Error(`${name}: it is bigger than ${MAX_FILE / 1e6} MB, so it wasn't taken`); x.status = r.status; throw x; }
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
    if (!r.ok) { const x = new Error(redact(`${name}: Mendix answered ${r.status}: ${bare(text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()).slice(0, 300)}`)); x.status = r.status; x.body = text; x.location = r.headers?.get?.("location") ?? null; throw x; }
    // a sign-in or error page answered as a success isn't an answer (a change's may be empty or plain text)
    if (method === "GET" && json === null) { const x = new Error(`${name}: Mendix answered ${r.status}, but not with data`); x.status = r.status; x.odd = true; throw x; }
    return whole ? { status: r.status, json } : json;
  }
  const once = (k, f) => { if (!cache.has(k)) { const x = f(); cache.set(k, x); x.catch(() => cache.get(k) === x && cache.delete(k)); } return cache.get(k); };   // a failed look isn't kept
  // what the connection itself needs to know: the app's subdomain and its environments
  const cloudApp = () => once("app", () => send(request(ACTIONS["cloud-app"], { app: app.id }), "The app's hosting"));
  /** The app's name in Mendix's cloud; null for a project without an app there, or when Josh may not see it. */
  const appName = async () => { try { return (await cloudApp())?.name || null; } catch (e) { if ([400, 403, 404].includes(e.status)) return null; throw e; } };
  const environments = () => once("envs", async () => {
    const j = await send(request(ACTIONS.environments, { app: app.id }), "Environments");
    return (j?.Environments ?? j?.environments ?? []).map((e) => ({ id: e.id, name: e.name, isProduction: e.isProduction, production: isProduction(e), state: e.state, url: e.url, package: e.package }));
  });

  // everything an action's address can be filled with
  async function context(a, given = {}, envName) {
    const v = values(a, given);
    if (a.scope === "env" && !envName) refuse("this action needs --env <Environment>.");
    if (a.scope !== "env" && envName) refuse("this action isn't about one environment.");
    if (app.id) v.app = app.id;
    let env = null;
    if (a.scope === "env") {
      const found = (await environments()).filter((e) => String(e.name).toLowerCase() === String(envName).toLowerCase());
      if (found.length !== 1) refuse(`this app has no environment called "${envName}". It has: ${(await environments()).map((e) => e.name).join(", ") || "none"}.`);
      env = found[0];
      v.env = env.name; v.envId = env.id;
    }
    if (a.url?.includes("{sub}")) {
      v.sub = (await cloudApp())?.subdomain;
      if (!v.sub) refuse("Mendix gave no address for this app, so it isn't hosted yet.");
    }
    return { v, env };
  }

  /** Reads one listed action and returns Mendix's answer. */
  async function read(id, given, envName) {
    const a = action(actions, id);
    if (a.risk === "part") refuse(`"${id}" is a part of a change, not something to read by itself.`);
    if (a.risk !== "read" || (a.method !== "GET" && !a.look)) refuse(`"${id}" changes something; it has to be planned and shown first.`);
    if (creating) refuse("this connection is for a new project only.");
    if (a.look && vars.MENDIX_AUTONOMOUS_RUN) refuse("this looks at Josh's other projects, so it is only for a session he is in, about a person he named.", "HANDS-OFF");
    const { v } = await context(a, given, envName);
    if (a.look) return a.look(tools(a, null, { looking: true }), v);
    return a.pages && v.offset === undefined ? everyPage(a, v) : send(request(a, v), a.title);
  }
  // One answer with the rows of every page. When it isn't sure that these are all, `more` says so; a page that fails fails the whole read.
  async function everyPage(a, v) {
    const { rows, key } = a.pages, all = new Map(), pages = new Set(), more = [];
    let whole = null, told = null, odd = 0, changed = false, twice = false;
    for (let i = 0, offset = 0; ; i++) {
      if (i === MAX_PAGES || all.size >= MAX_ROWS) { more.push(`only the first ${all.size} were read, and there may be more`); break; }
      const j = await send(request(a, { ...v, offset: String(offset) }), a.title), page = j?.[rows], had = all.size, earlier = new Set(all.keys()), names = [];
      if (!Array.isArray(page)) { if (!whole) return j; more.push(`only the first ${all.size} were given, because a later page wasn't a list`); break; }
      whole = whole ? { ...j, ...Object.fromEntries(Object.entries(whole).filter(([, x]) => x !== null)) } : j;
      for (const x of page) {
        if (x === null || typeof x !== "object" || Array.isArray(x)) { odd++; names.push("?"); continue; }
        let k = key(x);
        if (k === undefined) { const s = JSON.stringify(x); k = s; for (let c = 2; names.includes(k); c++) k = `${s} ${c}`; }   // without a number: two of them stay two
        all.set(k, x); names.push(k);
      }
      offset += page.length;
      const n = j.page?.totalElements, total = n === undefined || n === null || !(Number(n) >= 0) ? null : Number(n);
      // rows that move to another page while it is read are missed
      if (total !== null) { changed ||= told !== null && told !== total; told = total; }
      // The same page again: the offset is ignored, so the next pages can't be reached, whatever the count says. Without a total it is a whole
      // list when it is one row, or shorter than the page Mendix says it gives. The same person twice in one list isn't this: only a page's rows are compared, never the count of people.
      const same = JSON.stringify(names.sort()), again = page.length > 0 && pages.has(same); pages.add(same);
      if (again || (total === null && page.length && all.size === had && i)) { const short = again && page.length < Number(j.pagination?.limit); if (total !== null || (all.size > 1 && !short)) more.push(`only the first ${all.size} were given, and there may be more`); break; }
      twice ||= names.some((k) => earlier.has(k));   // pages that overlap: as many rows as people are missing, perhaps
      if (total && offset >= total) break;
      if (!page.length) { if (told > offset) more.push(`only ${offset} of the ${told} were given`); break; }
    }
    if (changed) more.push("the list changed while it was read, so some may be missing");
    if (twice) more.push("some rows came twice, so others may be missing");
    if (odd) more.push(`${odd} of its rows had a form this suite doesn't know and ${odd === 1 ? "was" : "were"} left out`);
    const { page: _, pagination: __, ...rest } = whole;   // each about one page
    return { ...rest, [rows]: [...all.values()], ...(more.length ? { more: more.join("; ") } : {}) };
  }

  /** A listed file (`file: true`), as bytes. The caller has taken its ID from this app's own list (lib/portal-feedback.mjs). */
  async function file(id, given) {
    const a = action(actions, id);
    if (!a.file || a.method !== "GET") refuse(`"${id}" isn't a file.`);
    return send(request(a, (await context(a, given)).v), a.title, 1, false, true);
  }

  // ---- a change: planned and shown, then exactly that ----
  const mayChange = () => {
    if (vars.MENDIX_AUTONOMOUS_RUN) refuse("a hands-off run only looks at the Portal; it never changes it.", "HANDS-OFF");
    if (!app.mayChange) refuse("this checkout isn't linked to the app's own repository (a proof copy?), so the app can be looked at but not changed.", "NOT-LINKED");
  };
  /** The e-mail address this checkout commits with, normally Josh's Mendix account; null when there is none. */
  const email = () => { try { return execFileSync("git", ["-C", project.checkoutDir, "config", "user.email"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], windowsHide: true }).trim() || null; } catch { return null; } };
  // what a change of several requests works with; it may send its own parts only, and while it is planned only look
  function tools(a, env, { looking, note = () => {}, sending = () => {} }) {
    return {
      read, app: cloudApp, environments, email,
      look: async () => { cache.delete("envs"); return environments(); },
      journal: () => journal(workspace), alone: (f) => alone(workspace, f),
      env: async () => { cache.delete("envs"); return (await environments()).find((e) => e.id === env.id) ?? refuse(`${env.name} is gone.`); },
      part: async (id, given = {}) => {
        const p = action(actions, id);
        if (p.risk !== "part" || !a.parts?.includes(id)) refuse(`"${id}" isn't a part of this change.`);
        if (looking && p.method !== "GET") refuse(`"${id}" changes something, and this is only being planned.`);
        const only = Object.fromEntries(Object.keys(p.args ?? {}).filter((k) => given[k] !== undefined).map((k) => [k, given[k]]));
        const { v } = await context(p, only, p.scope === "env" ? env.name : undefined);
        if (p.pages && v.offset === undefined) return everyPage(p, v);
        const q = request(p, v);
        if (p.method !== "GET") sending();
        return send(q, p.title, p.minutes, p.whole);
      },
      step: async (label, f, more = {}) => {
        note({ step: label, result: "started", ...more }); tell(`${label} ...`);
        try { const r = await f(); const line = r?.snapshot_id ? `Backup ${r.snapshot_id}` : null; note({ step: label, result: "done", ...(line ? { line } : {}) }); tell(`${label}: done`); return r; } catch (e) { note({ step: label, result: "failed", status: e.status ?? null }); tell(`${label}: FAILED`); throw e; }
      },
      note, minuteMs, downloads, workspace, forbidden: (s) => findForbidden(s, outwardRules(project)),
      pause: () => new Promise((r) => setTimeout(r, pauseMs)),
      log: (since) => logSince(env, since),
    };
  }
  /** The error lines an environment's log has since then, newest last, without what may be secret. */
  async function logSince(env, since, tries = 4) {
    // lines arrive late, so after the first ones it looks once more; a start may run past midnight UTC, into the next day's file
    // A look that fails is tried again, and takes nothing away from what another look or the other day's file gave.
    const byDay = new Map();
    let found = false, failed = null;
    const end = performance.now() + 180000;   // a log service that hangs doesn't hold up the news for long
    for (let i = 0; i < tries; i++) {
      if (i) await new Promise((r) => setTimeout(r, pauseMs));
      const days = [...new Set([since, Date.now()].map((d) => new Date(d).toISOString().slice(0, 10)))];
      failed = null;
      for (const day of days) try { byDay.set(day, [...new Set([...(byDay.get(day) ?? []), ...await logOf(env, day, since)])]); } catch (e) { failed = e; }
      if (found || failed instanceof Refused || [401, 403].includes(failed?.status) || performance.now() > end) break;   // no use asking again
      found = [...byDay.values()].some((x) => x.length);
    }
    if (failed && ![...byDay.values()].some((x) => x.length)) throw failed;   // not the same as a log without errors
    return [...byDay.keys()].sort().flatMap((d) => byDay.get(d)).slice(-15);
  }
  async function logOf(env, day, since) {
    const { DownloadUrl } = await read("logs", { day }, env.name);
    const u = new URL(DownloadUrl);
    if (u.protocol !== "https:" && !process.env.MENDIX_PORTAL_TEST) refuse("the log's address isn't https.");
    // a signed address on another host: it gets no token. The end of the file is enough.
    const r = await fetch(u, { headers: { Range: "bytes=-500000" }, signal: AbortSignal.timeout(60000) });
    if (!r.ok) throw new Error(`its download answered ${r.status}`);
    return errorLines(await r.text(), since - 5000);   // a little slack between the two clocks
  }

  async function work(id, given, envName, at) {
    const a = action(actions, id);
    if (a.risk !== "change") refuse(`"${id}" ${a.risk === "part" ? "is a part of a change, not a change by itself" : "only looks; read it instead"}.`);
    if ((a.scope === "new") !== creating) refuse(creating ? "this connection is for a new project only." : `"${id}" makes a new project, so it doesn't go through this project's app.`);
    const { v, env } = await context(a, given, envName);
    if (a.prepare) {
      let facts;
      try { facts = await a.prepare(tools(a, env, { looking: true }), v, env, env ? isProduction(env) : false); } catch (e) { if (e.refuse) refuse(e.message); throw e; }
      const args = facts.args ?? {}, about = env ?? facts.env ?? null;
      Object.assign(v, args);
      const p = { v: 1, at, workspace: samePlace(workspace), action: id, args: Object.fromEntries(Object.keys(a.args ?? {}).filter((k) => v[k] !== undefined).map((k) => [k, v[k]])), env: envName ?? null, title: facts.title ?? a.title,
        ...(creating ? { creating } : {}), ...(a.typed ? { typed: facts.name } : {}),
        where: `${(a.named ? facts.name : null) ?? (await appName()) ?? app.id}${about ? `, ${about.name}` : ""}`, says: a.says(v, facts), why: needsYes(a, about) ?? facts.yes ?? null, facts };
      return { a, v, env, p, facts };
    }
    const name = (await appName()) ?? app.id;
    const p = { v: 1, at, workspace: samePlace(workspace), action: id, args: given ?? {}, env: envName ?? null, title: a.title,
      where: `${name}${env ? `, ${env.name}` : ""}`, says: a.says(v), why: needsYes(a, env), request: request(a, v) };
    return { a, v, env, p };
  }
  async function plan(id, given = {}, envName) {
    mayChange();
    const { p } = await work(id, given, envName, now());
    // the words he types end in the code's first six: with a letter and a digit in them, no ordinary word or number is one
    if (p.typed) while (!/^(?=[a-f]*\d)(?=\d*[a-f])/.test(codeOf(p).slice(0, 6))) p.at--;
    const code = codeOf(p);
    fs.mkdirSync(portalDir(workspace), { recursive: true });
    for (const f of fs.readdirSync(portalDir(workspace))) {   // plans nobody ran, and their keys
      const full = path.join(portalDir(workspace), f);
      try { if (/^(plan|key)-/.test(f) && now() - fs.statSync(full).mtimeMs > PLAN_TTL_MS) fs.unlinkSync(full); } catch { /* another session's */ }
    }
    if (p.why) planned(code, p.typed);   // before anyone can know the words
    fs.writeFileSync(planFile(workspace, code), JSON.stringify(p));
    return { code, plan: p };
  }
  async function run(code, key) {
    mayChange();
    const p = takePlan(workspace, code, key, now());
    let again;
    try { again = await work(p.action, p.args, p.env ?? undefined, p.at); } catch (e) { e.message += ". Nothing was sent, so nothing was changed; this go-ahead is used up, so plan it again."; throw e; }
    if (codeOf(again.p) !== code) refuse("the change is no longer the one that was shown, so it wasn't made. Plan it again and show the new one.", "CHANGED");
    const { a, v, env, facts } = again;
    const note = (o) => fs.appendFileSync(path.join(portalDir(workspace), "changes.jsonl"), `${JSON.stringify({ at: new Date(now()).toISOString(), code, action: p.action, where: p.where, says: p.says, needsYes: p.why ?? false, ...o })}\n`);
    if (a.steps) {
      note({ result: "started" });
      cache.clear();
      let seen, sent = false;
      try { seen = await a.steps(tools(a, env, { note, sending: () => { sent = true; } }), v, env, facts); } catch (e) {
        note({ result: sent ? "stopped" : "stopped, nothing was sent" });
        e.message = redact(`${e.message}. ${sent ? "It may have been partly done: look before trying again." : "Nothing was sent, so nothing was changed; this go-ahead is used up, so plan it again."}`); throw e;
      }
      seen.line = redact(seen.line);
      // the log lines are shown, not kept
      note({ result: seen.ok ? "done" : "not done, or not confirmed", line: redact(seen.record ?? seen.line).slice(0, 2000), ...(seen.tried ? { tried: seen.tried } : {}) });
      return { plan: p, answer: null, seen };
    }
    note({ result: "sending" });
    let answer;
    try { answer = await send(p.request, a.title); } catch (e) {
      // only a plain refusal proves nothing happened: not a redirect, a time-out or a fault on Mendix's side
      const unknown = !(e.status >= 400 && e.status < 500 && e.status !== 408);
      note({ result: unknown ? "unknown" : "refused by Mendix", status: e.status ?? null });
      e.message += unknown ? ". It may or may not have happened: look before trying again." : ". Nothing was changed.";
      throw e;
    }
    let seen;
    cache.clear();
    try { seen = await a.check((rid, g, e) => read(rid, g, e), v, answer); } catch (e) { seen = { ok: false, line: `it was sent and accepted, but reading it back failed: ${e.message}` }; }
    note({ result: seen.ok ? "done" : "accepted, not confirmed" });
    return { plan: p, answer, seen };
  }
  return { app, read, file, plan, run, context, environments, cloudApp, appName, email, redact, request: (id, v) => request(action(actions, id), v) };
}

/** Every line of changes.jsonl that can be read. */
export function journal(workspace) {
  let text = "";
  try { text = fs.readFileSync(path.join(portalDir(workspace), "changes.jsonl"), "utf8"); } catch { /* none yet */ }
  return text.split("\n").flatMap((l) => { try { return l ? [JSON.parse(l)] : []; } catch { return []; } });
}
const LOCK_MS = 60000;
/** Runs `f` while no other run in this folder is in its own `f`, and gives what it gives. Nothing in `f` may wait, so it takes no time: a
 *  lock whose program is gone, or over a minute old, was left by a run that died. undefined: another run kept it, and `f` didn't run.
 *  A lock that can't be made at all (no rights, a full disk) is an error that says so. */
export async function alone(workspace, f, waitMs = 5000) {
  const lock = path.join(portalDir(workspace), "create.lock"), mine = `${process.pid} ${crypto.randomUUID()}`, end = Date.now() + waitMs;
  const held = (x = lock) => { try { return fs.readFileSync(x, "utf8"); } catch { return null; } };
  const dead = (who) => { try { if (Math.abs(Date.now() - fs.statSync(lock).mtimeMs) > LOCK_MS) return true; const pid = Number(who.split(" ")[0]); process.kill(pid, 0); return false; } catch (e) { return e.code === "ESRCH"; } };
  const cant = (e) => { throw new Error(`the file that keeps two runs apart couldn't be made in ${portalDir(workspace)} (${e.code ?? e.message}), and no other run is in the way`); };
  for (;;) {
    let failed;
    try { fs.writeFileSync(lock, mine, { flag: "wx" }); break; } catch (e) { failed = e; if (!["EEXIST", "EPERM", "EACCES", "EBUSY"].includes(e.code)) cant(e); }   // Windows says EPERM too while one is being deleted
    const who = held();
    if (who !== null && dead(who)) {
      // moved aside, then looked at: another run may have cleared it first, and this would be that one's
      const aside = `${lock}.${crypto.randomUUID()}`;
      try { fs.renameSync(lock, aside); } catch { /* cleared by another run */ }
      const took = held(aside);
      if (took !== null) { fs.rmSync(aside, { force: true }); if (took !== who) return undefined; continue; }
    }
    if (Date.now() >= end) { if (who === null && failed.code !== "EEXIST") cant(failed); return undefined; }
    await new Promise((r) => setTimeout(r, 50));
  }
  try { return held() === mine ? f() : undefined; } finally { if (held() === mine) try { fs.unlinkSync(lock); } catch { /* it ages out */ } }
}
/** The errors in a Mendix log from a moment on, each with the message under it; at most the last 15. */
export function errorLines(text, since = 0) {
  const out = [], lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^(\d{4}-\d\d-\d\dT[\d:.]+)Z? \[[^\]]+\]\s+(?:ERROR|CRITICAL) - /);
    if (!m || /RuntimeWatchdog: terminating container, goodbye/.test(lines[i]) || Date.parse(`${m[1].slice(0, 23)}Z`) < since) continue;
    out.push(bare(lines[i]).slice(0, 400));
    const next = lines[i + 1];
    if (next && !/^\d{4}-\d\d-\d\dT/.test(next) && !/^\s+at /.test(next)) out.push(`  ${bare(next.trim()).slice(0, 400)}`);
  }
  return out.slice(-15);
}

// ---- plans and keys: .claude/state/portal/ in the workspace ----
export const samePlace = (p) => (p ? path.resolve(p).replace(/[\\/]+$/, "").toLowerCase() : null);
export const portalDir = (workspace) => path.join(workspace, ".claude", "state", "portal");
export const planFile = (workspace, code) => path.join(portalDir(workspace), `plan-${code}.json`);
const keyFile = (workspace, code) => path.join(portalDir(workspace), `key-${code}.json`);
const print = (key) => crypto.createHash("sha256").update(String(key)).digest("hex");
const sorted = (x) => (Array.isArray(x) ? x.map(sorted) : x && typeof x === "object" ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sorted(x[k])])) : x);
/** The code of a plan: a fingerprint of everything in it, so a plan file that was edited no longer matches its name. */
export const codeOf = (p) => crypto.createHash("sha256").update(JSON.stringify(sorted(JSON.parse(JSON.stringify(p))))).digest("hex").slice(0, 12);

/** A plan as it was shown, or Refused: unknown, used, edited, too old, or another project's. */
export function readPlan(workspace, code, now = Date.now()) {
  if (!/^[0-9a-f]{12}$/.test(code ?? "")) refuse("that isn't the code of a planned change.");
  let p;
  try { p = JSON.parse(fs.readFileSync(planFile(workspace, code), "utf8")); } catch { refuse("there is no planned change with that code: it was used, it is too old, or it was never planned. Plan it again.", "NO-PLAN"); }
  if (codeOf(p) !== code || p.workspace !== samePlace(workspace)) refuse("the planned change isn't the one that was shown. Plan it again.", "CHANGED");
  if (!(now - p.at >= 0 && now - p.at <= PLAN_TTL_MS)) refuse("that change was planned more than two hours ago. Plan it again, so it shows how things are now.", "TOO-OLD");
  return p;
}
const keysOf = (workspace, code) => { try { const k = JSON.parse(fs.readFileSync(keyFile(workspace, code), "utf8")); return Array.isArray(k) ? k : []; } catch { return []; } };
/** A new one-time key for a planned change, for the guard to write into the command. Disk keeps its fingerprint only. */
export function giveKey(workspace, code) {
  const key = crypto.randomBytes(16).toString("hex");
  // more than one: the same command may have gone through the guard twice, and either may run
  fs.writeFileSync(keyFile(workspace, code), JSON.stringify([...keysOf(workspace, code), print(key)].slice(-10)));
  return key;
}
// The plan, used up once its key fits, whatever happens next; a wrong or missing key uses up nothing, so it can't spoil a
// change that is still waiting. The rename lets only one of two runs have it.
function takePlan(workspace, code, key, now) {
  const p = readPlan(workspace, code, now);
  if (!key || !keysOf(workspace, code).includes(print(key))) refuse("this change has no go-ahead from the suite's guard. Run it as its own command, with the path written out and nothing else in it: node \"<portal.mjs>\" run <code>.", "NO-KEY");
  const used = `${planFile(workspace, code)}.used`;
  try { fs.renameSync(planFile(workspace, code), used); fs.unlinkSync(used); fs.unlinkSync(keyFile(workspace, code)); } catch { refuse("that change has already been run.", "NO-PLAN"); }
  return p;
}
