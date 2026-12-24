// The 11.17 form of mf-build.mjs's microflow (SPB-070): Studio Pro 11.17's connection takes Lisp scripts
// (lisp_run_script), not ped_* JSON. mf-build walks the spec once into { objects, flows, sets, follow } (the 11.15
// shapes); this turns those into two scripts, because 11.17's constructors can't carry an activity's action, a split's
// condition or an end's return value, and a script's bindings don't outlive it:
//
//   createScript  one `create`: the parameters, every object and every flow. No positions: 11.17 lays a new
//                 microflow out itself (its own microflow skill forbids x, y and connection sides).
//   updateScript  one `update` on that flow, built from a read of it (the new elements' ids): every action, split
//                 condition, return value, the documentation and the allowed roles. Then check-errors on the flow.
//   finishScript  only when a retrieve has a range or sort: they go on the source Studio Pro made for the action (a
//                 source built in a script is refused), so a second read finds it. Then check-errors.
//
// Proven on the throwaway's 11.17 copy, every step kind, each flow passing `mx check` (tested-limits.md, SPB-070).

// A Lisp string: double quotes, since Mendix expressions are full of single quotes.
export const str = (s) => `"${String(s ?? "").replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
const bool = (b) => (b ? "true" : "false");

function retry(r) {
  if (!r) return "";
  return r.$Type === "Queues$QueueFixedRetry"
    ? ` :retry (Queues$QueueFixedRetry :retries ${r.retries} :interval ${r.interval} :intervalType ${str(r.intervalType)})`
    : ` :retry (Queues$QueueExponentialRetry :retries ${r.retries} :initialInterval ${r.initialInterval} :maximumInterval ${r.maximumInterval} :intervalType ${str(r.intervalType)})`;
}
const members = (items) => `(${(items || []).map((m) => `(MemberChange :attribute ${str(m.attribute)} :value ${str(m.value)})`).join(" ")})`;

// One of mf-build's action objects (the 11.15 JSON) as an 11.17 constructor.
export function actionLisp(a, args = []) {
  switch (a.$Type) {
    case "Microflows$MicroflowCallAction": {
      const c = a.microflowCall;
      const maps = c.parameterMappings.map((p) => `(MicroflowCallParameterMapping :parameter ${str(p.parameter)} :argument ${str(p.argument)})`).join(" ");
      const q = c.queueSettings ? ` :queueSettings (Queues$QueueSettings :queue ${str(c.queueSettings.queue)}${retry(c.queueSettings.retry)})` : "";
      const out = a.outputVariableName ? ` :outputVariableName ${str(a.outputVariableName)}` : " :useReturnVariable false";
      return `(MicroflowCallAction :microflowCall (MicroflowCall :microflow ${str(c.microflow)}${q} :parameterMappings (${maps}))${out})`;
    }
    case "Microflows$RetrieveAction":
      if (a.byAssociation) return `(RetrieveAction ${str(a.outputVariableName)} :byAssociation (${str(a.byAssociation.startVariableName)} ${str(a.byAssociation.association)}))`;
      return `(RetrieveAction ${str(a.outputVariableName)} :byDatabaseQuery (${str(a.byDatabaseQuery.entity)} ${str(a.byDatabaseQuery.xPathConstraint)} ${bool(a.byDatabaseQuery.takeOnlyFirst)}))`;
    case "Microflows$CreateObjectAction":
      return `(CreateObjectAction :items ${members(a.items)} :commit ${str(a.commit)} :entity ${str(a.entity)} :outputVariableName ${str(a.outputVariableName)})`;
    case "Microflows$ChangeObjectAction":
      return `(ChangeObjectAction :items ${members(a.items)}${a.refreshInClient ? " :refreshInClient true" : ""}${a.commit ? ` :commit ${str(a.commit)}` : ""} :changeVariableName ${str(a.changeVariableName)})`;
    case "Microflows$CommitAction":
      return `(CommitAction${a.withEvents === false ? " :withEvents false" : ""} :commitVariableName ${str(a.commitVariableName)})`;
    case "Microflows$DeleteAction":
      return `(DeleteAction :deleteVariableName ${str(a.deleteVariableName)})`;
    case "Microflows$AggregateListAction":
      return `(AggregateListAction ${str(a.expression)} :inputVariableName ${str(a.inputVariableName)} :function ${str(a.function)} :outputVariableName ${str(a.outputVariableName)})`;
    case "Microflows$LogMessageAction":
      // the template's arguments go in with it on 11.17 (11.15 needed one add per argument afterwards)
      return `(LogMessageAction${a.level ? ` :level ${str(a.level)}` : ""} :node ${str(a.node)} :messageTemplate (StringTemplate (${args.map(str).join(" ")}) ${str(a.messageTemplate.text)})${a.includeLatestStackTrace ? " :includeLatestStackTrace true" : ""})`;
    case "Microflows$CreateVariableAction":
      return `(CreateVariableAction ${str(a.variableName)} ${str(a.variableType)} ${str(a.initialValue)})`;
    case "Microflows$ChangeVariableAction":
      return `(ChangeVariableAction :changeVariableName ${str(a.changeVariableName)} :value ${str(a.value)})`;
    default:
      throw new Error(`no script form for ${a.$Type}`);
  }
}

const SHORT = { "Microflows$StartEvent": "StartEvent", "Microflows$EndEvent": "EndEvent", "Microflows$ActionActivity": "ActionActivity", "Microflows$ExclusiveSplit": "ExclusiveSplit", "Microflows$ExclusiveMerge": "ExclusiveMerge" };
const isParam = (o) => o.$Type === "Microflows$MicroflowParameterObject";

// The create: parameters in :parameters, the rest in :objects (bound o<index>, the builder's own indexes), then flows.
export function createScript({ spec, objects, flows, returnType, returnEntity }) {
  const binds = [];
  objects.forEach((o, i) => {
    if (isParam(o)) return;
    const head = SHORT[o.$Type];
    if (!head) throw new Error(`no script form for ${o.$Type}`);
    binds.push(` (o${i} (${head}${o.caption ? ` :caption ${str(o.caption)}` : ""}))`);
  });
  const params = objects.filter(isParam).map((p) => `(MicroflowParameterObject ${str(p.name)} ${str(p.type)}${p.entity ? ` :entity ${str(p.entity)}` : ""}${p.enumeration ? ` :enumeration ${str(p.enumeration)}` : ""})`);
  const idx = (ref) => Number(/\/objects\/(\d+)/.exec(ref)[1]);
  const fl = flows.map((f) => ` (SequenceFlow (id o${idx(f.originId)}) (id o${idx(f.destinationId)})${f.caseValue ? ` :caseValue (:enumerationCase ${str(f.caseValue.enumerationCase)})` : ""})`);
  const used = objects.map((o, i) => (isParam(o) ? null : `o${i}`)).filter(Boolean);
  const ret = returnType && returnType !== "Void" ? ` :returnType ${str(returnType)}${returnEntity ? ` :returnTypeEntity ${str(returnEntity)}` : ""}` : "";
  return `(create Microflows$Microflow ${spec.module} ${str(spec.folder || "")}
 (let (
${binds.join("\n")}
 )
  (Microflow ${str(spec.name)}${params.length ? `\n   :parameters (${params.join(" ")})` : ""}
   :objects (${used.join(" ")})
   :flows (
${fl.join("\n")}
   )${ret})))
