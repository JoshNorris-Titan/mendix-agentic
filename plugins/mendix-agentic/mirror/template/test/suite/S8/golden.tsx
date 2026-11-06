/**
 * The suite's S8 golden: S0's golden (the same DOM comparison and the four negative controls on the
 * mirror's DOM) over a composite widget rendered twice — the MIRROR (the widget's model JSON, seeded,
 * rendered as library components, ./support.tsx) and the ORACLE (the REAL widget fed its compiled
 * props, ./oracle.tsx) — plus one normalization, N6, applied to both sides. And what the S8 goldens pick
 * from the app: a composite of a named corpus page that the build compiled (./picks below).
 *
 * Suite helper (SPB-172): ported from Titan Time's and WebCoQuote's test/S8/helpers.tsx. Needs the app's
 * build: import it only behind ../S4/build.ts's check.
 */
import type { ReactElement } from "react";
import { describe, expect, it } from "vitest";
import { compareDom, CONTROL_IDS, expectOracleContent, isEmptyRender, missingWidgetOf, render, runControls, skipIfOracleMissing, type Comparison, type ControlResult } from "../../golden/harness.ts";
import { JsxElement, JsxExpression, JsxFragment, JsxText } from "../../../translator/ir.ts";
import { loadConfig } from "../../../src/config.ts";
import { readCompiledFileIfAny } from "../../../src/expr/compiled-files.ts";
import type { CompiledElement, CompiledPage } from "../../../src/expr/compiled.ts";
import { readCorpus } from "../../../translator/corpus.ts";
import { OVERRIDES } from "../../../src/flows/overrides/index.ts";
import { seededJson } from "./support.tsx";

/** Every element of a seeded tree by widget name (props and children, JSX inside prop values too). */
export function elementsByName(root: JsxElement | JsxFragment): Map<string, JsxElement> {
  const out = new Map<string, JsxElement>();
  const visitValue = (v: unknown): void => {
    if (v instanceof JsxElement || v instanceof JsxFragment) visit(v);
    else if (Array.isArray(v)) v.forEach(visitValue);
    else if (v !== null && typeof v === "object" && !(v instanceof JsxText) && !(v instanceof JsxExpression)) Object.values(v).forEach(visitValue);
  };
  const visit = (n: JsxElement | JsxFragment): void => {
    if (n instanceof JsxElement) {
      const name = n.prop("name");
      if (typeof name === "string") out.set(name, n);
      for (const [, v] of n.props) visitValue(v);
    }
    for (const c of n.children) if (c instanceof JsxElement || c instanceof JsxFragment) visit(c);
  };
  visit(root);
  return out;
}

/**
 * N6. Widget-internal id counters and random ids are canonicalized — each observed in a composite's
 * own code, each in an id-reference attribute (the harness's N3 list), each replaced by `<prefix>#k`
 * numbered by first appearance in that DOM, so the PATTERN (which element points at which) is still
 * compared: downshift-<n> (the Combobox's downshift counter of mounted comboboxes), DateFilter<n> (the
 * Date filter's instance counter), datepicker_<float> (react-datepicker's random portal id). No
 * stylesheet can target any of them: they depend on mount order or on chance.
 */
const COUNTERS: ReadonlyArray<{ re: RegExp; prefix: string }> = [
  { re: /downshift-([0-9]+)(?=-)/g, prefix: "downshift-" },
  { re: /DateFilter([0-9]+)(?=-|$)/g, prefix: "DateFilter" },
  { re: /datepicker_(0\.[0-9]+)/g, prefix: "datepicker_" },
];
const ID_REF_ATTRS = ["id", "for", "aria-labelledby", "aria-describedby", "aria-controls", "aria-owns", "aria-activedescendant"];

export function canonicalizeWidgetIds(root: ParentNode): void {
  const seen = COUNTERS.map(() => new Map<string, string>());
  for (const el of Array.from(root.querySelectorAll("*"))) {
    for (const a of ID_REF_ATTRS) {
      let v = el.getAttribute(a);
      if (v === null) continue;
      COUNTERS.forEach((c, i) => {
        v = v!.replace(c.re, (_m, n: string) => {
          let k = seen[i]!.get(n);
          if (k === undefined) {
            k = `#${seen[i]!.size + 1}`;
            seen[i]!.set(n, k);
          }
          return `${c.prefix}${k}`;
        });
      });
      el.setAttribute(a, v);
    }
  }
}

