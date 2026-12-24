// A page's own settings that pg_read_page leaves out and a script can change (11.17 and 11.18): its name,
// documentation, address (url) and more, 11.17's pop-up settings, class and "excluded" among them. For the page guard:
// model-preflight.mjs keeps them before a script, after-page-write.mjs reads them again, page-guard.mjs revert puts
// them back with a script of its own, since pg_patch_page can't write what pg_read_page doesn't give.
import { parse, readObjects, results } from "../../../../lib/lisp.mjs";
import { str } from "./mf-lisp.mjs";
import { extractFacts, compareFacts } from "./page-facts.mjs";

const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
const noIds = (v) => JSON.stringify(v, (k, x) => (k === "$id" ? undefined : isObj(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));
const short = (v) => { const s = typeof v === "string" ? `"${v}"` : noIds(v) ?? "nothing"; return s.length > 120 ? `${s.slice(0, 117)}...` : s; };

// pg_read_page's answer when there is no such page, in full: "Page not found". Any other failed read says nothing about
// whether the page is there. (The read client puts the tool's name before an answer marked as an error.)
export const noSuchPage = (text) => /^(?:pg_read_page: )?Page(?: '[^']*')? not found\.?$/i.test(String(text ?? "").trim());

// What pg_read_page holds on both versions, in full: compared there
const IN_PAGE_READ = ["$Type", "parameters", "layoutCall", "title", "allowedRoles", "variables"];
export async function readOwn(mcp, name) {
  const [answer] = results(await mcp.call("lisp_run_script", { script: `(read (Pages$Page ${name} :depth 4))` }));
  const v = readObjects(answer)[0]?.value;
  if (!v?.$id || typeof v.name !== "string") throw new Error("Studio Pro's answer held no page");
  for (const k of IN_PAGE_READ) delete v[k];
  return v; // with the ids: a put-back needs them
}

// The new name of a page a script renamed: of the names the script gives (`:name "X"`), the one whose page has the
// record's id. null when it isn't one of them.
export async function renamedTo(mcp, record) {
  const [moduleName] = record.page.split("."), names = new Set();
  const walk = (n) => { if (n.t !== "list") return; n.items.forEach((x, i) => { if (x.t === "kw" && x.v === "name" && n.items[i + 1]?.t === "str") names.add(n.items[i + 1].v); walk(x); }); };
  try { parse(record.script).forEach(walk); } catch {}
  for (const n of names) {
    if (!/^\w+$/.test(n)) continue;
    try { if ((await readOwn(mcp, `${moduleName}.${n}`)).$id === record.own.$id) return `${moduleName}.${n}`; } catch {}
  }
  return null;
}

// compareFacts with the own settings in it; they count only when both sides have them
export function pageFindings(before, own, after, ownAfter) {
  const both = own && ownAfter;
  return compareFacts(extractFacts(before, both ? own : null), extractFacts(after, both ? ownAfter : null));
}

// What changed in a page between two reads, additions too, in lines for a person: what a put-back would undo of a
// later change. `ops` are the operations that turn the first read into the second.
export function changeLines(first, ownFirst, second, ownSecond, { root, ops }) {
  const said = pageFindings(first, ownFirst, second, ownSecond).map((f) => f.text);
  if (root) return [...said, "more of the page than can be listed part by part"];
  return [...said, ...ops.map((o) => `${{ add: "added at", remove: "removed from", replace: "changed at" }[o.op]} ${o.path}${o.op === "remove" ? "" : `: ${short(o.value)}`}`)];
}

// The script that puts the own settings back, or null, and the ones it can't (`hand`). `patched`: the page as
// pg_read_page gives it now. The settings that hold others (class, the close action) are pg_patch_page's when it has
// them; plain values are always the script's (`values`), since 11.18's read leaves an empty address or documentation
// out, and a whole-page replace without them clears neither. `page`: the name the page has now.
export function ownBack(page, was, now, patched) {
  const hand = [], sets = [], values = Object.keys(was).filter((k) => !k.startsWith("$") && ["string", "number", "boolean"].includes(typeof was[k])), isValue = (v) => ["string", "number", "boolean"].includes(typeof v);
  const lit = (v) => (typeof v === "string" ? str(v) : String(v));
  const set = (id, parts) => { if (parts.length) sets.push(`(set (id ${str(id)}) ${parts.join(" ")})`); };
  const own = [];
  for (const [k, b] of Object.entries(was)) {
    const a = now[k];
    if (k.startsWith("$") || (k in patched && !values.includes(k)) || noIds(a) === noIds(b)) continue;
    if (isValue(b)) { own.push(`:${k} ${lit(b)}`); continue; }
    const fields = isObj(b) ? Object.entries(b).filter(([f]) => !f.startsWith("$")) : [];
    if (isObj(b) && isObj(a) && a.$Type === b.$Type && a.$id) { // the same object: only the values that differ
      const parts = [];
      for (const [f, v] of fields) if (noIds(v) !== noIds(a[f])) { if (isValue(v) && f !== "designProperties") parts.push(`:${f} ${lit(v)}`); else hand.push(`${k}.${f} (was ${short(v)})`); }
      set(a.$id, parts);
    } else if (isObj(b) && !b.$stub && fields.every(([, v]) => isValue(v))) own.push(`:${k} (${[b.$Type, ...fields.map(([f, v]) => `:${f} ${lit(v)}`)].join(" ")})`);
    else hand.push(`${k} (was ${short(b)})`);
  }
  set(now.$id, own);
  return { script: sets.length ? `(update Pages$Page ${page} ${sets.join(" ")})` : null, hand, values };
}

// The script that makes a deleted page again, empty, for the put-back to fill
export function emptyPage(rec) {
  const [moduleName, pageName] = rec.page.split("."), b = rec.before;
  const layout = b.layout ?? b.layoutCall?.layout, roles = (b.allowedRoles ?? []).filter((r) => typeof r === "string");
  return `(create Pages$Page ${moduleName} ${str(rec.folder ?? "")} (Page ${str(pageName)} :title (Texts$Text ${str(pageName)}) :layoutCall (LayoutCall ${str(layout)} :arguments ()) :parameters () :variables () :allowedRoles (${roles.map(str).join(" ")})))`;
}
