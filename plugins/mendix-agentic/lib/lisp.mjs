// The model scripts of Studio Pro 11.17 and 11.18 (the connection's lisp_run_script tool), read the way the suite needs them: which
// top-level commands a script runs, whether any of them writes, which documents each write touches, what each error
// check covers, and what Studio Pro answered to each command. The language is described by the connection's own
// resource mendix://studio-pro/system-prompt; this reads only the parts the hooks and scripts act on.
//
// Commands (top-level forms):
//   reads   (find-document Type Module) (list-folder Module "path"?) (read (Type Name ...) ...) (describe Type ...)
//           (check-errors :type T? :document N? :severities (...)? :page (...)?)
//   writes  (create Type Module "folder" root) (update Type Name op ...) (delete-document Type Module.Name)
//           (create-module Module)
// Anything else counts as a write, so a command this file doesn't know is never let through as a read. The five reads
// are the whole read vocabulary of 11.17.0 and 11.18.0 (their system prompts, checked over tools/list and resources/read in SPB-234 and SPB-258):
// there is no (list-documents) or (list-modules), and Studio Pro answers "unknown form" to both. Documents are listed
// with find-document or list-folder; modules with the connection's list_modules tool, which isn't a script.

export const READ_COMMANDS = new Set(["find-document", "list-folder", "read", "describe", "check-errors"]);
export const WRITE_COMMANDS = new Set(["create", "update", "delete-document", "create-module"]);
// Whether a script has a comment (`;` to the end of the line, or a `#| ... |#` block) outside its strings. This
// reader doesn't skip comments: a comment's words are read as forms, so a commented script usually reads as a write
// (`;` alone is a form with no command). One that doesn't parse (an apostrophe in a comment reads as an unclosed
// string) is judged by its words instead, so with read commands only it reads as a read and is let through, which is
// harmless: no write is named. Nothing in a comment is ever quoted back.
export function hasComment(script) {
  const t = String(script ?? "");
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (c === "'" || c === '"') {
      for (i++; i < t.length && t[i] !== c; i++) if (t[i] === "\\") i++;
      continue;
    }
    if (c === ";" || (c === "#" && t[i + 1] === "|")) return true;
  }
  return false;
}

// The top-level commands of a script that are neither a known read nor a known write (a misspelling, a command 11.17
// doesn't have, a top-level let), in order, once each: only real command names, a list whose head is a bare symbol.
// [] when the script doesn't parse or has a comment (a comment's text is never named).
export function unknownCommands(script) {
  if (hasComment(script)) return [];
  let forms;
  try { forms = parse(script); } catch { return []; }
  const heads = forms.filter((f) => f.t === "list" && f.items.length && f.items[0].t === "sym").map((f) => f.items[0].v);
  return [...new Set(heads.filter((h) => !READ_COMMANDS.has(h) && !WRITE_COMMANDS.has(h)))];
}

// Why a script counts as a write, for a read-only agent's refusal (SPB-234), one sentence or "". In order: a comment
// (checked first, since this reader can't tell a write in a comment from a real one); then "" for a script that
// doesn't parse or has a known write command (the generic refusal is the reason); a command written as a string; a
// form with no command name; the unknown commands by name, with where to list documents and modules when one of them
// is list-documents or list-modules (11.17 has neither).
const COMMENT_REASON = "The script has a comment, which this check can't read past, so it counts as a write. Send it without comments; a write command in it is still refused.";
export function writeReason(script) {
  const t = String(script ?? "");
  if (hasComment(t)) return COMMENT_REASON;
  let forms;
  try { forms = parse(t); } catch { return ""; }
  if (forms.some((f) => f.t === "list" && f.items.length && f.items[0].t === "sym" && WRITE_COMMANDS.has(f.items[0].v))) return "";
  if (forms.some((f) => f.t === "list" && f.items.length && f.items[0].t === "str")) return "The script has a command written as a string (in quotes), so it counts as a write. Write command names bare, as in (find-document Type Module).";
  if (forms.some((f) => !(f.t === "list" && f.items.length && f.items[0].t === "sym"))) return "The script has a form with no command name, so it counts as a write.";
  const unknown = unknownCommands(t);
  if (!unknown.length) return "";
  let why = `${unknown.join(", ")} ${unknown.length > 1 ? "are not read commands" : "is not a read command"} over this connection, so the script counts as a write.`;
  if (unknown.some((u) => u === "list-documents" || u === "list-modules")) why += ' List documents with (find-document Type Module) or (list-folder Module "Folder"), and modules with the list_modules tool.';
  return why;
}
// documents a project has once: selected by type alone (`Settings$ProjectSettings nil`), checked with :type only
export const PROJECT_SINGLETONS = new Set(["Settings$ProjectSettings", "Security$ProjectSecurity", "Navigation$NavigationDocument"]);
// documents a module has once: selected by the module's name
export const MODULE_SINGLETONS = new Set(["DomainModels$DomainModel", "Security$ModuleSecurity", "Projects$ModuleSettings"]);
// the ledger's name for "the whole app owes a check": a delete can break a reference anywhere
export const WHOLE_APP = "(whole app)";

