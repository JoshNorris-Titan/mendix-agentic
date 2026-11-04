// Is the checkout the current version of the app? Read-only: asks the server for its branch
// head with `git ls-remote` (no fetch, nothing written into the checkout) and lists uncommitted
// model files.
//   node checkout-current.mjs
// Exit 0 current (or only ahead), 1 behind the server, 2 the server couldn't be asked.
// The same check runs by itself before a session's first model write (hooks/model-preflight.mjs).
import path from "node:path";
import { findWorkspace, readProject } from "./lib/workspace.mjs";
import { checkoutCurrent, describe, whenBehind } from "./lib/checkout.mjs";

const root = findWorkspace();
if (!root) {
  console.error("No .claude/mendix-project.json found from here up.");
  process.exit(2);
}
const project = readProject(root);
const dir = path.resolve(root, project.checkout || "app");
const r = checkoutCurrent(dir);
console.log(`== ${project.name || root}: ${r.branch || "?"} at ${(r.local || "?").slice(0, 7)}`);
console.log(`  ${describe(r)}`);
if (r.dirty.length) {
  console.log(`  --    ${r.dirty.length} uncommitted change(s) on disk:`);
  for (const d of r.dirty.slice(0, 8)) console.log(`          ${d}`);
} else if (r.local) console.log("  ok    no uncommitted changes on disk");
if (r.status === "behind") console.log(`  This project ${whenBehind(project) === "stop" ? "stops" : "only warns"} on a checkout behind the server (preflight.whenBehind).`);
process.exit(r.status === "behind" ? 1 : r.status === "unreachable" ? 2 : 0);
