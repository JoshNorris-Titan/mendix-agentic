/**
 * `stale` — are the fixtures and the compiled build describing the same page? For each mirrored
 * page, the widget NAMES and CLASSES of the compiled `deployment/web/pages/<Page>.js` (the last F5)
 * against `fixtures/model/<Page>.json` (the last pull), reported per widget. Run on dev start by
 * ./vite-plugin.ts, and shown in the shell's banner through src/app/provenance.ts.
 *
 * WHAT A WIDGET SHOULD COMPILE TO, from its fixture JSON — so the compiler's own additions never
 * read as a difference:
 *   - `mx-name-<name>` — the compiler adds it to every widget; ignored.
 *   - the `class` property's tokens;
 *   - the classes of its design properties, resolved against the checkout's design-properties.json
 *     (src/components/designProperties.ts — the S6 rule, golden against the compiled pages);
 *   - the classes the page compiler adds by widget type, measured over all 190 compiled pages of
 *     the pull's build (2026-09-12): an input's `$formGroup` element carries `mx-textbox` (348),
 *     `mx-checkbox` (53), `mx-textarea` (31), `mx-radiobuttons` (26), `mx-datepicker` (20),
 *     `mx-filemanager` (10); a DataView carries `form-vertical` when its `labelWidth` is 0 and
 *     `form-horizontal` otherwise (fixtures/SOURCE.md, "Facts re-checked live").
 * A widget whose design properties do NOT resolve against the checkout's design-properties.json
 * cannot be checked fully: each key is resolved on its own, the classes of those that resolve are
 * expected, and the page is at best CANNOT CHECK (exit 2) — never "in sync" — with the widget's
 * unexplained classes reported as they are, not suppressed.
 *
 * A widget's compiled classes are the static classes of every compiled element with its name —
 * the widget itself, an input's `…$formGroup`, and the `…$visibility` wrapper a role or visibility
 * gate compiles to (which carries no class): dynamic classes are runtime, their static part counts.
 *
 * THREE MODEL WIDGETS THE COMPILER DOES NOT EMIT AS THEIR OWN ELEMENT (measured over all 59 pages of
 * the first app's main module, 2026-09-11 build, M5 P3 — the fixture set the disk reader widened this to):
 *   - `Pages$TabPage`: 14 in the model, 0 compiled elements. A TabContainer renders its own tabs.
 *   - a widget whose *Visibility* expression is the literal `false`: 1 in the model
 *     (`Shop.Order_Overview.text3`), 0 compiled elements. The compiler drops it.
 *   Both are SKIPPED rather than reported "in the fixture, not in the compiled page".
 *   - `Pages$LayoutGrid`: the grid, each of its rows and each of its columns compile to Divs that
 *     all carry the GRID's widget id, so their classes arrive here as one set under the grid's
 *     name and cannot be told apart. The expected set is therefore the union of all three levels,
 *     plus the classes the compiler computes: `mx-layoutgrid`, `mx-layoutgrid-fluid`, `row`, the
 *     `col-lg…`/`col-md…`/`col…` weights, `align-children-center` / `align-children-start`, `no-gutters`,
 *     `align-self-*`, `mx-layoutgrid-fixed` for a FixedWidth grid — and `container-fluid`, which is
 *     compiled-only (DIVERGENCES C12) and so is tolerated either way. A top-level FixedWidth grid
 *     also carries `container` (measured on 11.12.0, n=2): required before 11.15, tolerated on
 *     11.15 until it is measured there; a nested one may or may not, so it is tolerated.
 *   - `Pages$DataView`: a label width above 0 compiles to `form-horizontal`; 0 is `form-vertical`
 *     at the top level but inherits `form-horizontal` inside a horizontal data view, and nesting
 *     is not tracked here, so 0 accepts either.
 *
 * WHICH SIDE IS OLDER. fixtures/SOURCE.md records the model save the fixtures were pulled from
 * (the `.mpr` mtime) and the build that was current then (the compiled pages' times). Against the
 * compiled page's mtime now:
 *   - newer than that build   → an F5 since the pull: the FIXTURES are the older side (re-pull);
 *   - older than that build   → the COMPILED page is the older side (F5);
 *   - within that build       → the same build as the pull: a difference is not an age difference
 *                                (an unsaved edit in the pull, or another checkout).
 *
 * Erasable-only TypeScript, node: builtins + @babel/parser (via src/expr/compiled.ts): the Vite
 * plugin and the provenance endpoint import it with plain Node.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import type { MirrorConfig } from "../../src/config.ts";
import { versionAtLeast } from "../../src/model/mendix-version.ts";
import { mergeDesignDefinitions, resolveDesignProperties, type DesignDefinitions } from "../../src/components/designProperties.ts";
import { readCompiledPage, widgetNameOf } from "../../src/expr/compiled.ts";
import { checkCompiledOutput, W10_ADVICE } from "../../src/expr/compiled-files.ts";
import { MIRRORED_PAGES } from "../../src/pages/registry.ts";
import { isPlainObject, type JsonValue } from "../ir.ts";
import { indexWidgets } from "./tree.ts";
import { localTime, readFixtureProvenance, type FixtureProvenance } from "./provenance.ts";

export interface StaleWidget {
  widget: string;
  kind: "missing-from-compiled" | "only-in-compiled" | "class";
  /** The fixture's expected class tokens / the compiled ones (mx-name-* dropped). */
  fixture?: string;
  compiled?: string;
  /** Classes the compiled page has and the fixture does not explain / the fixture expects and the compiled page lacks. */
  added?: string[];
  removed?: string[];
}

