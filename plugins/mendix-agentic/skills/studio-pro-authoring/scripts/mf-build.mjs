#!/usr/bin/env node
// Build the payloads for a new microflow from a small spec, the way every Ameristar Orion X
// flow was built on 11.15.0: an outline create, then the deferred properties as set operations,
// then nested lists one add per array per call. It never writes to the model (sending is yours); a spec with a queued call
// also reads the called microflow's return type over the connection (SPB-099).
//
//   node mf-build.mjs --spec flow.json [--out <dir>] [--version 11.12.2] [--mcp-port 7790]
//              (--mcp-port, or the workspace's mcpPort, and Studio Pro open: only for a spec with a queued call)
//   node mf-build.mjs --spec flow.json --compare [--mcp-port 7790]
//
// --out      writes <dir>/outline.json (the ped_create_document arguments) and <dir>/ops.json
//            (an array of ped_update_document arguments: send them in order, one call each,
//            re-reading before the first). Without --out both are printed.
// --version  the Studio Pro version the payloads are for (else the workspace's studioProVersion). It picks the
//            return type's shape: an object or a string, by the version's returnType (SPB-055); and positions: relativeMiddlePoint
//            on 11.12.2 and 11.12.6, x and y on 11.15.0 (SPB-056, SPB-134). A version with no row in
//            lib/studio-pro-versions.mjs is asked whether it takes scripts; if not, it is refused, exit 2, and
//            --version with a proven one builds that one's shape. On 11.12.2 a retrieve with a range
//            is refused, exit 2 (SPB-134: the connection can't set one there).
// --compare  reads the existing document over the connection (read-only) and reports every
//            place it differs from what the spec would build. Use it to prove a spec, or to
//            check a finished flow against its spec. 11.12 and 11.15 only.
//
// On Studio Pro 11.17 (--version 11.17.0, or the workspace's) the connection takes Lisp scripts (lisp_run_script),
// and a new flow is two scripts, both sent by you (lib/mf-lisp.mjs says why):
//   node mf-build.mjs --spec flow.json [--out dir]            create.lisp: the outline (parameters, objects, flows);
//                                                             Studio Pro lays it out
//   node mf-build.mjs --spec flow.json --update [--out dir] [--mcp-port p]
//                                                             reads the created flow (read-only) and writes update.lisp:
//                                                             every action, condition and return value in one update,
//                                                             then check-errors on the flow
//
// Spec: { name, module, folder, documentation, params: [{name, type, entity?}], returnType,
//         returnEntity?, returnValue?, roles?: ["Module.Role"], steps: [...] }
// Steps (expressions are Mendix expressions; text fields are plain text):
//   {kind:"report", message}                         UnitTesting.ReportStep
//   {kind:"assert", name, expression, failure, stop?} UnitTesting.AssertUsingExpression
//                                                     (failure is an expression, quote text)
//   {kind:"call", microflow, args:{Param: expr}, out?, queue?: "Module.Queue", retry?: {...}}
//                                                     retry (queued calls only): {kind:"fixed", retries?, interval?,
//                                                     unit?} or {kind:"exponential", retries?, initial?, max?, unit?};
//                                                     unit is seconds|minutes|hours. Defaults are Studio Pro's.
//                                                     A queued call's microflow must return Nothing (CE7033) and a
//                                                     queued call takes no out: mf-build reads each one over the
//                                                     connection (--mcp-port, else the workspace's mcpPort) and
//                                                     refuses before writing (SPB-099), even for the outline or
//                                                     11.17's create.lisp. Proven on 11.12.2 too (SPB-134).
//   {kind:"retrieve", entity, xpath?, out, first?, range?:{offset, limit}, sort?:[{attribute, order}]}
//                                                     (no range on 11.12.2: refused there, exit 2; SPB-134)
//   {kind:"retrieve", from, association, out}        by association
//   {kind:"create", entity, out, commit?:"Yes"|"No", items:{Attr: expr}}
//   {kind:"change", variable, entity?, items:{Attr: expr}, commit?, refresh?}
//   {kind:"commit", variable, events?}  {kind:"delete", variable}  {kind:"count", list, out}
//   {kind:"log", level?, node, text, args?:[expr]}   text uses {1}, {2} for args
//   {kind:"var", name, type, value}  {kind:"set", variable, value}
//   {kind:"split", expression, caption?, then:[steps], else:[steps]}  boolean split; a branch
//                                                     that does not end merges back
//   {kind:"end", value?}                              an end event (ends its branch)
// An attribute without a dot is qualified with the step's entity.
//
// The 11.15 rules this follows (studio-pro-authoring/reference/microflows.md):
// - the create sends shells only (activities, splits, ends, parameters, flows);
// - every action, split condition, return value and the documentation is a set in call 1;
// - a retrieve's range is set, and its sort items and a log's template arguments are added,
//   in later calls (refused or dropped when nested in the action);
// - never more than one add to the same array in one call.
// Every step kind, splits and merges included, is proven on 11.12.6 and 11.15.0 (SPB-056,
// planning/tools/prove-mf-build-steps.mjs), and on 11.12.2 (SPB-134) except a retrieve's range: 11.12.2's retrieve
// constructor gives the source a ConstantRange (all objects) that the connection can't replace or clear ("Cannot set
// element-valued property 'range': it already has a non-null value"; a range inside the constructor is dropped, and a
// whole RetrieveAction element turns into an empty by-association retrieve), so mf-build refuses a range there.
// Exit codes: 0 built (or compare matched); 1 compare found differences; 2 bad spec or usage, NO PORT, NO CONNECTION,
// a REFUSED queued call, NOT READABLE, or CAN'T BUILD / a half-finished flow on 11.17.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { findWorkspace, readProject, parseArgs } from "./lib/workspace.mjs";
import { connect, readDocument, readDocumentFull, readProperties } from "./lib/mcp.mjs";
import { createScript, finishScript, idsFromRead, updateScript } from "./lib/mf-lisp.mjs";
import { fact, factsFor, listed, release as releaseOf, versionsWith } from "../../../lib/studio-pro-versions.mjs";
import { queuedCalls, queuedCallProblems } from "./lib/mf-queue-check.mjs";

