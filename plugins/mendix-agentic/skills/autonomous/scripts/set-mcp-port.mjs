// Sets McpServerPort in one Studio Pro version's row of %LOCALAPPDATA%\Mendix\Settings.sqlite, after backing the file up.
// Only that row's "McpServerPort":N text changes; every other byte of the settings JSON is left as it was.
// The caller must make sure no Studio Pro of that version is open (a running one writes its whole row back on exit).
// Usage: node set-mcp-port.mjs <version> <port>   Prints the backup path and the before/after port.
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

// errors go to stdout as one line, so a caller that captures only stdout (open-app.ps1) can show them
process.on("uncaughtException", (e) => { console.log(`ERROR: ${e.message}`); process.exit(1); });
const [version, portArg] = process.argv.slice(2);
const port = Number(portArg);
if (!version || !Number.isInteger(port) || port < 1024 || port > 65535) throw new Error("usage: set-mcp-port.mjs <version> <port 1024-65535>");
const file = path.join(process.env.LOCALAPPDATA, "Mendix", "Settings.sqlite");
const backupDir = path.join(process.env.LOCALAPPDATA, "Mendix", "settings-backups");
fs.mkdirSync(backupDir, { recursive: true });
const backup = path.join(backupDir, `Settings.sqlite.${new Date().toISOString().replace(/[:.]/g, "-")}.bak`);
fs.copyFileSync(file, backup);

const db = new DatabaseSync(file);
const row = db.prepare("select Settings from ModelerSettings where Version = ?").get(version);
if (!row) throw new Error(`no settings row for Studio Pro ${version}`);
const matches = row.Settings.match(/"McpServerPort":\d+/g) ?? [];
if (matches.length !== 1) throw new Error(`expected one McpServerPort in the ${version} row, found ${matches.length}; nothing written`);
const before = Number(matches[0].split(":")[1]);
if (before !== port) {
  const updated = row.Settings.replace(/"McpServerPort":\d+/, `"McpServerPort":${port}`);
  JSON.parse(updated); // refuse to write anything that isn't valid JSON
  const n = db.prepare("update ModelerSettings set Settings = ? where Version = ?").run(updated, version).changes;
  if (n !== 1) throw new Error(`update touched ${n} rows`);
}
const after = JSON.parse(db.prepare("select Settings from ModelerSettings where Version = ?").get(version).Settings).McpServerPort;
db.close();
console.log(JSON.stringify({ version, before, after, backup }));
if (after !== port) process.exit(1);
