// Whether a session runs from inside the Mendix checkout instead of the workspace folder (SPB-218, SPB-233). Files a
// session writes under its project folder (Claude Code's .claude/agent-memory/ among them) are then inside the app,
// where a commit can carry them. Used by the reviewer guard (guard-reviewers.mjs, which refuses a memory note there)
// and session start (session-start.mjs, which warns the main session). Read-only.
//
// The checkout is the nearest folder up from the session's folder (itself included) that holds an .mpr. It counts as
// kept on purpose when the project keeps .claude in its checkout (keepInCheckout lists ".claude" or
// ".claude/agent-memory"), in the checkout's own settings or in the workspace's just above it whose checkout it is.
// Known limits (review of SPB-218): paths are matched as plain text with no realpath, only the checkout's own settings
// and the folder just above it are read, and the checkout's own settings are trusted without checking their checkout.
import fs from "node:fs";
import path from "node:path";
import { readSettings, keptInCheckout } from "./settings.mjs";

const holdsMpr = (dir) => { try { return fs.readdirSync(dir).some((n) => /\.mpr$/i.test(n)); } catch { return false; } };

// null when no folder from `dir` up holds an .mpr; else { root, checkout, inside, kept, workspace }: root is the
// session's folder, inside is true when it is a folder under the checkout rather than the checkout itself, and
// workspace is the folder just above whose settings name this checkout (null when there is none).
export function sessionCheckout(dir) {
  if (!dir) return null;
  const root = path.resolve(dir);
  let checkout = null;
  for (let d = root; ; d = path.dirname(d)) {
    if (holdsMpr(d)) { checkout = d; break; }
    if (path.dirname(d) === d) break;
  }
  if (!checkout) return null;
  const same = (a, b) => a && b && path.resolve(a).toLowerCase() === b.toLowerCase();
  const own = readSettings(checkout);
  const parent = readSettings(path.dirname(checkout));
  const theirs = same(parent?.checkoutDir, checkout) ? parent : null;
  const kept = [own, theirs].some((s) => s && !s.error && (keptInCheckout(s, ".claude") || keptInCheckout(s, ".claude/agent-memory")));
  return { root, checkout, inside: checkout !== root, kept, workspace: theirs ? path.dirname(checkout) : null };
}
