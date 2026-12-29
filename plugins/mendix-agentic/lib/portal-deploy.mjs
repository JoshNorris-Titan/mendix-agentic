// Building and deploying (SPB-266): the two changes with more than one request in them. lib/portal.mjs plans, shows and runs
// them like any other change; the requests they may make are the "part" entries in lib/portal-actions.mjs.
//
//   build    a package from one commit that is on Mendix's server. On a free app Mendix also deploys it at once.
//   deploy   one finished package to one environment: a finished backup first on Production, then copy, stop, start, and a
//            look at whether the environment runs that build. Going back is the same change with the previous package.
//
// The words sent to the Portal (a build's description, a backup's comment) are neutral and shown in the plan: a project may forbid
// naming the tooling outward (outward.forbid).
//
// `t` is what lib/portal.mjs hands them: read(id, args, env), part(id, args), env() (the environment as it is now), app(),
// step(label, f) (noted in changes.jsonl and printed), pause() between looks, log(since) (the environment's error lines; throws when the log
// can't be read) and journal() (what changes.jsonl holds).
import fs from "node:fs";
import path from "node:path";
import { bare } from "./portal-hide.mjs";
export const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const PACKAGE = /^(?:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|\d+(?:\.\w+){2,5})$/i;
export const COMMIT = /^(?:latest|[0-9a-f]{7,40})$/i;
export const BRANCH = /^\w[\w./-]{0,120}$/;
export const VERSION = /^\d{1,9}\.\d{1,9}\.\d{1,9}$/;
export const BACKUP_NOTE = "Before a deploy";
export const describeBuild = (v) => `Built from commit ${v.commit.slice(0, 8)}`;
export const no = (m) => { const e = new Error(m); e.refuse = true; throw e; };
const firstLine = (s) => String(s ?? "").split(/\r?\n/)[0].trim().slice(0, 100);
export const day = (d) => { const x = new Date(d ?? NaN); return Number.isNaN(+x) ? "unknown date" : x.toISOString().slice(0, 16).replace("T", " ") + " UTC"; };
const nums = (v) => String(v ?? "").split(".").slice(0, 3).map((x) => Number.parseInt(x, 10) || 0);
export const older = (a, b) => { const [x, y] = [nums(a), nums(b)]; for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i]; return false; };
export const errorCode = (e) => { try { return JSON.parse(e.body).errorCode ?? null; } catch { return null; } };
export const is = (a, b) => String(a ?? "").toLowerCase() === String(b ?? "").toLowerCase();

// Looks until `look` gives something. A look that fails is tried again, except when Mendix says no.
export async function until(t, minutes, what, look) {
  const end = Date.now() + minutes * t.minuteMs;
  let last = null;
  for (;;) {
    try { const r = await look(); if (r !== undefined) return r; last = null; } catch (e) { if (e.final || e.status === 401 || e.status === 403) throw e; last = e; }
    if (Date.now() >= end) throw new Error(`${what} wasn't finished after ${minutes} minutes${last ? ` (the last look failed: ${last.message})` : ""}`);
    await t.pause();
  }
}
export const final = (m) => Object.assign(new Error(m), { final: true });

