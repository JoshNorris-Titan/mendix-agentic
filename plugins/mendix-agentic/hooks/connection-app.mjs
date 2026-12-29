// PreToolUse on every call to the Studio Pro connection, reads included: is the app that answers this project's (SPB-304)?
// pre-write.mjs asks that once, before a session's first write. Nothing asked it of a read, so with a Studio Pro opened by
// hand on a port another one held, a session read the other app's model and wasn't told.
//
// The port the session really uses has to be served by the Studio Pro that has this checkout open (its .mpr.lock), by
// Windows' listener table:
//   another Studio Pro serves it   the call is refused, with where this app's own Studio Pro answers, if it does
//   not known                      the call goes on, with a note: Windows didn't say in time who serves the port or what that
//                                  program is, no Studio Pro is on the port, or the checkout isn't there or its lock file
//                                  can't be read
//   its own                        nothing is said
// Only "its own" is kept (.claude/state/connection-app.json), for that port, the settings file it came from and that Studio
// Pro while it runs, so most calls read a few small files and load little of the suite. It is asked again after KEEP_MS, or later
// where the table is slow to read (SHARE of that time at most is spent on it): a port that changes hands is seen within
// that time, not at once, and a refusal drops every answer kept for its port. "Not known" is asked again at the next call; only where asking was slow is it left alone, for
// SPARE_MS. Each session and subagent gets the note itself, and again after KEEP_MS (known limit: of several calls at the
// same moment the last to write this file wins, so one can be told, or Windows asked, once more than it had to be).
// "This checkout" is the one the session is in: a second checkout inside the workspace, with a Studio Pro and .mcp.json of its
// own, is compared with its own lock (lib/session-checkout.mjs), the workspace folder with the one its settings name.
// All of it ends within LIMIT_MS, under the hook's 30 s (hooks.json). Where netsh needs longer than TABLE_MS, its own app is
// never proven: a call waits that long and gets the note, the calls in the next SLOW_MS wait TABLE_AGAIN_MS at most, and then one
// waits that long again. Where it needs between the two, the app is proven by the first call after SLOW_MS.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { connectionFrom } from "../lib/connection-port.mjs";

export const KEEP_MS = 60000, KEEP_MAX_MS = 10 * 60000, SHARE = 20, SPARE_MS = 5000, LIMIT_MS = 25000;
const TABLE_MS = 15000, TABLE_AGAIN_MS = 5000, SLOW_MS = 2 * 60000, NAME_MS = 8000, NAME_LEAST_MS = 3000;
const running = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };
const load = () => Promise.all([import("./lib.mjs"), import("../skills/studio-pro-authoring/scripts/lib/app-identity.mjs"), import("node:child_process"), import("../lib/session-checkout.mjs")]);
const read = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8").replace(/^\uFEFF/, "")); } catch { return null; } };
const SETTINGS = path.join(".claude", "mendix-project.json"), stateFile = (ws) => path.join(ws, ".claude", "state", "connection-app.json");
// lib/settings.mjs findWorkspace, without loading it: a session can be started in a folder inside the workspace
// → the workspace, and the session's folder in it by its own path when it was reached through a junction from outside
function placeOf(dir) {
  const ws = workspaceOf(dir); if (ws) return { ws, dir };
  try { const real = fs.realpathSync.native(dir), at = workspaceOf(real); return at && { ws: at, dir: real }; } catch { return null; }
}
function workspaceOf(dir) {
  for (let d = path.resolve(dir); ; d = path.dirname(d)) { if (fs.existsSync(path.join(d, SETTINGS))) return d; if (path.dirname(d) === d) return null; }
}
// what an answer is for: the session's folder (which can be in a checkout of its own), the port, which file sets it (another account's can differ), and the project's settings as they are now
function keyOf(ws, dir, from) {
  let t = null; try { t = fs.statSync(path.join(ws, SETTINGS)); } catch {}
  return [path.resolve(dir).toLowerCase(), from?.port ?? "", from?.from.toLowerCase() ?? "", t ? `${t.mtimeMs}:${t.size}` : ""].join("|");
}
// Does what was proven last still stand: in its time, and the same Studio Pro on the app, still running?
function stillStands(k, alive, now) {
  if (!k?.own || !(now >= k.at && now < k.until)) return false;
  return Number(read(k.lock)?.ProcessId) === k.own && alive(k.own);
}
const isStudioPro = (name) => /^studiopro(\.exe)?$/i.test(name || "");

