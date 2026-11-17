// SPB-030 runtime proof scaffolding: a microflow that imports a sample JSON message through an import mapping and
// exports it back through an export mapping, logging both texts, for a copy's app to run at start-up. Proof copies
// only. The JSON structure, entities and mappings come from the suite's own json.mjs (under a plan approval); this
// script only writes the test flow, through the copy's model service (planning/tools/copy-client.mjs).
//   node prove-json-roundtrip.mjs <app> flow  <Module> <sample.json> --import <Module.IMM> --export <Module.EMM> --root <Module.Entity>
//        [--persist <Module.Entity>]   also store both texts in that stored entity (attributes InText, OutText)
//   node prove-json-roundtrip.mjs <app> check <runtime log or database log>   compares JSONPROOF-IN and -OUT as JSON
// The flow is <Module>.ASU_JsonRoundTrip (returns true, for after-startup).
import fs from "node:fs";
import crypto from "node:crypto";
import { copyClient } from "./copy-client.mjs";

const [app, cmd, ...rest] = process.argv.slice(2);
const opt = (n) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : undefined; };
const id = () => crypto.randomUUID();
const ids = (v) => Array.isArray(v) ? v.map(ids) : v && typeof v === "object" ? { ...Object.fromEntries(Object.entries(v).map(([k, x]) => [k, ids(x)])), ...(v.$Type && !v.$ID && { $ID: id() }) } : v;
const quote = (s) => `'${String(s).replace(/'/g, "''")}'`;

