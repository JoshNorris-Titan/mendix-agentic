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

import { extractFacts, compareFacts, gridStyling } from "./page-facts.mjs";
import { notCompared } from "./page-own.mjs";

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

// What page-guard.mjs revert prints for a record and the page now (null: not read, so a root
// replace): comment lines, then the pg_patch_page call as the last line. `own` (page-own.mjs, ownBack) is the script
// (or ped_update_document calls, `own.calls`) for the settings that call can't write, printed before it: it may have to give the page its name back first. Grid styling that differs
// is always listed for Josh, also when nothing else needs putting back.
export function revertReport(rec, now, { why = "", file = "<record>", own = null, has = null } = {}) {
  const [moduleName, pageName] = rec.page.split(".");
  // the plain settings are the script's; a whole-page replace still carries the page as the record has it
  const without = (p) => Object.fromEntries(Object.entries(p).filter(([k]) => !own?.values.includes(k)));
  const some = now ? revertPatches(without(rec.before), without(now)) : null;
  const r = some && !some.root ? some : { root: true, ops: [{ op: "replace", path: "", value: rec.before }] };
  const hand = now ? compareFacts(extractFacts(rec.before), extractFacts(now)).filter((f) => f.kind === "GRID-STYLE") : [];
  const lines = [], unseen = notCompared(rec), bare = typeof rec.before.title === "string";
  const said = () => { if (unseen.length) lines.push(`# That write also named ${unseen.join(", ")}, which isn't among what is kept and compared: look at it in Studio Pro and put it back yourself.`); };
  const ownLines = () => {
    for (const h of own?.hand ?? []) lines.push(`# Not put back, set it in Studio Pro: the page's own ${h}.`);
    if (own?.script) lines.push("# The page's own settings that pg_patch_page can't write. Send this with lisp_run_script" + (r.ops.length ? ", before the call below:" : ":"), JSON.stringify({ script: own.script }));
    if (own?.calls?.length) lines.push(`# The page's own settings that pg_patch_page can't write. Send each line with ped_update_document, one at a time and in this order${r.ops.length ? ", before the call below" : ""}:`, ...own.calls.map((c) => JSON.stringify(c)));
  };
  if (!r.ops.length && (own?.script || own?.calls?.length || own?.hand.length)) {
    lines.push(`# Puts ${rec.page} back as it was at ${rec.at}.`);
    for (const f of hand) lines.push(`# In a Data grid 2, to set by hand in Studio Pro: ${f.text}`);
    said();
    ownLines();
    return lines;
  }
  if (!r.ops.length) {
    lines.push(`${rec.page} already matches the record of ${rec.at}${unseen.length ? " in all that is compared" : ""}: nothing to put back over the connection.`);
    said();
    if (bare && !rec.own) lines.push("Which languages its title had isn't in this record, which is from before the suite kept them: look at them yourself.");
    if (hand.length) lines.push("Design properties inside a Data grid 2 that differ, for Josh to set by hand in Studio Pro:");
    for (const f of hand) lines.push(`  ${f.text}`);
    return lines;
  }
  lines.push(`# Puts ${rec.page} back as it was at ${rec.at}.`);
  said();
  ownLines();
  lines.push(r.root
    ? `# A root replace: it rewrites the whole page (${why || "the changes could not be narrowed to their own parts"}).`
    : `# ${r.ops.length} targeted operation(s): only the parts that changed (${[...new Set(r.ops.map((o) => o.op))].join(", ")}).`);
  lines.push("# Design properties inside a Data grid 2 do not come back over the connection, whichever way: any write to the page strips the ones in column content (11.12.6). Set those by hand in Studio Pro" + (hand.length ? ":" : "."));
  for (const f of hand) lines.push(`#   ${f.text}`);
  const again = "Once it is sent, run this command again with --over-later-changes: it prints what is still to put back.";
  // a page it makes again starts with none of these (11.12.6 to 11.16.1); one that is there keeps all but the title's languages
  if (r.root && !now && !own && !rec.script) lines.push(`# If the page isn't there, this makes it without its own settings (roles, class, address and more)${bare ? "; and either way it leaves the title in one language" : ""}. ${rec.own ? again : "The record doesn't hold those: set them yourself."}`);
  else if (own?.later || (bare && (r.root || !own?.values.includes("title") || !rec.own))) lines.push(`# Up to Studio Pro 11.15 any pg_patch_page leaves a page's title in en_US only, and from a shell no check says so. ${rec.own ? again : `This record is from before the suite kept a title's languages. ${has ? `The page's title now has ${has}` : "Read them first (ped_read_document at /title)"}: after the call below, put back the ones it took with ped_update_document, by add at /title/translations.`}`);
  // the write that changed it left the grid's styling alone; this call wouldn't
  if (rec.operations && gridStyling(extractFacts(rec.before)).length) lines.push(`# The write this undoes was made with ped_update_document, which keeps that styling. To keep it now, put a changed value back the same way, at the path it was written to (${[...new Set(rec.operations.map((o) => o?.path))].join(", ")}), instead of sending the call below.`);
  lines.push("# Apply it with pg_patch_page (from a shell: save the last line to a file and run mcp-call.mjs <port> pg_patch_page @<file>),");
  lines.push("# then run: page-guard.mjs check " + rec.page + " " + JSON.stringify(file));
  lines.push(JSON.stringify({ moduleName, pageName, patches: r.ops }));
  return lines;
}
