#!/usr/bin/env node
// Which pages a change to the theme's styling can reach. Read-only. QA lists them, and where the
// project allows running the app (allowRunApp), Josh gets a before and an after picture of each. It took over from
// the mirror's `npm run blast` when the mirror was retired; the ideas are the same, without compiling Sass:
//
//   1. The changed rules. For each changed SCSS file, its lines are compared with a baseline (the file at git HEAD in
//      the checkout, or --against <file>), and each changed line is placed in the rule it sits in, nesting resolved
//      (`.a { &-b { … } .c { … } }` gives `.a-b` and `.a .c`). --selector names a rule instead (before the edit).
//   2. Tokens and mixins are followed. A changed `$variable` or `--custom-property` reaches every rule that uses it
//      (`$x`, `var(--x)`), and a variable defined from it, in every theme SCSS file; a changed `@mixin` reaches every
//      rule that includes it.
//   3. The pages. Every page, snippet and layout in the model on disk (mprcontents/**/*.mxunit; on 11.15 disk is the
//      model after every write, on older versions the last save) is read for the classes it sets (Class, and the
//      literals of DynamicClasses). A page carries its own classes and those of the snippets and layout it uses. A
//      changed rule reaches a page when the page carries every class of one of the rule's selectors that some page
//      sets; a class no page sets (one a widget adds at runtime, such as btn or form-group, or one unused) is not
//      required, and is named on a RUNTIME line.
//
// Known limits: it may miss these, so check them by eye. A whole rule commented out or back in where the comment
// markers sit on lines of their own (only the marker lines change); a closing brace moved, which re-parents rules
// without changing their lines; braces inside strings or url(...) (they are read as blocks); @extend (the extending
// rule's selectors are not followed to the extended one's pages). An @use or @forward line can be named twice.
//
// What it can't attribute is said, never dropped: a changed rule with no class at all (body, a, :root, an @import, an
// @function) reaches every page, and prints EVERYWHERE with why. Design properties (classes Studio Pro adds from a
// widget's design property settings) are not read: a change to a design property's class is named on a NOTE line.
//
//   node style-reach.mjs [--scss <file>]... [--against <file>] [--selector "<sel>"]... [--class <name>]...
//                        [--checkout <dir>] [--json]
//
// --scss      a changed SCSS file, relative to the checkout or absolute (repeatable). Default: every theme SCSS file
//             (theme/ and themesource/) git says has changed in the checkout.
// --against   the baseline for a single --scss file instead of git HEAD (a test, or a copy kept before the edit).
// --selector  a rule's selector, as it will be written (before the edit, to know which pages to picture first).
// --class     a class name, as --selector ".name".
// --checkout  default: the workspace's checkout (.claude/mendix-project.json).
//
// Prints CHANGED (each changed rule's selector, with file and line), TOKENS, RUNTIME, EVERYWHERE, NOTE, then
// PAGE <Module.Page>  via <selector> [through <snippet or layout>], and RESULT pages=N everywhere=yes|no.
// Exit codes: 0 read; 2 bad usage, or no model on disk to read.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { decode, containers } from "../../studio-pro-authoring/scripts/lib/bson.mjs";
import { findWorkspace, projectSettings } from "../../../lib/settings.mjs";
import { fact } from "../../../lib/studio-pro-versions.mjs";

// ---- SCSS: rules per line ----------------------------------------------------------------------------------------

// Comments blanked to spaces (newlines kept, so line numbers hold), strings left as they are.
export function stripComments(text) {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i], n = text[i + 1];
    if (c === "/" && n === "*") {
      const end = text.indexOf("*/", i + 2);
      const stop = end < 0 ? text.length : end + 2;
      out += text.slice(i, stop).replace(/[^\n]/g, " ");
      i = stop - 1;
    } else if (c === "/" && n === "/" && text[i - 1] !== ":") { // not the // in url(http://…)
      const end = text.indexOf("\n", i);
      const stop = end < 0 ? text.length : end;
      out += " ".repeat(stop - i);
      i = stop - 1;
    } else out += c;
  }
  return out;
}

