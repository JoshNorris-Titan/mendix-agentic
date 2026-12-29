// A page's title holds one text per language, and most ways to write it whole keep only the new text's language, with no
// error (SPB-318). Tried on 11.12.6, 11.15.0, 11.16.1, 11.17.1 and 11.18.0 (tested-limits.md, "A page title's languages"):
//   ped_update_document  /title whole keeps one language, and with translations in it no text at all (11.15, 11.16)
//   pg_patch_page        up to 11.15 it knows the title as one bare text, so ANY such write to the page, a widget's too, leaves one
//                        language; from 11.16 a title or a whole page replaces the languages with the ones it holds
//   lisp_run_script      :title makes a new text in one language (11.17, 11.18)
// A new text without a language is en_US's. model-preflight.mjs asks this file, before the write is sent, which languages
// would go. A change to one language's own text loses none.
import { parse } from "../../../../lib/lisp.mjs";
import { readDocument } from "./mcp.mjs";

const steps = (p) => String(p ?? "").split("/").filter(Boolean);
const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
// one translation as { code, text }: an object, or 11.18's [code, text]
const one = (t) => (Array.isArray(t) ? { code: t[0], text: t[1] } : { code: t?.languageCode ?? "en_US", text: t?.text });
export const languagesOf = (title) => (title?.translations ?? []).map(one);
// what a whole value holds. ped_update_document takes only its `text` and languageCode: given translations, it leaves the title empty (11.15.0, 11.16.1)
const inValue = (v, ped) => (ped && isObj(v) ? [one(v)] : Array.isArray(v) ? v.map(one) : Array.isArray(v?.translations) ? languagesOf(v) : v == null ? [] : [one(typeof v === "string" ? { text: v } : v)]);

// pg_patch_page's patches in ped_update_document's form; a whole page is its title here
export const asOperations = (patches) => (Array.isArray(patches) ? patches : []).map((p) => {
  const type = p?.op === "replace" ? "set" : p?.op, whole = !steps(p?.path).length && isObj(p?.value);
  return whole ? { path: "/title", page: true, operation: { type: "set", value: p.value.title } } : { path: p?.path, operation: { type, value: p?.value } };
});

// ... and a script's: every (set (id "...") :title X) in its updates of this page. `id`: the page's own, when it is known, so
// that another element's :title is told apart; a set whose element isn't spelled out counts as the page's.
export function scriptOperations(script, page, id) {
  const out = [], word = (n) => (n?.t === "sym" || n?.t === "str" ? n.v : null);
  const text = (n) => { // (Texts$Text "x" "nl_NL"?), or with :text and :languageCode; anything else says no language
    if (n?.t !== "list") return { text: "?" };
    const at = (k) => { const i = n.items.findIndex((x) => x.t === "kw" && x.v === k); return i < 0 ? undefined : word(n.items[i + 1]); }, plain = n.items.slice(1).filter((x, i, a) => x.t === "str" && a[i - 1]?.t !== "kw");
    return { text: at("text") ?? plain[0]?.v ?? "?", languageCode: at("languageCode") ?? plain[1]?.v };
  };
  const walk = (n) => {
    if (n.t !== "list") return;
    const target = n.items[1], other = id && target?.t === "list" && word(target.items[0]) === "id" && target.items[1]?.t === "str" && target.items[1].v.length === id.length && target.items[1].v !== id;
    if (word(n.items[0]) === "set" && !other) n.items.forEach((x, i) => { if (x.t === "kw" && x.v === "title") out.push({ path: "/title", operation: { type: "set", value: text(n.items[i + 1]) } }); });
    n.items.forEach(walk);
  };
  try { for (const f of parse(script)) if (word(f.items?.[0]) === "update" && word(f.items[2]) === page) walk(f); } catch {}
  return out;
}

// Does any operation replace, remove, re-label or empty a translation? A new text for one, and one more added, don't.
export const touchesLanguages = (operations) => (Array.isArray(operations) ? operations : []).some((o) => {
  const [a, b, i, k, ...more] = steps(o?.path);
  if (a !== "title" || more.length) return false;
  if (b === undefined) return true;
  if (b !== "translations") return false;
  const add = o.operation?.type === "add";
  return i === undefined || k === undefined ? !add : k === "languageCode" || k === "0" || !o.operation?.value; // "0": the code in 11.18's pair
});

// The languages of `now` ([{ code, text }], in order) that have no text any more once `operations` ran, those empty before left
// out. `asked`: they were each taken out by their number, so it is what the write is for.
export function languagesLost(now, operations, { ped = false } = {}) {
  let list = [...now], asked = true;
  for (const o of operations) {
    const [a, b, i, k] = steps(o?.path), { type, value, index } = o?.operation ?? {};
    if (a !== "title" || (b !== undefined && b !== "translations")) continue;
    if (i === undefined) {
      if (b && type === "add") list.splice(index ?? list.length, 0, one(value));
      else if (b && type === "remove") list.splice(index, 1);
      else { list = inValue(type === "remove" ? null : value, ped); asked = false; }
    } else if (k === undefined && type === "remove") list.splice(i, 1);
    else if (k === undefined && type === "add") list.splice(i === "-" ? list.length : i, 0, one(value));
    else if (list[i] && (k === "text" || k === "1")) list[i] = { ...list[i], text: value };
    else if (list[i] && (k === undefined || k === "languageCode" || k === "0")) { list[i] = k ? { ...list[i], code: value } : one(value); asked = false; }
  }
  return { lost: now.filter((t) => t.text && !list.some((x) => x.code === t.code && x.text)).map((t) => t.code), asked };
}

