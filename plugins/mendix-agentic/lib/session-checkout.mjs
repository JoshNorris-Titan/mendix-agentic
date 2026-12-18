// Whether a session runs from inside the Mendix checkout instead of the workspace folder (SPB-218, SPB-233). Files a
// session writes under its project folder (Claude Code's .claude/agent-memory/ among them) are then inside the app,
// where a commit can carry them. Read-only. Three checks, for two users:
//   - the reviewer guard (guard-reviewers.mjs, guardCheckout) refuses a memory note where SPB-218's rule (mprCheckout)
//     finds a checkout OR the settings rule below (sessionCheckout) does: it never refuses less than SPB-218 did;
//   - session start (session-start.mjs) warns where the settings rule finds one, or, failing that, where the session's
//     own folder or its git repository's top holds an .mpr (plainAppCheckout).
//
// How sessionCheckout finds the checkout (review of SPB-233: a stray .mpr must not make an unrelated folder read as a checkout):
//   1. A workspace's settings decide. Going up from the session's folder (itself included), the first folder whose
//      .claude/mendix-project.json reads and whose checkout (checkoutDir) is the session's folder or holds it, is the
//      workspace, and that checkout is the one. A workspace that is its own checkout (checkout ".", as the throwaway
//      is) with the session at its top level is `ownCheckout`: set up that way on purpose.
//   2. When settings were read on the way up and none of them names a checkout holding the folder, it is no checkout:
//      a workspace with a stray .mpr at its top level, or a folder beside a project, is left alone.
//   3. With no settings read on the way up (none there, or only ones that don't parse), only what is plainly an app:
//      the session's folder itself holds an .mpr, or the nearest folder up that holds one is a git repository's top
//      (a .git in it, as a Mendix checkout has). A stray .mpr in a parent or home folder doesn't count. When the session's
//      folder holds settings that don't parse, it is `ownCheckout` too: session start already reports the broken file.
// It counts as kept on purpose when the project keeps .claude in its checkout (keepInCheckout lists ".claude" or
// ".claude/agent-memory") in the workspace's settings or the checkout's own.
//
// Known limit (Claude Code's settings docs, "Settings files and precedence": "Claude Code reads the shared
// .claude/settings.json from the session's primary working directory"): the suite is turned on per workspace, in the
// workspace's .claude/settings.json. A session started in the checkout (W\main) or a folder under it doesn't read that
// file, so these hooks run there only where the suite is turned on some other way: in user settings, in settings inside
// the checkout, or after a session started in the workspace moves into the checkout with /cd. Paths are matched as
// plain text with no realpath.
import fs from "node:fs";
import path from "node:path";
import { readSettings, keptInCheckout, SETTINGS_FILE } from "./settings.mjs";

const holdsMpr = (dir) => { try { return fs.readdirSync(dir).some((n) => /\.mpr$/i.test(n)); } catch { return false; } };
const key = (p) => path.resolve(p).replace(/[\\/]+$/, "").toLowerCase();
const within = (dir, top) => key(dir) === key(top) || key(dir).startsWith(key(top) + path.sep);
const keeps = (s) => !!s && !s.error && (keptInCheckout(s, ".claude") || keptInCheckout(s, ".claude/agent-memory"));

// null when the session's folder isn't in a checkout; else { root, checkout, inside, kept, workspace, ownCheckout }:
// root is the session's folder, inside is true when it is a folder under the checkout rather than the checkout itself,
// workspace is the folder whose settings name the checkout (null when none did).
export function sessionCheckout(dir) {
  if (!dir) return null;
  const root = path.resolve(dir);
  let readOne = false;
  for (let d = root; ; d = path.dirname(d)) {
    const s = readSettings(d);
    if (s && !s.error) {
      readOne = true;
      if (s.checkoutDir && within(root, s.checkoutDir)) {
        const checkout = path.resolve(s.checkoutDir);
        return {
          root, checkout, inside: key(root) !== key(checkout), workspace: d,
          ownCheckout: key(checkout) === key(d) && key(root) === key(d),
          kept: keeps(s) || (key(checkout) !== key(d) && keeps(readSettings(checkout))),
        };
      }
    }
    if (path.dirname(d) === d) break;
  }
  if (readOne) return null;
  let checkout = null;
  for (let d = root; ; d = path.dirname(d)) {
    if (holdsMpr(d)) { checkout = d; break; }
    if (path.dirname(d) === d) break;
  }
  if (!checkout) return null;
  if (key(checkout) !== key(root) && !fs.existsSync(path.join(checkout, ".git"))) return null;
  return {
    root, checkout, inside: key(root) !== key(checkout), workspace: null,
    ownCheckout: key(checkout) === key(root) && fs.existsSync(path.join(root, SETTINGS_FILE)),
    kept: keeps(readSettings(checkout)),
  };
}

// SPB-218's rule, kept for the reviewer guard: the nearest folder up from the session's folder (itself included) that
// holds an .mpr, kept when its own settings, or those of the folder just above whose checkout it is, keep .claude.
export function mprCheckout(dir) {
  if (!dir) return null;
  const root = path.resolve(dir);
  let checkout = null;
  for (let d = root; ; d = path.dirname(d)) {
    if (holdsMpr(d)) { checkout = d; break; }
    if (path.dirname(d) === d) break;
  }
  if (!checkout) return null;
  const parent = readSettings(path.dirname(checkout));
  const theirs = parent && !parent.error && parent.checkoutDir && key(parent.checkoutDir) === key(checkout) ? parent : null;
  return { root, checkout, inside: key(root) !== key(checkout), kept: keeps(readSettings(checkout)) || keeps(theirs) };
}

// The reviewer guard's check: what SPB-218's rule or the settings rule finds and doesn't keep, SPB-218's first (its
// wording, "holds the .mpr", is then true), else null. `how` is "mpr" or "settings".
export function guardCheckout(dir) {
  const m = mprCheckout(dir);
  if (m && !m.kept) return { ...m, how: "mpr" };
  const c = sessionCheckout(dir);
  if (c && !c.kept) return { ...c, how: "settings" };
  return null;
}

// The top of the git repository holding `dir` (the nearest folder up with a .git in it), or null.
function gitTop(root) {
  for (let d = root; ; d = path.dirname(d)) {
    if (fs.existsSync(path.join(d, ".git"))) return d;
    if (path.dirname(d) === d) return null;
  }
}
// A folder that is a workspace on its own terms: its settings read, and name another folder that holds an .mpr.
function realWorkspace(dir) {
  const s = readSettings(dir);
  return !!s && !s.error && !!s.checkoutDir && key(s.checkoutDir) !== key(dir) && holdsMpr(s.checkoutDir);
}
// Session start's second look, when sessionCheckout found nothing (review round 2 of SPB-233): the session's own folder,
// or the top of its git repository, holds an .mpr, so it plainly is an app (a second checkout beside the named one, a
// checkout carrying settings of its own). Not when that folder is a real workspace (a stray .mpr at a workspace's top).
export function plainAppCheckout(dir) {
  if (!dir) return null;
  const root = path.resolve(dir);
  const top = gitTop(root);
  const app = holdsMpr(root) ? root : top && holdsMpr(top) ? top : null;
  if (!app || realWorkspace(app)) return null;
  const parent = readSettings(path.dirname(app));
  const theirs = parent && !parent.error && parent.checkoutDir && key(parent.checkoutDir) === key(app) ? parent : null;
  return { root, checkout: app, inside: key(root) !== key(app), workspace: null, ownCheckout: false, kept: keeps(readSettings(app)) || keeps(theirs) };
}
