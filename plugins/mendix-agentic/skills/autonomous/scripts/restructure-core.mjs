// The planning half of restructure.mjs (SPB-037): delete, rename or move documents, folders and modules, and work out
// what happens to everything that depended on them. Pure: it reads a whole-model read (GET /model/units, every unit with
// its content) and returns a plan; restructure.mjs sends it. Kept apart so the tests can run it on fixtures.
//
// What the probe on 11.12.6 found (tested-limits.md, SPB-037):
// - every reference between documents is a qualified-name string on a property (microflowCall.microflow,
//   PageSettings.page, MicroflowSettings.microflow, CallNanoflowClientAction.nanoflow, NanoflowSource.nanoflow,
//   LayoutCall.layout, HomePage.page, ...); a parameter is `Module.Flow.Param`. So one scan finds every dependent.
// - an enumeration value (Module.Enum.Value) or a constant (@Module.Const) is also used INSIDE expressions (an
//   argument, a log node, a header value, a condition, XPath): the scan finds a name anywhere in a string, as a whole
//   token and outside '...' literals, so Module.Enum doesn't match Module.EnumOther (SPB-040).
// - delete and rename never touch the dependents: they break, and the error check names them.
// - there is no move: a move is a copy with the same content in the new place, the dependents repointed, the old deleted.
//
// The rule for a dependent (Josh, Gate 1 2026-11-17):
// - it only existed for what is deleted (nothing else uses it any more): it is deleted too, and the same rule runs on
//   what it used in turn;
// - it is still used: kept, its reference fixed: pointed at the replacement (--replace-with) or, with none, the
//   reference taken out (a call activity spliced out of its flow, a button or menu item removed);
// - a reference that can't be taken out without changing what the document is (a home page, a layout, a data source, a
//   parameter's type, ...): STOP, named for Josh. When it isn't clear whether a dependent is still needed, it is kept.
// - a use inside an expression, or an enumeration that is an attribute's or parameter's type, is never taken out
//   (that changes what the logic or the data is): STOP (Josh, Gate 1 SPB-040). A rename, a move or --replace-with
//   rewrites the name inside the expression instead. A deleted constant's run-configuration values go with it, and a
//   deleted snippet is taken off the pages and snippets that show it (in a layout: STOP).
// - a deleted task queue is taken off every call that ran on it (its queueSettings set to null), so those calls run
//   the work right away (Josh, Gate 1 SPB-051); --replace-with moves them to another queue instead.
// - a scheduled event that runs a deleted microflow is deleted too, and listed with what goes along (Josh, Gate 1
//   SPB-052); --replace-with points it at the replacement instead. A rename or move repoints it like any reference.

const DOC_TYPES_ORPHANABLE = new Set(["Microflows$Microflow", "Microflows$Nanoflow", "Pages$Page", "Pages$Snippet"]);
const PROTECTED_MODULES = new Set(["System"]);
// text a person typed, never a reference (repoint() updates a call's caption only when it was exactly the old name;
// other captions are left as typed)
const FREE_TEXT = new Set(["caption", "documentation", "name", "text", "tooltip"]);
const READONLY_KEYS =["$UnitID", "$BaseTypes", "$ModuleName", "$QualifiedName", "$ContainerID"];
// properties that only point at a document (never an expression): a reference here can be taken out with what holds it
const POINTER_PROPS = new Set(["microflow", "nanoflow", "page", "snippet", "constant", "parameter"]);

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// a name as a whole token: not preceded by a letter, digit, _ or dot; not followed by a letter, digit or _ (a dot may
// follow: Module.Enum.Value, Module.Flow.Param)
const tokenRe = (names, flags = "") => new RegExp(`(?<![\\w.])(?:${[...names].sort((a, b) => b.length - a.length).map(esc).join("|")})(?![\\w])`, flags);
// the parts of a string outside '...' literals ('' is a quote inside one), as [text, isOutside] pairs
function parts(s) {
  const out = [];
  let i = 0;
  while (i < s.length) {
    const q = s.indexOf("'", i);
    if (q < 0) { out.push([s.slice(i), true]); break; }
    if (q > i) out.push([s.slice(i, q), true]);
    let j = q + 1;
    for (;;) { const k = s.indexOf("'", j); if (k < 0) { j = s.length; break; } if (s[k + 1] === "'") { j = k + 2; continue; } j = k + 1; break; }
    out.push([s.slice(q, j), false]); i = j;
  }
  return out;
}
/** Does `s` use any of `names` (as a token, outside string literals)? */
export const usesName = (s, names) => { const re = tokenRe(names); return parts(s).some(([t, o]) => o && re.test(t)); };
/** `s` with every use of `from` (and Module.From.Sub under it) changed to `to`, string literals left alone. */
export const replaceName = (s, from, to) => parts(s).map(([t, o]) => (o ? t.replace(tokenRe([from], "g"), () => to) : t)).join("");
/** Does `s` use anything in module `mod` (Mod.X as a token, outside string literals)? */
export const usesModule = (s, mod) => { const re = new RegExp(`(?<![\\w.])${esc(mod)}\\.(?=\\w)`); return parts(s).some(([t, o]) => o && re.test(t)); };

