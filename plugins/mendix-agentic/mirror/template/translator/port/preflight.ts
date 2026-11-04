/**
 * P2 step 2 — the pre-flight. Five checks that must all pass before ANY `pg_patch_page` write,
 * root replace or op-by-op (step 7: "its silent failures are the same ones"). Each is a refusal,
 * never a silent fall-back: a page that fails is not written at all.
 *
 * Every check is here because §3j caught Studio Pro accepting the write and doing something else,
 * with `pg_patch_page` reporting success and `ped_check_errors` sometimes staying clean:
 *
 *   a. `emit(seed(fresh)) === fresh`  — D2's gate. If the translator cannot reproduce the page it
 *      just read, the page it would send is not the page that is there.
 *   b. no duplicate widget names (**W4**) — Studio Pro accepts them and silently renames the
 *      ORIGINAL, not the clone, so anything that referenced the name now binds to the clone.
 *   c. every `PageVariable.widget` and every `listenTarget` names a widget on the page (U3, **W5**)
 *      — a rename must carry its references in the same write; a dangling one is written and only
 *      `ped_check_errors` notices.
 *   d. every design property and option exists in the checkout's `design-properties.json`
 *      (**W5**), and the keys are SORTED (**W2**) — Studio Pro re-sorts `designProperties` and each
 *      compound's sub-keys on write, so sending them sorted makes the write its own fixed point.
 *   e. no pluggable-widget property keyed `type` holds anything but the widget's default (**W3**,
 *      read from the `.mpk` XML, ./mpk.ts). Such a page is refused for EVERY MCP write: the write
 *      silently resets `type` and DROPS the properties it hid.
 *
 * Nothing here does IO beyond the definitions it is handed: `ped_check_errors` before the write
 * (step 2f) is the caller's, and is recorded in the ledger.
 */
import { deepEqual, isPlainObject, type JsonValue } from "../ir.ts";
import { roundtrip } from "../index.ts";
import { joinPointer } from "../patch/tree.ts";
import { DESIGN_TYPE } from "../patch/stale.ts";
import { isWidget } from "../specs.ts";
import { resolveDesignProperties, type DesignDefinitions, type DesignProperties } from "../../src/components/designProperties.ts";
import type { WidgetDefinition, WidgetDefinitions, WidgetPropertyDef } from "./mpk.ts";

export type PreflightCheckName = "roundtrip" | "duplicate-names" | "widget-references" | "design-properties" | "pluggable-type";

export interface PreflightProblem {
  check: PreflightCheckName;
  /** The widget it concerns ("$page" for the page object). */
  widget: string;
  /** Where, as a JSON pointer into the page. */
  pointer?: string;
  detail: string;
  fix?: string;
}

export interface PreflightCheck {
  check: PreflightCheckName;
  ok: boolean;
  /** What this check looked at, for the port's output. */
  what: string;
  problems: PreflightProblem[];
  /** Things it could not check (and why) — reported, never a refusal on their own. */
  notes: string[];
}

export interface PreflightResult {
  ok: boolean;
  checks: PreflightCheck[];
  problems: PreflightProblem[];
  notes: string[];
}

// ------------------------------------------------------------------------------ walking

interface NamedWidget {
  name: string;
  pointer: string;
  json: Record<string, JsonValue>;
}

/** Every widget of a page, in document order — duplicates INCLUDED (`indexWidgets` throws on those). */
export function walkWidgets(root: JsonValue): NamedWidget[] {
  const out: NamedWidget[] = [];
  const visit = (v: JsonValue, ptr: string): void => {
    if (Array.isArray(v)) return v.forEach((x, i) => visit(x, joinPointer(ptr, i)));
    if (!isPlainObject(v)) return;
    if (ptr !== "" && isWidget(v)) out.push({ name: String((v as Record<string, JsonValue>).name), pointer: ptr, json: v as Record<string, JsonValue> });
    for (const [k, x] of Object.entries(v)) visit(x as JsonValue, joinPointer(ptr, k));
  };
  visit(root, "");
  return out;
}

// ------------------------------------------------------------------------------ a — the round trip

