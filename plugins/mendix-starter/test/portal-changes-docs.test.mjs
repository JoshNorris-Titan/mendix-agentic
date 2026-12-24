// SPB-290: the environments step says which of the suite's skills makes a Portal change, and what stays Josh's.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), suite = path.join(root, "..", "mendix-agentic");
const read = (...p) => fs.readFileSync(path.join(root, "skills", "new-mendix-project", ...p), "utf8").replace(/\s+/g, " ");

test("environments.md points to the Portal skills, which exist, and no longer says every change is Josh's", () => {
  const t = read("reference", "environments.md");
  assert.doesNotMatch(t, /Portal changes are always Josh's/);
  for (const s of ["cloud-environment", "cloud-deploy", "portal-project", "portal-access"]) { assert.ok(t.includes(`mendix-agentic:${s}`), s); assert.ok(fs.existsSync(path.join(suite, "skills", s, "SKILL.md")), s); }
});

test("what still takes his typed yes, and what no skill does, is said", () => {
  const t = read("reference", "environments.md");
  assert.match(t, /A yes Josh types himself\*\* is still needed for every change to Production or the whole company .*anything that destroys data and any change to people's access/);
  assert.match(t, /what no skill does: HTTP headers, path access restrictions, custom domains, alert recipients, environment variables, the admin password and restoring a backup/);
  assert.match(t, /Never use Mendix's hosted deploy MCP server/);
  assert.match(read("templates", "environments.md"), /`mendix-agentic:cloud-environment`; Production waits for a yes he types/);
});
