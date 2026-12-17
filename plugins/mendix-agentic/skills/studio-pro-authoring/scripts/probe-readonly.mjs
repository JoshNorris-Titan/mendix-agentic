// Read-only part of the connection re-test: nothing here changes the app.
//   node probe-readonly.mjs <port> <writableModule>
// Prints, per probe, the call and the first part of the answer. The document reads go through lib/mcp.mjs readDocument
// and say how the connection took them: depth accepted, depth refused (its own words) and read path by path, or a script.
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { probeRead } from "./lib/probe-read.mjs";

const [port, mod = "MyFirstModule"] = process.argv.slice(2);
const call = path.join(path.dirname(fileURLToPath(import.meta.url)), "mcp-call.mjs");
const run = (tool, args) => {
  try {
    return execFileSync("node", [call, port, tool, JSON.stringify(args)], { encoding: "utf8", timeout: 180000 }).trim();
  } catch (e) {
    return `CALL FAILED ${String(e.stderr || e.message).split("\n")[0]}`;
  }
};

const probes = [
  ["skills available to the connection", "glob", { pattern: "/skills/**/SKILL.md" }],
  ["version-control status", "read_file", { path: "/version-control/status.json" }],
  ["uncommitted changes", "read_file", { path: "/version-control/changes.json" }],
  ["find snippets", "ped_find_document", { moduleName: mod, documentType: "Pages$Snippet" }],
  ["find layouts (Atlas_Core)", "ped_find_document", { moduleName: "Atlas_Core", documentType: "Pages$Layout" }],
  ["find nanoflows", "ped_find_document", { moduleName: mod, documentType: "Microflows$Nanoflow" }],
  ["snippet / nanoflow / layout create schemas", "ped_get_schema", { elementTypes: ["Pages$Snippet", "Microflows$Nanoflow", "Pages$Layout"] }],
  ["project settings", probeRead, { documentType: "Settings$ProjectSettings", depth: 2 }],
  ["project security", probeRead, { documentType: "Security$ProjectSecurity", depth: 1 }],
  ["navigation", probeRead, { documentType: "Navigation$NavigationDocument", depth: 1 }],
  ["module security methods", "ped_get_schema", { elementTypes: ["Security$ModuleSecurity", "DomainModels$AccessRule"], kind: "element" }],
];

for (const [label, tool, args] of probes) {
  const out = tool === probeRead ? await probeRead(port, args) : run(tool, args);
  console.log(`=== ${label}: ${tool === probeRead ? "readDocument" : tool} ${JSON.stringify(args)}\n${out.slice(0, 1500)}\n`);
}