function checkRoundtrip(page: string, fresh: JsonValue, designDefinitions: DesignDefinitions): PreflightCheck {
  const problems: PreflightProblem[] = [];
  const notes: string[] = [];
  let r: ReturnType<typeof roundtrip>;
  try {
    r = roundtrip(fresh, { page, designDefinitions });
  } catch (e) {
    // `seed` threw: the read is not even page-shaped. That is a refusal, not a crash.
    return {
      check: "roundtrip",
      ok: false,
      what: "emit(seed(fresh)) === fresh, key order included (D2's gate, on the read taken immediately before writing)",
      problems: [
        {
          check: "roundtrip",
          widget: "$page",
          detail: `seed threw on the page that was just read: ${(e as Error).message}`,
          fix: "the read is not a page the translator can work with: check the page name and the read (a truncated pg_read_page is refused earlier), and port by hand if it is genuinely unmodelled",
        },
      ],
      notes: [],
    };
  }
  if (!r.ok) {
    const where = r.error ? `emit threw: ${r.error}` : `first difference at ${r.difference!.path}: ${JSON.stringify(r.difference!.a)?.slice(0, 120)} vs ${JSON.stringify(r.difference!.b)?.slice(0, 120)}`;
    problems.push({
      check: "roundtrip",
      widget: "$page",
      detail: `emit(seed(fresh)) does not reproduce the page that was just read — ${where}`,
      fix: "the translator does not model this page yet: port it by hand in Studio Pro, and raise the gap (it is P3's coverage budget)",
    });
  }
  if (r.seeded.report.refused.length) notes.push(`seed refused ${r.seeded.report.refused.length} widget(s) — they round-trip through the raw sidecar`);
  const unmodelled = Object.keys(r.seeded.report.unmodelled ?? {});
  if (unmodelled.length) notes.push(`${unmodelled.length} unmodelled widget type(s) on the page (${unmodelled.join(", ")}): they round-trip verbatim but are not editable as components`);
  return { check: "roundtrip", ok: problems.length === 0, what: "emit(seed(fresh)) === fresh, key order included (D2's gate, on the read taken immediately before writing)", problems, notes };
}

// ------------------------------------------------------------------------------ b — duplicate names

/** Widget names that appear more than once, with every pointer that carries them. */
export function duplicateWidgetNames(root: JsonValue): Array<{ name: string; pointers: string[] }> {
  const seen = new Map<string, string[]>();
  for (const w of walkWidgets(root)) seen.set(w.name, [...(seen.get(w.name) ?? []), w.pointer]);
  return [...seen].filter(([, p]) => p.length > 1).map(([name, pointers]) => ({ name, pointers }));
}

function checkDuplicateNames(emitted: JsonValue): PreflightCheck {
  const problems = duplicateWidgetNames(emitted).map(
    (d): PreflightProblem => ({
      check: "duplicate-names",
      widget: d.name,
      pointer: d.pointers[0]!,
      detail: `${d.pointers.length} widgets are named "${d.name}" (${d.pointers.join(", ")}) — W4: Studio Pro accepts this and silently renames the ORIGINAL, so every reference to the name then binds to the clone`,
      fix: "rename the copy (and every widget nested in it) before porting — a cloned Data Grid 2 column carries its filter's name too",
    }),
  );
  return { check: "duplicate-names", ok: problems.length === 0, what: "no widget name appears twice on the page (W4)", problems, notes: [] };
}

// ------------------------------------------------------------------------------ c — references

export interface NamedReference {
  pointer: string;
  kind: "variable" | "listen";
  name: string;
}

/** Every `Pages$PageVariable.widget` and every non-empty `listenTarget` on a page. */
export function namedReferences(root: JsonValue): NamedReference[] {
  const out: NamedReference[] = [];
  const visit = (v: JsonValue, ptr: string): void => {
    if (Array.isArray(v)) return v.forEach((x, i) => visit(x, joinPointer(ptr, i)));
    if (!isPlainObject(v)) return;
    const o = v as Record<string, JsonValue>;
    if (o.$Type === "Pages$PageVariable" && typeof o.widget === "string" && o.widget !== "") out.push({ pointer: joinPointer(ptr, "widget"), kind: "variable", name: o.widget });
    if (typeof o.listenTarget === "string" && o.listenTarget !== "") out.push({ pointer: joinPointer(ptr, "listenTarget"), kind: "listen", name: o.listenTarget });
    for (const [k, x] of Object.entries(o)) visit(x as JsonValue, joinPointer(ptr, k));
  };
  visit(root, "");
  return out;
}

