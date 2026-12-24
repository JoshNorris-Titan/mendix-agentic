// Undo a page write by touching only what changed. Compares the before-value record with
// the page as it is now (both as pg_read_page returns them) and returns the pg_patch_page operations
// that put back each part that differs, at the narrowest path that can be patched:
//   - a value that changed: replace at its own path;
//   - one widget added to a list: remove it; one widget removed from a list: add it back at its index;
//   - anything else (two or more added or removed in one list, a list both added to and changed, a
//     property that appeared or went, an object of another $Type): replace the nearest object
//     that owns it. Never a whole list, and never more than one add or remove on one list in a
//     call: several land reversed or take out the wrong elements (tested-limits.md).
// Design properties inside a Data grid 2 are left out: the connection can't write them (the write
// says it succeeded and saves nothing). On 11.12.6 any write to the page strips the ones in column
// content, a narrow one as much as a whole-page replace, so no undo over the connection
// brings them back: compareFacts lists them (GRID-STYLE) for Josh to set by hand in Studio Pro.
// When the differences can't be narrowed below the page itself, or would take more than `max`
// operations, `root` is true and the one operation is the whole-page replace.

import { extractFacts, compareFacts } from "./page-facts.mjs";

const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
const stable = (v) => JSON.stringify(v, (k, x) => (isObj(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));
const esc = (k) => String(k).replace(/~/g, "~0").replace(/\//g, "~1");
const DATAGRID = /datagrid\.Datagrid$/i;

// Is `small` what's left of `big` once some elements are taken out (same order, equal by value)?
// Returns the indexes in `big` that were taken out, or null.
function extras(big, small) {
  const S = small.map(stable);
  const out = [];
  let j = 0;
  big.forEach((x, i) => { if (j < S.length && stable(x) === S[j]) j++; else out.push(i); });
  return j === S.length ? out : null;
}

export function revertPatches(before, now, { max = 40 } = {}) {
  const ops = [];
  // Returns false when this node can't be narrowed: the caller replaces its own node instead.
  const diff = (b, a, ptr, inGrid) => {
    if (stable(b) === stable(a)) return true;
    if (Array.isArray(b) && Array.isArray(a)) {
      if (b.length === a.length) {
        const local = [];
        for (let i = 0; i < b.length; i++) {
          const mark = ops.length;
          // a list inside a list is one value (11.18's [language, text] pair): replaced whole
          if ((Array.isArray(b[i]) && stable(b[i]) !== stable(a[i])) || !diff(b[i], a[i], `${ptr}/${i}`, inGrid)) { ops.length = mark; local.push(i); }
        }
        for (const i of local) ops.push({ op: "replace", path: `${ptr}/${i}`, value: b[i] });
        return true;
      }
      // One add or one remove per list per call: several in one call land reversed or take out the
      // wrong elements (tested-limits.md). More than one, and the object that owns the list is replaced.
      if (a.length > b.length) {
        const added = extras(a, b);
        if (!added || added.length !== 1) return false;
        ops.push({ op: "remove", path: `${ptr}/${added[0]}` });
        return true;
      }
      const gone = extras(b, a);
      if (!gone || gone.length !== 1) return false;
      ops.push({ op: "add", path: `${ptr}/${gone[0]}`, value: b[gone[0]] });
      return true;
    }
    if (isObj(b) && isObj(a)) {
      const kb = Object.keys(b), ka = Object.keys(a);
      if (kb.length !== ka.length || kb.some((k) => !(k in a))) return false;
      if (b.$Type !== a.$Type) return false; // another kind of object: replace it whole, never field by field
      const grid = inGrid || DATAGRID.test(String(b.widgetId || ""));
      for (const k of kb) {
        if (stable(b[k]) === stable(a[k])) continue;
        if (k === "designProperties" && inGrid) continue; // can't be written there; compareFacts lists it as GRID-STYLE
        const mark = ops.length;
        if (!diff(b[k], a[k], `${ptr}/${esc(k)}`, k === "appearance" ? inGrid : grid)) {
          ops.length = mark;
          // never replace a whole list (pages.md): the object that owns it is replaced instead
          if (Array.isArray(b[k])) return false;
          ops.push({ op: "replace", path: `${ptr}/${esc(k)}`, value: b[k] });
        }
      }
      return true;
    }
    return false; // a value changed: the caller replaces it at its own path
  };
  const narrowed = diff(before, now, "", false);
  if (!narrowed || ops.length > max || ops.some((o) => o.path === "")) return { root: true, ops: [{ op: "replace", path: "", value: before }] };
  return { root: false, ops };
}

// Applies pg_patch_page operations to a copy of a page the way JSON Patch does (add inserts into a
// list, remove takes out, replace sets; "" is the whole page). For the self-test and the tests: it
// shows a set of operations puts the page back, without a connection.
export function applyPatches(page, ops) {
  let doc = structuredClone(page);
  for (const o of ops) {
    if (o.path === "") { doc = structuredClone(o.value); continue; }
    const keys = o.path.split("/").slice(1).map((k) => k.replace(/~1/g, "/").replace(/~0/g, "~"));
    const last = keys.pop();
    const parent = keys.reduce((n, k) => n[Array.isArray(n) ? Number(k) : k], doc);
    if (Array.isArray(parent)) {
      const i = last === "-" ? parent.length : Number(last);
      if (o.op === "add") parent.splice(i, 0, structuredClone(o.value));
      else if (o.op === "remove") parent.splice(i, 1);
      else parent[i] = structuredClone(o.value);
    } else if (o.op === "remove") delete parent[last];
    else parent[last] = structuredClone(o.value);
  }
  return doc;
}

export { stable };

// ---- actions that call a nanoflow (a script connection, 11.17 and 11.18) ----
// pg_patch_page can't write one there (it fails on `nanoflow`, tested-limits.md), wherever it sits in the value sent.
// So a put-back goes in turns, each its own call: first the patches, with every nanoflow action in them sent as "no
// action"; then, with the widgets there again, a script that sets those actions by the widgets' ids.
const callsNanoflow = (v) => isObj(v) && /\$CallNanoflowClientAction$/.test(String(v.$Type || ""));
const hasNanoflow = (v) => callsNanoflow(v) || (v && typeof v === "object" && Object.values(v).some(hasNanoflow));
const NOTHING = { $Type: "Pages$NoClientAction" };
const masked = (v) => (callsNanoflow(v) ? NOTHING : Array.isArray(v) ? v.map(masked) : isObj(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, masked(x)])) : v);