export type Older = "fixtures" | "compiled" | "same-build" | "unknown";

export interface StalePage {
  page: string;
  fixture: string;
  compiled: string;
  compiledMtime: string | null;
  status: "in-sync" | "differs" | "cannot-check";
  /** Widgets compared. */
  checked: number;
  widgets: StaleWidget[];
  older: Older | null;
  why: string;
  problems: string[];
}

export interface StaleReport {
  checkout: string;
  checkedAt: string;
  provenance: FixtureProvenance;
  pages: StalePage[];
  inSync: boolean;
}

/** $Type → the design-property widget type (as src/components pass it to useUniversal). */
export const DESIGN_TYPE: Readonly<Record<string, string>> = {
  Pages$LayoutGrid: "LayoutGrid",
  Pages$DivContainer: "DivContainer",
  Pages$DynamicText: "DynamicText",
  Pages$Label: "Label",
  Pages$DataView: "DataView",
  Pages$ListView: "ListView",
  Pages$TabContainer: "TabContainer",
  Pages$ActionButton: "Button",
  Pages$TextBox: "TextBox",
  Pages$TextArea: "TextArea",
  Pages$CheckBox: "CheckBox",
  Pages$RadioButtonGroup: "RadioButtonGroup",
  Pages$DatePicker: "DatePicker",
  Pages$GroupBox: "GroupBox",
  Pages$StaticImageViewer: "StaticImageViewer",
};

/** The class the compiler adds to an input's form group (see the header for the counts). */
export const FORM_GROUP_CLASS: Readonly<Record<string, string>> = {
  Pages$TextBox: "mx-textbox",
  Pages$CheckBox: "mx-checkbox",
  Pages$TextArea: "mx-textarea",
  Pages$RadioButtonGroup: "mx-radiobuttons",
  Pages$DatePicker: "mx-datepicker",
  Pages$FileManager: "mx-filemanager",
};

const tokens = (s: string | undefined) => (s ?? "").split(/\s+/).filter(Boolean);

