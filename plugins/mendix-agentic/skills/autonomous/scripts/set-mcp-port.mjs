// Sets McpServerPort in one Studio Pro version's row of %LOCALAPPDATA%\Mendix\Settings.sqlite, after backing the file up.
// Only that row's "McpServerPort":N text changes; every other byte of the settings JSON is left as it was.
// The caller must make sure no Studio Pro of that version is open (a running one writes its whole row back on exit).
// A settings file another program is writing is waited for (lib/settings-db.mjs, SPB-333).
// Usage: node set-mcp-port.mjs <version> <port>   Prints the backup path and the before/after port.
import { changeSettings } from "../../../lib/settings-db.mjs";

// errors go to stdout as one line, so a caller that captures only stdout (open-app.ps1) can show them
process.on("uncaughtException", (e) => { console.log(`ERROR: ${e.message}`); process.exit(1); });
const [version, portArg] = process.argv.slice(2);
const port = Number(portArg);
if (!version || !Number.isInteger(port) || port < 1024 || port > 65535) throw new Error("usage: set-mcp-port.mjs <version> <port 1024-65535>");
let before;
const { backup, settings } = changeSettings(version, (text) => {
  const matches = text.match(/"McpServerPort":\d+/g) ?? [];
  if (matches.length !== 1) throw new Error(`expected one McpServerPort in the ${version} row, found ${matches.length}; nothing written`);
  before = Number(matches[0].split(":")[1]);
  const updated = text.replace(/"McpServerPort":\d+/, `"McpServerPort":${port}`);
  JSON.parse(updated); // refuse to write anything that isn't valid JSON
  return updated;
});
const after = JSON.parse(settings).McpServerPort;
console.log(JSON.stringify({ version, before, after, backup }));
if (after !== port) process.exit(1);