// For each line (0-based): the chains of block headers a change on it touches ([".a", "&-b"]), the declarations
// ending on it, and the blocks whose header text it holds (`opens`, ids into at.blocks). A header or a declaration
// that runs over several lines (`.a,\n.b {`) belongs to every line it spans. A line with no header and no declaration
// (a closing brace) gets the blocks open where it starts. at.blocks lists every block: { chain, open, close } (lines),
// so a change to a header can reach the blocks nested inside it (an @media's rules, a parent's nested rules).
// A line that is blank once comments are stripped is `blank`: changing it changes no rule.
export function parseScss(text) {
  const src = stripComments(text.replace(/\r\n/g, "\n"));
  const srcLines = src.split("\n");
  const lines = srcLines.length;
  const at = Array.from({ length: lines }, (_, i) => ({ chains: [], decls: [], opens: [], start: [], blank: !srcLines[i].trim() }));
  const blocks = [];
  const stack = []; // { header, id } or null for #{…}
  let buf = "", bufStart = 0, line = 0;
  const live = () => stack.filter((h) => h !== null).map((h) => h.header);
  const span = () => { const out = []; for (let l = Math.min(bufStart, line); l <= line; l++) out.push(l); return out; };
  for (const c of src) {
    if (c === "\n") {
      line++;
      if (line < lines) at[line].start = live();
      buf += " ";
      continue;
    }
    if (c === "{") {
      // `#{…}` interpolation is not a block
      if (buf.endsWith("#")) { buf += c; stack.push(null); continue; }
      const id = blocks.length;
      stack.push({ header: buf.trim().replace(/\s+/g, " "), id });
      blocks.push({ chain: live(), open: line, close: null });
      for (const l of span()) { at[l].chains.push(live()); at[l].opens.push(id); }
      buf = "";
    } else if (c === "}") {
      const top = stack.at(-1);
      if (top === null) { stack.pop(); buf += c; continue; }
      if (buf.trim()) { at[line].decls.push(buf.trim()); for (const l of span()) at[l].chains.push(live()); }
      if (top) blocks[top.id].close = line;
      stack.pop();
      buf = "";
    } else if (c === ";") {
      if (stack.at(-1) === null) { buf += c; continue; }
      if (buf.trim()) { at[line].decls.push(buf.trim()); for (const l of span()) at[l].chains.push(live()); }
      buf = "";
    } else {
      if (!buf.trim() && c.trim()) bufStart = line;
      buf += c;
    }
  }
  for (const b of blocks) if (b.close === null) b.close = lines - 1;
  for (const a of at) {
    if (!a.chains.length) a.chains.push(a.start);
    const seen = new Set();
    a.chains = a.chains.filter((ch) => { const k = ch.join("\u0000"); return seen.has(k) ? false : seen.add(k); });
    delete a.start;
  }
  at.blocks = blocks;
  return at;
}

// The blocks nested inside block `id` (its rules, an @media's rules), deepest included.
export function nestedBlocks(blocks, id) {
  const b = blocks[id];
  const deeper = (x) => x.chain.length > b.chain.length && b.chain.every((h, i) => x.chain[i] === h) && x.open >= b.open && x.close <= b.close;
  return blocks.filter((x, i) => i !== id && deeper(x));
}

// A chain of headers as full selectors, nesting resolved: [".a, .b", "&-c .d"] → [".a-c .d", ".b-c .d"].
// At-rules other than @at-root are left out of the selector; @mixin / @function / bare top level are returned apart.
export function resolveChain(chain) {
  let parts = [""];
  const ctx = { mixin: null, fn: false, keyframes: false };
  for (const h of chain) {
    if (h.startsWith("@")) {
      const m = h.match(/^@mixin\s+([\w-]+)/);
      if (m) ctx.mixin = m[1];
      if (/^@function\b/.test(h)) ctx.fn = true;
      const kf = h.match(/^@(-\w+-)?keyframes\b\s*([\w-]*)/);
      if (kf) ctx.keyframes = kf[2] || true;
      const root = h.match(/^@at-root\s+(.+)$/);
      if (root) parts = splitList(root[1]);
      continue;
    }
    if (ctx.keyframes) continue;
    // a nested property block (`font: { family: x }`) is no selector
    if (/^[\w-]+:\s*$/.test(h)) continue;
    const next = [];
    for (const p of parts) for (const c of splitList(h)) next.push(c.includes("&") ? c.replace(/&/g, p) : (p ? `${p} ${c}` : c));
    parts = next;
  }
  return { selectors: parts.filter((p) => p.trim()), ...ctx };
}