/** Every module's design-properties.json of a checkout (the same set seed uses). */
export function checkoutDesignDefinitions(checkout: string): DesignDefinitions {
  const dir = resolve(checkout, "themesource");
  const files: Record<string, unknown> = {};
  if (existsSync(dir)) {
    for (const m of readdirSync(dir)) {
      const f = resolve(dir, m, "web", "design-properties.json");
      if (existsSync(f)) files[f] = JSON.parse(readFileSync(f, "utf8"));
    }
  }
  return mergeDesignDefinitions(files);
}

/**
 * True when the page compiler emits no element of its own for this widget (see the header): a tab
 * page, or a widget whose visibility expression is the literal `false`.
 */
export function notCompiledAsAnElement(w: Record<string, JsonValue>): boolean {
  if (w.$Type === "Pages$TabPage") return true;
  const cvs = w.conditionalVisibilitySettings;
  return isPlainObject(cvs) && (cvs as Record<string, JsonValue>).expression === "false";
}

/** A layout-grid column's weight class (the model's encoding: -1 auto-fill, -2 auto-fit). */
function weightClass(prefix: string, weight: JsonValue): string | undefined {
  if (typeof weight !== "number") return undefined;
  if (weight === -1) return prefix;
  if (weight === -2) return `${prefix}-auto`;
  return weight >= 1 && weight <= 12 ? `${prefix}-${weight}` : undefined;
}

/** Classes the compiler computes for a layout grid, its rows and its columns (see the header). */
function layoutGridClasses(w: Record<string, JsonValue>, defs: DesignDefinitions, add: (c: string) => void, problems: string[]): void {
  add("mx-layoutgrid");
  // FixedWidth → mx-layoutgrid-fixed (compiled by Studio Pro 11.15.0, 2026-10-22; the same on 11.12.0).
  // A top-level FixedWidth grid's `container` is added in expectedClasses, which knows the nesting.
  add(w.width === "FixedWidth" ? "mx-layoutgrid-fixed" : "mx-layoutgrid-fluid");
  for (const row of Array.isArray(w.rows) ? (w.rows as Array<Record<string, JsonValue>>) : []) {
    layoutGridPart(row, defs, add, problems);
    for (const col of Array.isArray(row.columns) ? (row.columns as Array<Record<string, JsonValue>>) : []) layoutGridPart(col, defs, add, problems);
  }
}

/** One row or column: the classes the compiler computes for it, its own Class and its design classes. */
function layoutGridPart(o: Record<string, JsonValue>, defs: DesignDefinitions, add: (c: string) => void, problems: string[]): void {
  const isRow = o.$Type === "Pages$LayoutGridRow";
  if (isRow) {
    add("row");
    if (o.verticalAlignment === "Center") add("align-children-center");
    if (o.verticalAlignment === "Start") add("align-children-start"); // seen on 11.15.0 and 11.12.0
    if (o.spacingBetweenColumns === false) add("no-gutters");
  } else {
    for (const [prefix, key] of [["col-lg", "weight"], ["col-md", "tabletWeight"], ["col", "phoneWeight"]] as const) {
      const c = weightClass(prefix, o[key]);
      if (c) add(c);
    }
    if (o.verticalAlignment === "Center") add("align-self-center");
    if (o.verticalAlignment === "Start") add("align-self-start");
  }
  const ap = isPlainObject(o.appearance) ? (o.appearance as Record<string, JsonValue>) : {};
  tokens(typeof ap.class === "string" ? ap.class : "").forEach(add);
  const dp = ap.designProperties;
  if (isPlainObject(dp) && Object.keys(dp).length > 0) {
    try {
      tokens(resolveDesignProperties(dp as Record<string, string>, isRow ? "LayoutGridRow" : "LayoutGridColumn", defs).classes).forEach(add);
    } catch (e) {
      problems.push((e as Error).message);
    }
  }
}