const { opts } = parseArgs(process.argv.slice(2), ["compare", "update"]);
function stop(code, msg) { console.log(msg); process.exit(code); }
if (!opts.spec) stop(2, "usage: node mf-build.mjs --spec flow.json [--out dir] | --compare [--mcp-port p]");
let spec;
try { spec = JSON.parse(readFileSync(String(opts.spec), "utf8")); } catch (e) { stop(2, `BAD SPEC: ${e.message}`); }
for (const k of ["name", "module", "steps"]) if (!spec[k]) stop(2, `BAD SPEC: "${k}" is required.`);

const quote = (s) => `'${String(s).replace(/'/g, "''")}'`;
const qualify = (attr, entity) => (String(attr).includes(".") ? attr : `${entity}.${attr}`);

// ---- Actions (the shapes that built Ameristar's flows with zero errors) ---------------------
// a queued call's retry, the shapes 11.12.6 and 11.15.0 both accept (SPB-051)
function retryOf(r) {
  const unit = { seconds: "Seconds", minutes: "Minutes", hours: "Hours" }[r.unit ?? "seconds"];
  if (!unit) stop(2, "BAD SPEC: a retry's unit is seconds, minutes or hours.");
  // the same checks as jobs.mjs queue-use: whole numbers, 1 or more
  const whole = (k, v, d) => { if (v === undefined) return d; if (!Number.isInteger(v) || v < 1) stop(2, `BAD SPEC: a retry's ${k} is a whole number, 1 or more.`); return v; };
  if (r.kind === "fixed") {
    if (r.initial !== undefined || r.max !== undefined) stop(2, "BAD SPEC: initial and max are for an exponential retry; a fixed retry has interval.");
    return { $Type: "Queues$QueueFixedRetry", retries: whole("retries", r.retries, 3), interval: whole("interval", r.interval, 10), intervalType: unit };
  }
  if (r.kind === "exponential") {
    if (r.interval !== undefined) stop(2, "BAD SPEC: interval is for a fixed retry; an exponential retry has initial and max.");
    const x = { $Type: "Queues$QueueExponentialRetry", retries: whole("retries", r.retries, 10), initialInterval: whole("initial", r.initial, 1), maximumInterval: whole("max", r.max, 86400), intervalType: unit };
    if (x.maximumInterval < x.initialInterval) stop(2, "BAD SPEC: a retry's max can't be less than its initial.");
    return x;
  }
  stop(2, `BAD SPEC: a retry's kind is "fixed" or "exponential".`);
}
function call(mf, args, out, queue, retry) {
  const a = {
    $Type: "Microflows$MicroflowCallAction",
    microflowCall: {
      $Type: "Microflows$MicroflowCall", microflow: mf,
      parameterMappings: Object.entries(args || {}).map(([k, v]) => ({ $Type: "Microflows$MicroflowCallParameterMapping", parameter: `${mf}.${k}`, argument: String(v) })),
    },
  };
  if (retry && !queue) stop(2, `BAD SPEC: the call to ${mf} has a retry but no queue.`);
  // no retry: the key is left out, as before, so --compare still matches flows built without one
  if (queue) a.microflowCall.queueSettings = { $Type: "Queues$QueueSettings", queue, ...(retry ? { retry: retryOf(retry) } : {}) };
  if (out) a.outputVariableName = out; else a.useReturnVariable = false;
  return a;
}
const members = (items, entity) => Object.entries(items || {}).map(([k, v]) => ({ $Type: "Microflows$MemberChange", attribute: qualify(k, entity), value: String(v) }));