function checkReferences(emitted: JsonValue): PreflightCheck {
  const names = new Set(walkWidgets(emitted).map((w) => w.name));
  const refs = namedReferences(emitted);
  const problems = refs
    .filter((r) => !names.has(r.name))
    .map(
      (r): PreflightProblem => ({
        check: "widget-references",
        widget: r.name,
        pointer: r.pointer,
        detail: `${r.kind === "variable" ? "a page variable" : "a listen-to data source"} at ${r.pointer} names widget "${r.name}", which is not on the page — W5: pg_patch_page writes this and reports success; only ped_check_errors notices`,
        fix: "carry every reference in the same write (U3: a rename replaces the name under `name`, `widget` AND `listenTarget`), or point it at a widget that exists",
      }),
    );
  return {
    check: "widget-references",
    ok: problems.length === 0,
    what: `every PageVariable.widget and listenTarget names a widget on the page (${refs.length} reference(s) checked; U3, W5)`,
    problems,
    notes: [],
  };
}

// ------------------------------------------------------------------------------ d — design properties

/**
 * The design-property type of a model object, or undefined when it cannot be known.
 * A pluggable widget is keyed by its `widgetId`; everything else by the name S7's `stale` uses
 * (`DESIGN_TYPE`), falling back to the `$Type` with its module prefix stripped when the checkout's
 * definitions actually have that key — which is how `LayoutGridRow` and `LayoutGridColumn` resolve.
 */
export function designTypeFor($Type: string, widgetId: string | undefined, defs: DesignDefinitions): string | undefined {
  if ($Type === "CustomWidgets$CustomWidget") return widgetId;
  const known = DESIGN_TYPE[$Type];
  if (known) return known;
  const bare = $Type.replace(/^[A-Za-z]+\$/, "");
  return bare in defs ? bare : undefined;
}

/** The `designProperties` map of a widget, or undefined. */
function designPropertiesOf(w: Record<string, JsonValue>): Record<string, JsonValue> | undefined {
  const a = w.appearance;
  if (!isPlainObject(a)) return undefined;
  const dp = (a as Record<string, JsonValue>).designProperties;
  return isPlainObject(dp) && Object.keys(dp).length > 0 ? (dp as Record<string, JsonValue>) : undefined;
}

export interface DesignSite {
  /** The object that owns the `appearance` — a widget, or a layout-grid row / column. */
  $Type: string;
  /** Its `widgetId`, when it is a pluggable widget. */
  widgetId?: string;
  /** The widget it is (or sits in), for a readable message. */
  widget: string;
  /** Pointer of the `designProperties` map. */
  pointer: string;
  values: Record<string, JsonValue>;
}

/**
 * Every non-empty `appearance.designProperties` map on a page — **not only a widget's**. Studio Pro
 * puts them on layout-grid ROWS and COLUMNS too (`Pages$LayoutGridRow` / `Pages$LayoutGridColumn`,
 * which are not widgets), and W2 re-sorts those as well: one measured document page held 3 on
 * widgets and 5 on rows/columns. Checking only widgets would validate — and sort-check — five
 * eighths of that page.
 */
export function designSites(root: JsonValue): DesignSite[] {
  const out: DesignSite[] = [];
  const visit = (v: JsonValue, ptr: string, widget: string): void => {
    if (Array.isArray(v)) return v.forEach((x, i) => visit(x, joinPointer(ptr, i), widget));
    if (!isPlainObject(v)) return;
    const o = v as Record<string, JsonValue>;
    const here = ptr !== "" && isWidget(o) ? String(o.name) : widget;
    const dp = designPropertiesOf(o);
    if (dp && typeof o.$Type === "string") {
      out.push({
        $Type: o.$Type,
        ...(typeof o.widgetId === "string" ? { widgetId: o.widgetId } : {}),
        widget: here,
        pointer: joinPointer(joinPointer(ptr, "appearance"), "designProperties"),
        values: dp,
      });
    }
    for (const [k, x] of Object.entries(o)) visit(x as JsonValue, joinPointer(ptr, k), here);
  };
  visit(root, "", "$page");
  return out;
}

