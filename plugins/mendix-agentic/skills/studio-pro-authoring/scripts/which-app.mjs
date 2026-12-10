// Which app is this session's Studio Pro connection serving? Proven from outside the app;
// nothing is written into the checkout.
//   node which-app.mjs            the workspace found from the current folder
// Exit 0 proven, 1 another app (never write), 2 not proven (not open, or a fact unreadable).
// The same check runs by itself before a session's first model write (hooks/model-preflight.mjs).
import path from "node:path";
import { findWorkspace, readProject } from "./lib/workspace.mjs";
import { proveApp, portOwner, NETSH_SLOW_MS } from "./lib/app-identity.mjs";
import { connect } from "./lib/mcp.mjs";

const root = findWorkspace();
if (!root) {
  console.error("No .claude/mendix-project.json found from here up.");
  process.exit(2);
}
const project = readProject(root);
let mcp = null;
const id = project.identity || {};
if ((id.modules && id.modules.length) || (id.marker && id.marker.path)) {
  try { mcp = await connect(project.mcpPort); } catch (e) { console.log(`--    connection on port ${project.mcpPort} did not answer: ${e.message}`); }
}
// the listener table can be slow to read (about 25 s on studio-box): give it time here, where nothing waits on a hook
const r = await proveApp(project, { mcp, owner: (port) => portOwner(port, undefined, NETSH_SLOW_MS) });
console.log(`== ${project.name || root}: ${project.checkoutDir}`);
for (const l of r.lines) console.log(`  ${l}`);
console.log(r.status === "proven" ? "PROVEN" : r.status === "wrong" ? "WRONG APP: do not write" : "NOT PROVEN");
process.exit(r.status === "proven" ? 0 : r.status === "wrong" ? 1 : 2);