function action(s) {
  switch (s.kind) {
    case "report": return call("UnitTesting.ReportStep", { Message: quote(s.message) });
    case "assert": return call("UnitTesting.AssertUsingExpression", { Name: quote(s.name), Expression: s.expression, FailureMessage: s.failure, StopOnFailure: s.stop ? "true" : "false" });
    case "call": return call(s.microflow, s.args, s.out, s.queue, s.retry);
    case "retrieve":
      if (s.association) return { $Type: "Microflows$RetrieveAction", byAssociation: { startVariableName: s.from, association: s.association }, outputVariableName: s.out };
      return { $Type: "Microflows$RetrieveAction", byDatabaseQuery: { entity: s.entity, xPathConstraint: s.xpath || "", takeOnlyFirst: s.first === true }, outputVariableName: s.out };
    case "create": return { $Type: "Microflows$CreateObjectAction", entity: s.entity, outputVariableName: s.out, commit: s.commit || "Yes", items: members(s.items, s.entity) };
    case "change": {
      const a = { $Type: "Microflows$ChangeObjectAction", changeVariableName: s.variable, items: members(s.items, s.entity) };
      if (s.commit) a.commit = s.commit;
      if (s.refresh) a.refreshInClient = true;
      return a;
    }
    case "commit": { const a = { $Type: "Microflows$CommitAction", commitVariableName: s.variable }; if (s.events === false) a.withEvents = false; return a; }
    case "delete": return { $Type: "Microflows$DeleteAction", deleteVariableName: s.variable };
    case "count": return { $Type: "Microflows$AggregateListAction", inputVariableName: s.list, expression: "", function: "Count", outputVariableName: s.out };
    case "log": {
      const a = { $Type: "Microflows$LogMessageAction", node: s.node, messageTemplate: { $Type: "Microflows$StringTemplate", text: s.text || "", arguments: [] } };
      if (s.level && s.level !== "Info") a.level = s.level;
      if (s.stackTrace) a.includeLatestStackTrace = true;
      return a;
    }
    case "var": return { $Type: "Microflows$CreateVariableAction", variableName: s.name, variableType: s.type, initialValue: String(s.value) };
    case "set": return { $Type: "Microflows$ChangeVariableAction", changeVariableName: s.variable, value: String(s.value) };
    default: stop(2, `BAD SPEC: unknown step kind "${s.kind}".`);
  }
}

// ---- Outline: objects, flows, and the deferred operations ----------------------------------
const objects = [];
const flows = [];
const labels = [];
const sets = [];          // call 1: set operations
const follow = [];        // later: { path, op } (set) or adds, one per array per call
let nextLane = 320;
const P = (i) => `/objectCollection/objects/${i}`;

function place(obj, label) {
  objects.push(obj);
  labels.push(label);
  return objects.length - 1;
}
function wire(pending, to, destSide = "Left") {
  // dest on a pending entry wins for its first hop only (the false branch enters from the top).
  for (const p of pending) {
    const f = { $Type: "Microflows$SequenceFlow", originId: `$id(/objects/${p.from})`, destinationId: `$id(/objects/${to})`, originConnectionSide: p.side || "Right", destinationConnectionSide: p.dest || destSide };
    p.dest = undefined;
    if (p.caseValue != null) f.caseValue = { enumerationCase: p.caseValue };
    flows.push(f);
  }
}