/** For every layout grid nested in another grid's column: the row and column it sits in, by name. */
export function enclosingGridParts(root: JsonValue): Map<string, Record<string, JsonValue>[]> {
  const out = new Map<string, Record<string, JsonValue>[]>();
  const walk = (v: JsonValue, parts: Record<string, JsonValue>[]): void => {
    if (Array.isArray(v)) return void v.forEach((x) => walk(x, parts));
    if (!isPlainObject(v)) return;
    const o = v as Record<string, JsonValue>;
    if (o.$Type === "Pages$LayoutGrid") {
      if (parts.length) out.set(String(o.name), parts);
      for (const row of Array.isArray(o.rows) ? (o.rows as Array<Record<string, JsonValue>>) : []) {
        for (const col of Array.isArray(row.columns) ? (row.columns as Array<Record<string, JsonValue>>) : []) {
          walk(col.children as JsonValue, [row, col]);
          for (const [k, x] of Object.entries(col)) if (k !== "$Type" && k !== "appearance") walk(x, [row, col]);
        }
      }
      return;
    }
    for (const x of Object.values(o)) walk(x, parts.length && o.$Type === "Pages$LayoutGridColumn" ? parts : []);
  };
  walk(root, []);
  return out;
}

/** What one fixture widget should compile to (class tokens, mx-name-* excluded) — see the header. */
export function expectedClasses(
  w: Record<string, JsonValue>,
  defs: DesignDefinitions,
  /** For a layout grid nested in another grid: the row and column it sits in (see the header). */
  enclosing?: readonly Record<string, JsonValue>[],
  /** The app's Studio Pro version (`loadConfig().mendixVersion`): `container` on a fixed grid is version-switched. */
  mendixVersion = "11.15.0",
): { expected: Set<string>; either?: string[]; tolerate?: string[]; problem?: string } {
  const appearance = isPlainObject(w.appearance) ? (w.appearance as Record<string, JsonValue>) : {};
  const expected = new Set(tokens(typeof appearance.class === "string" ? appearance.class : ""));
  let problem: string | undefined;
  const dp = appearance.designProperties;
  if (isPlainObject(dp) && Object.keys(dp).length > 0) {
    const type = w.$Type === "CustomWidgets$CustomWidget" ? String(w.widgetId) : DESIGN_TYPE[String(w.$Type)];
    if (!type) problem = `no design-property widget type for ${String(w.$Type)}: its design-property classes cannot be checked`;
    else {
      try {
        tokens(resolveDesignProperties(dp as Record<string, string>, type, defs).classes).forEach((c) => expected.add(c));
      } catch {
        // Resolve each key on its own: the ones that resolve are still expected; the rest are the problem.
        const failed: string[] = [];
        for (const [k, v] of Object.entries(dp as Record<string, JsonValue>)) {
          try {
            tokens(resolveDesignProperties({ [k]: v } as Record<string, string>, type, defs).classes).forEach((c) => expected.add(c));
          } catch (e) {
            failed.push((e as Error).message);
          }
        }
        problem = `design properties do not resolve (${failed.join("; ")}): the classes they compile to cannot be known, so this widget is not fully checked`;
      }
    }
  }
  if (w.$Type === "Pages$LayoutGrid") {
    const gridProblems: string[] = [];
    layoutGridClasses(w, defs, (c) => expected.add(c), gridProblems);
    // A grid inside another grid's column may compile INTO that column's Div (the compiler merges
    // a column with its only child), in which case the column's and its row's classes arrive under
    // THIS grid's name. Whether it merged depends on what else is in the column, so those classes
    // are TOLERATED, not required — they are still required under the parent grid's own name.
    const enclosingClasses = new Set<string>();
    for (const part of enclosing ?? []) layoutGridPart(part, defs, (c) => enclosingClasses.add(c), gridProblems);
    if (gridProblems.length) problem = `${problem ? `${problem}; ` : ""}a row or column's design properties do not resolve (${gridProblems.join("; ")})`;
    // `container`: a top-level FixedWidth grid carries it; one nested in another grid's column does
    // not (src/layouts/LayoutGrid.tsx omits it there). Measured on 11.12.x only, n=2: required
    // before 11.15, tolerated on 11.15 until an 11.15 build is checked; always tolerated when nested.
    const nestedGrid = (enclosing?.length ?? 0) > 0;
    const fixed = w.width === "FixedWidth";
    const requireContainer = fixed && !nestedGrid && !versionAtLeast(mendixVersion, "11.15.0");
    if (requireContainer) expected.add("container");
    // `container-fluid` is compiled-only (C12): tolerated whether or not the compiler added it.
    return { expected, tolerate: ["container-fluid", ...(fixed && !requireContainer ? ["container"] : []), ...enclosingClasses], ...(problem ? { problem } : {}) };
  }
  const fg = FORM_GROUP_CLASS[String(w.$Type)];
  if (fg) expected.add(fg);
  // Layout modifiers the compiler puts on the same form group (S2's goldens; build of 2026-09-11:
  // all 26 compiled radio groups are `mx-radiobuttons inline`, 41 check boxes `mx-checkbox label-after`).
  if (w.$Type === "Pages$RadioButtonGroup" && w.renderHorizontal !== false) expected.add("inline");
  if (w.$Type === "Pages$CheckBox" && w.labelPosition === "AfterControl") expected.add("label-after");
  if (w.$Type === "Pages$DataView") {
    // Label width 0 is `form-vertical` at the top level but inherits `form-horizontal` inside a
    // horizontal data view (src/components/DataView.tsx); this check does not track nesting.
    if (typeof w.labelWidth === "number" && w.labelWidth > 0) expected.add("form-horizontal");
    else if (typeof w.labelWidth === "number") return { expected, either: ["form-horizontal", "form-vertical"], ...(problem ? { problem } : {}) };
    else return { expected, either: ["form-horizontal", "form-vertical"], ...(problem ? { problem } : {}) };
  }
  return { expected, ...(problem ? { problem } : {}) };
}