// One script → its top-level forms. Nodes: { t: "list", items } | { t: "str", v } | { t: "kw", v } | { t: "sym", v }
// | { t: "num", v }. Commas are whitespace; strings use '...' or "..." with backslash escapes. Throws on unbalanced
// parentheses or an unclosed string (Studio Pro then runs nothing either).
export function parse(script) {
  const s = String(script ?? "");
  let i = 0;
  const forms = [];
  const stack = [];
  const push = (node) => (stack.length ? stack[stack.length - 1].items.push(node) : forms.push(node));
  while (i < s.length) {
    const c = s[i];
    if (/[\s,]/.test(c)) { i++; continue; }
    if (c === "(") { stack.push({ t: "list", items: [] }); i++; continue; }
    if (c === ")") {
      if (!stack.length) throw new Error(`unbalanced ')' at ${i}`);
      push(stack.pop()); i++; continue;
    }
    if (c === "'" || c === '"') {
      let v = "";
      let j = i + 1;
      for (; j < s.length && s[j] !== c; j++) {
        if (s[j] === "\\" && j + 1 < s.length) {
          j++;
          v += { n: "\n", r: "\r", t: "\t" }[s[j]] ?? s[j];
          continue;
        }
        v += s[j];
      }
      if (j >= s.length) throw new Error(`unclosed string at ${i}`);
      push({ t: "str", v });
      i = j + 1;
      continue;
    }
    let j = i;
    while (j < s.length && !/[\s,()'"]/.test(s[j])) j++;
    const word = s.slice(i, j);
    if (word.startsWith(":")) push({ t: "kw", v: word.slice(1) });
    else if (/^-?\d+(\.\d+)?$/.test(word)) push({ t: "num", v: Number(word) });
    else push({ t: "sym", v: word });
    i = j;
  }
  if (stack.length) throw new Error("unbalanced '(': the script ends inside a form");
  return forms;
}

const atom = (n) => (n && (n.t === "sym" || n.t === "str") ? n.v : null);
const headOf = (n) => (n && n.t === "list" && n.items.length ? atom(n.items[0]) : null);

// keyword arguments of a form: { type: node, document: node, ... }
function keywords(items) {
  const out = {};
  for (let k = 0; k < items.length; k++) if (items[k].t === "kw") out[items[k].v] = items[k + 1];
  return out;
}

// A created document's name, when the script spells it: the root constructor's first argument, inside a let's body
// when there is one. null when it's a binding or otherwise not a literal (Studio Pro's answer names it after the call).
function createdName(root) {
  let r = root;
  while (r && r.t === "list" && headOf(r) === "let") r = r.items[2];
  if (!r || r.t !== "list" || r.items.length < 2) return null;
  const first = r.items[1];
  return first.t === "str" ? first.v : null;
}

// What one top-level form does: { command, write, docs: [{ name, type, module? }], check? }.
//   docs: the documents a write touches, named the way check-errors takes them back ("Module.Doc", a module
//         singleton by its module, a project singleton by its type, WHOLE_APP after a delete).
//   check: for check-errors, its filters { type, document } (null when absent) and whether it is a page request.
export function describeForm(form) {
  const command = headOf(form);
  if (!command) return { command: null, write: true, docs: [] };
  const a = form.items.slice(1);
  if (command === "check-errors") {
    const kw = keywords(a);
    return { command, write: false, docs: [], check: { type: atom(kw.type) ?? null, document: atom(kw.document) ?? null, page: !!kw.page, severities: kw.severities != null } };
  }
  if (READ_COMMANDS.has(command)) return { command, write: false, docs: [] };
  const type = atom(a[0]) ?? "";
  if (command === "create-module") {
    const m = atom(a[0]);
    return { command, write: true, docs: m ? [{ name: m, type: "Projects$Module", module: m }] : [] };
  }
  if (command === "create") {
    const module = atom(a[1]);
    const name = createdName(a[3]);
    return { command, write: true, docs: module ? [{ name: name ? `${module}.${name}` : null, type, module }] : [] };
  }
  if (command === "update") {
    const target = atom(a[1]);
    if (PROJECT_SINGLETONS.has(type) || target === "nil") return { command, write: true, docs: [{ name: type, type }] };
    return { command, write: true, docs: target ? [{ name: target, type, module: target.split(".")[0] }] : [] };
  }
  if (command === "delete-document") {
    // the document is gone, so only a check of the whole app can show what pointed at it
    return { command, write: true, docs: [{ name: WHOLE_APP, type: "" }] };
  }
  return { command, write: true, docs: [] };
}

// A whole script: { ok, error?, forms: [describeForm...], writes, docs }. A script that doesn't parse here is judged
// by its words: any write command named in it makes it a write, so a parse slip never turns a write into a read.
export function readScript(script) {
  let forms;
  try {
    forms = parse(script).map(describeForm);
  } catch (e) {
    const words = new Set((String(script ?? "").match(/\(\s*([a-z][a-z-]*)/g) || []).map((w) => w.replace(/^\(\s*/, "")));
    const writes = [...words].some((w) => WRITE_COMMANDS.has(w) || (!READ_COMMANDS.has(w) && w !== "let"));
    // a write this reader can't follow owes a check of the whole app (and a builder's brief can't cover it)
    return { ok: false, error: e.message, forms: [], writes, docs: writes ? [{ name: WHOLE_APP, type: "" }] : [] };
  }
  // a write that names no document here (an update of a computed name, a let around writes, a command this file
  // doesn't know) could have touched anything: it owes a check of the whole app
  forms = forms.map((f) => (f.write && !f.docs.length ? { ...f, docs: [{ name: WHOLE_APP, type: "" }] } : f));
  const docs = forms.flatMap((f) => f.docs);
  return { ok: true, forms, writes: forms.some((f) => f.write), docs };
}

// The page documents a script changes, for the page guard (model-preflight.mjs keeps each page before the call,
// after-page-write.mjs compares it after): { pages: [{ name, deleted, deletes }], others: [{ name, type }], unclear }.
//   pages    every page an update or a delete-document names, once each (deleted: its last command here deletes it;
//            deletes: one of them does)
//   others   layouts, snippets and the like: page documents the guard has no read for
//   unclear  why a page this script changes can't be told from it, or null. The caller refuses the call then.
// A create needs no record: there was nothing before, so a let around creates only is fine. A script that names no page document costs one parse.
const PAGE_DOCS = /^pages\$(page|snippet|layout|pagetemplate|buildingblock)$/i;
// Whether a let changes or deletes a page: an update or delete-document in it of a page document or of a type it
// doesn't spell out, or either word used as a value. Its creates don't count, nor a text that says Pages$Page.
function changesPage(n) {
  if (n.t !== "list") return n.t === "sym" && /^(update|delete-document)$/i.test(n.v);
  if (!/^(update|delete-document)$/i.test(headOf(n) ?? "")) return n.items.some(changesPage);
  const type = atom(n.items[1]) ?? "";
  return !type.includes("$") || PAGE_DOCS.test(type) || n.items.slice(1).some(changesPage);
}
export function pageWrites(script) {
  const none = { pages: [], others: [], unclear: null }, t = String(script ?? "");
  let forms;
  const unread = (why) => (/pages\$(page|snippet|layout)/i.test(t) && readScript(t).writes ? { ...none, unclear: why } : none);
  if (hasComment(t)) return unread("the script has a comment, which Studio Pro refuses and this check can't read past");
  try { forms = parse(t); } catch (e) { return unread(`the script can't be read (${e.message})`); }
  const some = (n, f) => f(n) || (n.t === "list" && n.items.some((x) => some(x, f)));
  const namesPage = (n) => some(n, (x) => PAGE_DOCS.test(atom(x) ?? ""));
  if (!forms.some(namesPage)) return none;
  const pages = new Map(), others = new Map();
  for (const f of forms) {
    const command = headOf(f), type = f.t === "list" ? atom(f.items[1]) ?? "" : "", target = f.t === "list" ? atom(f.items[2]) : null;
    if (READ_COMMANDS.has(command) || command === "create" || command === "create-module") continue;
    if (command === "update" || command === "delete-document") {
      if (type.includes("$") && !PAGE_DOCS.test(type)) continue;
      if (!type.includes("$")) return { ...none, unclear: `an ${command} doesn't spell out its document type` };
      if (!/^[^\s./\\]+\.[^\s./\\]+$/.test(target ?? "")) return { ...none, unclear: `an ${command} of ${type} doesn't spell out the document as Module.Name` };
      if (/^pages\$page$/i.test(type)) { const deleted = command === "delete-document"; pages.set(target, { name: target, deleted, deletes: deleted || !!pages.get(target)?.deletes }); }
      else others.set(target, { name: target, type });
      continue;
    }
    // a let around commands, or a command this file doesn't know: harmless while it only reads
    if (!namesPage(f) || (command === "let" && !changesPage(f))) continue;
    return { ...none, unclear: command === "let" ? "a page is changed inside a let that is around the command" : `${command ?? "a form without a command name"} isn't a command this check knows` };
  }
  return { pages: [...pages.values()], others: [...others.values()], unclear: null };
}

// The text of a tool response, whatever shape the hook event carries it in.
export function responseText(resp) {
  if (resp == null) return "";
  if (typeof resp === "string") return resp;
  if (Array.isArray(resp)) return resp.map(responseText).join("\n");
  if (Array.isArray(resp.content)) return responseText(resp.content);
  if (typeof resp.text === "string") return resp.text;
  if (resp.result) return responseText(resp.result);
  return JSON.stringify(resp);
}

// Studio Pro's answer, one string per command, in order ("(skipped)" after a failure). [] when it isn't a list of
// strings (a parse failure answers with one error string).
export function results(resp) {
  const text = responseText(resp).trim();
  try {
    const forms = parse(text);
    if (forms.length === 1 && forms[0].t === "list" && forms[0].items.every((n) => n.t === "str")) return forms[0].items.map((n) => n.v);
  } catch {}
  return text ? [text] : [];
}

// "Created Module.Doc" answers, in order.
export function createdNames(resp) {
  return [...responseText(resp).matchAll(/Created ([A-Za-z_][\w]*\.[A-Za-z_][\w]*)/g)].map((m) => m[1]);
}

export const isClean = (result) => /^\s*No problems found/.test(String(result ?? ""));
// the check id of a problems answer (`:check N`), or null
export function checkId(result) {
  const m = String(result ?? "").match(/:check\s+(\d+)/);
  return m ? Number(m[1]) : null;
}

// The check-errors command(s) that check these written documents ({ name, type } as the ledger keeps them).
export function checkCommands(docs) {
  const seen = new Set();
  const out = [];
  for (const d of docs) {
    let cmd;
    if (d.name === WHOLE_APP) cmd = "(check-errors)";
    else if (/\.\(new [^)]*\)$/.test(String(d.name))) cmd = `(check-errors${d.type ? ` :type ${d.type}` : ""} :document ${String(d.name).split(".")[0]})`;
    else if (d.type === "Projects$Module") cmd = `(check-errors :type DomainModels$DomainModel :document ${d.name})`;
    else if (PROJECT_SINGLETONS.has(d.type)) cmd = `(check-errors :type ${d.type})`;
    else cmd = `(check-errors${d.type ? ` :type ${d.type}` : ""} :document ${d.name})`;
    if (!seen.has(cmd)) { seen.add(cmd); out.push(cmd); }
  }
  return out.includes("(check-errors)") ? ["(check-errors)"] : out;
}

// ---- reading what a read command answered ----
// A read answer is `(read-result <query> <element>)` per query, then `(element-shapes ((signature Ns$Type (prop ...))
// ...))` (11.18 heads it `stored-element-shapes`). An element is `(Type (id "ab12") value ...)`, its values in its signature's order; a type without a namespace
// is in the read document's namespace; `(stub Type (id "..."))` is an element below the read's depth. readObjects turns
// that into the plain objects the 11.15 JSON reads gave: { $Type, $id, <prop>: value }, a stub as { $Type, $id, $stub:
// true }, true/false/nil as booleans and null, a point or size as [x, y], a by-id reference `(id "ab12")` as { $ref: "ab12" }. Names follow the signature, which uses the
// model's property names.
const SHAPES = new Set(["element-shapes", "stored-element-shapes"]); // the signatures' heading: 11.17's, 11.18's
const isIdForm = (n) => n && n.t === "list" && headOf(n) === "id";
const isElementNode = (n) => n && n.t === "list" && n.items.length >= 2 && n.items[0].t === "sym" && (headOf(n) === "stub" || isIdForm(n.items[1]));

function convert(node, ns, shapes) {
  if (!node) return null;
  if (node.t === "str" || node.t === "num") return node.v;
  if (node.t === "kw") return node.v;
  if (node.t === "sym") return node.v === "true" ? true : node.v === "false" ? false : node.v === "nil" ? null : node.v;
  const full = (t) => (t.includes("$") ? t : `${ns}$${t}`);
  if (isIdForm(node)) return { $ref: atom(node.items[1]) };
  if (isElementNode(node)) {
    if (headOf(node) === "stub") return { $Type: full(atom(node.items[1])), $id: atom(node.items[2] && node.items[2].items[1]), $stub: true };
    const $Type = full(atom(node.items[0]));
    const out = { $Type, $id: atom(node.items[1].items[1]) };
    const props = shapes[$Type];
    const values = node.items.slice(2).map((v) => convert(v, ns, shapes));
    if (props) props.forEach((p, i) => { out[p] = i < values.length ? values[i] : null; });
    else out.$values = values;
    return out;
  }
  return node.items.map((v) => convert(v, ns, shapes));
}

// 11.18 reads a flow's parameters and objects as two lists of the flow's own; every earlier version has them in one
// object collection, the parameters first, and so does the rest of the suite (a loop's body still is one on 11.18).
function oneShape(v) {
  if (!v || !Array.isArray(v.objects) || v.objectCollection !== undefined || !/^Microflows\$(Microflow|Nanoflow|Rule)$/.test(v.$Type)) return v;
  const { parameters, objects, ...rest } = v;
  return { ...rest, objectCollection: { $Type: "Microflows$MicroflowObjectCollection", objects: [...(parameters ?? []), ...objects] } };
}

// One read command's answer → [{ query: "Type Name", value }]. Throws with Studio Pro's own words on an error answer.
export function readObjects(answer) {
  const text = String(answer ?? "");
  if (/^\s*\(?['"]?error:/i.test(text)) throw new Error(text.split("\n")[0]);
  const forms = parse(text.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, ""));
  const shapes = {};
  for (const f of forms) {
    if (!SHAPES.has(headOf(f))) continue;
    for (const sig of (f.items[1] && f.items[1].items) || []) {
      if (headOf(sig) === "signature") shapes[atom(sig.items[1])] = (sig.items[2].items || []).map(atom);
    }
  }
  // values with no names would read as an empty document, so a heading this file doesn't know is an error, never nothing
  if (!Object.keys(shapes).length && forms.some((f) => headOf(f) === "read-result" && (f.items[2]?.items?.length ?? 0) > 2)) throw new Error(`Studio Pro's read came without the property names this suite knows how to find (it has ${[...new Set(forms.map(headOf))].join(", ")}); this version's read form isn't supported yet`);
  return forms.filter((f) => headOf(f) === "read-result").map((f) => {
    const q = f.items[1];
    const type = atom(q.items[0]) || "";
    return { query: `${type} ${atom(q.items[1]) ?? ""}`.trim(), value: oneShape(convert(f.items[2], type.split("$")[0], shapes)) };
  });
}

// find-document's answer `(documents (Module.Doc "Folder/Sub") ...)` → [{ qualifiedName, name, module, folder }].
export function documentsListed(answer) {
  const forms = parse(String(answer ?? "").replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, ""));
  const list = forms.find((f) => headOf(f) === "documents");
  if (!list) return [];
  return list.items.slice(1).map((d) => {
    const q = atom(d.items[0]) || "";
    return { qualifiedName: q, module: q.split(".")[0], name: q.split(".").slice(1).join("."), folder: atom(d.items[1]) || "" };
  });
}