const named = (list) => list.map((t) => `${t.code} ("${t.text}")`).join(", ");
// What to say about this write's title: { refuse }, { note } or {}. `tool`: the write's. `title`: as pg_read_page gave it, a bare text
// up to 11.15. `full`: the title with its languages, when it was read already; else a bare one is read here. `client()` opens the connection.
export async function titleRefusal(page, operations, title, client, { tool = "ped_update_document", full = null } = {}) {
  const bare = typeof title === "string", patch = tool === "pg_patch_page", touches = touchesLanguages(operations);
  if (!touches && !(patch && bare)) return {};
  // seen on 11.12.6 and 11.15.0: the words become "[object Object]", or "undefined" for a whole page without a title
  if (patch && bare && operations.some((o) => o.path === "/title" && o.operation.type === "set" && typeof o.operation.value !== "string")) return { refuse: `BLOCKED: up to Studio Pro 11.15 pg_patch_page takes a page's title as one bare text. Without one, a title object included, it writes "undefined" or "[object Object]" as the title of ${page}, with no error. Nothing was sent. Give the title as pg_read_page has it ("${title}"), and change words with ped_update_document at /title/translations/<n>/text.` };
  const pairs = Array.isArray(title?.translations?.[0]);
  const how = tool === "lisp_run_script" ? `Set the text of one language on its own instead: (update Pages$Page ${page} (set (id "<that translation's id>") :text "...")), its id from (read (Pages$Page ${page} :depth 5)).`
    : `Set the text of one language at its own path instead${patch && bare ? ", with ped_update_document" : ""}: /title/translations/<n>/${pairs ? "1" : "text"}.`;
  let now;
  try {
    let t = full ?? title;
    if (!Array.isArray(t?.translations)) t = await readDocument(await client(), "Pages$Page", page, { path: "/title", depth: 3 });
    if (t?.translations?.some((x) => x?.$stub)) throw new Error("Studio Pro's answer left them out");
    now = languagesOf(t);
  } catch (e) {
    const why = e.message.split("\n")[0];
    if (patch && bare && !operations.some((o) => !o.page && touchesLanguages([o]))) return { note: `Up to Studio Pro 11.15 any pg_patch_page leaves a page's title in one language, and which languages ${page}'s title has couldn't be read (${why}). Look at its title after this write.` };
    return { refuse: `BLOCKED: this write replaces the title of ${page}, which drops every language the new value doesn't hold, and which languages it has couldn't be read (${why}). Nothing was sent. ${how}` };
  }
  // no pg_patch_page can keep them there, a whole page least of all: said, and after-page-write.mjs gives the calls that put them back
  if (patch && bare && !operations.some((o) => !o.page && touchesLanguages([o]))) {
    const go = now.filter((t) => t.text && t.code !== "en_US");
    return go.length ? { note: `Up to Studio Pro 11.15 any pg_patch_page leaves a page's title in en_US only, so this one takes ${named(go)} from the title of ${page}. The check after it gives the calls that put that back: send them. A small change made with ped_update_document keeps the title whole.` } : {};
  }
  const { lost, asked } = languagesLost(now, operations, { ped: tool === "ped_update_document" });
  if (!lost.length) return {};
  if (asked) return { note: `This write takes ${lost.join(", ")} out of the title of ${page}.` };
  const whole = operations.some((o) => o.page) ? "To replace the whole page, give it the title as pg_read_page has it, every language in it, and change words after that. " : "";
  return { refuse: `BLOCKED: this write would drop ${lost.length > 1 ? "these languages" : "this language"} from the title of ${page}, with no error: ${named(now.filter((t) => lost.includes(t.code)))}. Nothing was sent. ${whole}${how} Here ${now.map((t, i) => `${i} is ${t.code}`).join(", ")}. To take a language out on purpose, ${tool === "lisp_run_script" ? "remove its translation by its id" : "remove it by its number at /title/translations"}.` };
}

// The ped_update_document calls that give a title its languages back: `was` and `now` as read by path. `texts` false: only what a
// write that wasn't about the title does to it (a language gone, or moved to en_US), so words changed meanwhile stay.
export function titleCalls(page, was, now, { texts = true } = {}) {
  const w = languagesOf(was).filter((t) => t.code), n = languagesOf(now), calls = [];
  const send = (path, operation) => calls.push({ documentType: "Pages$Page", documentName: page, operations: [{ path, operation }] });
  if (texts) for (const t of w) { const i = n.findIndex((x) => x.code === t.code); if (i >= 0 && (n[i].text ?? "") !== (t.text ?? "")) send(`/title/translations/${i}/text`, { type: "set", value: t.text ?? "" }); }
  for (const t of w) if (!n.some((x) => x.code === t.code)) send("/title/translations", { type: "add", value: { $Type: "Texts$Translation", languageCode: t.code, text: t.text ?? "" } });
  // last, so the numbers above still hold
  for (let i = n.length - 1; i >= 0; i--) if (!w.some((t) => t.code === n[i].code)) send("/title/translations", { type: "remove", index: i });
  return calls;
}
