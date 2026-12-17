// Write part of the connection re-test. Changes the app: everything goes into a throwaway
// module (default ZZ_ConnTest) that Josh deletes in Studio Pro afterwards; the connection has
// no delete tool. Run only with Josh's approval.
//   node probe-writes.mjs <port> <checkoutDir> [module]
// The read-backs go through lib/mcp.mjs readDocument and say how the connection took them (lib/probe-read.mjs).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { probeRead } from "./lib/probe-read.mjs";

const [port, checkout, mod = "ZZ_ConnTest"] = process.argv.slice(2);
const call = path.join(path.dirname(fileURLToPath(import.meta.url)), "mcp-call.mjs");
const run = (tool, args) => {
  try {
    return execFileSync("node", [call, port, tool, JSON.stringify(args)], { encoding: "utf8", timeout: 180000 }).trim();
  } catch (e) {
    return `CALL FAILED ${String(e.stderr || e.message).split("\n")[0]}`;
  }
};
const show = (label, out) => console.log(`=== ${label}\n${out.slice(0, 1200)}\n`);
const mpr = fs.readdirSync(checkout).find((n) => n.toLowerCase().endsWith(".mpr"));
const diskState = () => {
  const units = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); e.isDirectory() ? walk(p) : units.push(fs.statSync(p).mtimeMs); } };
  walk(path.join(checkout, "mprcontents"));
  const gitChanged = execFileSync("git", ["-C", checkout, "status", "--porcelain"], { encoding: "utf8" }).split("\n").filter(Boolean).length;
  return { mprMtime: new Date(fs.statSync(path.join(checkout, mpr)).mtimeMs).toISOString(), newestUnit: new Date(Math.max(...units)).toISOString(), unitCount: units.length, gitChanged };
};

show("disk before", JSON.stringify(diskState()));

// 1. Module
show("1. create module", run("ped_create_module", { moduleName: mod }));

// 2. Microflow: start -> end, then a check filtered to just it
const mf = `${mod}.ZZ_Probe`;
show("2a. create microflow", run("ped_create_document", { documents: [{
  documentType: "Microflows$Microflow", moduleName: mod, documentName: "ZZ_Probe",
  documentContent: { $Type: "Microflows$Microflow", name: "ZZ_Probe", returnType: "Void",
    objects: [{ $Type: "Microflows$StartEvent", x: 100, y: 100 }, { $Type: "Microflows$EndEvent", x: 300, y: 100 }],
    flows: [{ $Type: "Microflows$SequenceFlow", originId: "$id(/objects/0)", destinationId: "$id(/objects/1)", originConnectionSide: "Right", destinationConnectionSide: "Left" }] } }] }));
show("2b. error check (filtered)", run("ped_check_errors", { filters: { documentNamePrefix: mf } }));

// 3. Did it save itself?
show("3a. uncommitted changes (connection)", run("read_file", { path: "/version-control/changes.json" }));
show("3b. disk after (no Ctrl+S)", JSON.stringify(diskState()));

// 4. Snippet and layout
show("4a. create snippet", run("ped_create_document", { documents: [{ documentType: "Pages$Snippet", moduleName: mod, documentName: "ZZ_Snippet", documentContent: { $Type: "Pages$Snippet", name: "ZZ_Snippet", widgets: [] } }] }));
show("4b. create layout", run("ped_create_document", { documents: [{ documentType: "Pages$Layout", moduleName: mod, documentName: "ZZ_Layout", documentContent: { $Type: "Pages$Layout", name: "ZZ_Layout" } }] }));

// 5. Access: add a module role then remove it; add an entity with an access rule then remove the rule
show("5a. add module role", run("ped_update_document", { documentType: "Security$ModuleSecurity", documentName: mod, operations: [{ path: "/moduleRoles", operation: { type: "add", value: { $Type: "Security$ModuleRole", name: "ZZ_Tester" } } }] }));
show("5b. read module security", await probeRead(port, { documentType: "Security$ModuleSecurity", documentName: mod, depth: 2 }));
show("5c. remove module role", run("ped_update_document", { documentType: "Security$ModuleSecurity", documentName: mod, operations: [{ path: "/moduleRoles", operation: { type: "remove", index: 0 } }] }));
show("5d. read module security after remove", await probeRead(port, { documentType: "Security$ModuleSecurity", documentName: mod, depth: 2 }));
show("5e. re-add role for the access rule", run("ped_update_document", { documentType: "Security$ModuleSecurity", documentName: mod, operations: [{ path: "/moduleRoles", operation: { type: "add", value: { $Type: "Security$ModuleRole", name: "ZZ_Tester" } } }] }));
show("5f. add entity with access rule", run("ped_update_document", { documentType: "DomainModels$DomainModel", documentName: mod, operations: [{ path: "/entities", operation: { type: "add", value: { $Type: "DomainModels$Entity", name: "ZZ_Thing", attributes: [{ name: "Label", type: "String" }],
  accessRules: [{ $Type: "DomainModels$AccessRule", moduleRoles: [`${mod}.ZZ_Tester`], allowCreate: false, allowDelete: false, defaultMemberAccessRights: "None" }] } } }] }));
show("5g. read entity access", await probeRead(port, { documentType: "DomainModels$DomainModel", documentName: mod, path: "/entities/0/accessRules", depth: 2 }));
show("5h. remove access rule", run("ped_update_document", { documentType: "DomainModels$DomainModel", documentName: mod, operations: [{ path: "/entities/0/accessRules", operation: { type: "remove", index: 0 } }] }));
show("5i. read entity access after remove", await probeRead(port, { documentType: "DomainModels$DomainModel", documentName: mod, path: "/entities/0/accessRules", depth: 2 }));
show("5j. error check (module)", run("ped_check_errors", { filters: { documentNamePrefix: mod } }));

show("disk at end (no Ctrl+S)", JSON.stringify(diskState()));