export const isMarketplace = (mod) => !!mod?.fromAppStore;

/** Names, modules and folders of a whole-model read. `containers`: unit id -> container id (lib/bson.mjs, from disk). */
export function index(all, containers = new Map()) {
  const byId = new Map(all.map((u) => [u.$ID, u]));
  const modules = all.filter((u) => u.$Type === "Projects$Module");
  const folders = all.filter((u) => u.$Type === "Projects$Folder");
  const docs = all.filter((u) => u.$QualifiedName && u.$UnitID && u.$Type !== "Projects$Module");
  const byName = new Map(docs.map((u) => [u.$QualifiedName, u]));
  // folder path of a folder or document: Module/Folder/Sub
  const pathOf = (id) => {
    const parts = [];
    for (let c = containers.get(id); c; c = containers.get(c)) {
      const u = byId.get(c);
      if (!u) break;
      parts.unshift(u.name);
      if (u.$Type === "Projects$Module") break;
    }
    return parts.join("/");
  };
  return { all, byId, modules, folders, docs, byName, containers, pathOf };
}

/** Every reference whose value `match`es, outside the units in `skip`. Each hit keeps the chain of elements down to
 * the property, so a fix can find the activity, button or menu item that holds it. */
export function references(all, match, skip = new Set()) {
  const hits = [];
  const walk = (v, unit, chain) => {
    if (Array.isArray(v)) { v.forEach((x) => walk(x, unit, chain)); return; }
    if (!v || typeof v !== "object") return;
    const c = v.$ID ? [...chain, v] : chain;
    for (const [k, x] of Object.entries(v)) {
      if (k.startsWith("$") || FREE_TEXT.has(k)) continue;
      if (typeof x === "string") { if (match(x)) hits.push({ unit, prop: k, value: x, chain: c, holder: c.at(-1) }); }
      else walk(x, unit, c);
    }
  };
  for (const u of all) if (!skip.has(u.$ID)) walk(u, u, []);
  return hits;
}

// the name itself, something under it (Module.Flow.Param, Module.Enum.Value), or either inside an expression
const nameMatch = (names) => (s) => names.length > 0 && usesName(s, names);
const moduleMatch = (mod) => (s) => usesModule(s, mod);
const enclosing = (hit, type) => [...hit.chain].reverse().find((e) => e.$Type === type);
const label = (u) => u.$QualifiedName ?? (u.$Type === "Navigation$NavigationDocument" ? "Navigation" : u.$Type === "Settings$ProjectSettings" ? "App settings" : u.name ?? u.$Type);