/** True when a map's keys are in ascending order, at every level (W2's shape). */
export function designKeysSorted(dp: Record<string, JsonValue>): boolean {
  const keys = Object.keys(dp);
  if (keys.some((k, i) => i > 0 && keys[i - 1]! > k)) return false;
  return Object.values(dp).every((v) => !isPlainObject(v) || designKeysSorted(v as Record<string, JsonValue>));
}

function sortedDesign(dp: Record<string, JsonValue>): Record<string, JsonValue> {
  const out: Record<string, JsonValue> = {};
  for (const k of Object.keys(dp).sort()) {
    const v = dp[k]!;
    out[k] = isPlainObject(v) ? sortedDesign(v as Record<string, JsonValue>) : v;
  }
  return out;
}

export interface DesignSort {
  widget: string;
  pointer: string;
  before: string[];
  after: string[];
}

/**
 * A copy of the page with every `designProperties` map — and every compound value inside one — in
 * sorted key order (W2), and the list of widgets that moved. Studio Pro sorts them on write, so the
 * port sends them sorted and the post-write comparison then needs no W2 normalization of its own.
 * The compiled class order follows the model key order, so a sort here is a real (harmless) diff:
 * every one is reported.
 */
export function sortDesignProperties(page: JsonValue): { page: JsonValue; sorted: DesignSort[] } {
  const sorted: DesignSort[] = [];
  const byPointer = new Map<string, string>();
  for (const w of walkWidgets(page)) byPointer.set(w.pointer, w.name);
  const visit = (v: JsonValue, ptr: string, widget: string): JsonValue => {
    if (Array.isArray(v)) return v.map((x, i) => visit(x, joinPointer(ptr, i), widget));
    if (!isPlainObject(v)) return v;
    const name = byPointer.get(ptr) ?? widget;
    const out: Record<string, JsonValue> = {};
    for (const [k, x] of Object.entries(v)) {
      const p = joinPointer(ptr, k);
      if (k === "designProperties" && isPlainObject(x) && Object.keys(x).length > 0) {
        const before = Object.keys(x as Record<string, JsonValue>);
        const s = sortedDesign(x as Record<string, JsonValue>);
        if (!deepEqual(JSON.stringify(x), JSON.stringify(s))) sorted.push({ widget: name, pointer: p, before, after: Object.keys(s) });
        out[k] = s;
        continue;
      }
      out[k] = visit(x as JsonValue, p, name);
    }
    return out;
  };
  return { page: visit(page, "", "$page"), sorted };
}

function checkDesignProperties(emitted: JsonValue, defs: DesignDefinitions, sortedRequired: boolean, reportUnsorted: boolean): PreflightCheck {
  const problems: PreflightProblem[] = [];
  const notes: string[] = [];
  const sites = designSites(emitted);
  let checked = 0;
  for (const site of sites) {
    const type = designTypeFor(site.$Type, site.widgetId, defs);
    if (!type) {
      notes.push(`${site.widget} at ${site.pointer} (${site.$Type}): no design-property type is known for this $Type, so its ${Object.keys(site.values).length} design propert(ies) are NOT checked`);
    } else {
      checked++;
      // Resolve key by key so one bad key does not hide the rest.
      for (const [k, v] of Object.entries(site.values)) {
        try {
          resolveDesignProperties({ [k]: v } as DesignProperties, type, defs);
        } catch (e) {
          problems.push({
            check: "design-properties",
            widget: site.widget,
            pointer: joinPointer(site.pointer, k),
            detail: `${(e as Error).message} — W5: pg_patch_page writes an unknown design property or option and reports success; only ped_check_errors notices ("Unknown option … for design property …", "… is not supported by your theme")`,
            fix: "use a property and option the checkout's themesource/**/design-properties.json defines",
          });
        }
      }
    }
    if (reportUnsorted && !designKeysSorted(site.values)) {
      const detail = `designProperties keys are not sorted (${Object.keys(site.values).join(", ")}${Object.values(site.values).some((v) => isPlainObject(v)) ? ", or a compound value's sub-keys are not" : ""}) — W2: Studio Pro re-sorts them on write, so the write is not its own fixed point`;
      if (sortedRequired) {
        problems.push({
          check: "design-properties",
          widget: site.widget,
          pointer: site.pointer,
          detail,
          fix: "an unavoidable normalization: a whole-page write is re-sorted by Studio Pro, which reorders this widget's compiled classes (and MCP can then no longer revert the page exactly). Make the edit op-by-op, or re-run with --allow-normalize to send the maps sorted and accept the reorder (reported as W2)",
        });
      } else {
        notes.push(`${site.widget} at ${site.pointer}: ${detail}. An op-by-op write sends parts of a page, not the whole of it, so this is not a refusal here — it will show up as the reported W2 normalization after the write.`);
      }
    }
  }
  return {
    check: "design-properties",
    ok: problems.length === 0,
    what: `every design property and option exists in the checkout's design-properties.json${sortedRequired ? ", and the keys are sorted" : ""} (${checked} of ${sites.length} design-property map(s) checked — widgets AND layout-grid rows/columns; W2, W5)`,
    problems,
    notes,
  };
}

