// Backups (SPB-267): make, download, restore and delete one, and empty an environment. lib/portal.mjs plans, shows and runs these like
// any other change; `t` is described at the top of lib/portal-deploy.mjs.
//
//   * A restore and emptying make a finished backup of that environment first (the way back), and only then stop the app.
//   * A restore, a wipe and a delete are sent once. When the answer to one is lost, nothing more is done: the app stays stopped and it says so.
//   * The app starts again if it was running, except after Production's data went into another environment: its scheduled jobs
//     would then work on real people's data (Josh, 2026-12-23).
//   * A download goes to a folder outside every repository. Its address is a secret (whoever has it can download), so it is never shown.
//
// The comments put in the Portal are neutral, and a caller's own one is held to the project's outward.forbid.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { UUID, appSwitch, backUp, day, errorCode, final, givenReal, howNow, inRepository, is, no, notFree, older, ownState, plain, settingsSay, unsure, until, waitingSettings } from "./portal-deploy.mjs";
import { bare } from "./portal-hide.mjs";
export const SNAPSHOT = UUID;
export const WHICH = /^(?:latest|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i;
export const COMMENT = /^[^\r\n]{1,200}$/;
export const BEFORE_RESTORE = "Before a restore", BEFORE_EMPTY = "Before emptying";
const OLD_DAYS = 30;

// ---- what is there ----
async function backupsOf(t, envName) {
  const all = new Map();
  for (let offset = 0; offset < 2000;) {
    const j = await t.read("backups", { offset: String(offset) }, envName), page = j.snapshots ?? [];
    for (const s of page) all.set(s.snapshot_id, s);
    offset += page.length;
    if (!page.length || offset >= (j.total ?? 0)) break;
  }
  return [...all.values()].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
}
async function pick(t, envName, which, skip = []) {
  const all = await backupsOf(t, envName);
  const s = is(which, "latest") ? all.find((x) => is(x.state, "completed") && !skip.includes(x.comment)) : all.find((x) => is(x.snapshot_id, which));
  if (!s) no(is(which, "latest") ? `${envName} has no finished backup${skip.length ? " but the ones made right before a restore or an emptying. Name one of those by its number" : ""}.` : `${envName} has no backup ${which} (Mendix deletes them when their time is up). To use another environment's, name it with --from.`);
  return { all, s: { id: s.snapshot_id, build: s.model_version ?? null, comment: s.comment ?? "", created: s.created_at, expires: s.expires_at ?? null, state: s.state } };
}
const finished = (s) => is(s.state, "completed") || no(`that backup isn't finished: Mendix calls it "${s.state}".`);
const called = (s) => `${day(s.created)} (build ${s.build ?? "unknown"}, "${bare(s.comment).slice(0, 100)}")`;
const upOrDown = async (t, env) => { const { state, said } = await ownState(t, env); if (is(env.state, "notdeployed") || !["running", "stopped"].includes(state)) no(`${env.name} is "${is(env.state, "notdeployed") ? env.state : said}" now. It has to be running or stopped, with a build on it.`); return state; };
const wayBack = (name, id) => `The way back is the backup made just before: plan backup-restore --env "${name}" --backup ${id}.`;

// ---- make ----
export async function prepareMake(t, v, env, production) {
  await notFree(t, "Mendix makes its backups by itself, every night; one can't be made on request.");
  const bad = t.forbidden(v.comment);
  if (bad.length) no(`the comment has ${bad.map((w) => `"${w}"`).join(", ")} in it, which this project doesn't allow in the Portal. Word it differently.`);
  return { production, build: env.package?.modelVersion ?? null };
}
export const makeSays = (v, f) => [
  `Make a backup of the database and files (build ${f.build ?? "unknown"}). Its comment in the Portal: "${v.comment}"`,
  "The app keeps running. Mendix deletes the backup after three months",
];
export async function runMake(t, v, env) {
  try {
    const s = await backUp(t, "backup-new", { comment: v.comment });
    return { ok: true, line: `Backup ${s.snapshot_id} of ${env.name} is finished. Mendix keeps it until ${day(s.expires_at)}.` };
  } catch (e) { return { ok: false, line: `${e.message}. ${e.final || (!e.snapshot && !unsure(e)) ? "No backup was made." : `${e.snapshot ? `Mendix did start it (${e.snapshot})` : "It may still be made"}: look at the list before making another.`}` }; }
}

// ---- download ----
const size = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.ceil(n / 1e3)} KB`);
export async function prepareDownload(t, v, env, production) {
  const { s } = await pick(t, env.name, v.backup); finished(s);
  const dir = path.join(t.downloads, plain((await t.app())?.name ?? "app")), repo = inRepository(dir);
  if (repo) no(`${dir} is inside a repository (${repo}), where a backup could be committed. Nothing is downloaded there.`);
  const stamp = new Date(s.created).toISOString().slice(0, 16).replace("T", " ").replace(":", "");
  const given = givenReal(t, env.id, s.created);
  return { args: { ...v, backup: s.id }, production, given, real: env.isProduction !== false || !!given, yes: given ? "it puts real people's data in a file on this machine" : null, s, file: path.join(dir, `${plain(env.name)} ${stamp} ${s.id.slice(0, 8)}${v.content === "database" ? ".backup" : ".tar.gz"}`) };
}
export const downloadSays = (v, f) => [
  `Download the backup of ${called(f.s)}: ${v.content === "database" ? "the database only" : "the database and the files"}`,
  `To ${f.file}`,
  ...(fs.existsSync(f.file) ? ["That file is already there; it is replaced"] : []),
  ...(f.real ? [`It holds real people's data${f.given ? ` (${v.env} was given Production's data on ${day(f.given)})` : ""}. Anyone who can open that file can read it`] : []),
  "It stays there until you delete it. Nothing changes in the app",
];
async function fetchTo(url, file) {
  const u = new URL(url);
  if (u.protocol !== "https:" && !process.env.MENDIX_PORTAL_TEST) throw final("the download's address isn't https");
  const stop = new AbortController(); let timer;
  const alive = () => { clearTimeout(timer); timer = setTimeout(() => stop.abort(), 120000); };   // two minutes without anything
  const part = `${file}.${crypto.randomBytes(4).toString("hex")}.part`; let out = null;
  try {
    alive();
    const r = await fetch(u, { signal: stop.signal });   // a signed address on another host: it gets no token
    if (!r.ok) throw Object.assign(new Error(`its download answered ${r.status}`), { status: r.status });
    const said = r.headers.get("content-encoding") ? 0 : Number(r.headers.get("content-length")) || 0;
    const space = fs.statfsSync(path.dirname(file)), free = space.bavail * space.bsize;
    if (said && free < said + 1e9) throw final(`there isn't enough room on the disk: the backup is ${size(said)} and ${size(free)} is free`);
    out = await fs.promises.open(part, "w");
    let got = 0;
    for await (const c of r.body) { alive(); await out.writeFile(c); got += c.length; }
    await out.close(); out = null;
    if (!got || (said && got !== said)) throw new Error(`only ${size(got)}${said ? ` of ${size(said)}` : ""} arrived`);
    fs.renameSync(part, file);
    return got;
  } catch (e) {
    if (e.final || e.status || /arrived$/.test(e.message)) throw e;
    throw typeof e.code === "string" && !e.cause ? final(`the file couldn't be written (${e.code})`) : new Error(`the download broke off (${e.cause?.code || e.name})`);   // never the address
  } finally { clearTimeout(timer); await out?.close().catch(() => {}); fs.rmSync(part, { force: true }); }
}
const oldOnes = (dir, now) => { try { return fs.readdirSync(dir).filter((f) => /\.(backup|tar\.gz)$/.test(f) && now - fs.statSync(path.join(dir, f)).mtimeMs > OLD_DAYS * 864e5); } catch { return []; } };
export async function runDownload(t, v, env, f) {
  const dir = path.dirname(f.file), old = oldOnes(dir, Date.now()).filter((x) => x !== path.basename(f.file));
  try {
    const id = (await t.step("Prepare the download", () => t.part("archive-start", { snapshot: f.s.id, type: v.content === "database" ? "database_only" : "files_and_database" })))?.archive_id;
    if (!id) throw new Error("Mendix gave no number for the download");
    const url = await t.step("Wait for Mendix", () => until(t, 180, "Mendix's part of the download", async () => {
      const a = await t.part("archive", { snapshot: f.s.id, archive: id });
      if (is(a.state, "failed")) throw final(`Mendix couldn't prepare it${a.status_message ? `: ${bare(a.status_message)}` : ""}`);
      return is(a.state, "completed") && a.url ? a.url : undefined;
    }));
    const got = await t.step("Download", async () => {
      fs.mkdirSync(dir, { recursive: true });
      for (let i = 0; ; i++) { try { return await fetchTo(url, f.file); } catch (e) { if (e.final || i >= 2) throw e; await t.pause(); } }
    });
    return { ok: true, line: `Saved ${f.file} (${size(got)}).${old.length ? ` Older than ${OLD_DAYS} days in that folder: ${old.join(", ")}.` : ""}` };
  } catch (e) { return { ok: false, line: `${e.message}. Nothing was saved, and nothing changed in ${env.name}.` }; }
}

