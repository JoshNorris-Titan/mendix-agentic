// A page's title holds one text per language. ped_update_document on /title with a whole value drops every language the
// value doesn't hold, with no error (11.15.0, 11.16.1; SPB-318), and so does pg_patch_page with a bare text (11.12.6, 11.15.0).
// This works out, before the write is sent, which languages would go. model-preflight.mjs asks it; a change to one language's text (/title/translations/<n>/text) loses none.
import { readDocument } from "./mcp.mjs";

const steps = (p) => String(p ?? "").split("/").filter(Boolean);
// one translation as { code, text }: an object, or 11.18's [code, text]
const one = (t) => (Array.isArray(t) ? { code: t[0], text: t[1] } : { code: t?.languageCode ?? "en_US", text: t?.text });
const held = (list) => (list ?? []).map(one);
// what a whole value holds; a text without a language is en_US's (Studio Pro's own schema)
const inValue = (v) => (Array.isArray(v) ? held(v) : Array.isArray(v?.translations) ? held(v.translations) : v == null ? [] : [one(typeof v === "string" ? { text: v } : v)]);

// pg_patch_page's patches in ped_update_document's form
export const asOperations = (patches) => (Array.isArray(patches) ? patches : []).map((p) => ({ path: p?.path, operation: { type: p?.op === "replace" ? "set" : p?.op, value: p?.value } }));

// Does any operation replace, remove or re-label a translation? A new text for one, and one more added, don't.
export const touchesLanguages = (operations) => (Array.isArray(operations) ? operations : []).some((o) => {
  const [a, b, i, k, ...more] = steps(o?.path);
  if (a !== "title" || more.length) return false;
  if (b === undefined) return true;
  if (b !== "translations") return false;
  const add = o.operation?.type === "add";
  return i === undefined ? !add : k === undefined ? !add : k === "languageCode" || k === "0"; // "0": the code in 11.18's pair
});

// The languages of `now` ([{ code, text }], in order) that are gone once `operations` ran, those with an empty text left
// out. `asked`: they were each taken out by their number, so it is what the write is for.
export function languagesLost(now, operations) {
  let list = [...now], asked = true;
  for (const o of operations) {
    const [a, b, i, k] = steps(o?.path), { type, value, index } = o?.operation ?? {};
    if (a !== "title" || (b !== undefined && b !== "translations")) continue;
    if (i === undefined) {
      if (b && type === "add") list.splice(index ?? list.length, 0, one(value));
      else if (b && type === "remove") list.splice(index, 1);
      else { list = inValue(type === "remove" ? null : value); asked = false; }
    } else if (k === undefined && type === "remove") list.splice(i, 1);
    else if (k === undefined && type === "add") list.splice(i === "-" ? list.length : i, 0, one(value));
    else if (list[i] && (k === "text" || k === "1")) list[i] = { ...list[i], text: value };
    else if (list[i] && (k === undefined || k === "languageCode" || k === "0")) { list[i] = k ? { ...list[i], code: value } : one(value); asked = false; }
  }
  return { lost: now.filter((t) => t.text && !list.some((x) => x.code === t.code)).map((t) => t.code), asked };
}

// What to say about this write's title: { refuse } , { note } or {}. `title` as pg_read_page gave it: where that is a bare
// text it names no language, so the title is read again. `client()` opens the connection.
export async function titleRefusal(page, operations, title, client) {
  if (!touchesLanguages(operations)) return {};
  const bare = !Array.isArray(title?.translations);   // pg_read_page, and so pg_patch_page, knows no languages in it
  const how = `Set the text of one language at its own path instead${bare ? ", with ped_update_document" : ""}: /title/translations/<n>/text.`;
  let now;
  try {
    if (bare) title = await readDocument(await client(), "Pages$Page", page, { path: "/title", depth: 3 });
    if (title?.translations?.some((t) => t?.$stub)) throw new Error("Studio Pro's answer left them out");
    now = held(title?.translations);
  } catch (e) {
    return { refuse: `BLOCKED: this write replaces the title of ${page}, which drops every language the new value doesn't hold, and which languages it has couldn't be read (${e.message.split("\n")[0]}). Nothing was sent. ${how}` };
  }
  const { lost, asked } = languagesLost(now, operations);
  if (!lost.length) return {};
  if (asked) return { note: `This write takes ${lost.join(", ")} out of the title of ${page}.` };
  return { refuse: `BLOCKED: this write would drop ${lost.length > 1 ? "these languages" : "this language"} from the title of ${page}, with no error: ${now.filter((t) => lost.includes(t.code)).map((t) => `${t.code} ("${t.text}")`).join(", ")}. Nothing was sent. ${how} Here ${now.map((t, i) => `${i} is ${t.code}`).join(", ")}. To take a language out on purpose, remove it by its number at /title/translations.` };
}