// every object with a name, by its name
function named(page) {
  const out = new Map();
  const walk = (v) => {
    if (Array.isArray(v)) return v.forEach(walk);
    if (!isObj(v)) return;
    if (typeof v.name === "string" && v.name && /\$/.test(String(v.$Type || "")) && !out.has(v.name)) out.set(v.name, v);
    Object.values(v).forEach(walk);
  };
  walk(page);
  return out;
}

// { patches: revertPatches' answer without the nanoflow actions, sets: [{ widget, key, action }] a script has to set,
//   later: more to do by script once the patches are in, byHand: how many differ that neither can (inside a pluggable widget's settings, or on a widget with no name) }
export function revertPlan(before, now) {
  const have = named(now), target = structuredClone(before), sets = [];
  for (const [widget, w] of named(target)) {
    for (const [key, action] of Object.entries(w)) {
      if (!callsNanoflow(action)) continue;
      const live = have.get(widget);
      if (stable(live?.[key]) === stable(action)) continue;
      sets.push({ widget, key, action, there: !!live });
      // the patches leave the slot as it is now; the script changes it
      if (live && key in live) w[key] = live[key]; else if (live) delete w[key]; else w[key] = NOTHING;
    }
  }
  const r = revertPatches(target, now);
  const byHand = r.ops.filter((o) => callsNanoflow(o.value)).length;
  const later = sets.length + r.ops.filter((o) => !callsNanoflow(o.value) && hasNanoflow(o.value)).length;
  return { later, patches: { root: r.root, ops: r.ops.filter((o) => !callsNanoflow(o.value)).map((o) => (hasNanoflow(o.value) ? { ...o, value: masked(o.value) } : o)) }, sets, byHand };
}

const str = (v) => JSON.stringify(String(v));
// A nanoflow action as a constructor call; throws on a part it can't write (a question first, a value given back).
export function actionLisp(a) {
  const known = new Set(["$Type", "nanoflow", "parameterMappings", "disabledDuringExecution", "progressBar"]);
  for (const [k, v] of Object.entries(a)) if (!known.has(k) && v != null && !(Array.isArray(v) && !v.length)) throw new Error(`its ${k}`);
  const maps = (a.parameterMappings ?? []).map((m) => {
    const v = isObj(m.variable) ? Object.entries(m.variable).filter(([k, x]) => k !== "$Type" && x !== "" && x != null && x !== false) : [];
    return `(NanoflowParameterMapping :parameter ${str(m.parameter)}${m.expression ? ` :expression ${str(m.expression)}` : ""}${v.length ? ` :variable (PageVariable ${v.map(([k, x]) => `:${k} ${x === true ? "true" : str(x)}`).join(" ")})` : ""})`;
  });
  return `(CallNanoflowClientAction :nanoflow ${str(a.nanoflow)} :parameterMappings (${maps.join(" ")})${typeof a.disabledDuringExecution === "boolean" ? ` :disabledDuringExecution ${a.disabledDuringExecution}` : ""}${a.progressBar ? ` :progressBar ${str(a.progressBar)}` : ""})`;
}

