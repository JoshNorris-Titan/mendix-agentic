/**
 * `blast <scss file | selector>` — which pages a style rule reaches. NODE ONLY.
 *
 * Works on the COMPILED stylesheet (Mendix's own Sass with Studio Pro's flags, theme/sass.ts), where
 * a rule's final selector is resolved — nesting, @extend and mixins included — rather than on the
 * SCSS source.
 *
 * FILE MODE (`blast themesource/…/x.scss`): the rules that changed in that file. The argument is
 * canonicalised first (realpath: the on-disk case, no 8.3 short names) — git lookups are
 * case-sensitive, and a wrongly-cased path would otherwise read "not in HEAD" and invent a change
 * of every rule — and must be one of the theme's SCSS sources (theme/sources.ts → isThemeScss).
 *   1. The baseline is the file at git HEAD — `git -C <checkout> show HEAD:<path>`, read-only. When
 *      the checkout in use is not a git work tree of its own (a temporary copy via MIRROR_CHECKOUT),
 *      the configured checkout's HEAD is used, and the output says so. `--against <file>` names
 *      another baseline file.
 *   2. The theme is compiled twice: as it is, and with only that file swapped for its baseline (in a
 *      temporary copy of the theme's SCSS roots under the OS temp folder — the checkout is never
 *      written). The two outputs are compared rule by rule (at-rule context + selector +
 *      declarations, as a multiset): rules only in the baseline were removed, rules only in the
 *      current output were added, a removed + added pair with the same selector was modified.
 *
 * SELECTOR MODE (`blast ".card15pxpad"`): the rules of the current compile whose selector matches —
 * a selector-list part that contains every class of the argument (when it has classes), or a part
 * equal to it (when it has none, e.g. `:root`, `body`).
 *
 * TOKENS. When the changed / matched declarations are custom properties — on `:root`, on a class
 * (`.my-row { --my-gap-x: … }`), inside `@media`, anywhere — blast follows them: the tokens
 * declared, plus every custom property defined from them (transitively), and then every rule whose
 * declarations use `var(--token)` — those rules' selectors are what reaches pages. For each
 * declared token it compares the EFFECTIVE value before → after in every SCOPE that declares it: a
 * scope is one (at-rule context, selector) pair — each selector of a list on its own — and its
 * effective value is its last declaration, `!important` first. "unchanged" means every scope still
 * gives the token the same value (e.g. a deleted duplicate), so no computed style can change;
 * a token whose value moved in any scope is followed as changed.
 *
 * REACH. Classes are read from every compiled page and layout (deployment/web/pages/*.js,
 * layouts/*.js): the `class` / `buttonClass` props, `staticClasses`, `iconClass`, `styleClass`,
 * and the literal values of dynamic-class and item-class expressions. A page carries a class when
 * its own source or its layout's does. Classes the WIDGET CODE adds at runtime (`form-group`,
 * `control-label`, `btn`, `mx-dataview`, the popup window's `modal-*`, … — RUNTIME_CLASSES) are
 * matched through the compiled components that render them instead (`$FormGroup`, `$ActionButton`,
 * `$DataView`, a pop-up layout, …): a page that renders the widget carries the class whether or
 * not its source spells it. A selector part reaches a page when the page carries every page-level
 * class of the part and renders every runtime class of it (a class inside `:not(…)` is not
 * required, nor is one inside `:is(…)`, `:where(…)` or `:has(…)` — any one of their arguments
 * suffices, so none of them is required). Classes found nowhere (unused, or added by code the
 * table does not know) are not required. A part with neither kind — only elements (`body`, `a`, `:root`) or unknown classes —
 * cannot be attributed to pages from their source and is listed separately: it reaches every page
 * that renders such an element.
 *
 * In file mode the pages come in two lists: those whose computed styles CAN change (reached by a
 * changed rule, or by a rule using a token whose effective value changed) and those that use the
 * declared tokens at all (their reach, should a value change).
 */
import { mkdtempSync, readFileSync, rmSync, cpSync, writeFileSync, existsSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, isAbsolute, relative, resolve } from "node:path";
import postcss, { type AtRule, type ChildNode, type Container, type Rule } from "postcss";
import selectorParser from "postcss-selector-parser";
import { canonicalPath, isInside, type MirrorConfig } from "../config.ts";
import { compileThemeCached } from "../../theme/sass-cache.ts";
import { cacheDirFor, sassPathsFrom, type SassPaths } from "../../theme/sass.ts";
import { isThemeScss, SCSS_ROOTS } from "../../theme/sources.ts";
import { compiledFileNames } from "../expr/compiled-files.ts";
import { isGitTopLevel, readAtHead } from "./provenance.ts";
import { isFrozenDocument } from "../layouts/documentPageClasses.ts";

// ------------------------------------------------------------------------------ compiled CSS

export interface Decl {
  prop: string;
  value: string;
  important: boolean;
}

export interface RuleEntry {
  /** Enclosing at-rules, e.g. "@media (max-width: 767.98px)"; "" at top level. */
  context: string;
  /** The selector list, whitespace-normalized; for an opaque at-rule, "@font-face" / "@keyframes x". */
  selector: string;
  /**
   * Each selector of the list, as PostCSS splits it (`rule.selectors`) — never split `selector` on
   * ", " yourself: `:is(.a, .b)` contains one.
   */
  selectors: string[];
  decls: Decl[];
  /** Identity for the multiset comparison. */
  key: string;
}

const ws = (s: string) => s.replace(/\s+/g, " ").trim();