// ---- restore ----
export async function prepareRestore(t, v, env, production) {
  await notFree(t, "Claude doesn't restore those, since no backup can be made first. It can be done in the Portal.");
  const state = await upOrDown(t, env);
  const from = v.from ? (await t.environments()).find((e) => is(e.name, v.from)) ?? no(`this app has no environment called "${v.from}".`) : env;
  const { all, s } = await pick(t, from.name, v.backup, [BEFORE_RESTORE, BEFORE_EMPTY]); finished(s);   // "latest" is never the copy an earlier try made
  // Production's own data, or a backup of an environment that had been given it before that backup was made
  // Mendix's own flag: `production` is also true for a name like "Preprod", which is right for asking and wrong here.
  const same = from.id === env.id, had = givenReal(t, from.id, s.created), real = env.isProduction !== true && ((!same && from.isProduction !== false) || !!had);
  const builds = await t.read("packages"), mx = (b) => builds.find((p) => is(p.Version, b))?.MendixVersion ?? null;
  return { args: { ...v, backup: s.id, from: from.name }, production, state, same, real, given: real && had ? had : null, s, from: from.name, ...(await onRestart(t, env, state)),
    build: env.package?.modelVersion ?? null, pkg: env.package?.id ?? null, mendix: env.package?.runtimeVersion ?? null, madeWith: mx(s.build),
    newer: same ? all.filter((x) => is(x.state, "completed") && Date.parse(x.created_at) > Date.parse(s.created)).length : 0,
    restart: state === "running" && !real };
}
// what else a restart brings: a build that was copied but never started, and changed settings
async function onRestart(t, env, state) {
  if (state !== "running") return { runs: null, waiting: [], custom: [] };
  return { runs: (await t.part("status", {})).ModelVersion ?? null, ...(await waitingSettings(t, env)) };
}
const alsoLive = (f) => [
  ...(f.runs && !is(f.runs, f.build) ? [`Build ${f.build} was copied there but isn't running yet (${f.runs} is). The next start makes it live`] : []),
  ...settingsSay(f, !f.restart),
];
const firstBackup = (name, comment) => [
  `A backup of ${name} is made first (its comment: "${comment}"). If it doesn't finish, nothing is touched. It is the way back`,
  "What people enter after that backup starts is lost for good",
];
const after = (f, what) => (f.state !== "running" ? "The app is stopped now and stays stopped"
  : `The app is offline while this happens, and people working in it are signed out. ${f.restart ? "It starts again afterwards" : `It STAYS STOPPED afterwards, because starting it also starts its scheduled jobs, on ${what}`}`);