// A selector list split on its top-level commas (not those inside :is(…) and the like).
export function splitList(s) {
  const out = [];
  let depth = 0, cur = "";
  for (const c of s) {
    if (c === "(") depth++;
    if (c === ")") depth--;
    if (c === "," && depth === 0) { out.push(cur.trim()); cur = ""; } else cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

// The classes a selector needs: every .class, except inside :not(…), :is(…), :where(…) and :has(…), where any one
// argument suffices, so none is required (as the mirror's blast read them).
export function classesOf(selector) {
  let s = selector;
  for (let guard = 0; guard < 20 && /:(not|is|where|has|matches)\(/.test(s); guard++) s = s.replace(/:(not|is|where|has|matches)\([^()]*\)/g, " ");
  s = s.replace(/#\{[^}]*\}/g, " ");
  return [...new Set([...s.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map((m) => m[1]))];
}

const TOKEN_DECL = /^(\$[\w-]+|--[\w-]+)\s*:/;

// Line diff (LCS): the 0-based lines of `after` that are new or changed, and of `before` that are gone.
export function diffLines(before, after) {
  const a = before.split("\n"), b = after.split("\n");
  // trim the common head and tail so the table stays small
  let s = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  let ea = a.length, eb = b.length;
  while (ea > s && eb > s && a[ea - 1] === b[eb - 1]) { ea--; eb--; }
  const A = a.slice(s, ea), B = b.slice(s, eb);
  const dp = Array.from({ length: A.length + 1 }, () => new Uint32Array(B.length + 1));
  for (let i = A.length - 1; i >= 0; i--) for (let j = B.length - 1; j >= 0; j--) dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const removed = [], added = [];
  let i = 0, j = 0;
  while (i < A.length && j < B.length) {
    if (A[i] === B[j]) { i++; j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) removed.push(s + i++); else added.push(s + j++);
  }
  while (i < A.length) removed.push(s + i++);
  while (j < B.length) added.push(s + j++);
  return { removed, added };
}

// ---- What changed -----------------------------------------------------------------------------------------------

// The theme's SCSS files in a checkout: theme/**/*.scss and themesource/**/*.scss.
export function themeFiles(checkout) {
  const out = [];
  const walk = (d) => {
    let entries = [];
    try { entries = readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = join(d, e.name);
      if (e.isDirectory()) { if (e.name !== "node_modules") walk(p); } else if (e.name.toLowerCase().endsWith(".scss")) out.push(p);
    }
  };
  walk(join(checkout, "theme"));
  walk(join(checkout, "themesource"));
  return out;
}

function git(checkout, ...args) {
  return execFileSync("git", ["-C", checkout, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 * 1024 * 1024 });
}

// The theme SCSS files git says changed (modified, added or untracked; a deleted one counts too; a renamed one by
// both its names). Read NUL-separated (-z), so a rename's two paths and unusual file names arrive as they are.
export function parsePorcelainZ(out) {
  const entries = out.split("\0").filter(Boolean);
  const files = [];
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    files.push(e.slice(3));
    // in -z form a rename or copy, staged (X) or in the working tree (Y), is followed by its old path as its own entry
    if ("RC".includes(e[0]) || "RC".includes(e[1])) files.push(entries[++i]);
  }
  return files.filter(Boolean);
}
export function changedThemeFiles(checkout) {
  let out = "";
  try { out = git(checkout, "status", "--porcelain=v1", "-z", "--untracked-files=all", "--", "theme", "themesource"); } catch { return []; }
  return [...new Set(parsePorcelainZ(out))].filter((f) => f.toLowerCase().endsWith(".scss")).map((f) => resolve(checkout, f));
}

function baselineOf(checkout, file) {
  try { return git(checkout, "show", `HEAD:${relative(checkout, file).replace(/\\/g, "/")}`); } catch { return ""; }
}

// What a set of changes reaches, before the pages: { rules: [{ selector, file, line }], tokens, mixins, everywhere: [why] }.
export function changedRules({ files = [], against = null, selectors = [], checkout = null, allFiles = [] }) {
  const rules = [], tokens = new Set(), mixins = new Set(), everywhere = [], animations = new Map();
  // A chain's rules. Returns whether it could be tied to anything (a rule, a token, a mixin, an import).
  const addChain = (chain, file, line, declText) => {
    const r = resolveChain(chain);
    if (r.mixin) { mixins.add(r.mixin); return true; }
    if (r.fn) { everywhere.push(`${file}:${line + 1} changes an @function, which any rule can call`); return true; }
    // an animation reaches the rules that name it in `animation` / `animation-name`: followed below
    if (r.keyframes) {
      if (typeof r.keyframes === "string") animations.set(r.keyframes, `${file}:${line + 1}`);
      else everywhere.push(`${file}:${line + 1} changes an @keyframes with no name that can be followed: it can reach every page`);
      return true;
    }
    if (!r.selectors.length) {
      const d = (declText || "").trim();
      if (TOKEN_DECL.test(d)) return true; // a token: followed below
      if (/^@(import|use|forward)\b/.test(d)) { everywhere.push(`${file}:${line + 1} changes what the theme imports (${d})`); return true; }
      return false;
    }
    for (const sel of r.selectors) rules.push({ selector: sel, file, line: line + 1 });
    return true;
  };
  const fromText = (text, lineSet, file) => {
    const parsed = parseScss(text);
    const rawLines = text.replace(/\r\n/g, "\n").split("\n");
    const blocks = parsed.blocks;
    for (const ln of lineSet) {
      const at = parsed[ln];
      if (!at || at.blank) continue; // a blank or comment-only line changes no rule
      for (const d of at.decls) { const m = d.match(TOKEN_DECL); if (m) tokens.add(m[1]); }
      const raw = rawLines[ln] || "";
      if (/^\s*@(import|use|forward)\b/.test(raw)) everywhere.push(`${file}:${ln + 1} changes what the theme imports (${raw.trim()})`);
      const tokenLine = TOKEN_DECL.exec(raw.trim());
      if (tokenLine) tokens.add(tokenLine[1]);
      // the blocks this line's text opens (its header, or part of a header that runs over several lines), and
      // otherwise the innermost block it sits in: a change there reaches every rule nested inside
      let tied = !!tokenLine || /^\s*@(import|use|forward)\b/.test(raw);
      const owners = at.opens.length ? at.opens : [];
      for (const ch of at.chains) {
        if (addChain(ch, file, ln, at.decls.join("; "))) tied = true;
        else if (!at.opens.length && ch.length) {
          const key = ch.join("\u0000");
          const inner = blocks.map((b, i) => [b, i]).filter(([b]) => b.chain.join("\u0000") === key && b.open <= ln && ln <= b.close).pop();
          if (inner) owners.push(inner[1]);
        }
      }
      for (const id of new Set(owners)) {
        for (const b of nestedBlocks(blocks, id)) if (addChain(b.chain, file, b.open, "")) tied = true;
      }
      if (!tied) everywhere.push(`${file}:${ln + 1} changes "${raw.trim()}", which can't be tied to one rule: it can reach every page`);
    }
  };
  for (const f of files) {
    const now = existsSync(f) ? readFileSync(f, "utf8").replace(/\r\n/g, "\n") : "";
    const before = (against != null ? against : checkout ? baselineOf(checkout, f) : "").replace(/\r\n/g, "\n");
    const { removed, added } = diffLines(before, now);
    const name = checkout ? relative(checkout, f).replace(/\\/g, "/") : f;
    fromText(now, added, name);
    fromText(before, removed, `${name} (before)`);
  }
  for (const s of selectors) for (const part of splitList(s)) rules.push({ selector: part, file: "--selector", line: null });

  // tokens and mixins, followed through every theme file (a variable defined from a changed one is changed too)
  const texts = allFiles.map((f) => ({ f, text: readFileSync(f, "utf8") }));
  const done = new Set();
  const queue = [...tokens];
  while (queue.length) {
    const t = queue.shift();
    if (done.has(t)) continue;
    done.add(t);
    tokens.add(t);
    const use = t.startsWith("--") ? new RegExp(`var\\(\\s*${t.replace(/[-$]/g, "\\$&")}\\b`) : new RegExp(`${t.replace(/[-$]/g, "\\$&")}(?![\\w-])`);
    for (const { f, text } of texts) {
      const lines = stripComments(text).split("\n");
      const parsed = parseScss(text);
      lines.forEach((l, i) => {
        if (!use.test(l)) return;
        const decl = TOKEN_DECL.exec(l.trim());
        if (decl && decl[1] === t) return; // its own declaration
        if (decl) queue.push(decl[1]); // a token defined from this one
        const name = checkout ? relative(checkout, f).replace(/\\/g, "/") : f;
        for (const ch of parsed[i].chains) addChain(ch, name, i, l);
      });
    }
  }
  for (const mx of mixins) {
    const inc = new RegExp(`@include\\s+${mx.replace(/-/g, "\\-")}(?![\\w-])`);
    for (const { f, text } of texts) {
      const parsed = parseScss(text);
      stripComments(text).split("\n").forEach((l, i) => {
        if (!inc.test(l)) return;
        const name = checkout ? relative(checkout, f).replace(/\\/g, "/") : f;
        for (const ch of parsed[i].chains) {
          const r = resolveChain(ch);
          if (r.mixin) continue;
          if (!r.selectors.length) everywhere.push(`${name}:${i + 1} includes the changed @mixin ${mx} at the top level`);
          for (const sel of r.selectors) rules.push({ selector: sel, file: name, line: i + 1 });
        }
      });
    }
  }
  // a changed @keyframes reaches every rule whose `animation` or `animation-name` names it
  for (const [anim, where] of animations) {
    const uses = new RegExp(`(^|[;{\\s])animation(-name)?\\s*:[^;{}]*(?<![\\w-])${anim.replace(/-/g, "\\-")}(?![\\w-])`);
    let found = 0;
    for (const { f, text } of texts) {
      const parsed = parseScss(text);
      stripComments(text).split("\n").forEach((l, i) => {
        if (!uses.test(l)) return;
        const name = checkout ? relative(checkout, f).replace(/\\/g, "/") : f;
        for (const ch of parsed[i].chains) {
          const r = resolveChain(ch);
          if (r.mixin || r.keyframes) continue;
          for (const sel of r.selectors) { rules.push({ selector: sel, file: name, line: i + 1 }); found++; }
        }
      });
    }
    if (!found) everywhere.push(`${where} changes @keyframes ${anim}, and no rule in the theme names it in animation or animation-name: a widget's own styles may, so it can reach every page`);
  }
  // the same rule found twice (a line and its token) counts once
  const seen = new Set();
  const unique = rules.filter((r) => (seen.has(r.selector) ? false : seen.add(r.selector)));
  return { rules: unique, tokens: [...tokens], mixins: [...mixins], animations: [...animations.keys()], everywhere };
}

// ---- The model on disk: which classes each page carries ------------------------------------------------------------

const DOC = /^(Forms|Pages)\$(Page|Snippet|Layout)$/;

// Every page, snippet and layout on disk: { name, module, kind, classes:Set, refs:[strings] }.
export async function modelDocs(checkout) {
  const root = join(checkout, "mprcontents");
  if (!existsSync(root)) return null;
  const units = new Map();
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith(".mxunit")) {
        let u;
        try { u = decode(readFileSync(p)); } catch { continue; }
        units.set(u.$ID, u);
      }
    }
  };
  walk(root);
  const parent = existsSync(checkout) && readdirSync(checkout).some((f) => f.toLowerCase().endsWith(".mpr")) ? await containers(checkout) : null;
  const moduleOf = (id) => {
    if (!parent) return null;
    const seen = new Set([id]);
    for (let c = parent.get(id); c && units.has(c) && !seen.has(c); c = parent.get(c)) {
      seen.add(c);
      const up = units.get(c);
      if (up.$Type === "Projects$ModuleImpl") return up.Name;
    }
    return null;
  };
  const docs = [];
  for (const u of units.values()) {
    const m = DOC.exec(u.$Type || "");
    if (!m) continue;
    const classes = new Set(), refs = [];
    (function visit(v, key) {
      if (typeof v === "string") {
        if (key === "Class") for (const c of v.split(/\s+/)) { if (c) classes.add(c); }
        else if (key === "DynamicClasses") for (const lit of v.matchAll(/'([^']*)'/g)) for (const c of lit[1].split(/\s+/)) { if (/^-?[_a-zA-Z][\w-]*$/.test(c)) classes.add(c); }
        else if (/^[A-Za-z_]\w*\.[A-Za-z_]\w*$/.test(v)) refs.push(v);
      } else if (Array.isArray(v)) v.forEach((x) => visit(x, key));
      else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) visit(x, k);
    })(u, null);
    const module = moduleOf(u.$ID);
    docs.push({ name: module ? `${module}.${u.Name}` : u.Name, bare: u.Name, module, kind: m[2], classes, refs });
  }
  return docs;
}