export interface S8Case {
  name: string;
  oracle: () => ReactElement;
  mirror: () => ReactElement;
  /** Extra checks on the rendered DOMs (that the case exercises what it claims). */
  check?: (oracle: HTMLElement, mirror: HTMLElement) => void;
}

interface S8Result {
  comparison: Comparison;
  controls: ControlResult[];
  oracleHtml: string;
  mirrorHtml: string;
  missingWidget?: string | undefined;
  oracleRoot: HTMLElement;
  mirrorRoot: HTMLElement;
}

export async function runS8(c: Omit<S8Case, "check">): Promise<S8Result> {
  const oracleElement = c.oracle();
  const o = await render(oracleElement);
  const oracleRoot = o.container.cloneNode(true) as HTMLElement;
  await o.unmount();
  const m = await render(c.mirror());
  const mirrorRoot = m.container.cloneNode(true) as HTMLElement;
  await m.unmount();
  canonicalizeWidgetIds(oracleRoot);
  canonicalizeWidgetIds(mirrorRoot);
  return {
    comparison: compareDom(oracleRoot, mirrorRoot),
    controls: runControls(oracleRoot, mirrorRoot),
    oracleHtml: oracleRoot.innerHTML,
    mirrorHtml: mirrorRoot.innerHTML,
    missingWidget: missingWidgetOf(oracleElement),
    oracleRoot,
    mirrorRoot,
  };
}

/** S0's golden() — match + the four negative controls — over runS8 (N6). */
export function goldenS8(c: S8Case): void {
  describe(`golden: ${c.name}`, () => {
    let result: Promise<S8Result> | undefined;
    const get = () => (result ??= runS8(c));

    it("mirror matches the real widget", async (ctx) => {
      const r = skipIfOracleMissing(ctx, await get());
      expect(r.comparison.diffs, `oracle: ${r.oracleHtml}\nmirror: ${r.mirrorHtml}`).toEqual([]);
    });

    it("the oracle renders something", async (ctx) => {
      const r = skipIfOracleMissing(ctx, await get());
      expectOracleContent(isEmptyRender(r.oracleRoot), false, r.oracleHtml);
    });

    if (c.check) {
      it("the case exercises what it names", async (ctx) => {
        const r = skipIfOracleMissing(ctx, await get());
        c.check!(r.oracleRoot, r.mirrorRoot);
      });
    }

    for (const id of CONTROL_IDS) {
      it(`negative control ${id} makes the comparison fail`, async (ctx) => {
        const r = skipIfOracleMissing(ctx, await get());
        const ctl = r.controls.find((x) => x.id === id)!;
        expect(ctl.failed, `negative control ${id} (${ctl.mutation}) PASSED — harness bug`).toBe(true);
      });
    }
  });
}

/** One adapter control: the case, with a mirror built from a changed model, must FAIL the comparison. */
export function adapterControl(label: string, c: Omit<S8Case, "check">): void {
  it(`adapter control — ${label} — makes the comparison fail`, async (ctx) => {
    const r = skipIfOracleMissing(ctx, await runS8(c));
    expect(r.comparison.diffs.length, `the mirror rendered the changed model identically:\n${r.mirrorHtml.slice(0, 400)}`).toBeGreaterThan(0);
  });
}

/** A model `ct:` caption with one en_US text (for adapter controls that change a caption). */
export function modelCaption(text: string): Record<string, unknown> {
  return {
    $Type: "Pages$ClientTemplate",
    "t:template": { $Type: "Texts$Text", translations: [{ $Type: "Texts$Translation", languageCode: "en_US", text }] },
    parameters: [],
    "t:fallback": { $Type: "Texts$Text", translations: [] },
  };
}

// ------------------------------------------------------------------------------------------- picks

