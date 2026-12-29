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

// ... and a script's (11.17, 11.18), as { operations, unsure }: a new :title for the page, and a translation removed, given another
// language or text, or added, by the ids of the latest read, the only ones Studio Pro takes. `own`: the page as a script reads
// it (page-own.mjs), its $id and, in $title, its title with the ids. A name bound with let is followed.
// Ids of one read are equally long (4 characters in every read seen). A :title set on an id that isn't the page's is another
// element's; one of another length has never been seen, and counts as the page's. `unsure`: the title's own ids aren't known, and the
// script changes something by its id that could be one of its languages.
export function scriptOperations(script, page, own) {
  const operations = [], id = own?.$id, titles = new Set(own?.$title?.$id ? [own.$title.$id] : []);
  let ids = (own?.$title?.translations ?? []).map((t) => t?.$id), unsure = false;
  const known = ids.length > 0 && ids.every(Boolean), word = (n) => (n?.t === "sym" || n?.t === "str" ? n.v : null), head = (n) => (n?.t === "list" ? word(n.items[0]) : null);
  const see = (n, env) => (n?.t === "sym" && env.has(n.v) ? env.get(n.v) : n);
  // what a target names: the id as text, or the new element a let bound
  const target = (n, env) => { const x = see(n, env); if (head(x) !== "id") return x; const y = see(x.items[1], env); return y?.t === "str" ? y.v : y; };
  const field = (n, k) => { const i = n.items.findIndex((x) => x.t === "kw" && x.v === k); return i < 0 ? undefined : n.items[i + 1]; };
  const plain = (n) => n.items.slice(1).filter((x, i, a) => x.t === "str" && a[i - 1]?.t !== "kw").map((x) => x.v);
  // (Texts$Text "x" "nl_NL"?) or (Texts$Translation "nl_NL" "x"), or with their names; anything else says no language
  const text = (n, env, first) => {
    if (n?.t !== "list") return { text: "?" };
    const [a, b] = plain(n), at = (k) => word(see(field(n, k), env)) ?? undefined;
    return { text: at("text") ?? (first === "text" ? a : b) ?? "?", languageCode: at("languageCode") ?? (first === "text" ? b : a) };
  };
  const put = (path, type, value) => operations.push({ path, operation: { type, value } });
  const walk = (n, env) => {
    if (n.t !== "list") return;
    const what = head(n), t = n.items.length > 1 ? target(n.items[1], env) : null, i = typeof t === "string" ? ids.indexOf(t) : -1;
    if (what === "let") {
      const inner = new Map(env);
      for (const b of n.items[1]?.items ?? []) if (b.t === "list" && word(b.items[0])) inner.set(word(b.items[0]), see(b.items[1], inner));
      n.items.slice(2).forEach((x) => walk(x, inner));
      return;
    }
    if (what === "set") {
      const title = field(n, "title"), code = field(n, "languageCode"), words = field(n, "text"), other = typeof t === "string" && id && t.length === id.length && t !== id;
      if (title && !other && t?.t !== "list") { const v = see(title, env); put("/title", "set", text(v, env, "text")); ids = [null]; titles.clear(); titles.add(v); }
      if (i >= 0 && code) put(`/title/translations/${i}/languageCode`, "set", word(see(code, env)) ?? "?");
      if (i >= 0 && words) put(`/title/translations/${i}/text`, "set", word(see(words, env)) ?? "?");
      if (!known && typeof t === "string" && t !== id && (code || (words && word(see(words, env)) === ""))) unsure = true;
    } else if (what === "remove") {
      if (titles.has(t)) put("/title", "remove");
      else if (i >= 0) { put(`/title/translations/${i}`, "remove"); ids.splice(i, 1); }
      else if (!known && typeof t === "string") unsure = true;
    } else if (what === "insert") {
      const at = see(n.items[1], env), where = head(at), spot = target(at?.items?.[1], env);
      if (where === "into" ? titles.has(spot) && word(at.items[2]) === "translations" : ids.includes(spot)) for (const x of n.items.slice(2)) { put("/title/translations/-", "add", text(see(x, env), env, "code")); ids.push(null); }
    }
    n.items.forEach((x) => walk(x, env));
  };
  try { for (const f of parse(script)) if (head(f) === "update" && word(f.items[2]) === page) walk(f, new Map()); } catch {}
  return { operations, unsure };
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

const notBare = (operations) => operations.some((o) => steps(o.path).join("/") === "title" && ["set", "add"].includes(o.operation.type) && typeof o.operation.value !== "string");
const needsBare = (page) => `BLOCKED: up to Studio Pro 11.15 pg_patch_page takes a page's title as one bare text. Without one, a title object included, it writes "undefined" or "[object Object]" as the title of ${page}, with no error. Nothing was sent.`;
// ... and about a page it makes, up to 11.15 (pg_read_page has no such page): why it is refused, or null
export const newPageTitle = (page, patches) => (notBare(asOperations(patches).filter((o) => o.page)) ? `${needsBare(page)} Give the title as a plain text, such as "Orders"; add a language after that with ped_update_document, by add at /title/translations.` : null);

const named = (list) => list.map((t) => `${t.code} ("${t.text}")`).join(", ");
// What to say about this write's title: { refuse, lost? }, { note } or {}. `tool`: the write's. `title`: as pg_read_page gave it, a bare text
// up to 11.15. `full`: the title with its languages, when it was read already; else a bare one is read here. `client()` opens the connection.
export async function titleRefusal(page, operations, title, client, { tool = "ped_update_document", full = null, unsure = false } = {}) {
  const bare = typeof title === "string", patch = tool === "pg_patch_page", touches = touchesLanguages(operations);
  if (!touches && unsure && languagesOf(title).some((t) => t.text)) return { note: `This script removes or changes something by its id, and whether that is a language of the title of ${page} (${named(languagesOf(title))}) couldn't be told: look at its title after this write.` };
  if (!touches && !(patch && bare)) return {};
  // seen on 11.12.6 and 11.15.0: the words become "[object Object]", or "undefined" for a whole page without a title
  if (patch && bare && notBare(operations)) return { refuse: `${needsBare(page)} Give the title as pg_read_page has it ("${title}"), and change words with ped_update_document at /title/translations/<n>/text.` };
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
  return { lost: named(now.filter((t) => lost.includes(t.code))), refuse: `BLOCKED: this write would drop ${lost.length > 1 ? "these languages" : "this language"} from the title of ${page}, with no error: ${named(now.filter((t) => lost.includes(t.code)))}. Nothing was sent. ${whole}${how} Here ${now.map((t, i) => `${i} is ${t.code}`).join(", ")}. To take a language out on purpose, ${tool === "lisp_run_script" ? "remove its translation by its id" : "remove it by its number at /title/translations"}.` };
}

// Up to 11.15: the title `was` with the words a pg_patch_page gave it, in the language whose words pg_read_page showed before
// (`shown`) and shows now (`words`). en_US's when it has both; when no language had them, the new words stay in en_US.
export function withWords(was, shown, words) {
  const list = (was?.translations ?? []).map((t) => ({ ...t }));
  if (words !== shown) {
    const t = list.find((x) => x.languageCode === "en_US" && x.text === shown) ?? list.find((x) => x.text === shown);
    if (t) t.text = words; else { const en = list.find((x) => x.languageCode === "en_US"); if (en) en.text = words; else list.push({ $Type: "Texts$Translation", languageCode: "en_US", text: words }); }
  }
  return { ...was, translations: list };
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