function contextOf(node: ChildNode): string {
  const parts: string[] = [];
  for (let p = node.parent; p && p.type !== "root"; p = (p as Container).parent as Container | undefined) {
    if (p.type === "atrule") parts.unshift(`@${(p as AtRule).name} ${ws((p as AtRule).params)}`);
  }
  return parts.join(" / ");
}

function isInKeyframes(node: ChildNode): boolean {
  for (let p = node.parent; p && p.type !== "root"; p = (p as Container).parent as Container | undefined) {
    if (p.type === "atrule" && /keyframes$/i.test((p as AtRule).name)) return true;
  }
  return false;
}

/** Every style rule (and every @font-face / @keyframes, whole) of a stylesheet. */
export function flattenCss(css: string): RuleEntry[] {
  const root = postcss.parse(css);
  const out: RuleEntry[] = [];
  const push = (context: string, selectors: string[], decls: Decl[]) => {
    const selector = selectors.join(", ");
    out.push({ context, selector, selectors, decls, key: `${context}|${selector}|${decls.map((d) => `${d.prop}:${d.value}${d.important ? "!" : ""}`).join(";")}` });
  };
  root.walk((node) => {
    if (node.type === "rule") {
      if (isInKeyframes(node)) return;
      const rule = node as Rule;
      const decls: Decl[] = [];
      for (const n of rule.nodes ?? []) if (n.type === "decl") decls.push({ prop: n.prop, value: ws(n.value), important: !!n.important });
      push(contextOf(rule), rule.selectors.map(ws), decls);
    } else if (node.type === "atrule" && /^(font-face|(-\w+-)?keyframes)$/i.test((node as AtRule).name)) {
      const at = node as AtRule;
      push(contextOf(at), [`@${at.name}${at.params ? ` ${ws(at.params)}` : ""}`], [{ prop: "(body)", value: ws(at.nodes?.map((n) => n.toString()).join(";") ?? ""), important: false }]);
    }
  });
  return out;
}

export interface ChangedRule {
  kind: "removed" | "added" | "modified";
  context: string;
  selector: string;
  /** For modified: only the declarations that differ; otherwise all of them. */
  before: Decl[];
  after: Decl[];
}

/** The rules that differ between two compiles (multiset by key), paired by context + selector. */
export function changedRules(before: RuleEntry[], after: RuleEntry[]): ChangedRule[] {
  const count = new Map<string, number>();
  for (const r of after) count.set(r.key, (count.get(r.key) ?? 0) + 1);
  const removed: RuleEntry[] = [];
  for (const r of before) {
    const n = count.get(r.key) ?? 0;
    if (n > 0) count.set(r.key, n - 1);
    else removed.push(r);
  }
  const countBefore = new Map<string, number>();
  for (const r of before) countBefore.set(r.key, (countBefore.get(r.key) ?? 0) + 1);
  const added: RuleEntry[] = [];
  for (const r of after) {
    const n = countBefore.get(r.key) ?? 0;
    if (n > 0) countBefore.set(r.key, n - 1);
    else added.push(r);
  }
  const out: ChangedRule[] = [];
  const addedBy = new Map<string, RuleEntry[]>();
  for (const a of added) {
    const k = `${a.context}|${a.selector}`;
    addedBy.set(k, [...(addedBy.get(k) ?? []), a]);
  }
  const declKey = (d: Decl) => `${d.prop}:${d.value}${d.important ? "!" : ""}`;
  for (const r of removed) {
    const k = `${r.context}|${r.selector}`;
    const partner = addedBy.get(k)?.shift();
    if (partner) {
      const a = new Set(partner.decls.map(declKey));
      const b = new Set(r.decls.map(declKey));
      out.push({
        kind: "modified",
        context: r.context,
        selector: r.selector,
        before: r.decls.filter((d) => !a.has(declKey(d))),
        after: partner.decls.filter((d) => !b.has(declKey(d))),
      });
    } else {
      out.push({ kind: "removed", context: r.context, selector: r.selector, before: r.decls, after: [] });
    }
  }
  for (const rest of addedBy.values()) for (const a of rest) out.push({ kind: "added", context: a.context, selector: a.selector, before: [], after: a.decls });
  return out;
}

// ------------------------------------------------------------------------------ tokens

const isToken = (prop: string) => prop.startsWith("--");
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Custom properties a value references with var(). */
export function tokensUsed(value: string): string[] {
  return [...value.matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1]!);
}

/** One place a token is declared: an at-rule context and ONE selector (see the header). */
export interface TokenScope {
  context: string;
  selector: string;
}

const scopeKey = (s: TokenScope) => `${s.context}\u0001${s.selector}`;
/** The top-level `:root` scope. */
export const ROOT_SCOPE: TokenScope = { context: "", selector: ":root" };

/**
 * Every token's effective value per scope: token → scope key → { scope, value }. Within a scope the
 * last declaration wins, an `!important` one over any normal one.
 */
export function tokenScopes(rules: RuleEntry[]): Map<string, Map<string, TokenScope & { value: string }>> {
  const normal = new Map<string, Map<string, TokenScope & { value: string }>>();
  const important = new Map<string, Map<string, TokenScope & { value: string }>>();
  for (const r of rules) {
    if (r.selector.startsWith("@")) continue;
    for (const d of r.decls) {
      if (!isToken(d.prop)) continue;
      const into = d.important ? important : normal;
      const byScope = into.get(d.prop) ?? into.set(d.prop, new Map()).get(d.prop)!;
      for (const selector of r.selectors) byScope.set(scopeKey({ context: r.context, selector }), { context: r.context, selector, value: d.value });
    }
  }
  for (const [prop, byScope] of important) {
    const merged = normal.get(prop) ?? normal.set(prop, new Map()).get(prop)!;
    for (const [k, v] of byScope) merged.set(k, v);
  }
  return normal;
}

