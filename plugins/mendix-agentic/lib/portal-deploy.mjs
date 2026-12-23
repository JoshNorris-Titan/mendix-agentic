// Building and deploying (SPB-266): the two changes with more than one request in them. lib/portal.mjs plans, shows and runs
// them like any other change; the requests they may make are the "part" entries in lib/portal-actions.mjs.
//
//   build    a package from one commit that is on Mendix's server. On a free app Mendix also deploys it at once.
//   deploy   one finished package to one environment: a finished backup first on Production, then copy, stop, start, and a
//            look at whether the environment runs that build. Going back is the same change with the previous package.
//
// `t` is what lib/portal.mjs hands them: read(id, args, env), part(id, args), env() (the environment as it is now), app(),
// step(label, f) (noted in changes.jsonl and printed), pause() between looks, and log(since) (the environment's log lines).
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const PACKAGE = /^(?:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|\d+(?:\.\w+){2,5})$/i;
export const COMMIT = /^(?:latest|[0-9a-f]{7,40})$/i;
export const BRANCH = /^\w[\w./-]{0,120}$/;
export const VERSION = /^\d{1,6}\.\d{1,6}\.\d{1,6}$/;
const no = (m) => { const e = new Error(m); e.refuse = true; throw e; };
const firstLine = (s) => String(s ?? "").split(/\r?\n/)[0].trim().slice(0, 100);
const day = (d) => { const x = new Date(d); return Number.isNaN(+x) ? "unknown date" : x.toISOString().slice(0, 16).replace("T", " ") + " UTC"; };
const nums = (v) => String(v ?? "").split(".").slice(0, 3).map((x) => Number.parseInt(x, 10) || 0);
export const older = (a, b) => { const [x, y] = [nums(a), nums(b)]; for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i]; return false; };
export const errorCode = (e) => { try { return JSON.parse(e.body).errorCode ?? null; } catch { return null; } };
const is = (a, b) => String(a ?? "").toLowerCase() === String(b ?? "").toLowerCase();

// Looks until `look` gives something. A look that fails is tried again, except when Mendix says no.
async function until(t, minutes, what, look) {
  const end = Date.now() + minutes * 60000;
  let last = null;
  for (;;) {
    try { const r = await look(); if (r !== undefined) return r; last = null; } catch (e) { if (e.final || e.status === 401 || e.status === 403) throw e; last = e; }
    if (Date.now() >= end) throw new Error(`${what} wasn't finished after ${minutes} minutes${last ? ` (the last look failed: ${last.message})` : ""}`);
    await t.pause();
  }
}
const final = (m) => Object.assign(new Error(m), { final: true });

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
  let version = v.version;
  if (!version) {
    let top = null;
    if (!free) for (const p of await t.read("packages")) if (/^\d+\.\d+\.\d+/.test(p.Version ?? "") && (!top || older(top, p.Version))) top = p.Version;
    const [a, b, n] = nums(top);
    version = top ? `${a}.${b}.${n + 1}` : "1.0.0";
  }
  const env = free ? (await t.environments())[0] ?? null : null;
  return { env, args: { ...v, commit: c.id, version }, free, commit: { id: c.id, message: firstLine(c.message), by: c.author?.name ?? "unknown", date: c.date }, url: env?.url ?? null };
}
export const buildSays = (v, f) => [
  `Build version ${v.version} from commit ${f.commit.id.slice(0, 8)} on ${v.branch}: "${f.commit.message}" (${f.commit.by}, ${day(f.commit.date)})`,
  "Mendix labels that commit with the version",
  f.free ? "This is a free app, so Mendix also deploys it at once: it replaces what is running, and the app is offline for a moment. Going back means building an older commit, and that doesn't undo changes to the data"
    : "Nothing is deployed by this",
];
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
    return { ok: true, line: `Built ${p.Version} (package ${p.PackageId || id}).${f.free ? ` Mendix has deployed it as part of the build${f.url ? `; open ${f.url} to see it (a free app takes a moment to wake up)` : ""}.` : " It isn't on any environment yet."}` };
  } catch (e) {
    if (!id) return { ok: false, line: `${e.message}. ${unsure(e) ? "The build may or may not have started: look at the packages before trying again." : "Nothing was built."}` };
    return { ok: false, line: `${e.message}. (Package ${id}.)` };
  }
}