const cfg = loadConfig();
const corpus = readCorpus(cfg.uiRoot, cfg.corpusFolders);
const compiledCache = new Map<string, CompiledPage | undefined>();
function compiledPageIfAny(page: string): CompiledPage | undefined {
  if (!compiledCache.has(page)) compiledCache.set(page, readCompiledFileIfAny(cfg.deploymentWeb, `pages/${page}.js`));
  return compiledCache.get(page);
}

export type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** A composite picked from the app: its page, model JSON (a fresh copy), the data views around it, its compiled element. */
export interface Pick {
  page: string;
  file: string;
  json: Json;
  /** The enclosing data views' model JSON, outermost first. */
  dataViews: Json[];
  compiled: CompiledElement;
  /** The widget's seeded element (seeds with no Unmodelled widget). */
  tree: JsxElement;
}

/**
 * Every widget of the app's named corpus pages that `accept` takes, whose page the build compiled
 * with the widget in it (`p.<page>.<name>`, or `<…>$formGroup` when `formGroup`), and that seeds with
 * no Unmodelled widget. Corpus order, each page and widget once.
 */
export function pickComposites(accept: (w: Json, dataViews: Json[]) => boolean, opts: { formGroup?: boolean } = {}): Pick[] {
  const out: Pick[] = [];
  const seen = new Set<string>();
  for (const f of corpus.files) {
    if (!f.page || f.kind !== "page") continue;
    const page = f.page;
    const compiled = compiledPageIfAny(page);
    if (!compiled) continue;
    const walk = (v: unknown, dvs: Json[]): void => {
      if (Array.isArray(v)) return v.forEach((x) => walk(x, dvs));
      if (!v || typeof v !== "object") return;
      const o = v as Json;
      if (typeof o.name === "string" && typeof o.$Type === "string" && accept(o, dvs) && !seen.has(`${page}.${o.name}`)) {
        const el = compiled.byId.get(`p.${page}.${o.name}${opts.formGroup ? "$formGroup" : ""}`);
        if (el) {
          seen.add(`${page}.${o.name}`);
          try {
            const json = JSON.parse(JSON.stringify(o)) as Json;
            out.push({ page, file: f.path, json, dataViews: dvs.map((d) => JSON.parse(JSON.stringify(d)) as Json), compiled: el, tree: seededJson(json) });
          } catch {
            // seeds with an Unmodelled widget: not a pick
          }
        }
      }
      const inner = o.$Type === "Pages$DataView" ? [...dvs, o] : dvs;
      for (const x of Object.values(o)) walk(x, inner);
    };
    walk(f.json, []);
  }
  return out;
}

/** Every widget name inside a model subtree (itself included). */
export function namesIn(json: unknown): string[] {
  const out: string[] = [];
  const walk = (v: unknown) => {
    if (Array.isArray(v)) return v.forEach(walk);
    if (!v || typeof v !== "object") return;
    const o = v as Json;
    if (typeof o.name === "string" && typeof o.$Type === "string") out.push(o.name);
    Object.values(o).forEach(walk);
  };
  walk(json);
  return out;
}

/**
 * Can a widget binding pin this data source? Not when it calls a flow this app OVERRIDES
 * (src/flows/overrides/): an override answers ahead of any binding (src/flows/registry.ts), so the
 * mirror would not show the objects the test names.
 */
export function pinnable(dataSource: Json | undefined): boolean {
  if (!dataSource) return false;
  const flow = (dataSource.microflowSettings as Json | undefined)?.microflow ?? dataSource.nanoflow;
  return typeof flow !== "string" || !OVERRIDES.has(flow);
}

/** The entity a data view's (or list's) data source yields: a direct entity, or the last step of a path. */
export function entityOf(json: Json): string | undefined {
  const ref = (json.dataSource ?? json.object?.datasource)?.entityRef as Json | undefined;
  if (!ref) return undefined;
  if (typeof ref.entity === "string") return ref.entity;
  const steps = ref.steps as Json[] | undefined;
  return steps?.length ? String(steps[steps.length - 1]!.destinationEntity) : undefined;
}