/** The effective top-level `:root` value of each token (last declaration wins, !important first). */
export function rootValues(rules: RuleEntry[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const [prop, byScope] of tokenScopes(rules)) {
    const v = byScope.get(scopeKey(ROOT_SCOPE));
    if (v) out.set(prop, v.value);
  }
  return out;
}

/** `seed` plus every custom property defined (anywhere) from one of them, transitively. */
export function tokenClosure(seed: Iterable<string>, rules: RuleEntry[]): Set<string> {
  const set = new Set(seed);
  const defs: Array<{ prop: string; uses: string[] }> = [];
  for (const r of rules) for (const d of r.decls) if (isToken(d.prop)) defs.push({ prop: d.prop, uses: tokensUsed(d.value) });
  for (let grew = true; grew; ) {
    grew = false;
    for (const d of defs) {
      if (!set.has(d.prop) && d.uses.some((u) => set.has(u))) {
        set.add(d.prop);
        grew = true;
      }
    }
  }
  return set;
}

/** Rules with a non-custom-property declaration that uses one of `tokens`. */
export function rulesUsing(tokens: Set<string>, rules: RuleEntry[]): RuleEntry[] {
  if (tokens.size === 0) return [];
  const re = new RegExp(`var\\(\\s*(?:${[...tokens].map(escapeRe).join("|")})\\s*[,)]`);
  const seen = new Set<string>();
  const out: RuleEntry[] = [];
  for (const r of rules) {
    if (seen.has(r.key)) continue;
    if (r.decls.some((d) => !isToken(d.prop) && re.test(d.value))) {
      seen.add(r.key);
      out.push(r);
    }
  }
  return out;
}

// ------------------------------------------------------------------------------ compiled pages

export interface SourceIndex {
  /** Page (qualified name) → classes in its compiled source. */
  pages: Map<string, Set<string>>;
  /** Page → the compiled components (`$TextBox`, …) in its source and its layout's, plus "(popup)" / "(content)". */
  components: Map<string, Set<string>>;
  /** Page → its layout (qualified name), from `import … from "../layouts/X.js"`. */
  layoutOf: Map<string, string>;
  /** Layout → classes. */
  layouts: Map<string, Set<string>>;
  /** Every class in any compiled page or layout. */
  all: Set<string>;
}

const CLASS_PATTERNS: readonly RegExp[] = [
  /\b(?:class|buttonClass)=\{"((?:[^"\\]|\\.)*)"\}/g,
  /"(?:class|staticClasses|iconClass|styleClass)":\s*"((?:[^"\\]|\\.)*)"/g,
];
const EXPRESSION_CLASSES = /(?:"dynamicClasses":|itemClass=\{)([\s\S]*?)\}\)\}/g;
const LITERAL_VALUE = /"value":\s*"((?:[^"\\]|\\.)*)"/g;
const COMPONENT_TAG = /<(\$[A-Za-z]+)[\s>]/g;

/**
 * Classes the WIDGET CODE adds at runtime (contract doc §2–§6; the widgets' own source), mapped to
 * the compiled components that render them. A page renders such a class when it uses one of the
 * components (or carries the class itself). "(popup)" = a page whose layout is a pop-up layout (the
 * runtime's window chrome); "(content)" = any other page (`.mx-page`).
 */
export const RUNTIME_CLASSES: ReadonlyArray<readonly [RegExp, readonly string[]]> = [
  [/^mx-text$/, ["$Text"]],
  [/^mx-dataview(-content|-controls|-message)?$/, ["$DataView", "$ListView"]],
  [/^(form-group|control-label|no-columns|has-error|mx-validation-message|form-control-static)$/, ["$FormGroup"]],
  [/^form-control$/, ["$TextBox", "$TextArea", "$DatePicker"]],
  [/^(btn|mx-button)$/, ["$ActionButton", "$DatePicker", "$ListView"]],
  [/^mx-link$/, ["$ActionButton"]],
  [/^mx-listview(-.+)?$/, ["$ListView"]],
  [/^(mx-tabcontainer(-.+)?|nav-tabs|tab-content|tab-pane)$/, ["$TabContainer"]],
  [/^mx-textarea-(input|noresize|counter)$/, ["$TextArea"]],
  [/^(mx-radiogroup|radio)$/, ["$RadioButtonGroup"]],
  [/^(mx-compound-control|mx-calendar(-.+)?)$/, ["$DatePicker"]],
  [/^mx-image-viewer(-.+)?$/, ["$Image"]],
  [/^widget-badge(-.+)?$/, ["$Badge"]],
  [/^widget-datagrid(-.+)?$/, ["$Datagrid"]],
  [/^widget-gallery(-.+)?$/, ["$Gallery"]],
  [/^widget-combobox(-.+)?$/, ["$Combobox"]],
  [/^widget-tooltip(-.+)?$/, ["$Tooltip"]],
  [/^mx-scrollcontainer(-.+)?$/, ["$ScrollContainer"]],
  [/^mx-placeholder$/, ["$Placeholder"]],
  [/^mx-navbar(-.+)?$/, ["$MenuBar", "$SimpleMenuBar"]],
  [/^(modal-dialog|modal-content|modal-header|modal-body|mx-window(-.+)?|mx-underlay|mx-resizer(-.+)?)$/, ["(popup)"]],
  [/^mx-page$/, ["(content)"]],
];

export function runtimeComponentsFor(cls: string): readonly string[] | undefined {
  return RUNTIME_CLASSES.find(([re]) => re.test(cls))?.[1];
}