/** What a target names: a document (Module.Name), a module (Module), or a folder (Module/Folder[/Sub]). */
export function resolveTarget(ix, target) {
  if (target.includes("/")) {
    const f = ix.folders.find((x) => ix.pathOf(x.$ID) + "/" + x.name === target || joinPath(ix, x) === target);
    if (!f) throw new Error(`no folder ${target}`);
    const inside = new Set([f.$ID]);
    let grew = true;
    while (grew) { grew = false; for (const [id, c] of ix.containers) if (inside.has(c) && !inside.has(id)) { inside.add(id); grew = true; } }
    return { kind: "folder", unit: f, module: target.split("/")[0], members: ix.docs.filter((d) => inside.has(d.$ID)), folders: ix.folders.filter((x) => inside.has(x.$ID)) };
  }
  if (!target.includes(".")) {
    const m = ix.modules.find((x) => x.name === target);
    if (!m) throw new Error(`no module ${target}`);
    return { kind: "module", unit: m, module: target, members: ix.docs.filter((d) => d.$ModuleName === target) };
  }
  const d = ix.byName.get(target);
  if (!d) throw new Error(`no document ${target}`);
  return { kind: "document", unit: d, module: d.$ModuleName, members: [d] };
}
const joinPath = (ix, f) => { const p = ix.pathOf(f.$ID); return p ? `${p}/${f.name}` : f.name; };

/** Refusals that hold for every action. */
export function guard(ix, t, { allowModule = [] } = {}) {
  const mod = ix.modules.find((m) => m.name === t.module);
  const named = allowModule.includes(t.module);
  if (PROTECTED_MODULES.has(t.module) && !named) throw new Error(`REFUSED: ${t.module} is Mendix's own module; name it with --allow-module ${t.module} if you really mean it`);
  if (isMarketplace(mod) && !named) throw new Error(`REFUSED: ${t.module} is a Marketplace module; name it with --allow-module ${t.module} if you really mean it`);
}

/** How a reference is taken out when the thing it points at is gone and nothing replaces it. Returns operations, or a
 * reason it can't be done (a STOP for Josh). */
export function takeOut(hit) {
  const u = hit.unit;
  // a call's task queue (Josh, Gate 1 SPB-051): the call loses its queue setting and runs the work right away
  if (hit.holder.$Type === "Queues$QueueSettings" && hit.prop === "queue") {
    const call = hit.chain.at(-2);
    if (!call) return { stop: `${label(u)}: a queue setting with nothing holding it uses ${hit.value}; Josh decides` };
    return { what: `take the call in ${label(u)} off the task queue ${hit.value} (it runs the work right away now)`, ops: [{ type: "setProperty", unitId: u.$ID, targetId: call.$ID, propertyName: "queueSettings", value: null }] };
  }
  // only a property that just points at a document can go with what holds it; a use inside an expression, or a type
  // (an attribute's or a parameter's enumeration), changes what the logic or data is
  if (!POINTER_PROPS.has(hit.prop) || !/^[\w.]+$/.test(hit.value))
    return { stop: `${label(u)}: ${hit.holder.$Type}.${hit.prop} = ${hit.value.length > 120 ? hit.value.slice(0, 117) + "..." : hit.value} uses it ${/^[\w.]+$/.test(hit.value) ? "as a type or setting" : "inside an expression"}; taking that out changes what ${label(u)} does. Josh decides (or, deleting one document, use --replace-with)` };
  const act = enclosing(hit, "Microflows$ActionActivity");
  if (act && (u.$Type === "Microflows$Microflow" || u.$Type === "Microflows$Nanoflow")) {
    const into = u.flows.filter((f) => f.destination === act.$ID);
    const out = u.flows.filter((f) => f.origin === act.$ID);
    if (into.length !== 1 || out.length !== 1 || out[0].isErrorHandler || into[0].isErrorHandler)
      return { stop: `${label(u)}: the call '${act.caption || hit.value}' has ${into.length} flow(s) in and ${out.length} out (or an error handler); splice it out by hand` };
    return { what: `take the call to ${hit.value} out of ${label(u)} (the flow joined around it)`, ops: [
      { type: "setProperty", unitId: u.$ID, targetId: into[0].$ID, propertyName: "destination", value: out[0].destination },
      { type: "removeElement", unitId: u.$ID, elementId: out[0].$ID },
      { type: "removeElement", unitId: u.$ID, elementId: act.$ID }] };
  }
  const item = enclosing(hit, "Menus$MenuItem");
  if (item) {
    if (item.items?.length) return { stop: `${label(u)}: menu item '${item.caption?.translations?.[0]?.text ?? item.$ID}' has sub-items; remove or move them by hand` };
    return { what: `remove the menu item that opened ${hit.value} from ${label(u)}`, ops: [{ type: "removeElement", unitId: u.$ID, elementId: item.$ID }] };
  }
  const value = enclosing(hit, "Settings$ConstantValue");
  if (value && hit.prop === "constant") return { what: `remove ${hit.value}'s value from run configuration '${enclosing(hit, "Settings$Configuration")?.name ?? "?"}'`, ops: [{ type: "removeElement", unitId: u.$ID, elementId: value.$ID }] };
  const snip = enclosing(hit, "Pages$SnippetCallWidget");
  if (snip) {
    if (u.$Type === "Pages$Layout") return { stop: `${label(u)}: a layout shows the snippet ${hit.value}; Josh changes layouts in Studio Pro` };
    return { what: `take the snippet ${hit.value} off ${label(u)} (widget '${snip.name}')`, ops: [{ type: "removeElement", unitId: u.$ID, elementId: snip.$ID }] };
  }
  const button = enclosing(hit, "Pages$ActionButton");
  if (button) return { what: `remove the button '${button.name}' that used ${hit.value} from ${label(u)}`, ops: [{ type: "removeElement", unitId: u.$ID, elementId: button.$ID }] };
  return { stop: `${label(u)}: ${hit.holder.$Type}.${hit.prop} = ${hit.value} can't be taken out without changing what ${label(u)} is; Josh decides` };
}