place({ $Type: "Microflows$StartEvent", x: 100, y: 200 }, "start");
(spec.params || []).forEach((p, k) => {
  const o = { $Type: "Microflows$MicroflowParameterObject", x: 100 + 70 * k, y: 120, name: p.name, type: p.type };
  if (p.entity) o.entity = p.entity;
  if (p.enumeration) o.enumeration = p.enumeration;
  place(o, `parameter ${p.name}`);
});

function seq(steps, x, y, pending) {
  for (const s of steps) {
    if (!pending.length) stop(2, `BAD SPEC: a step follows an end (${s.kind}).`);
    if (s.kind === "end") {
      const i = place({ $Type: "Microflows$EndEvent", x, y }, `end${s.value ? ` returns ${s.value}` : ""}`);
      wire(pending, i);
      if (s.value) sets.push({ path: `${P(i)}/returnValue`, operation: { type: "set", value: String(s.value) } });
      return { x: x + 150, pending: [] };
    }
    if (s.kind === "split") {
      const i = place({ $Type: "Microflows$ExclusiveSplit", x, y, ...(s.caption ? { caption: s.caption } : {}) }, `split ${s.expression}`);
      wire(pending, i);
      sets.push({ path: `${P(i)}/splitCondition/expression`, operation: { type: "set", value: s.expression } });
      const t = seq(s.then || [], x + 150, y, [{ from: i, side: "Right", caseValue: "true" }]);
      const laneY = nextLane; nextLane += 120;
      // The false branch starts straight below the split, on a lane of its own.
      const e = seq(s.else || [], x, laneY, [{ from: i, side: "Bottom", dest: "Top", caseValue: "false" }]);
      if (!t.pending.length && !e.pending.length) { pending = []; x = Math.max(t.x, e.x); continue; }
      if (!t.pending.length || !e.pending.length) { pending = t.pending.length ? t.pending : e.pending; x = Math.max(t.x, e.x); continue; }
      x = Math.max(t.x, e.x);
      const m = place({ $Type: "Microflows$ExclusiveMerge", x, y }, "merge");
      wire(t.pending, m, "Left");
      wire(e.pending.map((p) => ({ ...p, dest: "Bottom" })), m);
      pending = [{ from: m, side: "Right" }];
      x += 150;
      continue;
    }
    const i = place({ $Type: "Microflows$ActionActivity", x, y }, `${s.kind}${s.out ? ` -> $${s.out}` : ""}`);
    wire(pending, i);
    sets.push({ path: `${P(i)}/action`, operation: { type: "set", value: action(s) } });
    if (s.kind === "retrieve" && s.range) {
      follow.push({ path: `${P(i)}/action/retrieveSource/range`, operation: { type: "set", value: { $Type: "Microflows$CustomRange", offsetExpression: String(s.range.offset ?? "0"), limitExpression: String(s.range.limit) } } });
    }
    for (const so of (s.kind === "retrieve" && s.sort) || []) {
      const item = { $Type: "Microflows$SortItem", attributeRef: { $Type: "DomainModels$AttributeRef", attribute: qualify(so.attribute, s.entity) } };
      if (so.order === "Descending") item.sortOrder = "Descending";
      follow.push({ path: `${P(i)}/action/retrieveSource/sortItemList/items`, operation: { type: "add", value: item } });
    }
    for (const arg of (s.kind === "log" && s.args) || []) {
      follow.push({ path: `${P(i)}/action/messageTemplate/arguments`, operation: { type: "add", value: { $Type: "Microflows$TemplateArgument", expression: String(arg) } } });
    }
    pending = [{ from: i, side: "Right" }];
    x += 150;
  }
  return { x, pending };
}

const main = seq(spec.steps, 250, 200, [{ from: 0, side: "Right" }]);
if (main.pending.length) {
  const i = place({ $Type: "Microflows$EndEvent", x: main.x, y: 200 }, `end${spec.returnValue ? ` returns ${spec.returnValue}` : ""}`);
  wire(main.pending, i);
  if (spec.returnValue) sets.push({ path: `${P(i)}/returnValue`, operation: { type: "set", value: String(spec.returnValue) } });
}
if (spec.documentation) sets.push({ path: "/documentation", operation: { type: "set", value: spec.documentation } });
for (const r of spec.roles || []) follow.push({ path: "/allowedModuleRoles", operation: { type: "add", value: r } });