/** The classes a compiled page / layout source carries (see the header). */
export function classesInSource(source: string): Set<string> {
  const out = new Set<string>();
  const add = (s: string) => {
    for (const c of s.split(/[ \t\r\n]+/)) if (c) out.add(c);
  };
  for (const re of CLASS_PATTERNS) for (const m of source.matchAll(re)) add(m[1]!);
  for (const m of source.matchAll(EXPRESSION_CLASSES)) for (const v of m[1]!.matchAll(LITERAL_VALUE)) add(v[1]!);
  return out;
}

function componentsInSource(source: string): Set<string> {
  return new Set([...source.matchAll(COMPONENT_TAG)].map((m) => m[1]!));
}

export function indexCompiledSources(checkout: string): SourceIndex {
  const web = resolve(checkout, "deployment", "web");
  const pages = new Map<string, Set<string>>();
  const components = new Map<string, Set<string>>();
  const layoutOf = new Map<string, string>();
  const layouts = new Map<string, Set<string>>();
  const layoutComponents = new Map<string, Set<string>>();
  const all = new Set<string>();
  // The W10 guard (src/expr/compiled-files.ts): without the pre-bundle pages reach would be "no
  // page" — a confident, wrong answer — so a missing or partial pages/ is an error instead.
  const read = (dir: "pages" | "layouts") => compiledFileNames(web, dir);
  for (const f of read("layouts")) {
    const src = readFileSync(resolve(web, "layouts", f), "utf8");
    const cls = classesInSource(src);
    layouts.set(f.slice(0, -3), cls);
    layoutComponents.set(f.slice(0, -3), componentsInSource(src));
    for (const c of cls) all.add(c);
  }
  for (const f of read("pages")) {
    const src = readFileSync(resolve(web, "pages", f), "utf8");
    const cls = classesInSource(src);
    const name = f.slice(0, -3);
    pages.set(name, cls);
    const m = /from\s+"\.\.\/layouts\/([^"]+)\.js"/.exec(src);
    const layout = m?.[1];
    if (layout) layoutOf.set(name, layout);
    const comps = componentsInSource(src);
    for (const c of layoutComponents.get(layout ?? "") ?? []) comps.add(c);
    comps.add(layout && /popup/i.test(layout) ? "(popup)" : "(content)");
    components.set(name, comps);
    for (const c of cls) all.add(c);
  }
  return { pages, components, layoutOf, layouts, all };
}

/**
 * Functional pseudo-classes whose class arguments an element need not carry: `:not(.x)` excludes
 * it, and any ONE argument of `:is(.a, .b)` / `:where(…)` / `:matches(…)` / `:any(…)` suffices —
 * so none is required; `:has(.x)` is about a descendant, not the element.
 */
const OPTIONAL_CLASS_PSEUDOS = new Set([":not", ":is", ":where", ":has", ":matches", ":any", ":-webkit-any", ":-moz-any"]);

/** The classes a selector part requires (classes inside OPTIONAL_CLASS_PSEUDOS excluded). */
export function requiredClasses(part: selectorParser.Selector): string[] {
  const out: string[] = [];
  part.walkClasses((c) => {
    for (let p = c.parent as { type: string; value?: string; parent?: unknown } | undefined; p; p = p.parent as typeof p) {
      if (p.type === "pseudo" && OPTIONAL_CLASS_PSEUDOS.has((p.value ?? "").toLowerCase())) return;
    }
    out.push(c.value);
  });
  return [...new Set(out)];
}

export interface PartReach {
  part: string;
  /** Page-level classes the part requires (they occur in compiled sources and are not runtime classes). */
  classes: string[];
  /** Runtime classes the part requires, with the components that render them. */
  runtime: string[];
  /** Pages reached; null = not attributable from page sources. */
  pages: string[] | null;
}

export function reachOfSelectorList(selectorList: string, index: SourceIndex): PartReach[] {
  let root: selectorParser.Root;
  try {
    root = selectorParser().astSync(selectorList);
  } catch {
    return [{ part: selectorList, classes: [], runtime: [], pages: null }];
  }
  return root.nodes.map((part) => {
    const text = ws(part.toString());
    const required = requiredClasses(part);
    const runtime = required.filter((c) => runtimeComponentsFor(c) !== undefined);
    const classes = required.filter((c) => runtimeComponentsFor(c) === undefined && index.all.has(c));
    if (classes.length === 0 && runtime.length === 0) return { part: text, classes, runtime, pages: null };
    const pages: string[] = [];
    for (const [page, cls] of index.pages) {
      const layout = index.layouts.get(index.layoutOf.get(page) ?? "");
      const comps = index.components.get(page);
      const has = (c: string) => cls.has(c) || layout?.has(c) === true;
      if (!classes.every(has)) continue;
      if (!runtime.every((c) => has(c) || runtimeComponentsFor(c)!.some((k) => comps?.has(k)))) continue;
      pages.push(page);
    }
    return { part: text, classes, runtime, pages };
  });
}

// ------------------------------------------------------------------------------ the report

export interface TokenScopeChange extends TokenScope {
  /** The scope's effective value before / after; null = the scope does not declare the token. */
  before: string | null;
  after: string | null;
}

export interface TokenReport {
  name: string;
  /** The effective top-level `:root` value before / after; null when no top-level `:root` declares it. */
  before: string | null;
  after: string | null;
  /** Over EVERY scope that declares the token (see the header), not only `:root`. */
  effect: "unchanged" | "changed" | "removed" | "added";
  /** The scopes whose effective value differs (empty when unchanged). */
  scopes: TokenScopeChange[];
  /** The scopes that declare it (either side), for the report. */
  declaredIn: number;
  /** Rules (in either compile) that use it with var(). */
  users: number;
}