/** A repoint: the same property, the new name in place of the old one (prefix kept, so Module.Flow.Param follows). */
export function repoint(hit, from, to) {
  const value = replaceName(hit.value, from, to);
  const ops = [{ type: "setProperty", unitId: hit.unit.$ID, targetId: hit.holder.$ID, propertyName: hit.prop, value }];
  // a call activity whose caption is the old name, typed in: keep it saying what it calls
  const act = enclosing(hit, "Microflows$ActionActivity");
  if (act && act.autoGenerateCaption === false && act.caption === hit.value) ops.push({ type: "setProperty", unitId: hit.unit.$ID, targetId: act.$ID, propertyName: "caption", value });
  return { what: `${label(hit.unit)}: ${hit.value} -> ${value}`, ops };
}

/** Documents the deleted set used that nothing outside the set uses any more: deleted too (recursively). */
export function orphans(ix, deleting) {
  const gone = new Set(deleting.map((d) => d.$ID));
  const found = [];
  let grew = true;
  while (grew) {
    grew = false;
    // what the deleted documents use
    const used = new Set(references(ix.all.filter((u) => gone.has(u.$ID)), () => true).map((h) => h.value));
    for (const d of ix.docs) {
      if (gone.has(d.$ID) || !DOC_TYPES_ORPHANABLE.has(d.$Type) || !used.has(d.$QualifiedName)) continue;
      if (d.markAsUsed) continue; // someone said it's used from outside the model (a Java action, a published service)
      const still = references(ix.all, nameMatch([d.$QualifiedName]), gone).filter((h) => h.unit.$ID !== d.$ID);
      if (still.length) continue;
      gone.add(d.$ID); found.push(d); grew = true;
    }
  }
  return found;
}

/**
 * The plan. action: delete | rename | move. For rename, `to` is the new name (a document's or folder's short name, or
 * a module's). For move, `to` is Module or Module/Folder/Sub (folders made if missing). `replaceWith`: delete only, the
 * qualified name dependents are pointed at instead of having the reference taken out.
 * Returns { steps: [{kind, what, ops?|unitId?|...}], stops: [...], report: {...} }.
 */