// The return type's shape depends on the Studio Pro version (SPB-055): 11.15 takes a plain string ("Void") with the
// entity beside it in returnTypeEntity; 11.12.2 and 11.12.6 refuse a string ("/returnType: Expected an object, got
// string") and take {type, entity}. --version, else the workspace's studioProVersion; unset keeps the 11.15 shape.
if (opts.version === true) stop(2, "usage: --version takes a Studio Pro version, e.g. --version 11.12.2");
let version = opts.version;
if (typeof version !== "string") {
  const project = readProject(findWorkspace());
  version = project.studioProVersion;
  // no version is quietly the 11.15 shape, which 11.12.x refuses without an error flag: say so (stderr, so a printed
  // outline stays clean JSON), with any reason the settings file gave
  if (!version) console.error(`NOTE: no Studio Pro version (no --version, no studioProVersion in .claude/mendix-project.json${project.problems?.length ? `; ${project.problems.join("; ")}` : ""}), so the return type is 11.15's string. On 11.12.x pass --version.`);
}
// How this version takes a microflow, from lib/studio-pro-versions.mjs. On a version with no row the connection's own tool
// list says whether it takes scripts (one form). Otherwise the return type and positions can't be known, so nothing is
// built on a guess: --version <a proven one> builds that version's form on purpose. --compare only reads.
const known = !version || !!factsFor(version);
let viaScript = fact(version, "connection") === "script";
if (!known) {
  const port = Number(opts["mcp-port"] || readProject(findWorkspace()).mcpPort);
  let kind = null, why = port ? "" : "no --mcp-port and no mcpPort in .claude/mendix-project.json";
  if (port) try { kind = await (await connect(port, { timeoutMs: 30000 })).kind(); } catch (e) { why = `no connection on port ${port} (${e.message})`; }
  viaScript = kind === "script";
  if (!viaScript && !opts.compare) stop(2, `NOT PROVEN on Studio Pro ${version}${kind ? "" : `, and its connection couldn't be asked what it takes: ${why}`}. ${kind ? "It takes documents, and the form of a return type and a position differs by version" : "Open the app in Studio Pro and run this again"}.${kind ? ` Pass --version ${versionsWith("returnType", "object").at(-1)} or --version ${versionsWith("returnType", "string").at(-1)} to build that version's form: Studio Pro refuses a wrong return type and writes nothing. Then run --compare to see where the objects landed.` : ""} Nothing written.`);
  if (viaScript) console.error(`NOTE: Studio Pro ${version} has no row in lib/studio-pro-versions.mjs; its connection takes scripts, so this is the script form proven on ${listed(versionsWith("connection", "script"))}.`);
}
const objectReturnType = fact(version, "returnType") === "object";
const returnName = typeof spec.returnType === "string" ? spec.returnType : "Void";
// 11.12.2's and 11.12.6's constructors take a position as relativeMiddlePoint {x, y} and ignore x and y, which leaves
// every object at 0,0 (SPB-056 on 11.12.6, SPB-134 on 11.12.2); 11.15 takes x and y.
const release = releaseOf(version); // 11.12.6.12345 is 11.12.6
// 11.12.2's connection can't set a retrieve's range (SPB-134): refuse it before anything is written, rather than build a
// flow whose range call fails part way. --compare only reads, so it still compares.
const ranged = (steps) => (steps || []).flatMap((s) => (s.kind === "split" ? [...ranged(s.then), ...ranged(s.else)] : s.kind === "retrieve" && s.range ? [s] : []));
if (fact(version, "retrieveRange") === false && !opts.compare && ranged(spec.steps).length) {
  stop(2, `CAN'T BUILD on ${release}: ${ranged(spec.steps).map((s) => `the retrieve into $${s.out}`).join(", ")} has a range, and ${release}'s connection can't set one (its retrieve comes with an "all objects" range it won't replace; SPB-134). Leave the range out (or take the first object with first: true) and set the range in Studio Pro. Nothing written.`);
}
const placed = fact(version, "position") === "relativeMiddlePoint" ? objects.map(({ x, y, ...o }) => ({ ...o, relativeMiddlePoint: { x, y } })) : objects;
const content = { $Type: "Microflows$Microflow", name: spec.name, returnType: objectReturnType ? { type: returnName, ...(spec.returnEntity ? { entity: spec.returnEntity } : {}) } : returnName, objects: placed, flows };
if (spec.returnEntity && !objectReturnType) content.returnTypeEntity = spec.returnEntity;