// ------------------------------------------------------------------------------ e — a pluggable widget's `type`

export interface TypeFinding {
  widget: string;
  widgetId: string;
  pointer: string;
  value: JsonValue;
  /** The widget XML's `defaultValue`, when it has one. */
  default?: string;
  /**
   * `default` is the good case — the value IS the widget's default, so the page may be written.
   * The other three are refusals: a non-default value, and the two ways the default is unknowable.
   */
  why: "default" | "non-default" | "no-definition" | "no-default";
}

function defByKey(list: readonly WidgetPropertyDef[] | undefined, key: string): WidgetPropertyDef | undefined {
  return list?.find((d) => d.key === key);
}

/**
 * EVERY property keyed `type` inside a pluggable widget's `object`, with the widget's own default
 * and whether it is at it. The walk follows the widget XML's property tree, so it descends into an
 * `object` property (a Data Grid 2 column, a Gallery filter) and STOPS at a `widgets` property — the
 * widgets nested in a slot are separate pluggable widgets and are visited in their own right.
 */
export function typeProperties(page: JsonValue, defs: WidgetDefinitions): TypeFinding[] {
  const out: TypeFinding[] = [];
  for (const w of walkWidgets(page)) {
    if (w.json.$Type !== "CustomWidgets$CustomWidget") continue;
    const widgetId = String(w.json.widgetId);
    const def: WidgetDefinition | undefined = defs[widgetId];
    const object = w.json.object;
    if (!isPlainObject(object)) continue;
    const visit = (v: JsonValue, ptr: string, list: readonly WidgetPropertyDef[] | undefined): void => {
      if (Array.isArray(v)) return v.forEach((x, i) => visit(x, joinPointer(ptr, i), list));
      if (!isPlainObject(v)) return;
      for (const [k, x] of Object.entries(v as Record<string, JsonValue>)) {
        const d = defByKey(list, k);
        if (k === "type") {
          const at = { widget: w.name, widgetId, pointer: joinPointer(ptr, k), value: x as JsonValue };
          if (!def) out.push({ ...at, why: "no-definition" });
          else if (!d || d.defaultValue === undefined) out.push({ ...at, why: "no-default" });
          else out.push({ ...at, default: d.defaultValue, why: x === d.defaultValue ? "default" : "non-default" });
          continue;
        }
        if (d && d.type === "object") visit(x as JsonValue, joinPointer(ptr, k), d.properties);
        // every other property type (widgets, attribute, expression, …) holds nothing keyed `type`
        // that belongs to THIS widget: a nested pluggable widget is walked on its own.
      }
    };
    visit(object, joinPointer(w.pointer, "object"), def?.properties);
  }
  return out;
}

/** Only the `type` properties a page must be refused for (W3). Empty means the page may be written. */
export function pluggableTypeFindings(page: JsonValue, defs: WidgetDefinitions): TypeFinding[] {
  return typeProperties(page, defs).filter((f) => f.why !== "default");
}