export function restoreSays(v, f, name = v.env) {
  const older_ = f.madeWith && f.mendix && older(f.mendix, f.madeWith);
  return [
    `Replace ${v.content === "database" ? "the database" : "ALL data, files included,"} of ${name} with the backup of ${f.from} from ${called(f.s)}`,
    f.same ? `Everything entered or changed in ${name} since then is lost${f.newer ? `. There ${f.newer === 1 ? "is 1 newer finished backup" : `are ${f.newer} newer finished backups`}` : ""}` : `Everything that is in ${name} now is lost`,
    ...(f.real ? [`REAL PEOPLE'S DATA goes ${f.given ? `into ${name}: ${f.from} was given Production's data on ${day(f.given)}, before this backup was made` : `from ${f.from} into ${name}`}. Everyone who can sign in there may see it`] : []),
    ...(v.content === "database" ? ["The files aren't restored, so some may not fit the data"] : []),
    ...firstBackup(name, BEFORE_RESTORE),
    after(f, "real people's data"),
    is(f.s.build, f.build) ? "The backup was made with the build that is there now" : `The backup was made with another build (${f.s.build ?? "unknown"}) than is there now (${f.build ?? "none"}). Starting changes the restored database to fit the build that is there`,
    ...(older_ ? [`That build used a newer Mendix version (${f.madeWith}) than is there now (${f.mendix}), so the app may refuse to start on it`] : []),
    ...alsoLive(f),
  ];
}
// a run that is still going: its program is, and no restore is watched for over five hours (a number can be used again)
const alive = (x) => { if (Date.now() - Date.parse(x.at) > 5 * 3600e3) return false; try { process.kill(x.pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };
// what a restore and emptying share: backup, stop, the thing itself, start
async function replaceData(t, env, f, { backup, doing, act, done, data }) {
  const name = env.name, sw = appSwitch(t); let safe = null, at = "nothing", began = null;
  const me = crypto.randomUUID(), since = Date.now();
  // Both of Mendix's services are asked: the list of environments may be behind the environment itself.
  const look = async () => ({ v4: (await t.env()).state, up: is((await t.part("status", {})).Status, "Running") });
  const settled = () => until(t, 5, "Seeing whether the app runs", async () => { const x = await look(); return is(x.v4, "starting") || is(x.v4, "stopping") ? undefined : x; });
  const running = () => until(t, sw.lost ? 20 : 5, "The check", async () => { const x = await look(); return x.up && is(x.v4, "running") ? true : undefined; });
  const startIfDown = async () => { let x = null; try { x = await settled(); } catch { /* the start itself decides */ } if (!x?.up) await sw.start(); };
  // stays stopped: seen stopped by both, twice in a row, and stopped again when Mendix starts it by itself
  const keepStopped = async () => {
    let quiet = 0;
    await until(t, 15, "Seeing that the app is stopped", async () => {
      const x = await look();
      if (x.up) { quiet = 0; await sw.stop(); return undefined; }
      quiet = is(x.v4, "stopped") ? quiet + 1 : 0;
      return quiet >= 2 ? true : undefined;
    });
  };
  // Mendix took the stop and may be slow with it: then one look that says "running" is no proof that it stays so
  const wentDown = async () => { try { return await until(t, 10, "The stop", async () => { try { return (await look()).up ? undefined : true; } catch { return undefined; } }); } catch { return false; } };
  const bringBack = async () => { try { const down = at !== "stopping" || !sw.stopSent || await wentDown(); await startIfDown(); await running(); return down ? "The app is running." : "The app is running now, but Mendix took the stop, or may have, and could still carry it out: look again in a while."; } catch (x) { return `The app was running before, and it couldn't be started again: ${x.message}.`; } };
  const end = (ok, ...l) => ({ ok, line: l.filter(Boolean).join("\n") });
  try {
    safe = await backUp(t, backup);
    const e = await t.env(), { state } = await ownState(t, e);
    if (!is(e.package?.id, f.pkg) || state !== f.state) throw new Error(`${name} changed while the backup was made (it is ${state} on ${e.package?.modelVersion ?? "no build"}), so its data was left alone`);
    // two at once would replace each other's data: the first to get here goes on
    const first = await t.alone(() => { if (t.journal().some((x, i, l) => x.replacing && is(x.replacing, env.id) && x.run !== me && (Date.parse(x.at) >= since || (alive(x) && !l.some((y) => y.over === x.run))))) return false; t.note({ step: doing, result: "goes on", replacing: env.id, run: me, pid: process.pid }); return true; });
    if (!first) throw new Error(`another restore or emptying of ${name} is going on or went on while the backup was made, so this one stopped`);
    if (f.state === "running") { at = "stopping"; await sw.stop(); }
    at = "acting";
    const had = givenReal(t, env.id, new Date().toISOString());
    await t.step(doing, async () => {
      for (let i = 0; ; i++) {
        try { return await act(); } catch (x) {
          // Mendix may need a moment after the stop. A plain no means nothing was touched; anything else, that it isn't known.
          if (!x.job && /^(ENVIRONMENT_BUSY|INVALID_STATE|ERROR_NOT_ALLOWED|ENVIRONMENT_NOT_STOPPED)$/.test(errorCode(x)) && !unsure(x) && i < 5) { await t.pause(); continue; }
          if (!x.job && !unsure(x)) { at = "refused"; if (data.real) t.note({ step: doing, result: "refused", data: { ...data, real: !!had, ...(had ? { since: had } : {}) } }); }
          throw x;
        }
      }
    }, data.real ? { data } : {});   // noted before it is sent: a session that is cut off leaves this
    at = "acted";
    if (f.restart) { at = "starting"; began = Date.now(); await startIfDown(); }
    await t.step("Check", f.restart ? running : keepStopped);
    const now = await until(t, 5, "The check", () => t.env()).catch(() => null);   // it was seen already; this only words it
    return end(true, `${done} ${name} is ${now?.state ?? (f.restart ? "running" : "stopped")}.`, now && !is(now.package?.id, f.pkg) && `Its build is ${now.package?.modelVersion ?? "gone"} now; it was ${f.build}.`,
      f.state === "running" && !f.restart && "It was left stopped on purpose.", wayBack(name, safe.snapshot_id));
  } catch (e) {
    const out = [`${e.message}.${sw.lost ? ` An answer from Mendix was lost on the way: ${sw.lost}.` : ""}`];
    if (at === "nothing") out.push(`The data in ${name} wasn't touched.`);
    else if (at === "stopping") { out.push(`The data in ${name} wasn't touched.`); out.push(await bringBack()); }
    else if (at === "refused") {
      out.push(`Mendix refused it, so the data in ${name} wasn't touched.`);
      if (f.state === "running") out.push(await bringBack());
    } else if (at === "acting") out.push(e.job ? `The data in ${name} may be half replaced, or Mendix may still be busy with it. The app wasn't started. Don't start it before this is settled.${e.restore ? ` How it is going: read restore --env "${name}" --restore ${e.restore}` : ""}`
      : `It isn't known whether Mendix did it. The app wasn't started, and nothing was sent twice. Look at ${name} in the Portal before anything else.`);
    else out.push(`${done} ${at === "starting" ? "But the app didn't start again." : `But it wasn't seen to be stopped. Make sure it is${f.real ? ", because its scheduled jobs would work on real people's data" : ""}.`}`);
    if (began) {
      try { const l = await t.log(began); out.push(l.length ? `From the log:\n${l.map((x) => `  ${x}`).join("\n")}` : "The log shows no error lines for this start (yet)."); }
      catch (x) { out.push(`The log couldn't be read, so whether it shows errors isn't known: ${x.message}.`); }
    }
    out.push(await howNow(t, name));
    if (safe && ["acting", "acted", "starting"].includes(at)) out.push(wayBack(name, safe.snapshot_id));
    return { ...end(false, ...out), record: end(false, ...out.filter((x) => !x.startsWith("From the log"))).line };
  } finally { t.note({ step: doing, result: "over", over: me }); }
}
export const runRestore = (t, v, env, f) => replaceData(t, env, f, { backup: "backup-before-restore", doing: "Restore", data: { env: env.id, real: f.real },
  act: async () => {
    const id = (await t.part("restore-start", { snapshot: f.s.id, ...(v.content === "database" ? { dbOnly: "true" } : {}) }))?.restore_id;
    // real data is there from the moment Mendix begins; it is gone only once a whole restore of other data has finished
    t.note({ step: "Restore", result: "taken by Mendix", line: `Restore ${id ?? "without a number"}`, ...(f.real ? { data: { env: env.id, real: true } } : {}) });
    if (!id) throw Object.assign(new Error("Mendix took the restore but gave no number for it"), { job: true });
    try {
      let failed = 0;   // looks in a row: the app is down, so losing sight of it is said after some minutes, not after hours
      await until(t, 240, "The restore", async () => {
        let r;
        try { r = await t.read("restore", { restore: id }, env.name); failed = 0; } catch (e) { throw ++failed >= 30 ? final(`Mendix no longer says how the restore is going (${e.message})`) : e; }
        if (is(r.state, "failed")) throw final(`the restore failed${r.status_message ? `: ${bare(r.status_message)}` : ""}`);
        return is(r.state, "completed") ? r : undefined;
      });
    } catch (e) { throw Object.assign(e, { job: true, restore: id }); }
    if (!f.real && v.content !== "database") t.note({ step: "Restore", result: "finished", data: { env: env.id, real: false } });
  },
  done: `The data in ${env.name} is now from the backup of ${f.from} of ${called(f.s)}.` });

// ---- empty ----
export async function prepareEmpty(t, v, env, production) {
  await notFree(t, "Mendix doesn't let a token empty it.");
  const state = await upOrDown(t, env);
  return { production, state, restart: state === "running", ...(await onRestart(t, env, state)), build: env.package?.modelVersion ?? null, pkg: env.package?.id ?? null };
}
export const emptySays = (v, f, name = v.env) => [
  `Wipe ALL data of ${name}: every record, every file and every user account in it`,
  ...firstBackup(name, BEFORE_EMPTY),
  after(f, "nothing"),
  `The build stays (${f.build ?? "none"}). It starts with an empty database, as a new app does`,
  ...alsoLive(f),
];
export const runEmpty = (t, v, env, f) => replaceData(t, env, f, { backup: "backup-before-empty", doing: "Empty", data: { env: env.id, real: false },
  act: async () => { await t.part("clean", {}); t.note({ step: "Empty", result: "taken by Mendix", data: { env: env.id, real: false } }); }, done: `Mendix says ${env.name} is emptied.` });

// ---- delete ----
export async function prepareDelete(t, v, env, production) {
  const { all, s } = await pick(t, env.name, v.backup);
  const good = all.filter((x) => is(x.state, "completed") && !is(x.snapshot_id, s.id));
  return { args: { backup: s.id }, production, s, left: good.length, newest: good[0]?.created_at ?? null };
}
export const deleteSays = (v, f, name = v.env) => [
  `Delete the backup of ${name} from ${called(f.s)}, number ${f.s.id}${is(f.s.state, "completed") ? "" : `. It isn't a finished one: Mendix calls it "${f.s.state}"`}`,
  "It can't be brought back",
  f.left ? `${f.left} finished ${f.left === 1 ? "backup is" : "backups are"} left; the newest is from ${day(f.newest)}` : is(f.s.state, "completed") ? `It is the ONLY finished backup of ${name}` : `${name} has no finished backup`,
];
export async function runDelete(t, v, env, f) {
  let lost = null, taken = false;
  try {
    await t.step("Delete the backup", async () => { try { await t.part("backup-remove", { snapshot: f.s.id }); } catch (e) { if (!unsure(e)) throw e; lost = e.message; } taken = true; });
    await t.step("Check", () => until(t, 2, "Deleting", async () => ((await backupsOf(t, env.name)).some((x) => is(x.snapshot_id, f.s.id)) ? undefined : true)));
    return { ok: true, line: `The backup from ${day(f.s.created)} is gone from ${env.name}'s list.` };
  } catch (e) { return { ok: false, line: `${e.message}.${lost ? ` An answer from Mendix was lost on the way: ${lost}.` : ""} ${!taken ? "It wasn't deleted." : lost ? "It isn't known whether it was deleted: look at the list." : "Mendix took the delete, but it wasn't seen to be gone: look at the list."}` }; }
}