// ---- Queued calls: the called microflow must return Nothing (SPB-099) -----------------------
// The write is accepted and reads back, then mx check fails with CE7033 (SPB-053). Read each called microflow over the
// connection (read-only) and refuse before anything is written. --compare writes nothing, so it doesn't check.
if (!opts.compare && queuedCalls(spec.steps).length) {
  const port = Number(opts["mcp-port"] || readProject(findWorkspace()).mcpPort);
  if (!port) stop(2, "NO PORT: a queued call's microflow must return Nothing (CE7033), and mf-build reads it over the connection to check. Pass --mcp-port or set mcpPort in .claude/mendix-project.json.");
  let client;
  try { client = await connect(port, { timeoutMs: 30000 }); }
  catch (e) { stop(2, `NO CONNECTION on port ${port} (${e.message}): a queued call's microflow must return Nothing (CE7033), and mf-build reads it to check. Open the app in Studio Pro first.`); }
  // by path: 11.15 leaves a Void return type out of a whole read, 11.12.x refuses depth (SPB-056)
  const problems = await queuedCallProblems(spec, async (name) => ({ microflowReturnType: (await readProperties(client, "Microflows$Microflow", name, ["/microflowReturnType"]))["/microflowReturnType"] }));
  if (problems.length) stop(2, problems.map((p) => `REFUSED   ${p}`).join("\n") + "\nNothing written.");
}

// ---- A connection that takes scripts (11.17) ------------------------------------------------
if (viaScript) {
  if (opts.compare) stop(2, "--compare reads the 11.15 shapes; on a script connection check the flow with check-errors and read it with (read (Microflows$Microflow Module.Name :depth 8)).");
  const write = (file, text, what) => {
    if (opts.out) { mkdirSync(String(opts.out), { recursive: true }); writeFileSync(join(String(opts.out), file), text); console.log(`${what.padEnd(9)} ${join(String(opts.out), file)}`); }
    else console.log(text);
  };
  try {
    if (!opts.update) {
      write("create.lisp", createScript({ spec, objects, flows, returnType: returnName, returnEntity: spec.returnEntity }), "CREATE");
      console.log(`NEXT      send it with lisp_run_script, then: node mf-build.mjs --spec <spec> --update${opts.out ? " --out <dir>" : ""} (it reads ${spec.module}.${spec.name} for the new ids and writes the update)`);
    } else {
      const port = Number(opts["mcp-port"] || readProject(findWorkspace()).mcpPort);
      if (!port) stop(2, "NO PORT: pass --mcp-port or set mcpPort in .claude/mendix-project.json.");
      const client = await connect(port);
      let doc;
      try { doc = await readDocument(client, "Microflows$Microflow", `${spec.module}.${spec.name}`, { depth: 6 }); }
      catch (e) { stop(2, `NOT READABLE ${spec.module}.${spec.name}: ${e.message}. Send create.lisp first.`); }
      const { ids, root } = idsFromRead(doc, objects);
      // which pass: none of the activities has its action yet → the main update; else the retrieves' range and sort
      const byId = Object.fromEntries(doc.objectCollection.objects.map((o) => [o.$id, o]));
      const acts = objects.map((o, i) => (o.$Type === "Microflows$ActionActivity" ? byId[ids[i]] : null)).filter(Boolean);
      const set = acts.filter((a) => a.action && a.action.$Type).length;
      if (set === 0) {
        const u = updateScript({ spec, sets, follow, ids, root });
        write("update.lisp", u.script, "UPDATE");
        console.log(u.more
          ? "NEXT      send it with lisp_run_script, then run --update once more: a retrieve's range or sort goes on the source Studio Pro makes for it"
          : "NEXT      send it with lisp_run_script; its last form is the error check");
      } else if (set === acts.length) {
        write("finish.lisp", finishScript({ spec, follow, ids, objectsById: byId }), "FINISH");
        console.log("NEXT      send it with lisp_run_script; its last form is the error check");
      } else stop(2, `${set} of the flow's ${acts.length} activities have an action: the first update didn't finish. Read the flow and correct it by hand.`);
    }
  } catch (e) { stop(2, `CAN'T BUILD the script: ${e.message}`); }
  process.exit(0);
}
const outline = { documents: [{ documentType: "Microflows$Microflow", moduleName: spec.module, documentName: spec.name, ...(spec.folder ? { folderPath: spec.folder } : {}), documentContent: content }] };

