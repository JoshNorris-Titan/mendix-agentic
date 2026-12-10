// Keeps one Studio Pro version's MCP port setting at <port> while a launch's new Studio Pro starts, and exits by itself
// once something listens on that port (or after <seconds>). A launch on a side-by-side version (launch.mjs
// SIDE_BY_SIDE_VERSIONS) runs it in the background right after setting the port (launch-core.ps1 Start-PortGuard).
// Why (SPB-049, 2026-12-10, 11.17.0): a Studio Pro reads the port about 50 s after it starts, and any other Studio Pro of
// the version can write its whole settings row back in between: one that had just started saved its MCP connection
// state ("MCP Settings: Saved 1 server(s)") 22 s after the next launch set its port, and the new one came up on the
// other's port and served nothing. The version's launch lock stops two launches writing at once; this stops an open
// Studio Pro's write-back from winning. Only the "McpServerPort":N text of that one row changes, as set-mcp-port.mjs
// does; no backup here (the launch made one when it set the port). A busy database is retried on the next tick.
//   node hold-mcp-port.mjs <version> <port> [seconds=600]
// Prints one line per rewrite ("guard: put back <port> (was <n>)") and a last line when it stops.
import { DatabaseSync } from "node:sqlite";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

// The row's settings text with the port put back, or null when it already says `port` (or has no single port).
export function withPort(settings, port) {
  const m = settings.match(/"McpServerPort":\d+/g) ?? [];
  if (m.length !== 1 || m[0] === `"McpServerPort":${port}`) return null;
  const updated = settings.replace(/"McpServerPort":\d+/, `"McpServerPort":${port}`);
  JSON.parse(updated);
  return updated;
}

const listening = (port) => new Promise((resolve) => {
  const s = net.connect({ host: "127.0.0.1", port }, () => { s.destroy(); resolve(true); });
  s.on("error", () => resolve(false));
  s.setTimeout(1000, () => { s.destroy(); resolve(false); });
});

const cli = process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (cli) {
  process.removeAllListeners("warning");
  const [version, portArg, secArg] = process.argv.slice(2);
  const port = Number(portArg), seconds = Number(secArg ?? 600);
  if (!version || !Number.isInteger(port) || port < 1024 || port > 65535 || !(seconds > 0)) { console.log("usage: hold-mcp-port.mjs <version> <port> [seconds]"); process.exit(2); }
  const file = path.join(process.env.LOCALAPPDATA, "Mendix", "Settings.sqlite");
  const until = Date.now() + seconds * 1000;
  let rewrites = 0;
  while (Date.now() < until) {
    if (await listening(port)) { console.log(`guard: port ${port} is listening; stopped after ${rewrites} rewrite(s)`); process.exit(0); }
    try {
      const db = new DatabaseSync(file, { timeout: 2000 });
      try {
        const row = db.prepare("select Settings from ModelerSettings where Version = ?").get(version);
        const updated = row && withPort(row.Settings, port);
        if (updated) {
          const was = Number(row.Settings.match(/"McpServerPort":(\d+)/)[1]);
          db.prepare("update ModelerSettings set Settings = ? where Version = ?").run(updated, version);
          rewrites++;
          console.log(`guard: put back ${port} (was ${was}) at ${new Date().toISOString()}`);
        }
      } finally { db.close(); }
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  console.log(`guard: gave up after ${seconds} s and ${rewrites} rewrite(s); port ${port} isn't listening`);
  process.exit(1);
}