// ---- build ----
async function findCommit(t, branch, commit) {
  if (is(commit, "latest")) {
    let b;
    try { b = await t.part("branch", { branch }); } catch (e) { if (e.status === 400 || e.status === 404) no(`there is no branch "${branch}" on Mendix's server.`); throw e; }
    return b?.latestCommit ?? no(`Mendix gave no commit for branch "${branch}".`);
  }
  let cursor, looked = 0;
  for (let i = 0; i < 10; i++) {
    let j;
    try { j = await t.part("commits", { branch, ...(cursor ? { cursor } : {}) }); } catch (e) { if (e.status === 400 || e.status === 404) no(`there is no branch "${branch}" on Mendix's server.`); throw e; }
    const items = j?.items ?? [], hits = items.filter((c) => String(c.id).toLowerCase().startsWith(commit.toLowerCase()));
    if (hits.length === 1) return hits[0];
    if (hits.length > 1) no(`${commit} fits more than one commit; give more of it.`);
    looked += items.length; cursor = j?.cursors?.next;
    if (!cursor || !items.length) break;
  }
  return no(`commit ${commit} isn't on branch "${branch}" on Mendix's server (looked at its newest ${looked}). Commit and push it first, or name its branch.`);
}
export async function prepareBuild(t, v) {
  const free = is((await t.app())?.licenseType, "free");
  const c = await findCommit(t, v.branch, v.commit);
  const env = free ? (await t.environments())[0] ?? null : null;
  let version = v.version;
  if (!version) {
    let top = free ? env?.package?.modelVersion ?? null : null;   // a free app has no list, only the build it runs
    if (!free) for (const p of await t.read("packages")) if (/^\d+\.\d+\.\d+/.test(p.Version ?? "") && (!top || older(top, p.Version))) top = p.Version;
    const [a, b, n] = nums(top);
    version = top ? `${a}.${b}.${n + 1}` : "1.0.0";
  }
  // which environment, not how it is just now: a free app goes to sleep by itself
  return { env: env && { id: env.id, name: env.name, isProduction: env.isProduction }, args: { ...v, commit: c.id, version }, free, commit: { id: c.id, message: firstLine(c.message), by: c.author?.name ?? "unknown", date: c.date }, url: env?.url ?? null };
}
export const buildSays = (v, f) => [
  `Build version ${v.version} from commit ${f.commit.id.slice(0, 8)} on ${v.branch}: "${f.commit.message}" (${f.commit.by}, ${day(f.commit.date)})`,
  `Mendix labels that commit with the version. The build's description in the Portal: "${describeBuild(v)}"`,
  f.free ? "This is a free app, so Mendix also deploys it at once: it replaces what is running, and the app is offline for a moment. Going back means building an older commit, and that doesn't undo changes to the data"
    : "Nothing is deployed by this",
];
const how = async (t) => { try { const x = (await t.look())[0]; return `${x.name} is ${x.state} on ${x.package?.modelVersion ?? "no build"} now.`; } catch { return "The environment couldn't be looked at: look before doing anything else."; } };
export async function runBuild(t, v, env, f) {
  let id;
  try {
    id = (await t.step("Start the build", () => t.part("build-start", v)))?.PackageId;
    if (!id) return { ok: false, line: "Mendix took the build but gave no number for it. Look at the packages before building again." };
    const p = await t.step("Build", () => until(t, 45, "The build", async () => {
      const x = await t.part("package", { package: id });
      if (is(x.Status, "Failed")) throw final("Mendix couldn't build it. Its build log is in the Portal, under Environments");
      return is(x.Status, "Succeeded") ? x : undefined;
    }));
    // the finished package has a number of its own, not the one the build was started under (seen 2026-12-22)
    const done = p.PackageId || id, built = `Built ${p.Version} (package ${done}).`;
    if (!f.free) return { ok: true, line: `${built} It isn't on any environment yet.` };
    // Mendix deploys it a few minutes after it calls the build finished
    try { await t.step("Check", () => until(t, 10, "Mendix's deploy of it", async () => { const x = (await t.look())[0]; return is(x?.package?.id, done) && is(x.state, "running") ? x : undefined; })); }
    catch (e) { return { ok: false, line: `${built} ${e.message}. ${await how(t)}` }; }
    return { ok: true, line: `${built} ${f.env?.name ?? "The app"} runs it now${f.url ? `: ${f.url} (a free app takes a moment to wake up)` : ""}.` };
  } catch (e) {
    if (!id) return { ok: false, line: `${e.message}. ${unsure(e) ? "The build may or may not have started: look at the packages before trying again." : "Nothing was built."}` };
    return { ok: false, line: `${e.message}. (Package ${id}.)${f.free ? ` ${await how(t)}` : ""}` };
  }
}

