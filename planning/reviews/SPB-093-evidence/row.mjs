// Prints Studio Pro <version>'s row of Settings.sqlite in brief: the MCP port, and per app (ProjectSpecificSettings) the
// active run configuration id. Read-only.
import { DatabaseSync } from "node:sqlite";
const v = process.argv[2] || "11.15.0";
const db = new DatabaseSync(process.env.LOCALAPPDATA + "\\Mendix\\Settings.sqlite", { readOnly: true });
const row = db.prepare("select Settings from ModelerSettings where Version = ?").get(v);
db.close();
const s = JSON.parse(row.Settings);
const psp = s.ProjectSpecificSettings ?? s.projectSpecificSettings;
const apps = {};
if (psp && typeof psp === "object") for (const [k, val] of Object.entries(psp)) apps[k] = val?.ActiveConfigurationID ?? val?.activeConfigurationId ?? Object.keys(val ?? {}).slice(0, 6);
console.log(JSON.stringify({ at: new Date().toISOString(), version: v, McpServerPort: s.McpServerPort, McpServerEnabled: s.McpServerEnabled ?? s.EnableMcpServer, apps, keys: Object.keys(s).length }));
