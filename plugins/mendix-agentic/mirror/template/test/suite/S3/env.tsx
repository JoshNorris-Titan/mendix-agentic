/**
 * S3 test environment. Needs the app's build (deployment/web/index.js): load it only behind
 * ../S4/build.ts's check.
 *
 * ORACLE SIDE — initialises the real client's system texts from the project's own
 * deployment/web/index.js (the runtime Modal's "Close", ListView's texts), the way startApp() does.
 *
 * MIRROR SIDE — `mirror(el, opts)` wraps a mirror tree in the providers a page would have: the
 * page name, a static data resolver, a test session (role) and optionally an expression evaluator.
 *
 * `goldenS3()` is S0's `golden()` (same rendering, comparison and four negative controls) plus
 * ONE extra normalization, applied to both sides before comparing:
 *   N6. `data-scrollcontainer-id` values are canonicalized to `scrollcontainer#n` by first
 *       appearance. The real ScrollContainer takes the value from the client's `newId()`
 *       (`scrollcontainer_{3 random letters}_{module counter}`, BhdPUAI3.js): random per page load,
 *       so no stylesheet can target a value — only the attribute's presence and which elements
 *       share it. Numbering by first appearance keeps both. Same reasoning as the harness's N3–N5.
 * The four controls run on the canonicalized mirror DOM, so each still has to fail.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { s as setSystemTexts } from "mendix-internal/system-texts";
import type { ReactElement, ReactNode } from "react";
import { describe, expect, it, type TestContext } from "vitest";
import {
  DataContext,
  ExpressionContext,
  PageContext,
  SessionContext,
  staticDataResolver,
  type DataResolver,
  type ExpressionEvaluator,
  type Session,
  type StaticDataSpec,
  type UserRole,
} from "../../../src/context.ts";
import { loadConfig } from "../../../src/config.ts";
import { CONTROL_IDS, compareDom, expectOracleContent, isEmptyRender, render, missingWidgetOf, runControls, type Comparison, type ControlResult } from "../../golden/harness.ts";
import { notHere } from "../support/not-here.ts";

const indexSource = readFileSync(resolve(loadConfig().checkout, "deployment", "web", "index.js"), "utf8");
const startApp = /startApp\((\{[\s\S]*\})\);?[\t\n\r ]*$/.exec(indexSource);
if (!startApp?.[1]) throw new Error("deployment/web/index.js has no startApp({...})");
setSystemTexts((JSON.parse(startApp[1]) as { systemTexts: Record<string, string[]> }).systemTexts);

/** The page every mirror case renders on. */
export const PAGE = "Sample.S3Test";

/** A test session: the role being viewed; widgets are allowed unless listed in `denied`. */
export function testSession(role: UserRole | undefined, denied: readonly string[] = []): Session {
  return { role, isAllowed: (w) => !denied.includes(w.widgetId) };
}

/** A stub evaluator: each expression source maps to its value; an unknown source throws. */
export function stubEvaluator(values: Readonly<Record<string, string | boolean>>): ExpressionEvaluator {
  return {
    evaluate({ source }) {
      const v = values[source];
      if (v === undefined) throw new Error(`stubEvaluator: no value for expression ${JSON.stringify(source)}`);
      return v;
    },
  };
}

export interface MirrorOptions {
  data?: DataResolver | StaticDataSpec;
  evaluator?: ExpressionEvaluator;
  session?: Session;
  page?: string;
}

export function mirror(el: ReactElement, opts: MirrorOptions = {}): ReactElement {
  const data =
    opts.data && "attribute" in opts.data && typeof opts.data.attribute === "function"
      ? (opts.data as DataResolver)
      : staticDataResolver((opts.data ?? {}) as StaticDataSpec);
  let tree: ReactNode = el;
  if (opts.evaluator) tree = <ExpressionContext.Provider value={opts.evaluator}>{tree}</ExpressionContext.Provider>;
  if (opts.session) tree = <SessionContext.Provider value={opts.session}>{tree}</SessionContext.Provider>;
  return (
    <PageContext.Provider value={{ qualifiedName: opts.page ?? PAGE }}>
      <DataContext.Provider value={data}>{tree}</DataContext.Provider>
    </PageContext.Provider>
  );
}

// ------------------------------------------------------------------------- golden with N5

const SCROLLCONTAINER_ID = "data-scrollcontainer-id";

