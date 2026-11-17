// Turns a JSON sample into the element tree Studio Pro builds for a JSON structure (JsonStructures$JsonElement),
// so the suite can create one through the model service on every version (SPB-028). The rules are Studio Pro
// 11.15.0's own, read from trees it built (test/fixtures/json-structures/studio-pro-11.15.0.json) and from its
// libraries: Humanizer 2.14's English singular rules, and Mendix.Common's reserved words.
//
//   import { buildTree, flatten, diffFields } from "./json-tree.mjs";
//   const { elements, refusals } = buildTree(sampleText);   // refusals: [] or the reasons the sample is refused
//
// Refused (the sample would lose a type, or Studio Pro builds a muddled tree): null values, empty arrays, a list of
// plain values with more than one type, items of one list that disagree on a field's kind, duplicate keys,
// invalid JSON, and a bare value at the top.

// ---------- a JSON parser that keeps key order, raw number text and duplicate keys ----------
export function parseJson(text) {
  let i = 0;
  const err = (m) => { throw new Error(`invalid JSON at character ${i}: ${m}`); };
  const ws = () => { while (/\s/.test(text[i] ?? "")) i++; };
  function value() {
    ws();
    const c = text[i];
    if (c === "{") {
      i++; const entries = []; ws();
      if (text[i] === "}") { i++; return { kind: "object", entries }; }
      for (;;) {
        ws(); if (text[i] !== '"') err("expected a key");
        const key = str(); ws(); if (text[i++] !== ":") err("expected ':'");
        entries.push([key, value()]); ws();
        if (text[i] === ",") { i++; continue; }
        if (text[i++] === "}") return { kind: "object", entries };
        err("expected ',' or '}'");
      }
    }
    if (c === "[") {
      i++; const items = []; ws();
      if (text[i] === "]") { i++; return { kind: "array", items }; }
      for (;;) {
        items.push(value()); ws();
        if (text[i] === ",") { i++; continue; }
        if (text[i++] === "]") return { kind: "array", items };
        err("expected ',' or ']'");
      }
    }
    if (c === '"') return { kind: "string", value: str() };
    const m = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?/.exec(text.slice(i));
    if (m && m[0]) { i += m[0].length; return { kind: "number", raw: m[0], float: !!(m[2] || m[3]) }; }
    for (const [w, v] of [["true", true], ["false", false], ["null", null]]) if (text.startsWith(w, i)) { i += w.length; return v === null ? { kind: "null" } : { kind: "boolean", value: v }; }
    err("unexpected character");
  }
  function str() {
    let j = i + 1, out = "";
    for (;;) {
      const c = text[j];
      if (c === undefined) err("unterminated string");
      if (c === '"') { i = j + 1; return out; }
      if (c === "\\") {
        const e = text[j + 1];
        if (e === "u") { if (!/^[0-9a-fA-F]{4}$/.test(text.slice(j + 2, j + 6))) err("bad \\u escape"); out += String.fromCharCode(parseInt(text.slice(j + 2, j + 6), 16)); j += 6; continue; }
        out += { '"': '"', "\\": "\\", "/": "/", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t" }[e] ?? err("bad escape"); j += 2; continue;
      }
      if (c < " ") err("a raw control character inside a string (write it as an escape such as \\n)");
      out += c; j++;
    }
  }
  const v = value(); ws();
  if (i < text.length) err("text after the JSON");
  return v;
}

// ---------- Humanizer 2.14 English singular rules (Vocabularies.Default), as Studio Pro calls them ----------
const PLURALS = [["$", "s"], ["s$", "s"], ["(ax|test)is$", "$1es"],
  ["(octop|vir|alumn|fung|cact|foc|hippopotam|radi|stimul|syllab|nucle)us$", "$1i"],
  ["(alias|bias|iris|status|campus|apparatus|virus|walrus|trellis)$", "$1es"],
  ["(buffal|tomat|volcan|ech|embarg|her|mosquit|potat|torped|vet)o$", "$1oes"], ["([dti])um$", "$1a"], ["sis$", "ses"],
  ["(?:([^f])fe|([lr])f)$", "$1$2ves"], ["(hive)$", "$1s"], ["([^aeiouy]|qu)y$", "$1ies"], ["(x|ch|ss|sh)$", "$1es"],
  ["(matr|vert|ind|d)(ix|ex)$", "$1ices"], ["(^[m|l])ouse$", "$1ice"], ["^(ox)$", "$1en"], ["(quiz)$", "$1zes"],
  ["(buz|blit|walt)z$", "$1zes"], ["(hoo|lea|loa|thie)f$", "$1ves"], ["(alumn|alg|larv|vertebr)a$", "$1ae"],
  ["(criteri|phenomen)on$", "$1a"]];
const SINGULARS = [["s$", ""], ["(n)ews$", "$1ews"], ["([dti])a$", "$1um"],
  ["(analy|ba|diagno|parenthe|progno|synop|the|ellip|empha|neuro|oa|paraly)ses$", "$1sis"], ["([^f])ves$", "$1fe"],
  ["(hive)s$", "$1"], ["(tive)s$", "$1"], ["([lr]|hoo|lea|loa|thie)ves$", "$1f"], ["(^zomb)?([^aeiouy]|qu)ies$", "$2y"],
  ["(s)eries$", "$1eries"], ["(m)ovies$", "$1ovie"], ["(x|ch|ss|sh)es$", "$1"], ["(^[m|l])ice$", "$1ouse"],
  ["(?<!^[a-z])(o)es$", "$1"], ["(shoe)s$", "$1"], ["(cris|ax|test)es$", "$1is"],
  ["(octop|vir|alumn|fung|cact|foc|hippopotam|radi|stimul|syllab|nucle)i$", "$1us"],
  ["(alias|bias|iris|status|campus|apparatus|virus|walrus|trellis)es$", "$1"], ["^(ox)en", "$1"], ["(matr|d)ices$", "$1ix"],
  ["(vert|ind)ices$", "$1ex"], ["(quiz)zes$", "$1"], ["(buz|blit|walt)zes$", "$1z"], ["(alumn|alg|larv|vertebr)ae$", "$1a"],
  ["(criteri|phenomen)a$", "$1on"], ["([b|r|c]ook|room|smooth)ies$", "$1ie"]];
// AddIrregular(singular, plural, matchEnding = true)
for (const [s, p, ending = true] of [["person", "people"], ["man", "men"], ["human", "humans"], ["child", "children"],
  ["sex", "sexes"], ["glove", "gloves"], ["move", "moves"], ["goose", "geese"], ["wave", "waves"], ["foot", "feet"],
  ["tooth", "teeth"], ["curriculum", "curricula"], ["database", "databases"], ["zombie", "zombies"], ["personnel", "personnel"],
  ["cache", "caches"], ["ex", "exes", false], ["is", "are", false], ["that", "those", false], ["this", "these", false],
  ["bus", "buses", false], ["die", "dice", false], ["tie", "ties", false]]) {
  if (ending) { PLURALS.push([`(${s[0]})${s.slice(1)}$`, `$1${p.slice(1)}`]); SINGULARS.push([`(${p[0]})${p.slice(1)}$`, `$1${s.slice(1)}`]); }
  else { PLURALS.push([`^${s}$`, p]); SINGULARS.push([`^${p}$`, s]); }
}
const UNCOUNTABLE = new Set(["staff", "training", "equipment", "information", "corn", "milk", "rice", "money", "species",
  "series", "fish", "sheep", "deer", "aircraft", "oz", "tsp", "tbsp", "ml", "l", "water", "waters", "semen", "sperm", "bison",
  "grass", "hair", "mud", "elk", "luggage", "moose", "offspring", "salmon", "shrimp", "someone", "swine", "trout", "tuna",
  "corps", "scissors", "means", "mail", "metadata"]);
const compiled = (rules) => rules.map(([p, r]) => [new RegExp(p, "i"), r]);
const P = compiled(PLURALS), Sg = compiled(SINGULARS);
function applyRules(rules, word) {
  if (!word) return word;
  if (UNCOUNTABLE.has(word.toLowerCase())) return word;
  for (let i = rules.length - 1; i >= 0; i--) {
    const [re, rep] = rules[i];
    if (re.test(word)) {
      const out = word.replace(re, rep);
      // Humanizer's MatchUpperCase: keep a capital first letter
      return /^[A-Z]/.test(word) && /^[a-z]/.test(out) ? out[0].toUpperCase() + out.slice(1) : out;
    }
  }
  return null;
}
// Singularize(word, inputIsKnownToBePlural: false)
export function singularize(word) {
  const result = applyRules(Sg, word);
  const asPlural = applyRules(P, word);
  const back = applyRules(Sg, asPlural);
  if (asPlural !== word && word + "s" !== asPlural && back === word && result !== word) return word;
  return result ?? word;
}

// ---------- names ----------
// Mendix.Common's reserved words (Java keywords, then Mendix's own); compared ignoring case
export const RESERVED = new Set(["abstract", "assert", "boolean", "break", "byte", "case", "catch", "char", "class", "com", "const",
  "continue", "default", "do", "double", "else", "enum", "extends", "false", "final", "finally", "float", "for", "if", "goto",
  "implements", "import", "instanceof", "int", "interface", "long", "native", "new", "null", "package", "private", "protected",
  "public", "return", "short", "static", "strictfp", "super", "switch", "synchronized", "this", "throw", "throws", "transient",
  "true", "try", "void", "volatile", "while", "mendixobject", "__filename__", "changedby", "changeddate", "context",
  "createddate", "currentuser", "empty", "guid", "id", "object", "owner", "submetaobjectname", "type", "con"]);
export function exposedName(key) {
  const s = key.replace(/[^A-Za-z0-9_]/g, "_");
  if (!s) return "_";
  if (RESERVED.has(s.toLowerCase()) || /^[0-9]/.test(s)) return `_${s}`;
  return s[0].toUpperCase() + s.slice(1);
}
const itemName = (arrayName) => { const one = singularize(arrayName); return exposedName(one === arrayName ? `${arrayName}Item` : one); };

// ---------- values ----------
const INT32 = [-(2n ** 31n), 2n ** 31n - 1n], INT64 = [-(2n ** 63n), 2n ** 63n - 1n];
function decimalText(raw) {
  // C#'s decimal.Parse(raw, Float).ToString(): the value with its scale, never an exponent
  const m = /^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(raw);
  let digits = m[2] + (m[3] ?? ""), scale = (m[3] ?? "").length - Number(m[4] ?? 0);
  if (scale < 0) { digits += "0".repeat(-scale); scale = 0; }
  digits = digits.replace(/^0+(?=\d)/, "");
  if (scale > 0) { digits = digits.padStart(scale + 1, "0"); digits = `${digits.slice(0, -scale)}.${digits.slice(-scale)}`; }
  return m[1] + digits;
}
const pad = (n, w = 2) => String(n).padStart(w, "0");
function localIso(ms, ticks) {
  // .NET "o" for a local DateTime: local wall time, 7 fraction digits, the local offset at that instant
  const d = new Date(ms), off = -d.getTimezoneOffset();
  return `${String(d.getFullYear()).padStart(4, "0")}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(ticks, 7)}${off < 0 ? "-" : "+"}${pad(Math.floor(Math.abs(off) / 60))}:${pad(Math.abs(off) % 60)}`;
}
// Newtonsoft's date parsing (DateParseHandling.DateTime, RoundtripKind), as the originalValue text, or null
export function dateTimeText(s) {
  let m = /^\/Date\((-?\d+)([+-]\d{4})?\)\/$/.exec(s);
  if (m) {
    const ms = Number(m[1]);
    // with an offset, Newtonsoft makes a local DateTime (written with the PC's offset); without one, UTC
    if (m[2]) return localIso(ms, (((ms % 1000) + 1000) % 1000) * 10000);
    const d = new Date(ms); return `${d.toISOString().slice(0, 19)}.${pad(d.getUTCMilliseconds() * 10000, 7)}Z`;
  }
  m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(Z|[+-]\d{2}(?::?\d{2})?)?$/.exec(s);
  if (!m) return null;
  const [, y, mo, da, h, mi, se, frac = "", zone] = m;
  // a date that doesn't exist (Feb 30, month 13, hour 24, year 0) isn't a date to Newtonsoft: a String field
  if (+y < 1 || +mo < 1 || +mo > 12 || +h > 23 || +mi > 59 || +se > 59) return null;
  const dim = new Date(Date.UTC(2000, +mo, 0)).getUTCDate() - (+mo === 2 && !(+y % 4 === 0 && (+y % 100 !== 0 || +y % 400 === 0)) ? 1 : 0);
  if (+da < 1 || +da > dim) return null;
  let ticks = Math.round(Number(`0.${frac || "0"}`) * 1e7), carry = 0;
  if (ticks >= 1e7) { ticks -= 1e7; carry = 1; }
  const at = new Date(Date.UTC(2000, +mo - 1, +da, +h, +mi, +se + carry));
  at.setUTCFullYear(+y, +mo - 1, +da); // Date.UTC reads years 0-99 as 1900-1999
  at.setUTCHours(+h, +mi, +se + carry);
  const utcMs = at.getTime();
  const iso = (d) => `${String(d.getUTCFullYear()).padStart(4, "0")}${d.toISOString().slice(d.toISOString().indexOf("-", 1), 19)}`;
  if (zone === undefined) return `${iso(new Date(utcMs))}.${pad(ticks, 7)}`;
  if (zone === "Z") return `${iso(new Date(utcMs))}.${pad(ticks, 7)}Z`;
  const z = /^([+-])(\d{2}):?(\d{2})?$/.exec(zone);
  const offMin = (z[1] === "-" ? -1 : 1) * (Number(z[2]) * 60 + Number(z[3] ?? 0));
  return localIso(utcMs - offMin * 60000 + 0, ticks);
}
function valueOf(node) {
  if (node.kind === "string") {
    const dt = dateTimeText(node.value);
    return dt ? { primitiveType: "DateTime", originalValue: JSON.stringify(dt) } : { primitiveType: "String", originalValue: JSON.stringify(node.value) };
  }
  if (node.kind === "boolean") return { primitiveType: "Boolean", originalValue: String(node.value) };
  if (node.float) return { primitiveType: "Decimal", originalValue: decimalText(node.raw) };
  const n = BigInt(node.raw);
  const type = n >= INT32[0] && n <= INT32[1] ? "Integer" : n >= INT64[0] && n <= INT64[1] ? "Long" : "Decimal";
  return { primitiveType: type, originalValue: node.raw };
}

// ---------- the tree ----------
const BASE = { $Type: "JsonStructures$JsonElement", primitiveType: "Unknown", isDefaultType: false, minOccurs: 0, maxOccurs: 1,
  nillable: true, exposedItemName: "", maxLength: -1, fractionDigits: -1, totalDigits: -1, errorMessage: "", warningMessage: "", originalValue: "" };
const el = (o) => ({ ...BASE, children: [], ...o });

// merge the items of a list into one: an object's fields are the union (first-seen order, the first item's value
// kept), as Studio Pro does; a disagreement on what a field is (object, list, value, type) is refused
function mergeItems(items, where, refuse, field = false) {
  const kinds = new Set(items.map((x) => (x.kind === "object" || x.kind === "array" ? x.kind : "value")));
  if (kinds.size > 1) { refuse(`${where}: the items are a mix of ${[...kinds].join(" and ")}`); return items[0]; }
  if (kinds.has("value")) {
    const types = new Set(items.map((x) => (x.kind === "null" ? "null" : valueOf(x).primitiveType)));
    if (types.size > 1) refuse(field
      ? `${where}: the list's items give this field different types (${[...types].join(", ")}); make them agree (Studio Pro would keep the last one)`
      : `${where}: a list of plain values must hold one type, not ${[...types].join(" and ")}`);
    return items[0];
  }
  if (kinds.has("array")) return { kind: "array", items: items.flatMap((x) => x.items) };
  const order = [], byKey = new Map();
  for (const it of items) {
    // a key repeated inside one item is refused here, before the items are folded together
    const seen = new Set();
    for (const [k, v] of it.entries) {
      if (seen.has(k)) refuse(`${where}[]: the key "${k}" appears twice`);
      seen.add(k);
      if (!byKey.has(k)) { order.push(k); byKey.set(k, []); }
      byKey.get(k).push(v);
    }
  }
  return { kind: "object", entries: order.map((k) => { const vs = byKey.get(k); return [k, vs.length === 1 ? vs[0] : mergeItems(vs, `${where}.${k}`, refuse, true)]; }) };
}

export function buildTree(sampleText) {
  const refusals = [];
  const refuse = (m) => refusals.push(m);
  let root;
  try { root = parseJson(sampleText); } catch (e) { return { elements: [], refusals: [e.message] }; }
  if (root.kind !== "object" && root.kind !== "array") return { elements: [], refusals: ["the sample must be a JSON object or list at the top"] };
  const taken = new Map(); // object, list and wrapper names are unique across the structure: Name, Name_2, Name_3
  // compared ignoring case: a list "_this" makes an item "_This" become "_This_2"
  const unique = (n) => { const k = n.toLowerCase(), c = (taken.get(k) ?? 0) + 1; taken.set(k, c); return c === 1 ? n : `${n}_${c}`; };

  // keyed: this node is the value of an object key (a list named by a key names its items after it, singular;
  // a list inside a list, or at the top, has no key and its items get Studio Pro's default names)
  function build(node, path, name, where, { isItem = false, keyed = false } = {}) {
    const occ = isItem ? { minOccurs: 0, maxOccurs: -1 } : {};
    if (node.kind === "object") {
      const e = el({ elementType: "Object", path, exposedName: unique(name), ...occ });
      const seen = new Set();
      for (const [k, v] of node.entries) {
        if (seen.has(k)) refuse(`${where}: the key "${k}" appears twice`);
        seen.add(k);
        e.children.push(build(v, `${path}|${k}`, exposedName(k), `${where}.${k}`, { keyed: true }));
      }
      return e;
    }
    if (node.kind === "array") {
      const e = el({ elementType: "Array", path, exposedName: unique(name), ...occ });
      if (!node.items.length) { refuse(`${where}: an empty list hides what its items are; give one item`); return e; }
      const item = mergeItems(node.items, where, refuse);
      // named after the list's final (numbered) name: Bus_2 gives Bus_2Item
      const child = (dflt) => (keyed ? itemName(e.exposedName) : dflt);
      if (item.kind === "object") e.children.push(build(item, `${path}|(Object)`, child("JsonObject"), `${where}[]`, { isItem: true }));
      else if (item.kind === "array") e.children.push(build(item, `${path}|(Array)`, child("JsonArray"), `${where}[]`, { isItem: true }));
      else {
        const w = el({ elementType: "Wrapper", path: `${path}|(Wrapper)`, exposedName: unique(child("Wrapper")), minOccurs: 0, maxOccurs: -1 });
        w.children.push(valueEl(item, `${path}|(Wrapper)|(Value)`, "Value", `${where}[]`));
        e.children.push(w);
      }
      return e;
    }
    return valueEl(node, path, name, where);
  }
  function valueEl(node, path, name, where) {
    if (node.kind === "null") { refuse(`${where}: null hides the field's type; give a real value`); return el({ elementType: "Value", path, exposedName: name, originalValue: "null" }); }
    const v = valueOf(node);
    return el({ elementType: "Value", path, exposedName: name, ...v, maxLength: v.primitiveType === "String" ? 0 : -1 });
  }

  const top = build(root, root.kind === "object" ? "(Object)" : "(Array)", "Root", "the sample");
  top.minOccurs = 1;
  return { elements: [top], refusals };
}

// every field as path:type lines (for showing a structure and diffing two)
export function flatten(elements) {
  const out = [];
  const walk = (e) => { out.push(`${e.path} ${e.exposedName} ${e.elementType === "Value" ? e.primitiveType : e.elementType}`); e.children.forEach(walk); };
  elements.forEach(walk);
  return out;
}
export function diffFields(before, after) {
  const a = new Set(flatten(before)), b = new Set(flatten(after));
  return { added: [...b].filter((x) => !a.has(x)), removed: [...a].filter((x) => !b.has(x)) };
}
// compare two trees on what a person sees: every property except $ bookkeeping ($Type kept)
export function normalize(v) {
  if (Array.isArray(v)) return v.map(normalize);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).filter(([k]) => !k.startsWith("$") || k === "$Type").sort(([x], [y]) => x.localeCompare(y)).map(([k, x]) => [k, normalize(x)]));
  return v;
}
