// PreToolUse on Studio Pro writes that name things: ped_create_document,
// ped_update_document, pg_patch_page.
//
// Applies the rules marked "hook": true in rules/naming.json to the names a write creates or
// renames, and refuses the write with the rule's id when one breaks. Only simple name rules
// run here (decision scope.6); the reviewer applies the rest from the same file.
//
// Fails OPEN: a payload it cannot read, a rules file it cannot load, or a shape it does not
// know lets the write through. It must never block a write it does not understand.
//
// What it can see on 11.15:
//   ped_create_document   documents[].{documentType, moduleName, documentName}
//   ped_update_document   set on "/name" (rename); domain model adds of entities and attributes
//   pg_patch_page         the page name, when the patch replaces the page root (create)
// It cannot see nanoflows, attribute renames (the type is not in the payload) or widget names.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MCP_PREFIX, readEvent, projectDir, loadProject, reply } from "./lib.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const RULES_FILE = path.join(HERE, "..", "rules", "naming.json");

// The rule set a project names in `naming.rules` (SPB-109): "starter" is the suite's own file above;
// anything else is a rules file in the same shape, relative to the workspace. None named: null, no check.
export function projectRules(project) {
  const name = project && project.naming && project.naming.rules;
  if (!name) return null;
  return loadRules(name === "starter" ? RULES_FILE : path.resolve(project.workspace, name));
}

export function loadRules(file = RULES_FILE) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

const TARGET_BY_TYPE = {
  "Microflows$Microflow": "microflow",
  "Enumerations$Enumeration": "enumeration",
  "Constants$Constant": "constant",
  "Pages$Page": "page",
};

const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
const str = (v) => (typeof v === "string" && v.trim() ? v.trim() : null);

// One rule against one name. Returns a sentence when the name breaks it, else null.
// Exemptions are module-qualified ("Core.Entry"); a bare name is still honoured.
function breaks(rule, name, module) {
  if (Array.isArray(rule.exempt) && (rule.exempt.includes(name) || rule.exempt.includes(`${module}.${name}`))) return null;
  if (Array.isArray(rule.forbidPrefix)) {
    const hit = rule.forbidPrefix.find((p) => name.startsWith(p));
    if (hit) return `must not start with ${hit}`;
  }
  if (Array.isArray(rule.requirePrefix) && rule.requirePrefix.length) {
    const ok = rule.requirePrefix.some(
      (p) => name.startsWith(p) && (!rule.nextCharUpper || /^[A-Z0-9_]/.test(name.slice(p.length))),
    );
    if (!ok) return `must start with ${rule.requirePrefix.join(", ")}${rule.nextCharUpper ? " followed by a capital" : ""}`;
  }
  if (Array.isArray(rule.requireSuffix) && rule.requireSuffix.length) {
    if (!rule.requireSuffix.some((s) => name.endsWith(s))) return `must end with ${rule.requireSuffix.join(", ")}`;
  }
  return null;
}

// The named things a write creates or renames: [{target, module, name, label}].
export function namedThings(toolName, input) {
  const tool = toolName.startsWith(MCP_PREFIX) ? toolName.slice(MCP_PREFIX.length) : toolName;
  const out = [];
  if (!isObj(input)) return out;

  if (tool === "ped_create_document" && Array.isArray(input.documents)) {
    for (const d of input.documents) {
      if (!isObj(d)) continue;
      const target = TARGET_BY_TYPE[d.documentType];
      const module = str(d.moduleName);
      if (!target || !module) continue;
      const names = new Set([str(d.documentName), isObj(d.documentContent) ? str(d.documentContent.name) : null].filter(Boolean));
      for (const n of names) out.push({ target, module, name: n, label: `${module}.${n}` });
    }
  } else if (tool === "ped_update_document" && Array.isArray(input.operations)) {
    const docName = str(input.documentName);
    if (!docName) return out;
    const module = docName.split(".")[0];
    const target = TARGET_BY_TYPE[input.documentType];
    for (const op of input.operations) {
      if (!isObj(op) || !isObj(op.operation) || typeof op.path !== "string") continue;
      const { type, value } = op.operation;
      // A rename of the document itself.
      if (target && type === "set" && op.path === "/name" && str(value)) {
        out.push({ target, module, name: str(value), label: `${docName} renamed to ${module}.${str(value)}` });
      }
      if (input.documentType !== "DomainModels$DomainModel" || type !== "add" || !isObj(value)) continue;
      if (op.path === "/entities") {
        const entity = str(value.name) || "(new entity)";
        for (const a of Array.isArray(value.attributes) ? value.attributes : []) {
          if (isObj(a) && isBoolean(a) && str(a.name)) {
            out.push({ target: "booleanAttribute", module, name: str(a.name), label: `attribute ${module}.${entity}.${str(a.name)}` });
          }
        }
      } else if (/^\/entities\/\d+\/attributes$/.test(op.path) && isBoolean(value) && str(value.name)) {
        out.push({ target: "booleanAttribute", module, name: str(value.name), label: `attribute ${str(value.name)} on ${op.path.split("/attributes")[0]}` });
      }
    }
  } else if (tool === "pg_patch_page" && Array.isArray(input.patches)) {
    const module = str(input.moduleName);
    const page = str(input.pageName);
    const createsPage = input.patches.some((p) => isObj(p) && p.op === "replace" && p.path === "");
    if (module && page && createsPage) out.push({ target: "page", module, name: page, label: `page ${module}.${page}` });
  }
  return out;
}

function isBoolean(attr) {
  const t = attr.type;
  return t === "Boolean" || (isObj(t) && t.$Type === "DomainModels$BooleanAttributeType");
}

// Every hook rule broken by this write, as sentences. Empty means let it through.
export function checkNaming(toolName, input, rules) {
  if (!isObj(rules) || !Array.isArray(rules.rules)) return [];
  const modules = rules.scope && Array.isArray(rules.scope.modules) ? rules.scope.modules : null;
  const hookRules = rules.rules.filter((r) => isObj(r) && r.hook === true && r.target);
  const problems = [];
  for (const thing of namedThings(toolName, input)) {
    if (modules && !modules.includes(thing.module)) continue;
    for (const rule of hookRules.filter((r) => r.target === thing.target)) {
      const why = breaks(rule, thing.name, thing.module);
      if (why) problems.push(`${rule.id}: ${thing.label} ${why}. ${rule.message || ""}`.trim());
    }
  }
  return problems;
}

function main() {
  const event = readEvent();
  if (!event) return;
  const project = loadProject(projectDir(event));
  if (!project || !project.naming.rules) return; // not a suite workspace, or no rule set named: no check
  const rules = projectRules(project);
  if (!rules) {
    process.stderr.write(`naming-check: the rule set "${project.naming.rules}" (naming.rules) is not readable; write allowed\n`);
    return;
  }
  const problems = checkNaming(String(event.tool_name || ""), event.tool_input, rules);
  if (!problems.length) return;
  const set = project.naming.rules === "starter" ? `the starter's naming rules (rules/naming.json in the mendix-agentic plugin)` : `the project's naming rules (${project.naming.rules})`;
  reply({
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason:
        `NAMING: this write breaks ${set}. ` +
        `Rename and send it again; nothing was written.\n- ${problems.join("\n- ")}`,
    },
  });
}

const same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
if (process.argv[1] && same(process.argv[1], fileURLToPath(import.meta.url))) {
  try {
    main();
  } catch (e) {
    process.stderr.write(`naming-check: ${e.message}; write allowed\n`);
  }
  process.exit(0);
}