/**
 * Why a selector is in the report:
 *   rule           a changed (file mode) or matched (selector mode) rule's own selector
 *   token-changed  a rule using a token whose effective value changed (or one defined from it)
 *   token          a rule using a token the change / match declares, whatever its effective value
 */
export type Via = "rule" | "token-changed" | "token";

export interface BlastReport {
  mode: "file" | "selector";
  target: string;
  checkout: string;
  baseline: { source: string; note?: string } | null;
  compile: { baselineMs?: number; currentMs: number; sass: string };
  changed: ChangedRule[];
  /** Selector mode: the matched rules. */
  matched: RuleEntry[];
  tokens: TokenReport[];
  followed: { tokens: number; rules: number; changedTokens: number; changedRules: number };
  /** Per selector part reaching pages: why, and which classes. */
  reach: Array<{ part: string; via: Via; classes: string[]; runtime: string[]; pages: string[] }>;
  unattributable: Array<{ part: string; via: Via }>;
  /** Page → the classes that brought it in, and why. */
  pages: Array<{ page: string; classes: string[]; via: Via[] }>;
  searched: { pages: number; layouts: number };
}

export interface BlastOptions {
  against?: string;
}

function copyThemeTree(checkout: string): string {
  const dir = mkdtempSync(resolve(tmpdir(), "mirror-blast-"));
  for (const r of SCSS_ROOTS) {
    const src = resolve(checkout, r.dir);
    if (!existsSync(src)) continue;
    cpSync(src, resolve(dir, r.dir), {
      recursive: true,
      preserveTimestamps: true,
      // theme/web and deployment/sass are flat: copy their files, not subfolders
      filter: (p) => r.recursive || resolve(p) === src || !statSync(p).isDirectory(),
    });
  }
  return dir;
}

