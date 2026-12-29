// A page's own settings that pg_read_page leaves out and a script can change (11.17 and 11.18): its name,
// documentation, address (url) and more, 11.17's pop-up settings, class and "excluded" among them. For the page guard:
// model-preflight.mjs keeps them before a script, after-page-write.mjs reads them again, page-guard.mjs revert puts
// them back with a script of its own, since pg_patch_page can't write what pg_read_page doesn't give. Before 11.17
// ped_update_document changes them (address, documentation, roles, pop-up size, class): read and put back with the ped_ tools. There
// they are kept before a pg_patch_page too, which leaves a title in one language up to 11.15 (page-title.mjs).
import { parse, readObjects, results } from "../../../../lib/lisp.mjs";
import { readDocument, readProperties } from "./mcp.mjs";
import { str } from "./mf-lisp.mjs";
import { extractFacts, compareFacts } from "./page-facts.mjs";
import { titleCalls } from "./page-title.mjs";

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
  if (v.title?.translations) v.$title = v.title; // not compared here: the ids a script names a language by (page-title.mjs)
  for (const k of IN_PAGE_READ) delete v[k];
  return v; // with the ids: a put-back needs them
}

// The same settings before 11.17, asked for by path: a whole read leaves out the ones at their default (11.15 up)
const VALUES = ["name", "documentation", "excluded", "canvasWidth", "canvasHeight", "popupCloseAction", "popupWidth", "popupHeight", "popupResizable", "markAsUsed", "url", "autofocus", "allowedRoles"];
const LOOKS = ["class", "style", "dynamicClasses"];
// a title's languages by number, in the same call; a title that fills them all is read whole
const TEXTS = Array.from({ length: 10 }, (_, i) => `/title/translations/${i}`);
// The paths a ped_update_document call wrote that neither these nor pg_read_page show: said, never passed off as unchanged
export const notCompared = (rec) => [...new Set((Array.isArray(rec.operations) ? rec.operations : []).map((o) => String(o?.path ?? "")).filter((p) => {
  const [a, b] = p.split("/").filter(Boolean);
  return a && !["title", "layoutCall", "parameters", "variables", ...VALUES].includes(a) && !(a === "appearance" && LOOKS.includes(b));
}))];
async function readPedOwn(mcp, name) {
  const got = await readProperties(mcp, "Pages$Page", name, [...VALUES.map((k) => `/${k}`), ...LOOKS.map((k) => `/appearance/${k}`), ...TEXTS]);
  const pick = (keys, at) => Object.fromEntries(keys.map((k) => [k, got[`${at}${k}`]]).filter(([, v]) => v !== undefined && v !== null));
  const own = { ...pick(VALUES, "/"), appearance: pick(LOOKS, "/appearance/") };
  // pg_read_page gives a title as one bare text up to 11.15: its languages are only here
  const texts = TEXTS.map((p) => got[p]).filter((t) => t && !t.$stub && t.languageCode !== undefined);
  own.title = texts.length && texts.length < TEXTS.length ? { $Type: "Texts$Text", translations: texts } : await readDocument(mcp, "Pages$Page", name, { path: "/title", depth: 3 });
  if (own.documentation === undefined && own.url === undefined) throw new Error("Studio Pro's answer held none of them");
  return own;
}
// ... with the tools this connection has. Only a script's read gives the page's $id.
export const readOwnFor = async (mcp, name) => ((await mcp.kind()) === "script" ? readOwn : readPedOwn)(mcp, name);

// The new name of a page a script renamed: of the names the script gives (`:name "X"`), the one whose page has the
// record's id. null when it isn't one of them. ped_update_document names the page it changes, so there it is the name it set.
export async function renamedTo(mcp, record) {
  if (record.operations) {
    const to = record.operations.filter((o) => /^\/*name\/*$/.test(o?.path ?? "")).at(-1)?.operation?.value;
    return /^\w+$/.test(to ?? "") ? `${record.page.split(".")[0]}.${to}` : null;
  }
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

// ownBack for a page changed with ped_update_document: `calls`, one operation in each, since a list's operations in one
// call can land in another order; the name first, and the rest under it. Roles and class are pg_patch_page's when
// pg_read_page gives them; the title's words never are, since that would take a bare text and drop the other languages.
// `titleLater`: a pg_patch_page still to be sent drops them once more, so the title waits for it.
export function ownBackPed(page, was, now, patched, { titleLater = false } = {}) {
  const calls = [], values = Object.keys(was).filter((k) => ["string", "number", "boolean"].includes(typeof was[k]));
  let at = page;
  const send = (path, operation) => calls.push({ documentType: "Pages$Page", documentName: at, operations: [{ path, operation }] });
  if (was.name && now.name && was.name !== now.name) { send("/name", { type: "set", value: was.name }); at = `${page.split(".")[0]}.${was.name}`; }
  const back = (b, a, at) => { for (const k of Object.keys(b)) if (k !== "name" && typeof b[k] !== "object" && b[k] !== a[k]) send(`${at}${k}`, { type: "set", value: b[k] }); };
  back(was, now, "/");
  if (!("appearance" in patched)) back(was.appearance ?? {}, now.appearance ?? {}, "/appearance/");
  if (Array.isArray(was.allowedRoles) && !("allowedRoles" in patched)) {
    const roles = now.allowedRoles ?? [];
    for (let i = roles.length - 1; i >= 0; i--) if (!was.allowedRoles.includes(roles[i])) send("/allowedRoles", { type: "remove", index: i });
    for (const r of was.allowedRoles) if (!roles.includes(r)) send("/allowedRoles", { type: "add", value: r });
  }
  let later = false;
  if (was.title?.translations && now.title?.translations) {
    values.push("title");
    const texts = titleCalls(at, was.title, now.title);
    if (titleLater && (texts.length || was.title.translations.some((t) => t.text && t.languageCode !== "en_US"))) later = true; else calls.push(...texts);
  }
  return { script: null, calls, hand: [], values, later };
}

// The script that makes a deleted page again, empty, for the put-back to fill
export function emptyPage(rec) {
  const [moduleName, pageName] = rec.page.split("."), b = rec.before;
  const layout = b.layout ?? b.layoutCall?.layout, roles = (b.allowedRoles ?? []).filter((r) => typeof r === "string");
  return `(create Pages$Page ${moduleName} ${str(rec.folder ?? "")} (Page ${str(pageName)} :title (Texts$Text ${str(pageName)}) :layoutCall (LayoutCall ${str(layout)} :arguments ()) :parameters () :variables () :allowedRoles (${roles.map(str).join(" ")})))`;
}
