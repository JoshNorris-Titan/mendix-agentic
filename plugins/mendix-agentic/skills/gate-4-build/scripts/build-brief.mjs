// The build brief: which documents model-builder subagents may write. hooks/builder-scope.mjs
// refuses a builder's write to anything else.
//   node build-brief.mjs set <Module.Document | Module> ...   replace the list (a module name is its domain model)
//   node build-brief.mjs add <Module.Document | Module> ...   add to it (a deviation the parent accepted)
//   node build-brief.mjs show
//   node build-brief.mjs clear                                when the build is done
import fs from "node:fs";
import path from "node:path";
import { findWorkspace } from "../../studio-pro-authoring/scripts/lib/workspace.mjs";

const [cmd, ...names] = process.argv.slice(2);
const root = findWorkspace();
if (!root) { console.error("No .claude/mendix-project.json found from here up."); process.exit(2); }
const dir = path.join(root, ".claude", "state");
const file = path.join(dir, "build-brief.json");
const read = () => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; } };
const write = (documents) => {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ at: new Date().toISOString(), documents }, null, 2));
  console.log(`brief: ${documents.join(", ") || "(empty)"}`);
};
const valid = (n) => /^[A-Za-z_]\w*(\.[A-Za-z_]\w*)?$/.test(n);

if ((cmd === "set" || cmd === "add") && names.length) {
  const bad = names.filter((n) => !valid(n));
  if (bad.length) { console.error(`not a document name: ${bad.join(", ")} (Module.Document, or Module for its domain model)`); process.exit(2); }
  const cur = cmd === "add" ? (read() || { documents: [] }).documents : [];
  write([...new Set([...cur, ...names])]);
} else if (cmd === "show") {
  const b = read();
  console.log(b ? `brief (${b.at}): ${b.documents.join(", ")}` : "no brief");
} else if (cmd === "clear") {
  try { fs.unlinkSync(file); } catch {}
  console.log("brief cleared");
} else {
  console.error("usage: build-brief.mjs set|add <names...> | show | clear");
  process.exit(2);
}