async function compileOrThrow(paths: SassPaths, outDir: string, cfg: MirrorConfig, label: string): Promise<{ css: string; ms: number }> {
  try {
    const r = await compileThemeCached(paths, outDir, { config: cfg });
    if (!r.ok || !r.css) throw new Error(`Sass failed on the ${label} theme (exit ${r.exitCode}): ${r.stderr || "no output"}`);
    return { css: r.css.toString("utf8"), ms: r.durationMs };
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
}

/**
 * Resolves a file argument to a checkout-relative path (POSIX) in its CANONICAL form — the on-disk
 * case, no 8.3 short names (git lookups are case-sensitive) — or undefined when it is not a file
 * under the checkout. Throws a readable error for a file under the checkout that is not one of the
 * theme's SCSS sources (blast compares compiles of the theme; nothing else takes part in them).
 */
export function resolveScssArg(cfg: MirrorConfig, arg: string): string | undefined {
  const root = canonicalPath(cfg.checkout);
  const candidates = isAbsolute(arg) ? [arg] : [resolve(cfg.checkout, arg), resolve(process.cwd(), arg)];
  for (const cand of candidates) {
    if (!existsSync(cand) || !statSync(cand).isFile()) continue;
    const abs = canonicalPath(cand);
    if (!isInside(root, abs)) continue;
    const rel = relative(root, abs).split("\\").join("/");
    if (!isThemeScss(rel)) {
      throw new Error(
        `${arg} (${rel}) is not one of the theme's SCSS sources — themesource/**/*.scss, theme/web/*.scss, deployment/sass/*.scss — ` +
          `so no compile of the theme reads it (for a selector, quote it: blast ".my-class")`,
      );
    }
    return rel;
  }
  return undefined;
}

interface SelectorGroup {
  via: Via;
  selectors: Array<{ selector: string; parts?: (p: PartReach) => boolean }>;
}

function reachReport(base: Omit<BlastReport, "reach" | "unattributable" | "pages" | "searched">, groups: SelectorGroup[], index: SourceIndex): BlastReport {
  const reach: BlastReport["reach"] = [];
  const unattributable: BlastReport["unattributable"] = [];
  const seen = new Set<string>();
  for (const g of groups) {
    for (const s of g.selectors) {
      if (s.selector.startsWith("@")) continue;
      for (const p of reachOfSelectorList(s.selector, index)) {
        if (s.parts && !s.parts(p)) continue;
        const k = `${g.via}|${p.part}`;
        if (seen.has(k)) continue;
        seen.add(k);
        if (p.pages === null) unattributable.push({ part: p.part, via: g.via });
        else reach.push({ part: p.part, via: g.via, classes: p.classes, runtime: p.runtime, pages: p.pages });
      }
    }
  }
  const byPage = new Map<string, { classes: Set<string>; via: Set<Via> }>();
  for (const r of reach) {
    for (const p of r.pages) {
      const e = byPage.get(p) ?? { classes: new Set<string>(), via: new Set<Via>() };
      for (const c of [...r.classes, ...r.runtime]) e.classes.add(c);
      e.via.add(r.via);
      byPage.set(p, e);
    }
  }
  const pages = [...byPage.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([page, e]) => ({ page, classes: [...e.classes].sort(), via: [...e.via] }));
  return { ...base, reach, unattributable, pages, searched: { pages: index.pages.size, layouts: index.layouts.size } };
}

/** Each seed token's effective value, scope by scope, before → after (see the header). */
export function tokenReports(seed: string[], before: RuleEntry[], after: RuleEntry[]): TokenReport[] {
  const sb = tokenScopes(before);
  const sa = tokenScopes(after);
  const root = scopeKey(ROOT_SCOPE);
  return seed.map((name) => {
    const b = sb.get(name) ?? new Map<string, TokenScope & { value: string }>();
    const a = sa.get(name) ?? new Map<string, TokenScope & { value: string }>();
    const keys = [...new Set([...b.keys(), ...a.keys()])];
    const scopes: TokenScopeChange[] = [];
    for (const k of keys) {
      const bv = b.get(k)?.value ?? null;
      const av = a.get(k)?.value ?? null;
      if (bv === av) continue;
      const where = (b.get(k) ?? a.get(k))!;
      scopes.push({ context: where.context, selector: where.selector, before: bv, after: av });
    }
    const effect: TokenReport["effect"] =
      scopes.length === 0 ? "unchanged" : scopes.every((s) => s.before === null) ? "added" : scopes.every((s) => s.after === null) ? "removed" : "changed";
    const users = rulesUsing(new Set([name]), [...before, ...after]).length;
    return { name, before: b.get(root)?.value ?? null, after: a.get(root)?.value ?? null, effect, scopes, declaredIn: keys.length, users };
  });
}

/**
 * The file-mode analysis of two compiles, without compiling or reading anything: the changed rules,
 * the tokens they declare (scope by scope), what those tokens reach, and the pages. `blastFile`
 * compiles and calls this; tests call it with CSS of their own.
 */
export function compareCompiles(
  beforeCss: string,
  afterCss: string,
  index: SourceIndex,
  meta: Pick<BlastReport, "target" | "checkout" | "baseline" | "compile">,
): BlastReport {
  const before = flattenCss(beforeCss);
  const after = flattenCss(afterCss);
  const both = [...after, ...before];
  const changed = changedRules(before, after);
  const changedDecls = changed.flatMap((c) => [...c.before, ...c.after]);
  const seed = [...new Set(changedDecls.filter((d) => isToken(d.prop)).map((d) => d.prop))];
  const tokens = tokenReports(seed, before, after);
  const closure = tokenClosure(seed, both);
  const changedClosure = tokenClosure(
    tokens.filter((t) => t.effect !== "unchanged").map((t) => t.name),
    both,
  );
  const tokenRules = rulesUsing(closure, both);
  const changedTokenRules = rulesUsing(changedClosure, both);
  const direct = changed.filter((c) => [...c.before, ...c.after].some((d) => !isToken(d.prop))).map((c) => ({ selector: c.selector }));
  return reachReport(
    {
      mode: "file",
      ...meta,
      changed,
      matched: [],
      tokens,
      followed: { tokens: closure.size, rules: tokenRules.length, changedTokens: changedClosure.size, changedRules: changedTokenRules.length },
    },
    [
      { via: "rule", selectors: direct },
      { via: "token-changed", selectors: changedTokenRules.map((r) => ({ selector: r.selector })) },
      { via: "token", selectors: tokenRules.map((r) => ({ selector: r.selector })) },
    ],
    index,
  );
}

/** blast in file mode (see the header). `rel` as `resolveScssArg` returns it. */
export async function blastFile(cfg: MirrorConfig, rel: string, options: BlastOptions = {}): Promise<BlastReport> {
  if (!isThemeScss(rel)) throw new Error(`${rel} is not one of the theme's SCSS sources (themesource/**/*.scss, theme/web/*.scss, deployment/sass/*.scss)`);
  const current = readFileSync(resolve(cfg.checkout, rel), "utf8");
  let baselineText: string | null;
  let baseline: NonNullable<BlastReport["baseline"]>;
  if (options.against) {
    baselineText = readFileSync(resolve(options.against), "utf8");
    baseline = { source: resolve(options.against) };
  } else if (isGitTopLevel(cfg.checkout)) {
    baselineText = readAtHead(cfg.checkout, rel);
    baseline = { source: `HEAD:${rel} (git -C ${cfg.checkout})` };
  } else if (cfg.checkoutOverridden && isGitTopLevel(cfg.realCheckout)) {
    baselineText = readAtHead(cfg.realCheckout, rel);
    baseline = {
      source: `HEAD:${rel} (git -C ${cfg.realCheckout})`,
      note: `the checkout in use (${cfg.checkout}) is not a git work tree; its baseline is the configured checkout's HEAD`,
    };
  } else {
    throw new Error(`no baseline for ${rel}: ${cfg.checkout} is not a git work tree — pass --against <file>`);
  }
  if (baselineText === null) {
    baselineText = "";
    baseline = { ...baseline, note: `${baseline.note ? `${baseline.note}; ` : ""}the file is not in HEAD — compared against an empty file` };
  }

  const paths = sassPathsFrom(cfg);
  const cur = await compileOrThrow(paths, cacheDirFor(cfg.uiRoot, "blast-current", cfg.checkout), cfg, "current");
  let old: { css: string; ms: number };
  if (baselineText === current) {
    old = { css: cur.css, ms: 0 };
  } else {
    const tree = copyThemeTree(cfg.checkout);
    try {
      writeFileSync(resolve(tree, rel), baselineText);
      old = await compileOrThrow({ ...paths, checkout: tree }, cacheDirFor(cfg.uiRoot, "blast-baseline", tree), cfg, "baseline");
    } finally {
      rmSync(tree, { recursive: true, force: true, maxRetries: 3 });
    }
  }
  return compareCompiles(old.css, cur.css, indexCompiledSources(cfg.checkout), {
    target: rel,
    checkout: cfg.checkout,
    baseline,
    compile: { baselineMs: old.ms, currentMs: cur.ms, sass: basename(cfg.sassExe) },
  });
}

/** Does a selector part match the argument? (see the header) */
function partMatcher(arg: string): (part: string) => boolean {
  let classes: string[] = [];
  try {
    selectorParser().astSync(arg).walkClasses((c) => {
      classes.push(c.value);
    });
  } catch {
    classes = [];
  }
  const norm = ws(arg);
  if (classes.length === 0) return (part) => part === norm;
  return (part) => {
    try {
      const found = new Set<string>();
      selectorParser().astSync(part).walkClasses((c) => {
        found.add(c.value);
      });
      return classes.every((c) => found.has(c));
    } catch {
      return false;
    }
  };
}

/** blast in selector mode (see the header). */
export async function blastSelector(cfg: MirrorConfig, selector: string): Promise<BlastReport> {
  const cur = await compileOrThrow(sassPathsFrom(cfg), cacheDirFor(cfg.uiRoot, "blast-current", cfg.checkout), cfg, "current");
  const rules = flattenCss(cur.css);
  const matches = partMatcher(selector);
  const matched = rules.filter((r) => !r.selector.startsWith("@") && r.selectors.some(matches));
  const seed = [...new Set(matched.flatMap((r) => r.decls.filter((d) => isToken(d.prop)).map((d) => d.prop)))];
  const closure = tokenClosure(seed, rules);
  const tokenRules = rulesUsing(closure, rules);
  return reachReport(
    {
      mode: "selector",
      target: selector,
      checkout: cfg.checkout,
      baseline: null,
      compile: { currentMs: cur.ms, sass: basename(cfg.sassExe) },
      changed: [],
      matched,
      tokens: tokenReports(seed, rules, rules),
      followed: { tokens: closure.size, rules: tokenRules.length, changedTokens: 0, changedRules: 0 },
    },
    [
      { via: "rule", selectors: matched.map((r) => ({ selector: r.selector, parts: (p: PartReach) => matches(p.part) })) },
      { via: "token", selectors: tokenRules.map((r) => ({ selector: r.selector })) },
    ],
    indexCompiledSources(cfg.checkout),
  );
}

// ------------------------------------------------------------------------------ text output

const declText = (d: Decl) => `${d.prop}: ${d.value}${d.important ? " !important" : ""}`;
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);

