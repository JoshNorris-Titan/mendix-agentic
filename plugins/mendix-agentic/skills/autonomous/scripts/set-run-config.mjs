// Makes one run configuration the active one for an app, the one Studio Pro's Run uses: sets ActiveConfigurationID in
// that app's entry (ProjectSpecificSettings, keyed by the .mpr's path) of one Studio Pro version's row of
// %LOCALAPPDATA%\Mendix\Settings.sqlite, after backing the file up, as set-mcp-port.mjs does. The configuration is named;
// its id is read from the app's model with mx dump-mpr. Only that one id's text changes; every other byte stays.
// For a project with several run configurations that need different things (Titan Time: only the 8081 ones switch on the
// unit tests' remote API, from the studio-pro-box research).
// The caller must make sure no Studio Pro of that version is open (a running one writes its whole row back on exit).
// Usage: node set-run-config.mjs <version> <mpr> <configuration name>   Prints the backup path and the before/after id.
import { DatabaseSync } from "node:sqlite";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { mxPath } from "../../../lib/mx-path.mjs";

// errors go to stdout as one line, so a caller that captures only stdout (open-app.ps1) can show them
process.on("uncaughtException", (e) => { console.log(`ERROR: ${e.message}`); process.exit(1); });
const [version, mpr, name] = process.argv.slice(2);
if (!version || !mpr || !name) throw new Error("usage: set-run-config.mjs <version> <mpr> <configuration name>");
if (!fs.existsSync(mpr)) throw new Error(`no app file at ${mpr}`);

// the configuration's id, from the model as saved
// MENDIX_MX when set, else the install folder's (lib/mx-path.mjs)
const { mx, missing } = mxPath({ installed: `C:/Program Files/Mendix/${version}/modeler/mx.exe` });
if (missing) throw new Error(`couldn't read ${mpr}'s run configurations: mx dump-mpr can't run: ${missing}`);
const dump = path.join(os.tmpdir(), `set-run-config-${process.pid}.json`);
let settings;
try {
  execFileSync(mx, ["dump-mpr", "--unit-type", "Settings$ProjectSettings", "--output-file", dump, mpr], { stdio: "ignore" });
  settings = JSON.parse(fs.readFileSync(dump, "utf8").replace(/^\uFEFF/, ""));
} catch (e) { throw new Error(`couldn't read ${mpr}'s run configurations with mx dump-mpr: ${e.message.split("\n")[0]}`); }
finally { fs.rmSync(dump, { force: true }); }
const configs = [];
(function walk(o) {
  if (Array.isArray(o)) return o.forEach(walk);
  if (o && typeof o === "object") { if (o.$Type === "Settings$Configuration") configs.push(o); Object.values(o).forEach(walk); }
})(settings);
const named = configs.filter((c) => c.name === name);
if (named.length !== 1) throw new Error(`${named.length ? "several" : "no"} run configuration named '${name}' in ${mpr} (it has ${configs.map((c) => c.name).join(", ") || "none"}); nothing written`);
const id = named[0].$ID;

const file = path.join(process.env.LOCALAPPDATA, "Mendix", "Settings.sqlite");
const backupDir = path.join(process.env.LOCALAPPDATA, "Mendix", "settings-backups");
fs.mkdirSync(backupDir, { recursive: true });
const backup = path.join(backupDir, `Settings.sqlite.${new Date().toISOString().replace(/[:.]/g, "-")}.bak`);
fs.copyFileSync(file, backup);

const db = new DatabaseSync(file);
const row = db.prepare("select Settings from ModelerSettings where Version = ?").get(version);
if (!row) throw new Error(`no settings row for Studio Pro ${version}`);
const parsed = JSON.parse(row.Settings);
// Studio Pro keys the entry by the path it opened the app with; match it the way Windows compares paths
const key = Object.keys(parsed.ProjectSpecificSettings ?? {}).find((k) => path.resolve(k).toLowerCase() === path.resolve(mpr).toLowerCase());
// an app Studio Pro has never opened has no entry yet: nothing to set, and exit 3 lets the caller go on and say so
if (!key) {
  db.close();
  // an entry for an app file of the same name under another spelling of its path (a short name, a junction) would never
  // match, and "next time" would never come: say so rather than go on with the wrong configuration
  const alike = Object.keys(parsed.ProjectSpecificSettings ?? {}).filter((k) => path.basename(k).toLowerCase() === path.basename(mpr).toLowerCase());
  if (alike.length) throw new Error(`Studio Pro ${version} has no settings under ${mpr}, but has some for ${alike.join(", ")}; if that's this app under another path, open it by the path Studio Pro uses; nothing written`);
  console.log(`NOT SET: Studio Pro ${version} has never opened ${mpr}, so there's no run configuration to set yet: this launch uses Studio Pro's default, and the next launch sets '${name}'`);
  process.exit(3);
}
const before = parsed.ProjectSpecificSettings[key].ActiveConfigurationID;
if (before !== id) {
  // the entry's own ActiveConfigurationID: the first one after the entry's key, and checked below to be that one
  const at = row.Settings.indexOf(`${JSON.stringify(key)}:{`);
  const rest = row.Settings.slice(at);
  const m = /"ActiveConfigurationID":"[^"]*"/.exec(rest);
  if (at < 0 || !m) throw new Error(`couldn't find ${mpr}'s ActiveConfigurationID in the ${version} row; nothing written`);
  const updated = row.Settings.slice(0, at) + rest.slice(0, m.index) + `"ActiveConfigurationID":"${id}"` + rest.slice(m.index + m[0].length);
  // refuse to write anything but exactly that one change
  const check = JSON.parse(updated);
  parsed.ProjectSpecificSettings[key].ActiveConfigurationID = id;
  if (JSON.stringify(check) !== JSON.stringify(parsed)) throw new Error(`the change would have touched more than ${mpr}'s ActiveConfigurationID; nothing written`);
  const n = db.prepare("update ModelerSettings set Settings = ? where Version = ?").run(updated, version).changes;
  if (n !== 1) throw new Error(`update touched ${n} rows`);
}
const after = JSON.parse(db.prepare("select Settings from ModelerSettings where Version = ?").get(version).Settings).ProjectSpecificSettings[key].ActiveConfigurationID;
db.close();
console.log(JSON.stringify({ version, app: key, configuration: name, before, after, backup }));
if (after !== id) process.exit(1);