// Each document's classes with those of the snippets and layout it uses, and through which.
export function carried(docs) {
  const byName = new Map();
  for (const d of docs) { if (d.kind !== "Page") { byName.set(d.name, d); byName.set(`*.${d.bare}`, byName.get(`*.${d.bare}`) ? "ambiguous" : d); } }
  const lookup = (ref) => byName.get(ref) || (() => { const x = byName.get(`*.${ref.split(".").pop()}`); return x && x !== "ambiguous" && !x.module ? x : null; })();
  const memo = new Map();
  const of = (d, stack = new Set()) => {
    if (memo.has(d)) return memo.get(d);
    const out = new Map(); // class -> through (null: its own)
    for (const c of d.classes) out.set(c, null);
    if (!stack.has(d)) {
      stack.add(d);
      for (const r of d.refs) {
        const x = lookup(r);
        if (!x || x === d) continue;
        for (const [c, via] of of(x, stack)) if (!out.has(c)) out.set(c, via || x.name);
      }
      stack.delete(d);
    }
    memo.set(d, out);
    return out;
  };
  return docs.map((d) => ({ ...d, carries: of(d) }));
}

// The pages a set of changed rules reaches: { pages: [{ page, via, through }], runtime: [classes no page sets] }.
export function reach(rules, docs) {
  const all = carried(docs);
  const known = new Set();
  for (const d of all) for (const c of d.carries.keys()) known.add(c);
  const runtime = new Set(), noClass = [];
  const pages = new Map();
  for (const r of rules) {
    const need = classesOf(r.selector);
    const unknown = need.filter((c) => !known.has(c));
    unknown.forEach((c) => runtime.add(c));
    const req = need.filter((c) => known.has(c));
    if (!req.length) { noClass.push(r); continue; }
    for (const d of all.filter((x) => x.kind === "Page")) {
      if (!req.every((c) => d.carries.has(c))) continue;
      const through = [...new Set(req.map((c) => d.carries.get(c)).filter(Boolean))];
      if (!pages.has(d.name)) pages.set(d.name, { page: d.name, via: r.selector, through });
    }
  }
  return { pages: [...pages.values()].sort((a, b) => a.page.localeCompare(b.page)), runtime: [...runtime].sort(), noClass };
}