if (cmd === "flow") {
  const [mod, sampleFile] = rest;
  const sample = JSON.stringify(JSON.parse(fs.readFileSync(sampleFile, "utf8")));
  const m = copyClient(app);
  const act = (action, x) => ({ $ID: id(), $Type: "Microflows$ActionActivity", action: { errorHandlingType: "Rollback", ...action }, relativeMiddlePoint: { x, y: 200 }, size: { width: 120, height: 60 },
    disabled: false, caption: "", autoGenerateCaption: true, backgroundColor: "Default", documentation: "" });
  const log = (label, variable, x) => act({ $Type: "Microflows$LogMessageAction", level: "Info", node: "'JsonProof'", includeLatestStackTrace: false,
    messageTemplate: { $Type: "Microflows$StringTemplate", text: `${label} {1}`, arguments: [{ $Type: "Microflows$TemplateArgument", expression: `$${variable}` }] } }, x);
  const objects = [
    { $ID: id(), $Type: "Microflows$StartEvent", relativeMiddlePoint: { x: 100, y: 200 }, size: { width: 20, height: 20 } },
    act({ $Type: "Microflows$CreateVariableAction", variableType: { $Type: "DataTypes$StringType" }, variableName: "Input", initialValue: quote(sample) }, 250),
    act({ $Type: "Microflows$ImportXmlAction", xmlDocumentVariableName: "Input", isValidationRequired: false,
      resultHandling: { $Type: "Microflows$ResultHandling", storeInVariable: true, outputVariableName: "Root", variableType: { $Type: "DataTypes$ObjectType", entity: opt("root") },
        importMappingCall: { $Type: "Microflows$ImportMappingCall", mapping: opt("import"), objectHandlingBackup: "Create", commit: "No", mappingArgumentVariableName: "",
          range: { $Type: "Microflows$ConstantRange", singleObject: true }, contentType: "Json", forceSingleOccurrence: false } } }, 400),
    act({ $Type: "Microflows$ExportXmlAction", isValidationRequired: false,
      resultHandling: { $Type: "Microflows$MappingRequestHandling", mapping: opt("export"), mappingArgumentVariableName: "Root", contentType: "Json" },
      outputMethod: { $Type: "Microflows$VariableExport", outputVariableName: "Output" } }, 550),
    log("JSONPROOF-IN", "Input", 700),
    log("JSONPROOF-OUT", "Output", 850),
    // --persist <Module.Entity>: also store both texts, tagged, in a stored record (InText, OutText). On 11.12.x the
    // app log isn't readable outside Studio Pro, but the built-in database writes each insert as SQL text to disk
    ...(opt("persist") ? [act({ $Type: "Microflows$CreateObjectAction", entity: opt("persist"), outputVariableName: "Proof", commit: "Yes", refreshInClient: false,
      items: [["InText", "Input", "JSONPROOF-IN"], ["OutText", "Output", "JSONPROOF-OUT"]].map(([attr, v, tag]) => ({ $Type: "Microflows$MemberChange", attribute: `${opt("persist")}.${attr}`, association: "", type: "Set", value: `'${tag} ' + $${v}` })) }, 925)] : []),
    { $ID: id(), $Type: "Microflows$EndEvent", relativeMiddlePoint: { x: 1050, y: 200 }, size: { width: 20, height: 20 }, returnValue: "true", documentation: "" },
  ];
  const flows = objects.slice(1).map((o, i) => ({ $Type: "Microflows$SequenceFlow", origin: objects[i].$ID, destination: o.$ID, originConnectionIndex: 1, destinationConnectionIndex: 3,
    isErrorHandler: false, caseValues: [], line: { $Type: "Microflows$BezierCurve", originControlVector: { width: 0, height: 0 }, destinationControlVector: { width: 0, height: 0 } } }));
  const unit = ids({ $Type: "Microflows$Microflow", name: "ASU_JsonRoundTrip", documentation: "SPB-030 proof: JSON import then export, both logged. Safe to delete.",
    objectCollection: { $Type: "Microflows$MicroflowObjectCollection", objects }, flows, microflowReturnType: { $Type: "DataTypes$BooleanType" },
    microflowActionInfo: null, workflowActionInfo: null, concurrencyErrorMessage: { $Type: "Texts$Text", translations: [{ $Type: "Texts$Translation", languageCode: "en_US", text: "" }] },
    excluded: false, exportLevel: "Hidden", markAsUsed: false, returnVariableName: "", applyEntityAccess: false, allowedModuleRoles: [], allowConcurrentExecution: true,
    concurrencyErrorMicroflow: "", url: "", urlSearchParameters: [] });
  const r = await m.create(unit, mod);
  console.log(`created ${r.$QualifiedName ?? `${mod}.ASU_JsonRoundTrip`}`);
} else if (cmd === "check") {
  const raw = fs.readFileSync(rest[0], "utf8");
  // a database log line is SQL: undo its doubled quotes and \uXXXX escapes (the app log has neither)
  const text = raw.includes("INSERT INTO") ? raw.replace(/''/g, "'").replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16))) : raw;
  // the JSON value right after "<tag> " at position at: its matching closing bracket, minding strings; it must start
  // right there with { or [ (an empty export never borrows a later value)
  const valueAt = (at, tag) => {
    const s = text.slice(at + tag.length + 1);
    if (!/^[{[]/.test(s)) return null;
    let depth = 0, inStr = false, esc = false;
    for (let j = 0; j < s.length; j++) {
      const c = s[j];
      if (inStr) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === '"') inStr = false; continue; }
      if (c === '"') inStr = true; else if (c === "{" || c === "[") depth++; else if (c === "}" || c === "]") { depth--; if (depth === 0) return s.slice(0, j + 1); }
    }
    return null;
  };
  // one run's pair: the last OUT, and the last IN before it
  const outAt = text.lastIndexOf("JSONPROOF-OUT "), inAt = outAt < 0 ? -1 : text.lastIndexOf("JSONPROOF-IN ", outAt);
  const out = outAt < 0 ? null : valueAt(outAt, "JSONPROOF-OUT"), inn = inAt < 0 ? null : valueAt(inAt, "JSONPROOF-IN");
  if (!inn || !out) { console.log(`NOT FOUND: in=${!!inn} out=${!!out}`); process.exit(1); }
  // keys in any order; numbers compared as written (a Long above 2^53 stays exact); a date-time by the moment it means
  const exact = (t) => JSON.parse(t.replace(/(?<=[:,\[]\s*)(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)(?=\s*[,\]}])/g, '{"#n":"$1"}'));
  const sortKeys = (v) => Array.isArray(v) ? v.map(sortKeys) : v && typeof v === "object" ? ("#n" in v && Object.keys(v).length === 1 ? `#${Number.isSafeInteger(Number(v["#n"])) || /[.eE]/.test(v["#n"]) ? Number(v["#n"]) : v["#n"]}` : Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])])))
    : typeof v === "string" && /^\d{4}-\d\d-\d\dT/.test(v) && !Number.isNaN(Date.parse(v)) ? `@${Date.parse(v)}` : v;
  const a = sortKeys(exact(inn)), b = sortKeys(exact(out));
  const same = JSON.stringify(a) === JSON.stringify(b);
  console.log(`in:  ${inn}\nout: ${out}\nsame JSON: ${same}`);
  process.exit(same ? 0 : 1);
} else { console.error("usage: see the header"); process.exit(2); }
process.exit(0);