export function plan(ix, { action, target, to, replaceWith, allowModule = [] }) {
  const t = resolveTarget(ix, target);
  guard(ix, t, { allowModule });
  const report = { action, target, deleted: [], deletedAlong: [], deletedEvents: [], fixed: [], moved: [], renamed: [], access: [], stops: [] };
  const steps = [];
  const memberIds = new Set(t.members.map((d) => d.$ID));

  if (action === "delete") {
    if (replaceWith && !ix.byName.get(replaceWith)) throw new Error(`no document ${replaceWith} to point dependents at`);
    const along = orphans(ix, t.members);
    const gone = new Set([...memberIds, ...along.map((d) => d.$ID)]);
    if (t.kind === "module") for (const u of ix.all) if (u.$ModuleName === t.module) gone.add(u.$ID);
    const goneNames = [...t.members, ...along].map((d) => d.$QualifiedName);
    const match = t.kind === "module" ? (s) => moduleMatch(t.module)(s) || nameMatch(goneNames)(s) : nameMatch(goneNames);
    for (const hit of references(ix.all, match, gone)) {
      // a run configuration that already has a value for the replacement would end up with two: the old one goes
      const doubled = hit.holder.$Type === "Settings$ConstantValue" && enclosing(hit, "Settings$Configuration")?.constantValues?.some((v) => v.constant === replaceWith);
      if (replaceWith && t.kind === "document" && usesName(hit.value, [t.unit.$QualifiedName]) && !doubled) {
        // a scheduled event can only run a microflow with no parameters (as jobs.mjs checks)
        const rw = ix.byName.get(replaceWith);
        const params = (rw?.objectCollection?.objects ?? []).filter((o) => o.$Type === "Microflows$MicroflowParameterObject");
        if (hit.unit.$Type === "ScheduledEvents$ScheduledEvent" && hit.prop === "microflow" && (rw?.$Type !== "Microflows$Microflow" || params.length)) {
          report.stops.push(`${label(hit.unit)}: a scheduled event runs ${hit.value}, and ${replaceWith} ${rw?.$Type !== "Microflows$Microflow" ? "isn't a microflow" : `takes ${params.map((p) => p.name).join(", ")}`}; an event can only run a microflow with no parameters`);
          continue;
        }
        const r = repoint(hit, t.unit.$QualifiedName, replaceWith);
        steps.push({ kind: "ops", unitId: hit.unit.$ID, ...r }); report.fixed.push(r.what); continue;
      }
      // a scheduled event that runs what is deleted only existed to run it: it goes too (Josh, Gate 1 SPB-052)
      if (hit.unit.$Type === "ScheduledEvents$ScheduledEvent" && hit.holder === hit.unit && hit.prop === "microflow") {
        if (!gone.has(hit.unit.$ID)) {
          gone.add(hit.unit.$ID);
          steps.push({ kind: "delete", unitId: hit.unit.$ID, what: `delete the scheduled event ${hit.unit.$QualifiedName} (it ran ${hit.value})` });
          report.deletedEvents.push(hit.unit.$QualifiedName);
        }
        continue;
      }
      const r = takeOut(hit);
      if (r.stop) { report.stops.push(r.stop); continue; }
      // two references inside one element (an activity with a call and a parameter mapping) are taken out once
      if (steps.some((s) => s.kind === "ops" && s.ops.some((o) => o.elementId && r.ops.some((p) => p.elementId === o.elementId)))) continue;
      // two take-outs that touch each other's elements (two calls in a row: each splice is planned against the flow
      // as it is now, so the second would aim at a flow the first removed): STOP rather than a broken flow
      const prior = steps.filter((s) => s.kind === "ops" && s.unitId === hit.unit.$ID).flatMap((s) => s.ops);
      const removedBefore = new Set(prior.filter((o) => o.type === "removeElement").map((o) => o.elementId));
      const pointedBefore = new Set(prior.filter((o) => o.type === "setProperty").flatMap((o) => [o.targetId, o.value]));
      if (r.ops.some((o) => removedBefore.has(o.targetId) || removedBefore.has(o.value) || (o.type === "removeElement" && pointedBefore.has(o.elementId)))) {
        report.stops.push(`${label(hit.unit)}: calls to what is deleted sit next to each other; splice them out by hand`); continue;
      }
      steps.push({ kind: "ops", unitId: hit.unit.$ID, ...r }); report.fixed.push(r.what);
    }
    for (const d of along) { steps.push({ kind: "delete", unitId: d.$ID, what: `delete ${d.$QualifiedName} (only ${target} used it)` }); report.deletedAlong.push(d.$QualifiedName); }
    steps.push({ kind: "delete", unitId: t.unit.$ID, what: `delete ${t.kind} ${target}` });
    report.deleted.push(target, ...(t.kind === "document" ? [] : t.members.map((d) => d.$QualifiedName)));
  } else if (action === "rename") {
    if (!to || /[./\s]/.test(to)) throw new Error("rename needs --to <new short name> (no dots, slashes or spaces)");
    if (t.kind === "module") throw new Error(`REFUSED: the model service refuses a module rename (MODULE_RENAME_FORBIDDEN, 11.12.6, SPB-037). Josh renames ${target} in Studio Pro (App Explorer, right-click the module, Rename), which updates every reference itself`);
    const from = t.kind === "module" ? t.module : t.kind === "document" ? t.unit.$QualifiedName : null;
    const newName = t.kind === "module" ? to : t.kind === "document" ? `${t.module}.${to}` : null;
    if (t.kind === "document" && ix.byName.has(newName)) throw new Error(`${newName} already exists`);
    if (t.kind === "module" && ix.modules.some((m) => m.name === to)) throw new Error(`module ${to} already exists`);
    steps.push({ kind: "ops", unitId: t.unit.$ID, what: `rename ${target} to ${to}`, ops: [{ type: "setProperty", unitId: t.unit.$ID, targetId: t.unit.$ID, propertyName: "name", value: to }] });
    report.renamed.push(`${target} -> ${to}`);
    if (from) {
      const match = t.kind === "module" ? moduleMatch(from) : nameMatch([from]);
      for (const hit of references(ix.all, match, t.kind === "document" ? new Set([t.unit.$ID]) : new Set())) {
        // inside the renamed module its own names change too, so every hit is repointed
        const r = repoint(hit, from, newName);
        steps.push({ kind: "ops", unitId: hit.unit.$ID, ...r }); report.fixed.push(r.what);
      }
    }
  } else if (action === "move") {
    if (!to) throw new Error("move needs --to Module or Module/Folder[/Sub]");
    if (t.kind === "module") throw new Error("a module can't be moved; rename it, or move its documents");
    const [toModule, ...toFolders] = to.split("/");
    const dest = ix.modules.find((m) => m.name === toModule);
    if (!dest) throw new Error(`no module ${toModule}`);
    guard(ix, { module: toModule }, { allowModule });
    const crossModule = toModule !== t.module;
    // a folder keeps its own sub-folders under the destination
    const rel = (d) => t.kind === "folder" ? ix.pathOf(d.$ID).split("/").slice(ix.pathOf(t.unit.$ID).split("/").length).join("/") : "";
    for (const d of t.members) {
      const folderPath = [...toFolders, ...(t.kind === "folder" ? [t.unit.name] : []), ...rel(d).split("/").filter(Boolean)];
      const newName = `${toModule}.${d.name}`;
      if (crossModule && ix.byName.has(newName) && !memberIds.has(ix.byName.get(newName).$ID)) throw new Error(`${newName} already exists`);
      const roles = d.allowedModuleRoles ?? d.allowedRoles;
      let mapped = roles;
      if (crossModule && roles?.length) {
        const sec = ix.all.find((u) => u.$Type === "Security$ModuleSecurity" && u.$ModuleName === toModule);
        const there = new Set((sec?.moduleRoles ?? []).map((r) => `${toModule}.${r.name}`));
        mapped = roles.map((r) => `${toModule}.${r.split(".")[1]}`).filter((r) => there.has(r));
        report.access.push(`${d.$QualifiedName}: allowed roles ${roles.join(", ") || "none"} -> ${mapped.join(", ") || "none"} (module roles belong to their module)`);
      }
      steps.push({ kind: "copy", from: d.$ID, module: toModule, folders: folderPath, roles: crossModule ? mapped : undefined, what: `copy ${d.$QualifiedName} to ${[toModule, ...folderPath].join("/")}` });
      report.moved.push(`${d.$QualifiedName} -> ${[toModule, ...folderPath].join("/")}/${d.name}`);
      if (crossModule) for (const hit of references(ix.all, nameMatch([d.$QualifiedName]), memberIds)) {
        const r = repoint(hit, d.$QualifiedName, newName);
        steps.push({ kind: "ops", unitId: hit.unit.$ID, ...r }); report.fixed.push(r.what);
      }
    }
    // references between the moved documents themselves, inside the copies
    if (crossModule) steps.push({ kind: "repoint-copies", names: Object.fromEntries(t.members.map((d) => [d.$QualifiedName, `${toModule}.${d.name}`])), what: "point the moved documents at each other's new names" });
    steps.push({ kind: "delete", unitId: t.unit.$ID, what: `delete the old ${t.kind} ${target}` });
  } else throw new Error(`action is delete, rename or move, not ${action}`);

  return { steps, stops: report.stops, report };
}