// ---- Command line -----------------------------------------------------------------------------------------------

function parseArgs(argv) {
  const o = { scss: [], selector: [], cls: [], json: false, against: null, checkout: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--json") o.json = true;
    else if (a === "--scss") o.scss.push(argv[++i]);
    else if (a === "--selector") o.selector.push(argv[++i]);
    else if (a === "--class") o.cls.push(argv[++i]);
    else if (a === "--against") o.against = argv[++i];
    else if (a === "--checkout") o.checkout = argv[++i];
    else throw new Error(`unknown argument ${a}`);
  }
  if (o.scss.some((x) => !x) || o.selector.some((x) => !x) || o.cls.some((x) => !x)) throw new Error("a flag is missing its value");
  if (o.against && o.scss.length !== 1) throw new Error("--against goes with exactly one --scss file");
  return o;
}

export async function main(argv) {
  let o;
  try { o = parseArgs(argv); } catch (e) {
    console.log(`USAGE  ${e.message}. node style-reach.mjs [--scss <file>]... [--against <file>] [--selector "<sel>"]... [--class <name>]... [--checkout <dir>] [--json]`);
    return 2;
  }
  const project = projectSettings(findWorkspace());
  const checkout = o.checkout ? resolve(o.checkout) : project.checkoutDir;
  if (!checkout || !existsSync(checkout)) { console.log(`NO CHECKOUT  ${checkout || "(none)"}: pass --checkout <dir>.`); return 2; }
  const files = (o.scss.length ? o.scss.map((f) => (isAbsolute(f) ? f : resolve(checkout, f))) : (o.selector.length || o.cls.length ? [] : changedThemeFiles(checkout)));
  const selectors = [...o.selector, ...o.cls.map((c) => `.${c.replace(/^\./, "")}`)];
  const changes = changedRules({ files, against: o.against != null ? readFileSync(o.against, "utf8") : null, selectors, checkout, allFiles: themeFiles(checkout) });
  const docs = await modelDocs(checkout);
  if (!docs) { console.log(`NO MODEL  ${join(checkout, "mprcontents")} not found: this reads an MPR v2 checkout's model on disk.`); return 2; }
  const r = reach(changes.rules, docs);
  const everywhere = [...changes.everywhere, ...r.noClass.map((x) => `${x.file}${x.line ? `:${x.line}` : ""} changes "${x.selector}", which names no class a page sets: it reaches every page that renders it`)];
  const version = project.studioProVersion;
  const notes = [];
  if (!files.length && !selectors.length) notes.push("nothing to look at: no theme SCSS file has changed in the checkout, and no --selector or --class was given");
  if (version && fact(version, "savesWrites") !== true) {
    notes.push(`Studio Pro ${version}: the model on disk is the last save, so a page written over the connection since then is read as it was. Read such a page with pg_read_page (read-only) and check its classes yourself`);
  }
  notes.push("design properties are not read: a changed rule for a design property's class can reach more pages than these");
  const result = { changed: changes.rules, tokens: changes.tokens, mixins: changes.mixins, runtime: r.runtime, everywhere, notes, pages: r.pages };
  if (o.json) { console.log(JSON.stringify(result, null, 2)); return 0; }
  for (const c of changes.rules) console.log(`CHANGED     ${c.selector}${c.line ? `  (${c.file}:${c.line})` : ""}`);
  if (changes.tokens.length) console.log(`TOKENS      ${changes.tokens.join(", ")}`);
  if (changes.mixins.length) console.log(`MIXINS      ${changes.mixins.join(", ")}`);
  if (r.runtime.length) console.log(`RUNTIME     ${r.runtime.map((c) => `.${c}`).join(", ")}: no page sets these (a widget adds them as it runs, or they are unused); every page showing such a widget can be reached`);
  for (const e of everywhere) console.log(`EVERYWHERE  ${e}`);
  for (const n of notes) console.log(`NOTE        ${n}`);
  for (const p of r.pages) console.log(`PAGE        ${p.page}  via ${p.via}${p.through.length ? ` through ${p.through.join(", ")}` : ""}`);
  console.log(`RESULT      pages=${r.pages.length} everywhere=${everywhere.length ? "yes" : "no"} runtime=${r.runtime.length}`);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  process.exitCode = await main(process.argv.slice(2));
}