function checkPluggableType(pages: Array<{ label: string; page: JsonValue }>, defs: WidgetDefinitions): PreflightCheck {
  const problems: PreflightProblem[] = [];
  const notes: string[] = [];
  const seen = new Set<string>();
  const inspected = new Set<string>();
  for (const { label, page } of pages) {
    for (const f of typeProperties(page, defs)) inspected.add(f.pointer);
    for (const f of pluggableTypeFindings(page, defs)) {
      const key = `${f.pointer}|${f.why}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (f.why === "non-default") {
        problems.push({
          check: "pluggable-type",
          widget: f.widget,
          pointer: f.pointer,
          detail: `${f.widget} (${f.widgetId}) holds type = ${JSON.stringify(f.value)}, not the widget's default ${JSON.stringify(f.default)} (${label}) — W3: pg_patch_page silently resets it on EVERY write, root replace and op-by-op alike, and DROPS the properties it hid`,
          fix: "make this change by hand in Studio Pro; the whole page is refused for MCP writes until the value is the default (residual R-W3 may narrow this to root replace)",
        });
      } else if (f.why === "no-definition") {
        problems.push({
          check: "pluggable-type",
          widget: f.widget,
          pointer: f.pointer,
          detail: `${f.widget} has widgetId ${f.widgetId}, for which no .mpk in the checkout's widgets/ gives a definition (${label}): its default type cannot be known, and W3 makes an unknown default unsafe to write`,
          fix: "check the widget is installed in this checkout, or make the change by hand in Studio Pro",
        });
      } else {
        problems.push({
          check: "pluggable-type",
          widget: f.widget,
          pointer: f.pointer,
          detail: `${f.widget} (${f.widgetId}) has a property keyed type whose .mpk XML gives no defaultValue (${label}): W3 makes it unsafe to write, because what the server would reset it to is unknown`,
          fix: "make the change by hand in Studio Pro",
        });
      }
    }
  }
  if (Object.keys(defs).length === 0) notes.push("no widget definitions were loaded: check the checkout has a widgets/ folder");
  return {
    check: "pluggable-type",
    ok: problems.length === 0,
    what: `no pluggable-widget property keyed \`type\` holds anything but the widget's default, on the page as read AND as it would be written (${inspected.size} \`type\` propert(ies) inspected; W3, defaults from widgets/*.mpk)`,
    problems,
    notes,
  };
}

// ------------------------------------------------------------------------------ the pre-flight

export interface PreflightInput {
  page: string;
  /** The `pg_read_page` taken immediately before writing. */
  fresh: JsonValue;
  /** The page as it would be written (a root replace's value, or op-by-op's simulated result). */
  request: JsonValue;
  designDefinitions: DesignDefinitions;
  widgetDefinitions: WidgetDefinitions;
  /**
   * Whether an unsorted `designProperties` map is a refusal (W2). True for a root replace — the
   * port sends the page as edited unless --allow-normalize, so an unsorted map would be re-sorted
   * by Studio Pro on the write. False for
   * op-by-op, which sends parts of a page and cannot be asked to sort maps it does not touch; W2
   * then surfaces as a reported post-write normalization instead. Default: true.
   */
  sortedRequired?: boolean;
  /**
   * False when nothing is to be sent (a no-op port): an unsorted map is then neither a refusal nor a
   * note, because no write will ever touch it. Default: true.
   */
  reportUnsorted?: boolean;
}

/** Runs checks a–e. `ok` is false when ANY problem is found: the caller must not write. */
export function preflight(input: PreflightInput): PreflightResult {
  const checks: PreflightCheck[] = [
    checkRoundtrip(input.page, input.fresh, input.designDefinitions),
    checkDuplicateNames(input.request),
    checkReferences(input.request),
    checkDesignProperties(input.request, input.designDefinitions, input.sortedRequired !== false, input.reportUnsorted !== false),
    checkPluggableType(
      [
        { label: "as read", page: input.fresh },
        { label: "as it would be written", page: input.request },
      ],
      input.widgetDefinitions,
    ),
  ];
  const problems = checks.flatMap((c) => c.problems);
  return { ok: problems.length === 0, checks, problems, notes: checks.flatMap((c) => c.notes) };
}
