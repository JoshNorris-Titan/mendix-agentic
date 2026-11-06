// Undo a page write by touching only what changed (SPB-130). Compares the before-value record with
// the page as it is now (both as pg_read_page returns them) and returns the pg_patch_page operations
// that put back each part that differs, at the narrowest path that can be patched:
//   - a value that changed: replace at its own path;
//   - widgets added to a list: remove them (highest index first);
//   - widgets removed from a list: add them back at their old indexes (lowest first);
//   - anything else (a list both added to and changed, a property that appeared or went):
//     replace the nearest object above it.
// Design properties inside a Data grid 2 are left out: the connection can't write them (the write
// says it succeeded and saves nothing). On 11.12.6 any write to the page strips the ones in column
// content, a narrow one as much as a whole-page replace (SPB-130), so no undo over the connection
// brings them back: compareFacts lists them (GRID-STYLE) for Josh to set by hand in Studio Pro.
// When the differences can't be narrowed below the page itself, or would take more than `max`
// operations, `root` is true and the one operation is the whole-page replace.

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
          if (!diff(b[i], a[i], `${ptr}/${i}`, inGrid)) { ops.length = mark; local.push(i); }
        }
        for (const i of local) ops.push({ op: "replace", path: `${ptr}/${i}`, value: b[i] });
        return true;
      }
      if (a.length > b.length) {
        const added = extras(a, b);
        if (!added) return false;
        for (const i of [...added].reverse()) ops.push({ op: "remove", path: `${ptr}/${i}` });
        return true;
      }
      const gone = extras(b, a);
      if (!gone) return false;
      for (const i of gone) ops.push({ op: "add", path: `${ptr}/${i}`, value: b[i] });
      return true;
    }
    if (isObj(b) && isObj(a)) {
      const kb = Object.keys(b), ka = Object.keys(a);
      if (kb.length !== ka.length || kb.some((k) => !(k in a))) return false;
      const grid = inGrid || DATAGRID.test(String(b.widgetId || ""));
      for (const k of kb) {
        if (stable(b[k]) === stable(a[k])) continue;
        if (k === "designProperties" && inGrid) continue; // can't be written there; compareFacts lists it as GRID-STYLE
        const mark = ops.length;
        if (!diff(b[k], a[k], `${ptr}/${esc(k)}`, k === "appearance" ? inGrid : grid)) { ops.length = mark; ops.push({ op: "replace", path: `${ptr}/${esc(k)}`, value: b[k] }); }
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