// The ids of named widgets on a page, read by script: { name: id }. A read goes 8 levels deep, so it goes on from the
// stubs below that until every name is found, for at most `rounds` rounds.
export async function widgetIds(client, page, names, readObjects, rounds = 12) {
  const ids = {}, want = new Set(names);
  let from = [null];
  for (let i = 0; i < rounds && from.length && want.size; i++) {
    const answer = (await client.script(`(read ${from.map((id) => `(Pages$Page ${page}${id ? ` (id "${id}")` : ""} :depth 8)`).join(" ")})`)).join("\n");
    from = [];
    const walk = (v) => {
      if (Array.isArray(v)) return v.forEach(walk);
      if (!isObj(v)) return;
      if (v.$stub) { from.push(v.$id); return; }
      if (v.$id && want.has(v.name)) { ids[v.name] = v.$id; want.delete(v.name); }
      Object.values(v).forEach(walk);
    };
    for (const r of readObjects(answer)) walk(r.value);
  }
  return ids;
}

// What page-guard.mjs revert prints for a record and the page now (null: not read, so a root
// replace): comment lines, then the pg_patch_page call as the last line. Grid styling that differs
// is always listed for Josh, also when nothing else needs putting back.
// `ids` (the widgets' ids by name) is given on a script connection only: there a nanoflow action is put back by a script.
export function revertReport(rec, now, { why = "", file = "<record>", ids = null } = {}) {
  const [moduleName, pageName] = rec.page.split(".");
  const plan = ids && now ? revertPlan(rec.before, now) : null;
  const whole = { root: true, ops: [{ op: "replace", path: "", value: ids ? masked(rec.before) : rec.before }] };
  const r = plan ? plan.patches : now ? revertPatches(rec.before, now) : whole;
  // what is still to come after this call
  const later = plan ? plan.later : ids && hasNanoflow(rec.before) ? 1 : 0;
  const hand = now ? compareFacts(extractFacts(rec.before), extractFacts(now)).filter((f) => f.kind === "GRID-STYLE") : [];
  const lines = [];
  if (plan?.byHand) lines.push(`${plan.byHand} action(s) calling a nanoflow differ inside a widget's own settings or on a widget with no name: the connection can't put those back. Set them by hand in Studio Pro; the record holds them.`);
  if (plan && !r.ops.length && plan.sets.length) {
    const ops = [];
    for (const { widget, key, action } of plan.sets) {
      try {
        if (!ids[widget]) throw new Error("its id wasn't found");
        ops.push(`(set (id "${ids[widget]}") :${key} ${actionLisp(action)})`);
      } catch (e) { lines.push(`${widget}: its ${key} can't be put back by script (${e.message}). Set it by hand in Studio Pro; the record holds it: ${JSON.stringify(action)}`); }
    }
    if (!ops.length) return lines;
    lines.push(`# Puts ${rec.page} back as it was at ${rec.at}: the ${ops.length} action(s) that call a nanoflow, which pg_patch_page can't write.`);
    lines.push(`# Send it with lisp_run_script, then run: page-guard.mjs check ${rec.page} ${JSON.stringify(file)}`);
    lines.push(JSON.stringify({ script: `(update Pages$Page ${rec.page} ${ops.join(" ")})` }));
    return lines;
  }
  if (!r.ops.length && plan?.byHand) return lines;
  if (!r.ops.length) {
    lines.push(`${rec.page} already matches the record of ${rec.at}: nothing to put back over the connection.`);
    if (hand.length) lines.push("Design properties inside a Data grid 2 that differ, for Josh to set by hand in Studio Pro:");
    for (const f of hand) lines.push(`  ${f.text}`);
    return lines;
  }
  lines.push(`# Puts ${rec.page} back as it was at ${rec.at}.`);
  lines.push(r.root
    ? `# A root replace: it rewrites the whole page (${why || "the changes could not be narrowed to their own parts"}).`
    : `# ${r.ops.length} targeted operation(s): only the parts that changed (${[...new Set(r.ops.map((o) => o.op))].join(", ")}).`);
  lines.push("# Design properties inside a Data grid 2 do not come back over the connection, whichever way: any write to the page strips the ones in column content (11.12.6). Set those by hand in Studio Pro" + (hand.length ? ":" : "."));
  for (const f of hand) lines.push(`#   ${f.text}`);
  lines.push("# Apply it with pg_patch_page (from a shell: save the last line to a file and run mcp-call.mjs <port> pg_patch_page @<file>),");
  lines.push(later
    ? `# then run this revert once more: action(s) that call a nanoflow go back in a call of their own, by script, after this one.`
    : "# then run: page-guard.mjs check " + rec.page + " " + JSON.stringify(file));
  lines.push(JSON.stringify({ moduleName, pageName, patches: r.ops }));
  return lines;
}
