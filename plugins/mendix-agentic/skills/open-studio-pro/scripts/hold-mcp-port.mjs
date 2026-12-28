// Keeps one Studio Pro version's MCP port setting at <port> while a launch's new Studio Pro starts. A launch on a
// side-by-side version (launch.mjs SIDE_BY_SIDE_VERSIONS) runs it in the background right after setting the port
// (launch-core.ps1 Start-PortGuard) and stops it in its finally (Stop-PortGuard), however the launch ends.
// Why (SPB-049, 2026-12-10, 11.17.0): a Studio Pro reads the port about 50 s after it starts, and any other Studio Pro of
// the version can write its whole settings row back in between: one that had just started saved its MCP connection
// state ("MCP Settings: Saved 1 server(s)") 22 s after the next launch set its port, and the new one came up on the
// other's port and served nothing. The version's launch lock stops two launches writing at once; this stops an open
// Studio Pro's write-back from winning. Only the "McpServerPort":N text of that one row changes, as set-mcp-port.mjs
// does; no backup here (the launch made one when it set the port). The read and the write are one BEGIN IMMEDIATE
// transaction, so no other writer (set-run-config.mjs, a Studio Pro saving its row) can land between them and be undone
// by a stale copy (review of SPB-049). A busy database is retried on the next tick.
// It stops by itself, whichever comes first:
//   - the port listens (exit 0): the new Studio Pro has read it, so the setting no longer matters to this launch;
//   - the launcher (<launcher pid>) is gone (exit 3): a killed launch must not keep rewriting the port over the next
//     launch's (review of SPB-049);
//   - <seconds> pass (exit 1): the launch's own window (launch-core.ps1 passes it);
//   - there is no Settings.sqlite (exit 2): nothing to guard, and opening it would create it.
//   node hold-mcp-port.mjs <version> <port> <seconds> [<launcher pid>]
// Prints one line per rewrite ("guard: put back <port> (was <n>)") and a last line saying why it stopped.
// A known limit: it looks every 0.5 s, so a write-back in the last half second before Studio Pro reads the port can
// still win; the launch's own checks (Wait-AppMcp, Test-PortServedBy) catch that, they can't prevent it.
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const TICK_MS = 500;
// HOLD_MCP_PORT_TEST_PAUSE_MS: a pause between the read and the write, for the suite's tests only (honoured only under
// node's test runner), so a test can try to write in between.
const testPause = process.env.NODE_TEST_CONTEXT ? Number(process.env.HOLD_MCP_PORT_TEST_PAUSE_MS) || 0 : 0;

// The row's settings text with the port put back, or null when it already says `port` (or has no single port).
export function withPort(settings, port) {
  const m = settings.match(/"McpServerPort":\d+/g) ?? [];
  if (m.length !== 1 || m[0] === `"McpServerPort":${port}`) return null;
  const updated = settings.replace(/"McpServerPort":\d+/, `"McpServerPort":${port}`);
  JSON.parse(updated);
  return updated;
}

// Whether a process is still running (signal 0 only checks; EPERM means it runs as someone else).
export function alive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; }
}

const answers = (host, port) => new Promise((resolve) => {
  const s = net.connect({ host, port }, () => { s.destroy(); resolve(true); });
  s.on("error", () => resolve(false));
  s.setTimeout(1000, () => { s.destroy(); resolve(false); });
});
// on IPv4 or IPv6: "localhost" can be either (SPB-304)
const listening = async (port) => (await Promise.all([answers("127.0.0.1", port), answers("::1", port)])).includes(true);

const cli = process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (cli) {
  process.removeAllListeners("warning");
  const [version, portArg, secArg, parentArg] = process.argv.slice(2);
  const port = Number(portArg), seconds = Number(secArg), parent = parentArg === undefined ? null : Number(parentArg);
  if (!version || !Number.isInteger(port) || port < 1024 || port > 65535 || !(seconds > 0) || (parent !== null && !(Number.isInteger(parent) && parent > 0))) {
    console.log("usage: hold-mcp-port.mjs <version> <port> <seconds> [<launcher pid>]"); process.exit(2);
  }
  const file = path.join(process.env.LOCALAPPDATA ?? "", "Mendix", "Settings.sqlite");
  if (!fs.existsSync(file)) { console.log(`guard: no ${file}; nothing to guard`); process.exit(2); }
  const { DatabaseSync } = await import("node:sqlite");
  const until = Date.now() + seconds * 1000;
  let rewrites = 0;
  while (Date.now() < until) {
    if (await listening(port)) { console.log(`guard: port ${port} is listening; stopped after ${rewrites} rewrite(s)`); process.exit(0); }
    if (parent !== null && !alive(parent)) { console.log(`guard: the launch (pid ${parent}) is gone; stopped after ${rewrites} rewrite(s)`); process.exit(3); }
    if (!fs.existsSync(file)) { console.log(`guard: ${file} is gone; stopped after ${rewrites} rewrite(s)`); process.exit(2); }
    try {
      const db = new DatabaseSync(file, { timeout: 2000 });
      let open = false;
      try {
        db.exec("BEGIN IMMEDIATE");
        open = true;
        const row = db.prepare("select Settings from ModelerSettings where Version = ?").get(version);
        const updated = row && withPort(row.Settings, port);
        if (updated) {
          const was = Number(row.Settings.match(/"McpServerPort":(\d+)/)[1]);
          if (testPause) { console.log("guard: test pause"); await new Promise((r) => setTimeout(r, testPause)); }
          db.prepare("update ModelerSettings set Settings = ? where Version = ?").run(updated, version);
          db.exec("COMMIT");
          open = false;
          rewrites++;
          console.log(`guard: put back ${port} (was ${was}) at ${new Date().toISOString()}`);
        } else { db.exec("COMMIT"); open = false; }
      } finally {
        if (open) { try { db.exec("ROLLBACK"); } catch {} }
        db.close();
      }
    } catch {}
    await new Promise((r) => setTimeout(r, TICK_MS));
  }
  console.log(`guard: gave up after ${seconds} s and ${rewrites} rewrite(s); port ${port} isn't listening`);
  process.exit(1);
}