/** Widget name → the compiled static class tokens (mx-name-* excluded), for one compiled page. */
export function compiledClasses(source: string, page: string): Map<string, Set<string>> {
  const cp = readCompiledPage(source);
  const out = new Map<string, Set<string>>();
  for (const e of cp.elements) {
    if (!e.widgetId.startsWith(`p.${page}.`)) continue;
    const name = widgetNameOf(e.widgetId);
    const set = out.get(name) ?? out.set(name, new Set()).get(name)!;
    const c = e.props.class as unknown;
    const s = typeof c === "string" ? c : isPlainObject(c) && (c as { $call?: unknown }).$call === "DynamicClassProperty" ? String(((c as { arg?: { staticClasses?: unknown } }).arg?.staticClasses) ?? "") : "";
    for (const t of tokens(s)) if (!t.startsWith("mx-name-")) set.add(t);
  }
  return out;
}

const fmt = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};

/** Which side is older, from the compiled page's mtime and SOURCE.md (see the header). */
export function olderSide(compiledMtime: Date, prov: FixtureProvenance): { older: Older; why: string } {
  if (!prov.compiledPages) return { older: "unknown", why: `fixtures/SOURCE.md records no build time (${prov.problems.join("; ")})` };
  const from = localTime(prov.compiledPages.from).getTime() - 1000;
  const to = localTime(prov.compiledPages.to).getTime() + 1000;
  const c = compiledMtime.getTime();
  const pulled = `the fixtures were pulled from the save of ${prov.mprMtime ?? "?"}, built ${prov.compiledPages.from}–${prov.compiledPages.to.slice(11)} (fixtures/SOURCE.md)`;
  if (c > to) return { older: "fixtures", why: `the compiled page (${fmt(compiledMtime)}) was built AFTER the pull's build — ${pulled}. The FIXTURES are the older side: Ctrl+S, then re-pull with pg_read_page.` };
  if (c < from) return { older: "compiled", why: `the compiled page (${fmt(compiledMtime)}) predates the pull's build — ${pulled}. The COMPILED page is the older side: press F5.` };
  return { older: "same-build", why: `the compiled page (${fmt(compiledMtime)}) is the build that was current at the pull — ${pulled}. Neither side is older.` };
}