function wrapList(items: string[], width = 110, indent = "    "): string[] {
  const lines: string[] = [];
  let line = "";
  for (const it of items) {
    const next = line ? `${line}, ${it}` : it;
    if (indent.length + next.length > width && line) {
      lines.push(`${indent}${line},`);
      line = it;
    } else {
      line = next;
    }
  }
  if (line) lines.push(`${indent}${line}`);
  return lines;
}

export function formatBlast(r: BlastReport, verbose = false): string[] {
  const out: string[] = [];
  const limit = verbose ? Infinity : 12;
  out.push(`blast ${r.mode} ${r.target}`);
  out.push(`  checkout   ${r.checkout}`);
  if (r.baseline) {
    out.push(`  baseline   ${r.baseline.source}`);
    if (r.baseline.note) out.push(`             ${r.baseline.note}`);
  }
  out.push(
    `  compiled   ${r.compile.baselineMs !== undefined ? `baseline ${r.compile.baselineMs} ms, ` : ""}current ${r.compile.currentMs} ms — Mendix's Sass with Studio Pro's flags; rules are compared in the compiled CSS`,
  );

  out.push("");
  if (r.mode === "file") {
    out.push(`changed rules: ${r.changed.length}`);
    if (r.changed.length === 0) out.push("  none — the compiled stylesheet is identical to the baseline's");
    for (const c of r.changed.slice(0, limit)) {
      const decls = [...c.before, ...c.after];
      const tokens = decls.filter((d) => isToken(d.prop)).length;
      out.push(
        `  ${c.kind.padEnd(8)} ${clip(c.selector, 90)}${c.context ? `  [${c.context}]` : ""} — ${decls.length} declaration(s)` +
          `${tokens ? `${tokens === decls.length ? ", all" : ","} ${tokens} custom propert${tokens === 1 ? "y" : "ies"}` : ""}`,
      );
      const lines = [
        ...c.before.map((d) => `             - ${declText(d)}`),
        ...c.after.map((d) => `             + ${declText(d)}`),
      ];
      const shown = verbose || lines.length <= 8 ? lines.length : 6;
      out.push(...lines.slice(0, shown));
      if (shown < lines.length) out.push(`             … ${lines.length - shown} more declaration(s) (--verbose)`);
    }
    if (r.changed.length > limit) out.push(`  … ${r.changed.length - limit} more (--verbose)`);
  } else {
    out.push(`matched rules: ${r.matched.length}`);
    for (const m of r.matched.slice(0, limit)) out.push(`  ${clip(m.selector, 100)}${m.context ? `  [${m.context}]` : ""}`);
    if (r.matched.length > limit) out.push(`  … ${r.matched.length - limit} more (--verbose)`);
  }

  if (r.tokens.length > 0) {
    out.push("");
    const moved = r.tokens.filter((t) => t.effect !== "unchanged");
    if (r.mode === "file") {
      out.push(
        `tokens: ${r.tokens.length} custom propert${r.tokens.length === 1 ? "y" : "ies"} declared by the changed rules; ` +
          `effective value (in every selector and at-rule that declares it) ${moved.length === 0 ? "UNCHANGED for every one" : `CHANGED for ${moved.length}`}`,
      );
      const scopeText = (s: TokenScope) => `${s.selector}${s.context ? ` [${s.context}]` : ""}`;
      for (const t of moved) {
        const onlyRoot = t.scopes.length === 1 && t.scopes[0]!.context === "" && t.scopes[0]!.selector === ":root";
        if (onlyRoot) {
          out.push(`  ${t.effect.toUpperCase().padEnd(9)} ${t.name}  ${t.before ?? "∅"} → ${t.after ?? "∅"}  (used by ${t.users} rule(s))`);
          continue;
        }
        out.push(`  ${t.effect.toUpperCase().padEnd(9)} ${t.name}  in ${t.scopes.length} of the ${t.declaredIn} scope(s) declaring it  (used by ${t.users} rule(s))`);
        const shown = verbose ? t.scopes : t.scopes.slice(0, 4);
        for (const s of shown) out.push(`             ${clip(scopeText(s), 70)}: ${s.before ?? "∅"} → ${s.after ?? "∅"}`);
        if (shown.length < t.scopes.length) out.push(`             … ${t.scopes.length - shown.length} more scope(s) (--verbose)`);
      }
      const same = r.tokens.filter((t) => t.effect === "unchanged");
      if (same.length) {
        out.push(`  unchanged (${same.length}) — every selector that declares each still gives it the same value (e.g. a deleted duplicate):`);
        out.push(...wrapList(same.map((t) => t.name)));
      }
      out.push(
        `  followed: ${r.followed.tokens} token(s) incl. those defined from them → ${r.followed.rules} compiled rule(s) use them; ` +
          `${r.followed.changedTokens ? `${r.followed.changedTokens} of those tokens change value → ${r.followed.changedRules} rule(s)` : "none changes value"}`,
      );
    } else {
      out.push(`tokens: ${r.tokens.length} custom propert${r.tokens.length === 1 ? "y" : "ies"} declared by the matched rules:`);
      out.push(...wrapList(r.tokens.map((t) => `${t.name} (${t.after ?? "not on :root"})`)));
      out.push(`  followed: ${r.followed.tokens} token(s) incl. those defined from them → ${r.followed.rules} compiled rule(s) use them`);
    }
  }

  out.push("");
  out.push(`reach — classes searched in all ${r.searched.pages} compiled pages (deployment/web/pages/*.js) and ${r.searched.layouts} layouts:`);
  const labels: Record<Via, string> = {
    rule: r.mode === "file" ? "changed rules" : "matched rules",
    "token-changed": "rules using a token whose value changed",
    token: "rules using the declared tokens",
  };
  for (const via of ["rule", "token-changed", "token"] as const) {
    const list = r.reach.filter((x) => x.via === via).sort((a, b) => b.pages.length - a.pages.length);
    const lost = r.unattributable.filter((x) => x.via === via);
    if (list.length === 0 && lost.length === 0) continue;
    out.push(`  ${labels[via]}: ${list.length} selector(s) reach pages${lost.length ? `, ${lost.length} not attributable` : ""}`);
    for (const x of list.slice(0, limit)) {
      const why = [...x.classes.map((c) => `.${c}`), ...x.runtime.map((c) => `.${c} (runtime)`)].join(" ");
      out.push(`    ${clip(x.part, 70)}  [${why}] → ${x.pages.length} page(s)`);
    }
    if (list.length > limit) out.push(`    … ${list.length - limit} more (--verbose)`);
    if (lost.length) {
      out.push(`    not attributable from page sources (element / unknown runtime classes only — every page that renders them):`);
      out.push(...wrapList(lost.slice(0, verbose ? undefined : 6).map((u) => clip(u.part, 50)), 110, "      "));
      if (!verbose && lost.length > 6) out.push(`      … ${lost.length - 6} more (--verbose)`);
    }
  }

  const listPages = (title: string, pages: BlastReport["pages"], vias: readonly Via[]) => {
    // the classes that brought each page into THIS list
    const why = new Map<string, Set<string>>();
    for (const x of r.reach) {
      if (!vias.includes(x.via)) continue;
      for (const p of x.pages) {
        const s = why.get(p) ?? new Set<string>();
        for (const c of [...x.classes, ...x.runtime]) s.add(c);
        why.set(p, s);
      }
    }
    out.push("");
    out.push(`${title}: ${pages.length}`);
    for (const p of pages.slice(0, verbose ? undefined : 40)) {
      const cls = [...(why.get(p.page) ?? [])].sort();
      out.push(`  ${p.page.padEnd(46)} ${cls.slice(0, 5).join(" ")}${cls.length > 5 ? ` (+${cls.length - 5})` : ""}`);
    }
    if (!verbose && pages.length > 40) {
      out.push(`  … and ${pages.length - 40} more:`);
      out.push(...wrapList(pages.slice(40).map((p) => p.page), 110, "    "));
    }
  };
  if (r.mode === "file") {
    const changing = r.pages.filter((p) => p.via.includes("rule") || p.via.includes("token-changed"));
    const usingTokens = r.pages.filter((p) => p.via.includes("token"));
    listPages("pages whose computed styles can change (changed rules + tokens whose value changed)", changing, ["rule", "token-changed"]);
    if (r.tokens.length > 0) listPages("pages using the declared tokens (their reach, should a value change)", usingTokens, ["token"]);
  } else {
    listPages("pages reached", r.pages, ["rule", "token"]);
  }
  // The frozen PDF documents (src/layouts/documentPageClasses.ts). They pin every token they read in
  // the document stylesheet, so a token change is answered there -- but a rule that reaches them
  // directly, or an edit to that file, changes a customer-facing document.
  const frozen = r.pages.map((p) => p.page).filter((p) => isFrozenDocument(p));
  if (frozen.length > 0) {
    out.push("");
    out.push(`FROZEN PDF DOCUMENTS in reach: ${frozen.join(", ")}`);
    out.push("  their look is pinned in the document stylesheet; a change that moves them is accepted only on a before/after cloud-generated PDF.");
  }
  return out;
}