// Batches: call 1 holds every set; then the follow-ups, never two adds to one array per call.
const documentName = `${spec.module}.${spec.name}`;
const batches = [sets];
for (const op of follow) {
  let b = 1;
  while (batches[b] && (op.operation.type === "add" ? batches[b].some((o) => o.path === op.path) : false)) b++;
  (batches[b] ||= []).push(op);
}
const ops = batches.filter((b) => b.length).map((operations) => ({ documentType: "Microflows$Microflow", documentName, operations }));

// ---- Compare with the model ----------------------------------------------------------------
const DEFAULTS = new Set([false, "", "Rollback", "Count", "Info", "Ascending"]);
function subset(exp, got, path, out, missing) {
  if (Array.isArray(exp)) {
    if (!exp.length) return; // an empty list in a set is a shell; the adds after it are checked
    if (!Array.isArray(got)) { if (exp.length) out.push(`${path}: expected ${exp.length} item(s), found ${JSON.stringify(got)}`); return; }
    if (exp.length !== got.length) out.push(`${path}: expected ${exp.length} item(s), found ${got.length}`);
    exp.forEach((e, k) => subset(e, got[k], `${path}/${k}`, out, missing));
    return;
  }
  if (exp && typeof exp === "object") {
    if (!got || typeof got !== "object") { out.push(`${path}: expected an object, found ${JSON.stringify(got)}`); return; }
    for (const [k, v] of Object.entries(exp)) {
      if (!(k in got) && (DEFAULTS.has(v) || (Array.isArray(v) && !v.length))) continue; // reads omit defaults
      if (!(k in got) && missing) { missing.push({ path: `${path}/${k}`, exp: v }); continue; } // 11.15 leaves some out of a deep read (SPB-056): read it by path
      subset(v, got[k], `${path}/${k}`, out, missing);
    }
    return;
  }
  // a type sent as a name ("Integer") reads back on 11.12.x as {$Type: "DataTypes$IntegerType"} (SPB-056)
  if (typeof exp === "string" && got && typeof got === "object" && got.$Type === `DataTypes$${exp}Type`) return;
  if (String(exp) !== String(got)) out.push(`${path}: expected ${JSON.stringify(exp)}, found ${JSON.stringify(got)}`);
}
// The constructor shapes that read back differently.
function persisted(a) {
  if (!a || typeof a !== "object") return a;
  if (a.$Type === "Microflows$RetrieveAction" && a.byDatabaseQuery) {
    const q = a.byDatabaseQuery;
    const src = { $Type: "Microflows$DatabaseRetrieveSource", entity: q.entity, xPathConstraint: q.xPathConstraint };
    if (q.takeOnlyFirst) src.range = { $Type: "Microflows$ConstantRange", singleObject: true };
    return { $Type: a.$Type, retrieveSource: src, outputVariableName: a.outputVariableName };
  }
  if (a.$Type === "Microflows$RetrieveAction" && a.byAssociation) { // read back on 11.12.6 (SPB-056)
    const { startVariableName, association } = a.byAssociation;
    return { $Type: a.$Type, retrieveSource: { $Type: "Microflows$AssociationRetrieveSource", startVariableName, association }, outputVariableName: a.outputVariableName };
  }
  if (a.$Type === "Microflows$CreateVariableAction" && a.variableType === "String") {
    const { variableType, ...rest } = a; // String is the default, so a read leaves it out
    return rest;
  }
  if (a.$Type === "Microflows$AggregateListAction") {
    const { inputVariableName, expression, ...rest } = a;
    return { ...rest, inputListVariableName: inputVariableName };
  }
  return a;
}
function at(doc, pointer) {
  return pointer.split("/").filter(Boolean).reduce((v, k) => (v == null ? undefined : v[k]), doc);
}