/** N5 (see the header): canonicalizes data-scrollcontainer-id values in place. */
export function canonicalizeScrollContainerIds(root: ParentNode): void {
  const seen = new Map<string, string>();
  for (const el of Array.from(root.querySelectorAll(`[${SCROLLCONTAINER_ID}]`))) {
    const raw = el.getAttribute(SCROLLCONTAINER_ID)!;
    let v = seen.get(raw);
    if (v === undefined) {
      v = `scrollcontainer#${seen.size + 1}`;
      seen.set(raw, v);
    }
    el.setAttribute(SCROLLCONTAINER_ID, v);
  }
}

export interface S3Result {
  comparison: Comparison;
  controls: ControlResult[];
  oracleHtml: string;
  mirrorHtml: string;
  oracleEmpty: boolean;
  missingWidget?: string | undefined;
}

/** Where a case's DOM lives: the render container (default), or elements a widget portals elsewhere. */
export type Capture = (container: HTMLElement) => HTMLElement;

export interface S3Case {
  name: string;
  oracle: () => ReactElement;
  mirror: () => ReactElement;
  /**
   * For widgets that portal into document.body: collects the rendered nodes into a detached
   * host (clones), in document order. Default: the render container itself.
   */
  capture?: Capture;
  /** The correct output is nothing (a hidden widget) — see the harness's expectOracleContent. */
  expectEmpty?: boolean;
  /**
   * A KNOWN engine gap on this app's Mendix version: given the diffs, the reason when they are
   * exactly that gap and nothing else (the match is then NOT RUN with the reason, never passed);
   * undefined otherwise, and any diff fails as usual.
   */
  knownEngineGap?: (diffs: readonly string[]) => string | undefined;
}

export async function runS3(c: S3Case): Promise<S3Result> {
  const capture = c.capture ?? ((x: HTMLElement) => x);
  const oracleElement = c.oracle();
  const o = await render(oracleElement);
  const oracleRoot = capture(o.container).cloneNode(true) as HTMLElement;
  await o.unmount();
  const m = await render(c.mirror());
  const mirrorRoot = capture(m.container).cloneNode(true) as HTMLElement;
  await m.unmount();
  canonicalizeScrollContainerIds(oracleRoot);
  canonicalizeScrollContainerIds(mirrorRoot);
  return {
    comparison: compareDom(oracleRoot, mirrorRoot),
    controls: runControls(oracleRoot, mirrorRoot),
    oracleHtml: oracleRoot.innerHTML,
    mirrorHtml: mirrorRoot.innerHTML,
    oracleEmpty: isEmptyRender(oracleRoot),
    missingWidget: missingWidgetOf(oracleElement),
  };
}

/**
 * A case whose oracle uses a widget this app's build does not have (vite.config.ts →
 * missingCheckoutWidgets) has nothing to compare against: NOT RUN, with the widget named.
 */
function oracleOrNotHere(ctx: TestContext, r: S3Result): S3Result {
  if (r.missingWidget) notHere(ctx, `widget ${r.missingWidget} is not in this app's build (deployment/web/widgets), so there is no real widget to compare against`);
  return r;
}

/** S0's golden() — match + four negative controls — over runS3 (N5, optional capture). */
export function goldenS3(c: S3Case): void {
  describe(`golden: ${c.name}`, () => {
    let result: Promise<S3Result> | undefined;
    const get = () => (result ??= runS3(c));

    it("mirror matches the real widget", async (ctx) => {
      const r = oracleOrNotHere(ctx, await get());
      const gap = r.comparison.diffs.length ? c.knownEngineGap?.(r.comparison.diffs) : undefined;
      if (gap) notHere(ctx, gap);
      expect(r.comparison.diffs, `oracle: ${r.oracleHtml}\nmirror: ${r.mirrorHtml}`).toEqual([]);
    });

    it(c.expectEmpty ? "the oracle renders nothing (expectEmpty)" : "the oracle renders something", async (ctx) => {
      const r = oracleOrNotHere(ctx, await get());
      expectOracleContent(r.oracleEmpty, c.expectEmpty, r.oracleHtml);
    });

    for (const id of CONTROL_IDS) {
      it(`negative control ${id} makes the comparison fail`, async (ctx) => {
        const r = oracleOrNotHere(ctx, await get());
        const ctl = r.controls.find((x) => x.id === id)!;
        expect(ctl.failed, `negative control ${id} (${ctl.mutation}) PASSED — harness bug`).toBe(true);
      });
    }
  });
}

/** Capture for widgets that portal into document.body: clones of body children matching `selector`. */
export function portalCapture(selector: string): Capture {
  return () => {
    const host = document.createElement("div");
    for (const el of Array.from(document.body.children)) {
      if (el.matches(selector)) host.appendChild(el.cloneNode(true));
    }
    return host;
  };
}
