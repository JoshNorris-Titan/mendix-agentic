// Nanoflows with no person and no converting, through the model service (model.mjs). The MCP
// connection can't read or find a nanoflow ("Unknown document type 'Microflows$Nanoflow'"); ped_check_errors can
// check one.
//   show <Module.Nanoflow> [--json]        its objects and flows, one per line (or the whole unit as JSON)
//   new <Module.Nanoflow> [--roles M.R,…]  a nanoflow with a start event, an end event and the flow between them, the
//                                          shape Studio Pro's NanoflowApi made in an earlier spike
// Usage: node nanoflow.mjs [--app <app>] <command> ...   Writes need the build approved. Check with `mx check` and
// ped_check_errors after.
import crypto from "node:crypto";
import { expect, model } from "./model.mjs";

const id = () => crypto.randomUUID();
const args = process.argv.slice(2);
let app = (await import("./approvals.mjs")).cfg.app; // the configured app (the workspace's, config.mjs)
const ai = args.indexOf("--app");
if (ai >= 0) { app = args[ai + 1]; args.splice(ai, 2); }
const opt = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
const m = model(app);

function newNanoflow(name, roles) {
  const start = { $ID: id(), $Type: "Microflows$StartEvent", relativeMiddlePoint: { x: 100, y: 100 }, size: { width: 20, height: 20 } };
  const end = { $ID: id(), $Type: "Microflows$EndEvent", relativeMiddlePoint: { x: 300, y: 100 }, size: { width: 20, height: 20 }, returnValue: "", documentation: "" };
  return {
    $ID: id(), $Type: "Microflows$Nanoflow", name, documentation: "", excluded: false, exportLevel: "Hidden", markAsUsed: false,
    returnVariableName: "", allowedModuleRoles: roles, useListParameterByReference: true,
    microflowReturnType: { $ID: id(), $Type: "DataTypes$VoidType" },
    objectCollection: { $ID: id(), $Type: "Microflows$MicroflowObjectCollection", objects: [start, end] },
    flows: [{ $ID: id(), $Type: "Microflows$SequenceFlow", origin: start.$ID, destination: end.$ID, originConnectionIndex: 1, destinationConnectionIndex: 3,
      line: { $ID: id(), $Type: "Microflows$BezierCurve", originControlVector: { width: 0, height: 0 }, destinationControlVector: { width: 0, height: 0 } },
      caseValues: [], isErrorHandler: false }],
  };
}

function summary(u) {
  const name = new Map(u.objectCollection.objects.map((o, i) => [o.$ID, `${o.$Type.replace("Microflows$", "")}#${i + 1}`]));
  return [
    `${u.$QualifiedName ?? u.name}: returns ${u.microflowReturnType.$Type.replace("DataTypes$", "")}, roles [${u.allowedModuleRoles.join(", ")}]`,
    ...u.objectCollection.objects.map((o) => `  object ${name.get(o.$ID)} at (${o.relativeMiddlePoint.x},${o.relativeMiddlePoint.y})`),
    ...u.flows.map((f) => `  flow ${name.get(f.origin) ?? f.origin} -> ${name.get(f.destination) ?? f.destination}`),
  ].join("\n");
}

const [cmd, a] = args;
try {
  if (cmd === "show") {
    const u = await m.byName("Microflows$Nanoflow", a);
    console.log(args.includes("--json") ? JSON.stringify(u, null, 1) : summary(u));
  } else if (cmd === "new") {
    const [mod, name] = a.split(".");
    const roles = (opt("roles") ?? "").split(",").filter(Boolean);
    await m.requireRoles(roles);
    const unit = newNanoflow(name, roles);
    await m.create(unit, mod);
    const got = await m.byName("Microflows$Nanoflow", a);
    expect(`${a}'s objects`, got.objectCollection.objects.map((o) => o.$Type), unit.objectCollection.objects.map((o) => o.$Type));
    expect(`${a}'s flows`, got.flows.length, 1);
    expect(`${a}'s roles`, got.allowedModuleRoles, roles);
    console.log(`created ${a} (${got.$ID})`);
  } else {
    throw new Error("Usage: see the header of nanoflow.mjs");
  }
} catch (e) { console.error(e.message); process.exit(1); }
