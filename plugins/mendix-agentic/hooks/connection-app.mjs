// PreToolUse on every call to the Studio Pro connection, reads included: is the app that answers this project's (SPB-304)?
// pre-write.mjs asks that once, before a session's first write. Nothing asked it of a read, so with a Studio Pro opened by
// hand on a port another one held, a session read the other app's model and wasn't told.
//
// The port the session really uses has to be served by the Studio Pro that has this checkout open (its .mpr.lock), by
// Windows' listener table:
//   another Studio Pro serves it   the call is refused, with where this app's own Studio Pro answers, if it does
//   not known (the table can't be read or was slow, or no Studio Pro is on the port)   the call goes on, with a note
//   its own                        nothing is said
// The answer is kept in .claude/state/connection-app.json for that port and that Studio Pro while it runs, so most calls
// read a few small files, and load nothing else of the suite (the imports below are made only to ask). It is asked again after KEEP_MS, or later where the table is slow to read (SHARE of that time at
// most is spent on it). "Another app" is never kept. A port that changes hands is so seen within that time, not at once.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const KEEP_MS = 60000, KEEP_MAX_MS = 10 * 60000, SHARE = 20;
// under the hook's 30 s limit (hooks.json), with room for node's start and two tasklists
const TABLE_MS = 15000;
const running = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };
const load = () => Promise.all([import("./lib.mjs"), import("../skills/studio-pro-authoring/scripts/lib/app-identity.mjs")]);
const stateFile = (dir) => path.join(dir, ".claude", "state", "connection-app.json");
// the settings the port and the checkout come from, as they are now
const stamps = (dir) => [".claude/mendix-project.json", ".mcp.json"].map((f) => { try { const t = fs.statSync(path.join(dir, f)); return `${t.mtimeMs}:${t.size}`; } catch { return ""; } }).join("|");
const lockedBy = (lock) => { try { return Number(JSON.parse(fs.readFileSync(lock, "utf8").replace(/^\uFEFF/, "")).ProcessId) || null; } catch { return null; } };
// Does what was found last still stand: in its time, the same settings, and the same Studio Pro on the app, still running?
function stillStands(dir, alive, now) {
  let k; try { k = JSON.parse(fs.readFileSync(stateFile(dir), "utf8")); } catch { return false; }
  if (!k || !(now >= k.at && now < k.until) || k.stamps !== stamps(dir)) return false;
  const locked = lockedBy(k.lock);
  return (locked && alive(locked) ? locked : null) === k.own;
}
const isStudioPro = (name) => /^studiopro(\.exe)?$/i.test(name || "");

// { decision, reason } refused; { context } a note; null: its own app, or nothing to compare with. The options are for the tests.
export async function connectionApp(dir, { table = null, name = null, alive = running, now = Date.now } = {}) {
  if (stillStands(dir, alive, now())) return null;
  const [{ connectionPort, loadProject, stateDir }, { lockOwner, mcpPorts, processName }] = await load();
  table ??= () => mcpPorts(undefined, TABLE_MS); name ??= processName;
  const project = loadProject(dir);
  if (!project) return null;
  const port = connectionPort(dir) || project.mcpPort;
  if (!port) return null;
  const locked = lockOwner(project.checkoutDir, project.mpr), own = locked && alive(locked) ? locked : null;
  const t0 = now(), was = stamps(dir);
  const keep = () => { const t = now(); try { stateDir(dir); fs.writeFileSync(stateFile(dir), JSON.stringify({ port, own, lock: `${project.mprPath}.lock`, stamps: was, at: t, until: t + Math.min(KEEP_MAX_MS, Math.max(KEEP_MS, SHARE * (t - t0))) })); } catch {} };

  const app = project.name || "this project's app", ports = table();
  const note = (why) => { keep(); return { context: `Which app this Studio Pro connection answers for isn't proven: ${why}. If what it returns doesn't look like ${app}, stop and run scripts/which-app.mjs (studio-pro-authoring).` }; };
  if (!ports) return note("Windows' listener table couldn't be read in time");
  const serving = Object.keys(ports).filter((pid) => ports[pid].includes(port)).map(Number);
  if (own && serving.length === 1 && serving[0] === own) { keep(); return null; }
  const others = serving.filter((pid) => pid !== own && isStudioPro(name(pid)));
  if (!others.length) return own && serving.includes(own) ? (keep(), null) : note(`no Studio Pro serves port ${port}`);

  // the lock's process may have ended and its number be another program's now
  const mine = own && isStudioPro(name(own)) ? own : null, elsewhere = mine ? (ports[mine] ?? []).filter((p) => p !== port) : [];
  const where = !mine ? `${app} isn't open in Studio Pro`
    : serving.includes(mine) ? `${app}'s own Studio Pro (pid ${mine}) is on that port too, so either can answer`
    : elsewhere.length ? `${app} is open in pid ${mine}, which answers on port ${elsewhere.join(", ")} instead` : `${app} is open in pid ${mine}, which serves no connection`;
  return { decision: "deny", reason: `BLOCKED: this connection is another app, not ${app}. Port ${port} is served by Studio Pro pid ${others.join(", ")}, which doesn't have ${project.checkoutDir} open; ${where}. Nothing was read or changed. What this session read over the connection in the last few minutes can be the other app's too: read it again once this is put right. A Studio Pro takes its port only as it starts, so: have the other app closed (it isn't yours to close unless you opened it: tell Josh), close ${mine ? `${app}'s Studio Pro too` : "it fully"}, then open ${app} with the open-studio-pro skill, which refuses a port that is taken. A subagent stops and reports this to its parent.` };
}

if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  let text = "", event = null; try { event = JSON.parse(text = fs.readFileSync(0, "utf8")); } catch {}
  if (String(event?.tool_name || "").startsWith("mcp__mendix__")) {
    const dir = process.env.CLAUDE_PROJECT_DIR || event.cwd || process.cwd(); // lib.mjs projectDir
    let r; try { r = await connectionApp(dir); }
    catch (e) { r = { context: `The suite's check of which app this connection answers for failed (${String(e?.message || e).split("\n")[0]}), so it isn't proven. Run scripts/which-app.mjs (studio-pro-authoring) before relying on what it returns.` }; }
    // readEvent: so that a refusal goes in the failure log
    if (r) { const { answer, readEvent } = await import("./lib.mjs"); readEvent(text); answer(dir, event, r); }
  }
  process.exit(0);
}