`;
}

// Map the builder's object indexes to the ids of a read of the created flow (mcp.mjs readDocument): parameters by
// name, the rest in order, each type confirmed. Throws when the flow isn't the one the spec builds.
export function idsFromRead(doc, objects) {
  const got = (doc && doc.objectCollection && doc.objectCollection.objects) || [];
  const params = got.filter(isParam), rest = got.filter((o) => !isParam(o));
  const want = objects.map((o, i) => ({ o, i })).filter(({ o }) => !isParam(o));
  if (rest.length !== want.length) throw new Error(`the flow has ${rest.length} objects besides its parameters; the spec builds ${want.length}. Was it changed since the create?`);
  const ids = {};
  want.forEach(({ o, i }, k) => {
    if (rest[k].$Type !== o.$Type) throw new Error(`object ${k} is ${rest[k].$Type}; the spec builds ${o.$Type} there`);
    ids[i] = rest[k].$id;
  });
  objects.forEach((o, i) => {
    if (!isParam(o)) return;
    const p = params.find((x) => x.name === o.name);
    if (!p) throw new Error(`no parameter ${o.name} in the flow`);
    ids[i] = p.$id;
  });
  return { ids, root: doc.$id };
}

const at = (path) => { const m = /^\/objectCollection\/objects\/(\d+)\/(.+)$/.exec(path); return m ? { i: Number(m[1]), rest: m[2] } : null; };

// A retrieve's range and sort, by the builder's object index: { range?, sort: [] }. 11.17 takes them only on the source
// Studio Pro made for the action (a source built in the script is refused), so they come in a later pass.
export function retrieveExtras(follow) {
  const extra = {};
  for (const f of follow) {
    const p = at(f.path);
    if (!p) continue;
    if (p.rest === "action/retrieveSource/range") (extra[p.i] ||= { sort: [] }).range = f.operation.value;
    else if (p.rest === "action/retrieveSource/sortItemList/items") (extra[p.i] ||= { sort: [] }).sort.push(f.operation.value);
  }
  return extra;
}

const check = (name) => `(check-errors :type Microflows$Microflow :document ${name})\n`;

// Pass 1: one update setting every action, split condition, return value, the documentation and the allowed roles.
// The error check follows unless a retrieve's range or sort is still to come (pass 2).
export function updateScript({ spec, sets, follow, ids, root }) {
  const name = `${spec.module}.${spec.name}`;
  const ops = [];
  const logArgs = {};
  for (const f of follow) { const p = at(f.path); if (p && p.rest === "action/messageTemplate/arguments") (logArgs[p.i] ||= []).push(f.operation.value.expression); }
  for (const s of sets) {
    if (s.path === "/documentation") { ops.push(`(set (id "${root}") :documentation ${str(s.operation.value)})`); continue; }
    const p = at(s.path);
    if (!p) throw new Error(`no script form for ${s.path}`);
    const target = `(id "${ids[p.i]}")`;
    if (p.rest === "action") ops.push(`(set ${target} :action ${actionLisp(s.operation.value, logArgs[p.i])})`);
    else if (p.rest === "splitCondition/expression") ops.push(`(set ${target} :splitCondition (ExpressionSplitCondition ${str(s.operation.value)}))`);
    else if (p.rest === "returnValue") ops.push(`(set ${target} :returnValue ${str(s.operation.value)})`);
    else throw new Error(`no script form for ${s.path}`);
  }
  for (const f of follow) {
    if (f.path === "/allowedModuleRoles") { ops.push(`(insert (into (id "${root}") allowedModuleRoles) ${str(f.operation.value)})`); continue; }
    const p = at(f.path);
    if (!p || !["action/retrieveSource/range", "action/retrieveSource/sortItemList/items", "action/messageTemplate/arguments"].includes(p.rest)) throw new Error(`no script form for ${f.path}`);
  }
  const more = Object.keys(retrieveExtras(follow)).length > 0;
  return { script: `(update Microflows$Microflow ${name}\n${ops.map((o) => `  ${o}`).join("\n")})\n${more ? "" : check(name)}`, more };
}

// Pass 2: each retrieve's range and sort, on the source Studio Pro made (from a read of the flow at depth 6), then the
// error check. objectsById: the read's objects by id.
export function finishScript({ spec, follow, ids, objectsById }) {
  const name = `${spec.module}.${spec.name}`;
  const ops = [];
  for (const [i, e] of Object.entries(retrieveExtras(follow))) {
    const src = objectsById[ids[i]] && objectsById[ids[i]].action && objectsById[ids[i]].action.retrieveSource;
    if (!src || !src.$id) throw new Error(`object ${i} has no retrieve source yet: send the first update before this one`);
    if (e.range) ops.push(`(set (id "${src.$id}") :range (CustomRange :limitExpression ${str(e.range.limitExpression)} :offsetExpression ${str(e.range.offsetExpression)}))`);
    if (e.sort.length) {
      const list = src.sortItemList;
      if (!list || !list.$id) throw new Error(`object ${i}'s sort list wasn't in the read`);
      if ((list.items || []).length) throw new Error(`object ${i} is already sorted: this pass has run`);
      ops.push(`(insert (into (id "${list.$id}") items) ${e.sort.map((x) => `(SortItem :attributeRef (DomainModels$AttributeRef :attribute ${str(x.attributeRef.attribute)})${x.sortOrder ? ` :sortOrder ${str(x.sortOrder)}` : ""})`).join(" ")})`);
    }
  }
  if (!ops.length) throw new Error("nothing left to send: every activity has its action and no retrieve needs a range or sort");
  return `(update Microflows$Microflow ${name}\n${ops.map((o) => `  ${o}`).join("\n")})\n${check(name)}`;
}