// ---- real people's data in an environment that isn't Production, as far as changes.jsonl knows ----
/** When it was given Production's data before that moment, or null (a restore made in the Portal isn't in changes.jsonl). */
export const givenReal = (t, envId, before) => { const l = t.journal().findLast((x) => x.data && is(x.data.env, envId) && Date.parse(x.at) <= Date.parse(before)); return l?.data.real ? l.data.since ?? l.at : null; };
export const REAL = "it can start scheduled jobs on real people's data";   // why anything that starts the app there asks
export const realData = (t, env) => (env.isProduction !== true ? givenReal(t, env.id, new Date().toISOString()) : null);
export const realSays = (name, f) => `${name} was given REAL PEOPLE'S DATA from Production on ${day(f.given)}, and its scheduled jobs could reach real people`;

// ---- deploy ----
// the start failures Mendix documents (deploy-api, Get Start Environment Status)
const START_FAILED = /^(NO_PACKAGE|ALREADY_LOCKED|DB_SYNC_FAILED|INVALID_DB_STRUCTURE|MISSING_CONSTANT|INSECURE_ADMIN_PASSWORD|STARTUP_ACTION_FAILED|START_FAILED)$/;
export const unsure = (e) => !(e.status >= 400 && e.status < 500 && e.status !== 408);
const pkg = (p) => (p ? { id: p.id, version: p.modelVersion, mendix: p.runtimeVersion, created: p.createdOn } : null);
export const notFree = async (t, what) => { if (is((await t.app())?.licenseType, "free")) no(`this is a free app: ${what}`); };
export const plain = (s) => String(s).replace(/[<>:"/\\|?*\x00-\x1f]/g, "-").replace(/[. ]+$/, "").slice(0, 80) || "app";
export const inRepository = (dir) => { for (let d = path.resolve(dir); ; d = path.dirname(d)) { if (fs.existsSync(path.join(d, ".git"))) return d; if (path.dirname(d) === d) return null; } };

// Backup, stop and start, shared with lib/portal-backups.mjs. Each is sent once. When the answer to a stop or start is lost it may have
// worked, so the looks that follow decide, not the lost answer (`lost`).
export const backUp = (t, start = "backup-start", given = {}) => t.step("Back up", async () => {
  const id = (await t.part(start, given))?.snapshot_id;
  if (!id) throw new Error("Mendix gave no backup number");
  try { return await until(t, 120, "The backup", async () => {
    const s = await t.part("backup", { snapshot: id });
    if (is(s.state, "failed")) throw final(`the backup failed${s.status_message ? `: ${bare(s.status_message)}` : ""}`);
    return is(s.state, "completed") ? { ...s, snapshot_id: id } : undefined;
  }); } catch (e) { throw Object.assign(e, { snapshot: id }); }   // it was started, whatever the looks say
});
export function appSwitch(t) {
  const sw = { lost: null, stopSent: false };   // stopSent: Mendix took the stop, or may have
  const sendOnce = async (id) => { try { return await t.part(id, {}); } catch (e) { if (!unsure(e) || (e.status === 500 && errorCode(e))) throw e; sw.lost = e.message; return null; } };
  sw.stop = () => t.step("Stop the app", async () => {
    await sendOnce("stop"); sw.stopSent = true;
    return until(t, 10, "Stopping", async () => (is((await t.part("status", {})).Status, "Stopped") ? true : undefined));
  });
  sw.start = () => t.step("Start the app", async () => {
    const job = (await sendOnce("start"))?.JobId;
    if (!job) return true;   // the look that follows decides
    return until(t, 20, "Starting", async () => {
      try { return is((await t.part("start-status", { job })).Status, "Started") ? true : undefined; } catch (e) {
        const c = errorCode(e);
        if (START_FAILED.test(c)) throw final(e.message);
        if (/^(ALREADY_STARTED|NO_SUCH_STARTJOB)$/.test(c)) return true;
        throw e;   // anything else says nothing about the start: look again
      }
    });
  });
  return sw;
}
/** The settings that take effect at the next restart: { waiting: names, or null when it couldn't be seen; custom } */
export async function waitingSettings(t, env) {
  for (let i = 0; i < 3; i++) {
    try {
      const s = await t.read("settings", {}, env.name);
      return { waiting: [...(s.Constants ?? []), ...(s.ScheduledEvents ?? [])].filter((c) => c.Value !== c.DeployedValue).map((c) => c.Name).sort(),
        custom: (s.CustomSettings ?? []).map((c) => c.Name).sort() };   // these have no "deployed" value to compare with
    } catch (e) { if (e.code === "NO-TOKEN") throw e; if (e.status >= 400 && e.status < 500) break; await t.pause(); }
  }
  return { waiting: null, custom: [] };
}
export const settingsSay = (f, next = false) => [
  ...(f.waiting === null ? [`Couldn't see whether changed settings are waiting for a restart; if there are any, they take effect ${next ? "at the next start" : "too"}`]
    : f.waiting.length ? [`${next ? "The next start" : "The restart also"} makes these waiting settings take effect: ${f.waiting.join(", ")}`] : []),
  ...(f.custom.length ? [`Custom runtime settings take effect ${next ? "at the next start" : "too"} if they were changed since the last restart; Mendix doesn't show whether they were (${f.custom.join(", ")})`] : []),
];
// The list of environments can be behind, so the environment itself decides. Only an empty one, or one without a build that gives no
// answer, goes by the list. `state` is running, stopped, notdeployed, or another word: then nothing should be started on it.
export async function ownState(t, env) {
  const listed = String(env.state).toLowerCase(); let s = null;
  if (!["running", "stopped", "notdeployed"].includes(listed)) return { state: listed, said: env.state };
  try { s = await t.part("status", {}); } catch (e) { if (listed !== "notdeployed" || !(e.status >= 400 && e.status < 500)) throw e; }
  const said = s?.Status && !is(s.Status, "Empty") ? s.Status : env.state;
  return { state: String(said).toLowerCase(), said, version: s?.ModelVersion };
}
/** How the environment is now, for a message: its own word, and the list's when that is another one. */
export async function howNow(t, name) {
  let e = null, s = null;
  try { e = await t.env(); } catch { /* said below */ }
  try { s = (await t.part("status", {})).Status; } catch { /* said below */ }
  if (!e && !s) return `${name} couldn't be looked at: look before doing anything else.`;
  if (!s) return `The list of environments says ${name} is ${e.state} now; the environment itself gave no answer.`;
  return `${name} is ${String(s).toLowerCase()} now.${e && !is(e.state, s) ? ` The list of environments says "${e.state}".` : ""}`;
}
export async function prepareDeploy(t, v, env, production) {
  if (is((await t.app())?.licenseType, "free")) no("this is a free app: Mendix deploys it when it is built. Use build.");
  const all = await t.read("packages");
  const found = all.filter((p) => is(UUID.test(v.package) ? p.PackageId : p.Version, v.package));
  if (found.length !== 1) no(found.length ? `more than one package is called ${v.package}; name it by its ID.` : `this app has no package ${v.package} (Mendix deletes old ones). Build it first.`);
  const p = found[0];
  if (!is(p.Status, "Succeeded")) no(`package ${p.Version} isn't ready: Mendix calls it "${p.Status}".`);
  const { state, said, version } = await ownState(t, env);
  if (!["running", "stopped", "notdeployed"].includes(state)) no(`${env.name} is "${said}" now. Wait until it is running or stopped.`);
  const { waiting, custom } = await waitingSettings(t, env);
  // the dates of both builds from the one list: Mendix's two services give different ones for the same build
  const now = pkg(env.package), listed = now && all.find((x) => is(x.PackageId, now.id));
  if (listed) now.created = new Date(listed.CreationDate).toISOString();
  // The build to go back to: the one that runs. When nothing runs: the one there, unless a deploy of ours put it there and
  // didn't see it start; then the one that ran before that.
  let good = now && { id: now.id, version: now.version }, runs = state === "running" ? now : null;
  if (state === "running" || (!now && version)) {   // without a build in the list, the environment's own version is what is known
    const kept = all.filter((x) => is(x.Version, version) && is(x.Status, "Succeeded"));   // a copied build only runs after a restart
    if (version && !is(version, now?.version)) {
      const one = kept.length === 1 ? kept[0] : null;
      runs = { id: one?.PackageId ?? null, version, mendix: one?.MendixVersion ?? "unknown", created: one ? new Date(one.CreationDate).toISOString() : null };
      good = { id: runs.id, version, ...(kept.length > 1 ? { several: true } : {}) };
    }
  } else if (now) {
    const last = t.journal().findLast((l) => l.tried && is(l.tried.env, env.id) && (l.tried.ok || is(l.tried.id, now.id)));   // a later try of another build that never got there says nothing
    if (last && !last.tried.ok) good = last.tried.good;
  }
  if (good) good = { ...good, there: all.some((x) => is(x.PackageId, good.id)) };
  const others = (await t.environments()).filter((e) => e.id !== env.id && is(e.package?.id, p.PackageId));
  const names = (run) => others.filter((e) => is(e.state, "running") === run).map((e) => e.name).sort();
  const given = realData(t, env);
  return { args: { package: p.PackageId }, given, yes: given ? REAL : null, production, state, now, runs, good,
    next: { id: p.PackageId, version: p.Version, mendix: p.MendixVersion ?? "unknown", created: new Date(p.CreationDate).toISOString(), by: p.Creator },
    others: names(true), down: names(false), waiting, custom };
}
const cantGoBack = (g) => (g.several ? `more than one build is called ${g.version}, so which of them ran isn't known` : `Mendix no longer keeps ${g.version}`);
export function deploySays(v, f) {
  const cur = f.runs ?? f.now;   // what runs, which isn't always what was copied there last
  const than = cur?.created ? cur : f.now;   // the one that runs can't be found: the one copied there is the closest known
  const back = than && !is(than.id, f.next.id) && +new Date(f.next.created) < +new Date(than.created);
  return [
    `Deploy ${f.next.version} (built ${day(f.next.created)} by ${f.next.by}, Mendix ${f.next.mendix})`,
    `${f.state === "running" ? "Running now" : "There now"}: ${cur ? `${cur.version} (Mendix ${cur.mendix})${is(cur.id, f.next.id) ? ", the same build" : ""}` : "no build"}${f.state === "running" ? "" : "; the app isn't running, and this starts it"}`,
    ...(f.good && f.now && !is(f.good.id, f.now.id) ? [f.state === "running" ? `${f.now.version} was copied there but isn't running yet; what runs is ${f.good.version}` : `${f.now.version} wasn't seen to start here; the last build that ran was ${f.good.version}`] : []),
    f.others.length ? `Also running this build: ${f.others.join(", ")}` : "No other environment is running this build",
    ...(f.given ? [`${realSays(v.env, f)}. This starts them`] : []),
    ...(f.down.length ? [`Has this build but ISN'T running: ${f.down.join(", ")}`] : []),
    ...(f.good && !f.good.there && !is(f.good.id, f.next.id) ? [`If this goes wrong, the build before it can't be put back: ${cantGoBack(f.good)}`] : []),
    ...(back ? ["This puts an older build back. It doesn't undo changes to the data; only restoring a backup does"] : []),
    ...(back && /^\d/.test(f.next.mendix) && /^\d/.test(than.mendix ?? "") && older(f.next.mendix, than.mendix) ? [`It was built with an older Mendix version (${f.next.mendix}) than runs now, so it may refuse to start on this database`] : []),
    f.production ? `A backup is made first (its comment: "${BACKUP_NOTE}"). If it doesn't finish, nothing is deployed` : "No backup is made first",
    "The app is offline while it stops and starts, and people working in it are signed out",
    "Starting changes the database to fit the build",
    ...settingsSay(f),
  ];
}
export async function runDeploy(t, v, env, f) {
  let at = "nothing", began = null;   // how far it got: nothing, copying, copied, stopping, starting
  const name = env.name, version = f.next.version, end = (ok, line, log = "") => ({ ok, line: line + log, record: line, ...(at === "nothing" ? {} : tried(ok)) });
  const tried = (ok) => ({ tried: { env: env.id, id: f.next.id, ok, good: f.good } });
  const sw = appSwitch(t);
  try {
    if (f.production) {
      await backUp(t);
      const e = await t.env();
      const { state } = await ownState(t, e);
      if (!is(e.package?.id, f.now?.id) || state !== f.state) throw new Error(`${name} changed while the backup ran (it is ${state} on ${e.package?.modelVersion ?? "no build"}), so it wasn't deployed over`);
    }
    await t.step("Copy the build", async () => {
      at = "copying";
      for (let i = 0; ; i++) {
        try { return await t.part("transport", { package: f.next.id }); } catch (e) { if (e.status !== 503 || i >= 5) throw e; await t.pause(); }   // 503: Mendix is still unpacking the build
      }
    }, tried(false));   // noted before it starts: a session that is cut off leaves this
    at = "copied";
    if (f.state === "running") { at = "stopping"; await sw.stop(); }
    at = "starting"; began = Date.now();
    await sw.start();
    const e = await t.step("Check", () => until(t, sw.lost ? 20 : 5, "The check", async () => {
      const [x, s] = [await t.env(), await t.part("status", {})];
      return is(x.state, "running") && is(x.package?.id, f.next.id) && is(s.Status, "Running") && is(s.ModelVersion, version) ? x : undefined;
    }));
    return end(true, `${name} is running ${version}${e.url ? `: ${e.url}` : ""}.${f.good && !is(f.good.id, f.next.id) ? ` The build before it was ${f.good.version}${f.good.id ? ` (package ${f.good.id})` : ""}.` : ""}`);
  } catch (e) {
    const out = [`${e.message}.${sw.lost ? ` An answer from Mendix was lost on the way: ${sw.lost}.` : ""}`];
    let log = "";
    const seen = await howNow(t, name);
    if (at === "nothing") out.push(`Nothing was deployed; ${name} was left as it was. ${seen}`);
    else if (at === "copying" && !unsure(e)) out.push(`The build wasn't copied and the app wasn't stopped. ${seen}`);
    else {
      out.push(at === "copying" ? `The build may or may not have been copied. If it was, it goes live at the next restart. ${seen}`
        : at === "copied" ? `The build was copied and goes live at the next restart. ${seen}`
        : at === "stopping" ? `The build was copied, but the app may not have stopped. The build goes live at the next restart. ${seen}`
        : `The build was copied${f.state === "running" ? " and the app was stopped" : ""}, and starting it was tried. ${seen}`);
      if (began) {
        try { const lines = await t.log(began); if (lines.length) log = `\nFrom the log:\n${lines.map((l) => `  ${l}`).join("\n")}`; else out.push("The log shows no error lines for this start (yet)."); }
        catch (x) { out.push(`The log couldn't be read, so whether it shows errors isn't known: ${x.message}.`); }
      }
      if (f.good && !f.good.there && !is(f.good.id, f.next.id)) out.push(`The build before it, ${f.good.version}, can't be put back: ${cantGoBack(f.good)}. Build its commit again.`);
      else if (f.good && !is(f.good.id, f.next.id)) out.push(`To put the previous build back (${f.good.version}): plan deploy --env "${name}" --package ${f.good.id}. That doesn't undo changes to the data.`);
    }
    return end(false, out.join("\n"), log);
  }
}