// ---- deploy ----
const unsure = (e) => !(e.status >= 400 && e.status < 500 && e.status !== 408);
const pkg = (p) => (p ? { id: p.id, version: p.modelVersion, mendix: p.runtimeVersion, created: p.createdOn } : null);
export async function prepareDeploy(t, v, env, production) {
  if (is((await t.app())?.licenseType, "free")) no("this is a free app: Mendix deploys it when it is built. Use build.");
  const all = await t.read("packages");
  const found = all.filter((p) => is(UUID.test(v.package) ? p.PackageId : p.Version, v.package));
  if (found.length !== 1) no(found.length ? `more than one package is called ${v.package}; name it by its ID.` : `this app has no package ${v.package} (Mendix deletes old ones). Build it first.`);
  const p = found[0];
  if (!is(p.Status, "Succeeded")) no(`package ${p.Version} isn't ready: Mendix calls it "${p.Status}".`);
  const state = String(env.state).toLowerCase();
  if (!["running", "stopped"].includes(state)) no(`${env.name} is "${env.state}" now. Wait until it is running or stopped.`);
  let waiting = null;
  try {
    const s = await t.read("settings", {}, env.name);
    waiting = [...(s.Constants ?? []), ...(s.ScheduledEvents ?? [])].filter((c) => c.Value !== c.DeployedValue).map((c) => c.Name).sort();
  } catch (e) { if (e.code === "NO-TOKEN") throw e; }
  return { args: { package: p.PackageId }, production, state, now: pkg(env.package),
    next: { id: p.PackageId, version: p.Version, mendix: p.MendixVersion, created: new Date(p.CreationDate).toISOString(), by: p.Creator },
    others: (await t.environments()).filter((e) => e.id !== env.id && is(e.package?.id, p.PackageId)).map((e) => e.name).sort(), waiting };
}
export function deploySays(v, f) {
  const back = f.now && +new Date(f.next.created) < +new Date(f.now.created);
  return [
    `Deploy ${f.next.version} (built ${day(f.next.created)} by ${f.next.by}, Mendix ${f.next.mendix})`,
    `Running now: ${f.now ? `${f.now.version} (Mendix ${f.now.mendix})${is(f.now.id, f.next.id) ? ", the same build" : ""}` : "no build"}${f.state === "stopped" ? "; the app is stopped, and this starts it" : ""}`,
    f.others.length ? `Also runs this build: ${f.others.join(", ")}` : "No other environment runs this build",
    ...(back ? ["This puts an older build back. It doesn't undo changes to the data; only restoring a backup does"] : []),
    ...(back && f.now && older(f.next.mendix, f.now.mendix) ? [`It was built with an older Mendix version (${f.next.mendix}) than runs now, so it may refuse to start on this database`] : []),
    f.production ? "A backup is made first. If it doesn't finish, nothing is deployed" : "No backup is made first",
    "The app is offline while it stops and starts, and people working in it are signed out",
    "Starting changes the database to fit the build",
    ...(f.waiting === null ? ["Couldn't see whether changed settings are waiting for a restart; if there are any, they take effect too"]
      : f.waiting.length ? [`The restart also makes these waiting settings take effect: ${f.waiting.join(", ")}`] : []),
  ];
}
export async function runDeploy(t, v, env, f) {
  let at = "nothing", began = null;   // how far it got: nothing, copying, copied, stopping, starting
  const name = env.name, version = f.next.version;
  try {
    if (f.production) {
      await t.step("Back up", async () => {
        const id = (await t.part("backup-start", {}))?.snapshot_id;
        if (!id) throw new Error("Mendix gave no backup number");
        return until(t, 120, "The backup", async () => {
          const s = await t.part("backup", { snapshot: id });
          if (is(s.state, "failed")) throw final(`the backup failed${s.status_message ? `: ${s.status_message}` : ""}`);
          return is(s.state, "completed") ? s : undefined;
        });
      });
      const e = await t.env();
      if (!is(e.package?.id, f.now?.id) || !is(e.state, f.state)) throw new Error(`${name} changed while the backup ran (it is ${e.state} on ${e.package?.modelVersion ?? "no build"}), so it wasn't deployed over`);
    }
    await t.step("Copy the build", async () => {
      at = "copying";
      for (let i = 0; ; i++) {
        try { return await t.part("transport", { package: f.next.id }); } catch (e) { if (e.status !== 503 || i >= 5) throw e; await t.pause(); }   // 503: Mendix is still unpacking the build
      }
    });
    at = "copied";
    if (f.state === "running") {
      await t.step("Stop the app", async () => {
        at = "stopping";
        await t.part("stop", {});
        return until(t, 10, "Stopping", async () => (is((await t.part("status", {})).Status, "Stopped") ? true : undefined));
      });
    }
    await t.step("Start the app", async () => {
      at = "starting"; began = Date.now();
      const job = (await t.part("start", {}))?.JobId;
      if (!job) return true;   // the look below decides
      return until(t, 20, "Starting", async () => {
        try { return is((await t.part("start-status", { job })).Status, "Started") ? true : undefined; } catch (e) {
          const c = errorCode(e);
          if (c && !/ALREADY_STARTED|NO_SUCH_STARTJOB/.test(c)) throw final(e.message);
          if (c) return true;
          throw e;
        }
      });
    });
    const e = await t.step("Check", () => until(t, 5, "The check", async () => {
      const [x, s] = [await t.env(), await t.part("status", {})];
      return is(x.state, "running") && is(x.package?.id, f.next.id) && is(s.Status, "Running") && is(s.ModelVersion, version) ? x : undefined;
    }));
    return { ok: true, line: `${name} is running ${version}${e.url ? `: ${e.url}` : ""}.${f.now && !is(f.now.id, f.next.id) ? ` The build before it was ${f.now.version} (package ${f.now.id}).` : ""}` };
  } catch (e) {
    const out = [`${e.message}.`];
    let now = null;
    try { now = await t.env(); } catch { /* said below */ }
    const seen = now ? `${name} is ${now.state} now.` : `${name} couldn't be looked at: look before doing anything else.`;
    if (at === "nothing") out.push(`Nothing was deployed; ${name} was left as it was. ${seen}`);
    else if (at === "copying" && !unsure(e)) out.push(`The build wasn't copied and the app wasn't stopped. ${seen}`);
    else {
      out.push(at === "copying" ? `The build may or may not have been copied. If it was, it goes live at the next restart. ${seen}`
        : at === "copied" ? `The build was copied and goes live at the next restart. ${seen}`
        : at === "stopping" ? `The build was copied, but the app may not have stopped. The build goes live at the next restart. ${seen}`
        : `The build was copied and the app was stopped. ${seen}`);
      if (began) {
        const lines = await t.log(began).catch(() => null);
        out.push(lines?.length ? `From the log:\n${lines.map((l) => `  ${l}`).join("\n")}` : "The log shows no error lines for this start (yet).");
      }
      if (f.now && !is(f.now.id, f.next.id)) out.push(`To put the previous build back (${f.now.version}): plan deploy --env "${name}" --package ${f.now.id}. That doesn't undo changes to the data.`);
    }
    return { ok: false, line: out.join("\n") };
  }
}
