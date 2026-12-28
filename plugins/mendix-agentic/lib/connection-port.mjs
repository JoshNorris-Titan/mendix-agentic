// Where a session's Studio Pro connection leads: the "mendix" server's port, by Claude Code's precedence: local scope
// (~/.claude.json, this project's entry), then the project's .mcp.json, then user scope (~/.claude.json).
// ~/.claude.json lives in CLAUDE_CONFIG_DIR when that is set (one folder per account), so two accounts in one workspace can
// be on two ports. A file of its own, loading nothing of the suite: hooks/connection-app.mjs asks this on every call.
import fs from "node:fs";
import path from "node:path";

export const accountHome = () => process.env.CLAUDE_CONFIG_DIR || process.env.USERPROFILE || process.env.HOME || "";
const read = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
export const norm = (p) => path.resolve(p).replace(/\\/g, "/").toLowerCase();
// a folder as given and by its own path, for ~/.claude.json's project entries: the session's can go through a junction
export const folderKeys = (d) => { const keys = [norm(d)]; try { keys.push(norm(fs.realpathSync.native(d))); } catch {} return keys; };
const portOf = (servers) => {
  const url = servers && servers.mendix && servers.mendix.url;
  try { return url ? Number(new URL(url).port) || null : null; } catch { return null; }
};

// { port, from } (from: the file that says so), or null when none defines it. `top`: for a session started in a folder
// inside the workspace, the workspace; what is set nearest the session's own folder counts.
export function connectionFrom(dir, home = accountHome(), top = dir) {
  const file = path.join(home, ".claude.json"), user = read(file), dirs = [];
  for (let d = path.resolve(dir); ; d = path.dirname(d)) { dirs.push(d); if (norm(d) === norm(top) || path.dirname(d) === d) break; }
  for (const d of user?.projects ? dirs : []) {
    const want = folderKeys(d);
    for (const [k, v] of Object.entries(user.projects)) {
      const port = want.includes(norm(k)) ? portOf(v && v.mcpServers) : null;
      if (port) return { port, from: file };
    }
  }
  for (const d of dirs) { const f = path.join(d, ".mcp.json"), port = portOf(read(f)?.mcpServers); if (port) return { port, from: f }; }
  const port = portOf(user?.mcpServers);
  return port ? { port, from: file } : null;
}
export const connectionPort = (dir, home = accountHome()) => connectionFrom(dir, home)?.port ?? null;