// { decision, reason } refused; { context } a note; null: its own app, or nothing to compare with. `who`: the session or
// subagent asking; `by`: when it has to have answered. The other options are for the tests.
export async function connectionApp(dir, { table = null, name = null, alive = running, now = Date.now, who = null, by = now() + LIMIT_MS } = {}) {
  const place = placeOf(dir), ws = place?.ws;
  if (!ws) return null;
  dir = place.dir;
  const from = connectionFrom(dir, undefined, ws), key = keyOf(ws, dir, from), old = read(stateFile(ws)) ?? {}, t0 = now();
  if (stillStands(old.proven?.[key], alive, t0)) return null;

  const [{ loadProject, stateDir }, { lockOwner, mcpPorts, mprPath, processName }, { execFileSync }, { sessionCheckout, plainAppCheckout }] = await load();
  table ??= (ms) => mcpPorts(undefined, ms); name ??= (pid, ms) => processName(pid, (c, a, o) => execFileSync(c, a, { ...o, timeout: ms }));
  const project = loadProject(ws), port = from?.port || project?.mcpPort;
  if (!project || !port) return null;
  const named = project.checkoutDir, at = (sessionCheckout(dir) || plainAppCheckout(dir))?.checkout ?? named, other = path.resolve(at).toLowerCase() !== path.resolve(named).toLowerCase();
  const mpr = other ? mprPath(at) : project.mprPath, app = other ? `the app in ${at}` : project.name || "this project's app";
  // read again just before: another call can have written it meanwhile
  const save = (change) => { try { const s = read(stateFile(ws)) ?? {}; change(s); stateDir(ws); fs.writeFileSync(stateFile(ws), JSON.stringify(s)); } catch {} };
  const newest = (o, n) => Object.fromEntries(Object.entries(o).filter(([, v]) => v).sort((a, b) => b[1].at - a[1].at).slice(0, n));
  const proven = () => { const t = now(); save((s) => { s.proven = newest({ ...s.proven, [key]: { port, own, lock: `${mpr}.lock`, at: t, until: t + Math.min(KEEP_MAX_MS, Math.max(KEEP_MS, SHARE * (t - t0))) } }, 8); delete s.spare; }); return null; };
  const note = (why, asked = true) => {
    const t = now(), told = who && old.told?.[who];
    save((s) => { if (asked && t - t0 >= 1000) s.spare = { key, why, at: t }; if (who) s.told = newest({ ...s.told, [who]: told?.why === why && t - told.at < KEEP_MS && t >= told.at ? told : { why, at: t } }, 50); });
    if (told?.why === why && t >= told.at && t - told.at < KEEP_MS) return null;
    return { context: `Which app this Studio Pro connection answers for isn't proven: ${why}. If what it returns doesn't look like ${app}, stop and run scripts/which-app.mjs (studio-pro-authoring).` };
  };
  const within = (r, ms) => r && t0 >= r.at && t0 - r.at < ms;
  if (within(old.spare, SPARE_MS) && old.spare.key === key) return note(old.spare.why, false);
  // a settings file that names a checkout this folder doesn't have, as in a git worktree of the workspace: nothing to compare with
  if (!mpr || !fs.existsSync(mpr)) return note(`${app}'s own checkout isn't at ${at}`);
  // a lock that is there and gives no pid is one being written, or one that can't be read: not the same as no lock
  const mprName = path.basename(mpr); let locked = null;
  for (let i = 0; !(locked = lockOwner(at, mprName)) && fs.existsSync(`${mpr}.lock`); i++) {
    if (i === 5) return note(`the lock file that says which Studio Pro has ${app} open (${mprName}.lock) can't be read`);
    await new Promise((r) => setTimeout(r, 100));
  }
  const own = locked && alive(locked) ? locked : null;

  const left = () => by - now(), ms = Math.min(within(old.slow, SLOW_MS) ? TABLE_AGAIN_MS : TABLE_MS, left() - NAME_LEAST_MS);
  const asked = now(), ports = ms > 0 ? table(ms) : null;
  if (!ports) { if (ms > TABLE_AGAIN_MS && now() - asked >= TABLE_AGAIN_MS) save((s) => { s.slow = { at: now() }; }); return note("Windows didn't say in time who serves its port"); }
  const serving = Object.keys(ports).filter((pid) => ports[pid].includes(port)).map(Number);
  if (own && serving.length === 1 && serving[0] === own) return proven();
  // null: not known. tasklist didn't answer in time, or the program ended just now
  const nameOf = (pid) => (left() >= NAME_LEAST_MS ? name(pid, Math.min(NAME_MS, left() - 1000)) : null);
  const names = serving.filter((pid) => pid !== own).map((pid) => ({ pid, name: nameOf(pid) })), others = names.filter((o) => isStudioPro(o.name)).map((o) => o.pid);
  if (!others.length) {
    const unnamed = names.filter((o) => !o.name).map((o) => o.pid);
    if (unnamed.length) return note(`Windows didn't say in time what program serves port ${port} (pid ${unnamed.join(", ")})`);
    return own && serving.includes(own) ? proven() : note(`no Studio Pro serves port ${port}`);
  }

  save((s) => { s.proven = Object.fromEntries(Object.entries(s.proven ?? {}).filter(([, k]) => k?.port !== port)); });
  // the lock's process may have ended and its number be another program's now; not known is taken for the Studio Pro it was
  const mine = own && isStudioPro(nameOf(own) ?? "studiopro.exe") ? own : null, elsewhere = mine ? (ports[mine] ?? []).filter((p) => p !== port) : [];
  const where = !mine ? `${app} isn't open in Studio Pro${locked ? ` (its lock file names pid ${locked}, which isn't one)` : ", or its lock file was taken away (there is no lock file)"}`
    : serving.includes(mine) ? `${app}'s own Studio Pro (pid ${mine}) is on that port too, so either can answer`
    : elsewhere.length ? `${app} is open in pid ${mine}, which answers on port ${elsewhere.join(", ")} instead` : `${app} is open in pid ${mine}, which serves no connection`;
  return { decision: "deny", reason: `BLOCKED: this connection is another app, not ${app}. Port ${port} is served by Studio Pro pid ${others.join(", ")}, which ${locked ? "doesn't have" : "nothing shows to have"} ${at} open; ${where}. Nothing was read or changed. What this session read over the connection in the last few minutes can be the other app's too: read it again once this is put right. A Studio Pro takes its port only as it starts, so: have the other app closed (it isn't yours to close unless you opened it: tell Josh), close ${mine ? `${app}'s Studio Pro too` : "it fully"}, then open ${app} with the open-studio-pro skill, which refuses a port that is taken. A subagent stops and reports this to its parent.` };
}

if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  let text = "", event = null; try { event = JSON.parse(text = fs.readFileSync(0, "utf8")); } catch {}
  if (String(event?.tool_name || "").startsWith("mcp__mendix__")) {
    const dir = process.env.CLAUDE_PROJECT_DIR || event.cwd || process.cwd(); // lib.mjs projectDir
    let r; try { r = await connectionApp(dir, { who: [event.session_id, event.agent_id].filter(Boolean).join("/") || null, by: Date.now() - Math.round(process.uptime() * 1000) + LIMIT_MS }); }
    catch (e) { r = { context: `The suite's check of which app this connection answers for failed (${String(e?.message || e).split("\n")[0]}), so it isn't proven. Run scripts/which-app.mjs (studio-pro-authoring) before relying on what it returns.` }; }
    // when a check was asked for: a write let go after this isn't in its answer (after-tool.mjs, SPB-323)
    if (r?.decision !== "deny" && /ped_check_errors$|lisp_run_script$/.test(event.tool_name)) try { const { isCheck, recordAsked } = await import("./lib.mjs"); if (isCheck(event.tool_name, event.tool_input)) recordAsked(dir, event.tool_use_id); } catch {}
    // readEvent: so that a refusal goes in the failure log
    if (r) { const { answer, readEvent } = await import("./lib.mjs"); readEvent(text); answer(placeOf(dir)?.ws ?? dir, event, r); }
  }
  process.exit(0);
}
