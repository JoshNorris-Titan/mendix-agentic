// Whether a session runs from inside the Mendix checkout instead of the workspace folder (SPB-218, SPB-233). Files a
// session writes under its project folder (Claude Code's .claude/agent-memory/ among them) are then inside the app,
// where a commit can carry them. Used by the reviewer guard (guard-reviewers.mjs, which refuses a memory note there)
// and session start (session-start.mjs, which warns the main session). Read-only.
//
// How the checkout is found (review of SPB-233: a stray .mpr must not make an unrelated folder read as a checkout):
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