export interface StaleOptions {
  /** Qualified page names (default: every page in src/pages/registry.ts). */
  pages?: readonly string[];
  /** Folder of the fixtures (default: <ui>/fixtures/model). */
  fixturesDir?: string;
}

export function checkStale(cfg: MirrorConfig, options: StaleOptions = {}): StaleReport {
  const prov = readFixtureProvenance(cfg.uiRoot);
  const defs = checkoutDesignDefinitions(cfg.checkout);
  const names = options.pages ?? MIRRORED_PAGES.map((p) => p.name);
  const fixturesDir = options.fixturesDir ?? resolve(cfg.uiRoot, "fixtures", "model");
  const pages: StalePage[] = [];
  // The W10 guard (src/expr/compiled-files.ts): a build whose pre-bundle pages are gone or partial
  // makes every page CANNOT CHECK with the reason, instead of comparing against what is left.
  const w10 = checkCompiledOutput(cfg.deploymentWeb);
  for (const page of names) {
    const fixture = resolve(fixturesDir, `${page}.json`);
    const compiled = resolve(cfg.deploymentWeb, "pages", `${page}.js`);
    const result: StalePage = { page, fixture, compiled, compiledMtime: null, status: "cannot-check", checked: 0, widgets: [], older: null, why: "", problems: [] };
    pages.push(result);
    if (w10.length > 0) {
      result.problems.push(`${w10.join("; ")} — ${W10_ADVICE}`);
      continue;
    }
    if (!existsSync(fixture)) {
      result.problems.push(`no fixture ${fixture}`);
      continue;
    }
    if (!existsSync(compiled)) {
      result.problems.push(`no compiled page ${compiled} (has the checkout been built with F5?)`);
      continue;
    }
    let fx: Map<string, { json: Record<string, JsonValue> }>;
    let got: Map<string, Set<string>>;
    try {
      fx = indexWidgets(JSON.parse(readFileSync(fixture, "utf8")) as JsonValue);
      got = compiledClasses(readFileSync(compiled, "utf8"), page);
    } catch (e) {
      result.problems.push((e as Error).message);
      continue;
    }
    const enclosing = enclosingGridParts(JSON.parse(readFileSync(fixture, "utf8")) as JsonValue);
    const mtime = statSync(compiled).mtime;
    result.compiledMtime = mtime.toISOString();
    for (const [name, w] of fx) {
      // A tab page, and a widget hidden by a literal `false`, have no compiled element (header).
      if (notCompiledAsAnElement(w.json)) continue;
      result.checked++;
      const have = got.get(name);
      const { expected, either, tolerate: tolerated, problem } = expectedClasses(w.json, defs, enclosing.get(name), cfg.mendixVersion);
      if (problem) result.problems.push(`${name}: ${problem}`);
      if (!have) {
        result.widgets.push({ widget: name, kind: "missing-from-compiled", fixture: [...expected].join(" ") });
        continue;
      }
      const tolerate = new Set([...(either ?? []), ...(tolerated ?? [])]);
      const added = [...have].filter((t) => !expected.has(t) && !tolerate.has(t));
      const removed = [...expected].filter((t) => !have.has(t));
      if (either && !either.some((t) => have.has(t))) removed.push(either.join("|"));
      if (added.length || removed.length) result.widgets.push({ widget: name, kind: "class", fixture: [...expected].join(" "), compiled: [...have].join(" "), added, removed });
    }
    for (const name of got.keys()) if (!fx.has(name)) result.widgets.push({ widget: name, kind: "only-in-compiled", compiled: [...got.get(name)!].join(" ") });
    // A widget that could not be fully checked never lets the page read as in sync.
    result.status = result.widgets.length ? "differs" : result.problems.length ? "cannot-check" : "in-sync";
    const age = olderSide(mtime, prov);
    result.older = age.older;
    result.why = age.why;
  }
  return { checkout: cfg.checkout, checkedAt: new Date().toISOString(), provenance: prov, pages, inSync: pages.every((p) => p.status === "in-sync") };
}