if (opts.compare) {
  const root = findWorkspace();
  const port = Number(opts["mcp-port"] || readProject(root).mcpPort);
  if (!port) stop(2, "NO PORT: pass --mcp-port or set mcpPort in .claude/mendix-project.json.");
  let client;
  try { client = await connect(port); }
  catch (e) { stop(2, `NO CONNECTION on port ${port} (${e.message}): --compare reads the flow from the open app. Open the app in Studio Pro first.`); }
  // 11.12.x refuses depth: readDocumentFull reads it path by path there (SPB-056)
  let read;
  try { read = await readDocumentFull(client, "Microflows$Microflow", documentName, { depth: 8 }); }
  catch (e) { stop(2, `NOT READABLE ${documentName}: ${e.message}`); }
  const doc = read.result;
  if (read.calls !== undefined) console.log(`READ      ${documentName} path by path (the read refuses depth): ${read.calls} call(s)`);
  const diffs = [];
  const got = (doc.objectCollection && doc.objectCollection.objects) || [];
  if (spec.folder && read.folderPath !== spec.folder) diffs.push(`folder: expected ${spec.folder}, found ${read.folderPath}`);
  if (got.length !== objects.length) diffs.push(`objects: expected ${objects.length}, found ${got.length}`);
  const missingPositions = [];
  objects.forEach((o, k) => {
    const g = got[k] || {};
    if (g.$Type !== o.$Type) diffs.push(`${P(k)}: expected ${o.$Type} (${labels[k]}), found ${g.$Type}`);
    else if (!g.relativeMiddlePoint) missingPositions.push(k); // not in the read: read it by path below
    else if (g.relativeMiddlePoint.x !== o.x || g.relativeMiddlePoint.y !== o.y) diffs.push(`${P(k)}: position ${g.relativeMiddlePoint.x},${g.relativeMiddlePoint.y}, spec builds ${o.x},${o.y} (layout only)`);
  });
  if (missingPositions.length) {
    const ps = missingPositions.map((k) => `${P(k)}/relativeMiddlePoint`);
    let vals;
    try { vals = await readProperties(client, "Microflows$Microflow", documentName, ps); }
    catch (e) { stop(2, `NOT READABLE ${documentName}'s positions: ${e.name}: ${e.message.split("\n")[0]}`); }
    missingPositions.forEach((k, i) => {
      const p = vals[ps[i]], o = objects[k];
      if (!p) diffs.push(`${P(k)}: no position could be read, spec builds ${o.x},${o.y}`);
      else if (p.x !== o.x || p.y !== o.y) diffs.push(`${P(k)}: position ${p.x},${p.y}, spec builds ${o.x},${o.y} (layout only)`);
    });
  }
  if ((doc.flows || []).length !== flows.length) diffs.push(`flows: expected ${flows.length}, found ${(doc.flows || []).length}`);
  const addsSeen = {};
  const missing = [];
  for (const b of ops) for (const op of b.operations) {
    if (op.operation.type === "set") subset(persisted(op.operation.value), at(doc, op.path), op.path, diffs, missing);
    else {
      const k = (addsSeen[op.path] = (addsSeen[op.path] ?? -1) + 1);
      const arr = at(doc, op.path);
      subset(op.operation.value, Array.isArray(arr) ? arr[k] : undefined, `${op.path}/${k}`, diffs, missing);
    }
  }
  // what the deep read left out, read by path (11.15 leaves out a variable's Integer type and a create's commit "No",
  // both stored); a value still missing is a difference
  if (missing.length) {
    let vals;
    try { vals = await readProperties(client, "Microflows$Microflow", documentName, missing.map((m) => m.path)); }
    catch (e) { stop(2, `NOT READABLE ${documentName}'s left-out values: ${e.name}: ${e.message.split("\n")[0]}`); }
    for (const m of missing) subset(m.exp, vals[m.path], m.path, diffs);
  }
  for (const d of diffs) console.log(`DIFFERENT ${d}`);
  console.log(diffs.length ? `RESULT    ${diffs.length} difference(s) between ${documentName} and the spec` : `RESULT    ${documentName} matches the spec (${objects.length} objects, ${flows.length} flows, ${ops.reduce((n, b) => n + b.operations.length, 0)} operations in ${ops.length} call(s))`);
  process.exit(diffs.length ? 1 : 0);
}

const map = labels.map((l, k) => `${String(k).padStart(3)}  ${l}`).join("\n");
if (opts.out) {
  const dir = String(opts.out);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "outline.json"), JSON.stringify(outline, null, 1));
  writeFileSync(join(dir, "ops.json"), JSON.stringify(ops, null, 1));
  console.log(`OUTLINE   ${join(dir, "outline.json")}  (${objects.length} objects, ${flows.length} flows)`);
  console.log(`OPS       ${join(dir, "ops.json")}  (${ops.length} ped_update_document call(s): ${ops.map((b) => b.operations.length).join(" + ")} operations)`);
} else {
  console.log(JSON.stringify({ outline, ops }, null, 1));
}
console.log(`INDEXES   the ops assume these object indexes; re-read after the create and confirm before sending:\n${map}`);