/** Where an element sits in its unit: the element holding it, the list property and the index. */
export function locate(unit, elementId) {
  let found = null;
  const walk = (v, parent) => {
    if (found || !v || typeof v !== "object") return;
    for (const [k, x] of Object.entries(v)) {
      if (k.startsWith("$")) continue;
      if (Array.isArray(x)) x.forEach((e, i) => { if (e?.$ID === elementId) found = { parentId: v.$ID, prop: k, index: i, element: e }; else walk(e, v); });
      else if (x && typeof x === "object") { if (x.$ID === elementId) found = { parentId: v.$ID, prop: k, index: null, element: x }; else walk(x, v); }
    }
  };
  walk(unit, null);
  return found;
}

/** The operations that put back what `ops` change in `unit` (as read before them), in the order to send them. A removed
 * element goes back with its own ids at its old place; a property gets its old value. */
export function inverse(unit, ops) {
  const back = [];
  for (const o of ops) {
    if (o.type === "setProperty") {
      const el = o.targetId === unit.$ID ? unit : locate(unit, o.targetId)?.element;
      if (!el) throw new Error(`can't find ${o.targetId} in ${unit.$QualifiedName ?? unit.$ID} to plan its undo`);
      back.unshift({ type: "setProperty", unitId: o.unitId, targetId: o.targetId, propertyName: o.propertyName, value: el[o.propertyName] });
    } else if (o.type === "removeElement") {
      const at = locate(unit, o.elementId);
      if (!at || at.index === null) throw new Error(`can't find ${o.elementId} in a list of ${unit.$QualifiedName ?? unit.$ID} to plan its undo`);
      back.unshift({ type: "createElement", element: asWritten(at.element) },
        { type: "insertElement", unitId: o.unitId, targetId: at.parentId, propertyName: at.prop, index: at.index, elementId: at.element.$ID });
    } else throw new Error(`no undo for a ${o.type}`);
  }
  return back;
}

/** A unit as read, made ready to post back with its own ids (undo): read-only fields out. */
export function asWritten(v) {
  if (Array.isArray(v)) return v.map(asWritten);
  if (v && typeof v === "object") { const o = {}; for (const [k, x] of Object.entries(v)) if (!READONLY_KEYS.includes(k)) o[k] = asWritten(x); return o; }
  return v;
}

/** After the change: every name that is gone must be referenced by nothing. Returns the leftovers. */
export function leftovers(all, goneNames) {
  return goneNames.length ? references(all, nameMatch(goneNames)).map((h) => `${label(h.unit)}: ${h.holder.$Type}.${h.prop} = ${h.value}`) : [];
}