/** The exit code of `npm run stale`: 0 every page in sync, 1 a difference, 2 a page that cannot be (fully) checked. */
export function staleExit(r: StaleReport): 0 | 1 | 2 {
  return r.pages.some((p) => p.status === "cannot-check") ? 2 : r.inSync ? 0 : 1;
}

/** The one-line dev-start summary: exactly what was compared, never more. */
export function staleSummary(r: StaleReport): string {
  const names = r.pages.map((p) => p.page).join(", ");
  if (r.inSync) return `widget names and classes identical in the fixtures and the compiled pages (${names}) — only names and classes are compared`;
  const bad = r.pages.filter((p) => p.status !== "in-sync").map((p) => `${p.page} ${p.status === "differs" ? "DIFFERS" : "CANNOT CHECK"}`);
  return `fixtures vs compiled pages: ${bad.join(", ")}`;
}

/** Human-readable lines (the CLI and the dev-server log). */
export function formatStale(r: StaleReport): string[] {
  const lines: string[] = [];
  const width = Math.max(...r.pages.map((p) => p.page.length), 10);
  for (const p of r.pages) {
    const label = p.status === "in-sync" ? "IN SYNC" : p.status === "differs" ? "DIFFERS" : "CANNOT CHECK";
    const detail = p.status === "in-sync" ? `${p.checked} widgets, names and classes identical` : p.status === "differs" ? `${p.widgets.length} widget(s) differ of ${p.checked}` : p.problems.join("; ");
    lines.push(`${p.page.padEnd(width)}  ${label.padEnd(12)} ${detail}`);
    for (const w of p.widgets) {
      if (w.kind === "class") lines.push(`  ${w.widget}: class — fixture "${w.fixture}", compiled "${w.compiled}"  (${[...(w.added ?? []).map((c) => `+${c}`), ...(w.removed ?? []).map((c) => `-${c}`)].join(" ")})`);
      else if (w.kind === "missing-from-compiled") lines.push(`  ${w.widget}: in the fixture, not in the compiled page`);
      else lines.push(`  ${w.widget}: in the compiled page, not in the fixture`);
    }
    if (p.status === "in-sync") lines.push(`  age: ${p.why}`);
    if (p.status === "differs") lines.push(`  older side: ${p.why}${p.older === "same-build" ? " So these differences are not an age difference: an unsaved edit baked into the pull, or another checkout." : ""}`);
    if (p.status === "differs") for (const x of p.problems) lines.push(`  note: ${x}`);
  }
  return lines;
}

const cache = new Map<string, { key: string; report: StaleReport }>();

/** checkStale, re-run only when a compiled page, a fixture, SOURCE.md or a design-properties file changed. */
export function cachedStale(cfg: MirrorConfig): StaleReport {
  const files = [resolve(cfg.uiRoot, "fixtures", "SOURCE.md")];
  for (const p of MIRRORED_PAGES) files.push(resolve(cfg.uiRoot, "fixtures", "model", `${p.name}.json`), resolve(cfg.deploymentWeb, "pages", `${p.name}.js`));
  const themesource = resolve(cfg.checkout, "themesource");
  if (existsSync(themesource)) for (const m of readdirSync(themesource)) files.push(resolve(themesource, m, "web", "design-properties.json"));
  const key = files.map((f) => (existsSync(f) ? `${f}@${statSync(f).mtimeMs}` : `${f}@-`)).join("|");
  const hit = cache.get(cfg.checkout);
  if (hit && hit.key === key) return hit.report;
  const report = checkStale(cfg);
  cache.set(cfg.checkout, { key, report });
  return report;
}
