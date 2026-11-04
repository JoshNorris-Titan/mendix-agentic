/**
 * Golden harness — renders the REAL Mendix widget (the oracle) and the mirror component, normalizes
 * both DOMs, and compares them. Every golden case automatically carries four negative controls
 * that mutate the mirror's rendered DOM; each control MUST make the comparison fail. A control
 * that passes is a harness bug, and fails the case. The oracle must also render SOMETHING, unless
 * the case is flagged `expectEmpty` — then it must render nothing (expectOracleContent).
 *
 * WHAT IS COMPARED
 * - Structure: the same nodes, in the same order, at every level (elements, text, comments).
 * - Element: local name + namespace, exactly.
 * - `class`: compared as a SET of tokens split on ASCII whitespace only (HTML's definition:
 *   space, tab, LF, FF, CR). Presence of the attribute is compared too (`class=""` ≠ no class),
 *   because `[class]` selectors can tell them apart.
 * - Every other attribute: compared as a SET of (name, value) pairs; values exactly.
 * - Text: exactly, character for character. U+00A0 is preserved. This file never uses `\s`,
 *   `trim()` or any other whitespace-folding operation on DOM text (JS `\s` matches U+00A0).
 *
 * NORMALIZATION BEYOND "SETS" — the complete list; add to it only with a justification.
 * N1. Adjacent text nodes are merged into one. React emits `[icon, " ", caption]` as separate
 *     text nodes; the serialized HTML, the rendered text and every CSS selector see one run of
 *     text. The merge is exact: no character is added, removed or changed.
 * N2. Zero-length text nodes (after N1) are dropped. They have no serialization, cannot be produced
 *     by parsing HTML, and do not affect `:empty` (Selectors 3: only text nodes "of non-zero
 *     length" count). A whitespace-only or U+00A0 text node is NOT zero-length and is kept.
 * N3. React `useId` values are canonicalized. A value of an id-reference attribute (`id`, `for`,
 *     `aria-labelledby`, `aria-describedby`, `aria-controls`, `aria-owns`, `aria-activedescendant`,
 *     `headers`, `list`, `form`) that contains a useId token — `«r0»`, `:r0:`, `_r_0_` shapes —
 *     has each token replaced by `useId#n`, numbered by first appearance in that DOM. useId draws
 *     from a per-process counter, so the same widget renders a different value on every mount.
 *     Numbering by first appearance keeps the reference *pattern*: a label pointing at the wrong
 *     input still fails. Any other id is compared exactly.
 * N5. The *Toggle show password* button's id is canonicalized to `togglePassword#n`. The real
 *     widget derives it from `Math.random()`, so it differs on every render; the mirror counts.
 *     Presence, position and any reference to it are still compared exactly.
 * N4. Widget instance counters `<Name>@<n>` inside id-reference attribute values are
 *     canonicalized to `<Name>@#n` by first appearance. Observed in Datagrid 3.11.2
 *     (`id="dataGrid21:Datagrid@2-column0"`): `n` is a module-level mount counter that differs
 *     between two renders of the same props (asserted in test/S0/datagrid.test.tsx).
 *
 * The rules and N1–N5 are implemented in ./compare.ts (browser-safe, so the vite-dev spike page
 * runs the same comparison in real Chromium); this file adds rendering, the version check and
 * Vitest registration, and re-exports everything from compare.ts.
 *
 * VERSION CHECK: `checkOracleVersion()` runs when this module is imported and throws unless the
 * project's Mendix version (deployment/model/metadata.json → RuntimeVersion) equals the oracle
 * install's version (<install>/modeler/studiopro.deps.json → Mendix.Modeler.Core/<v>), the build
 * that produced deployment/web used that same install (deployment/web/rollup.config.mjs), and
 * all three equal .claude/mendix-project.json → studioProVersion.
 */
import { act, isValidElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { describe, expect, it } from "vitest";
import {
  loadConfig,
  readBuildInstallVersion,
  readInstallMendixVersion,
  readProjectMendixVersion,
  type MirrorConfig,
} from "../../src/config.ts";
import { compareDom, CONTROL_IDS, normalize, runControls, type Comparison, type ControlResult } from "./compare.ts";

export * from "./compare.ts";

// ------------------------------------------------------------------------ version check

export interface VersionReport {
  pinned: string;
  project: { version: string; source: string };
  install: { version: string; source: string };
  build: { version: string; source: string };
}

export function checkOracleVersion(cfg: MirrorConfig = loadConfig()): VersionReport {
  const report: VersionReport = {
    pinned: cfg.mendixVersion,
    project: readProjectMendixVersion(cfg.checkout),
    install: readInstallMendixVersion(cfg.mendixInstall),
    build: readBuildInstallVersion(cfg.checkout),
  };
  const versions = [report.pinned, report.project.version, report.install.version, report.build.version];
  if (new Set(versions).size !== 1) {
    throw new Error(
      [
        "MENDIX VERSION MISMATCH — the golden oracle cannot vouch for this project.",
        `  mendix-project.json studioProVersion : ${report.pinned}`,
        `  project (${report.project.source}) : ${report.project.version}`,
        `  oracle install (${report.install.source}) : ${report.install.version}`,
        `  build install (${report.build.source}) : ${report.build.version}`,
        "Re-point .claude/mendix-project.json at the matching install, and re-verify the widget contract.",
      ].join("\n"),
    );
  }
  return report;
}

/** Throws (loudly) unless every version source agrees. Runs once when this module is imported. */
export const oracleVersion: VersionReport = checkOracleVersion();

// ---------------------------------------------------------------------------- rendering

export interface Rendered {
  /** The host element; the widget's DOM is its child nodes. */
  container: HTMLElement;
  unmount(): Promise<void>;
}

/** Renders a React element into a fresh host attached to document.body, flushing effects. */
export async function render(element: ReactElement): Promise<Rendered> {
  const container = document.createElement("div");
  document.body.appendChild(container);
  let root: Root | undefined;
  await act(async () => {
    root = createRoot(container);
    root.render(element);
  });
  return {
    container,
    async unmount() {
      await act(async () => root?.unmount());
      container.remove();
    },
  };
}

// ---------------------------------------------------------------------------- golden cases

export interface GoldenResult {
  comparison: Comparison;
  controls: ControlResult[];
  oracleHtml: string;
  mirrorHtml: string;
  /** True when the oracle rendered nothing (no node after N1/N2). */
  oracleEmpty: boolean;
  /** The widget the oracle element tree uses that is NOT in this app's build (a vite stub), if any. */
  missingWidget?: string | undefined;
}

/**
 * A golden compares a mirror component with the REAL widget's code from the app's build
 * (deployment/web/widgets). An app's build holds only the widgets its pages use; for any other
 * widget the dev/test resolver substitutes a placeholder tagged `__missingWidget` (vite.config.ts →
 * missingCheckoutWidgets), so there is no oracle. Such a case is SKIPPED with that reason, never
 * compared against the placeholder and never failed. It starts running by itself the day the
 * widget is in the build.
 */
export function skipIfOracleMissing<T extends { missingWidget?: string | undefined }>(ctx: { skip: (note?: string) => never }, r: T): T {
  if (r.missingWidget) ctx.skip(`widget ${r.missingWidget} is not in this app's build (deployment/web/widgets), so there is no real widget to compare against`);
  return r;
}

/**
 * The name of a build-absent widget used anywhere in an oracle element tree, or undefined. The
 * decision is made from the MODULE, not from rendered output: vite.config.ts →
 * missingCheckoutWidgets tags every stub it generates with `__missingWidget`. The tree is walked
 * (props, arrays, nested elements) because a hidden case wraps the widget in a visibility wrapper
 * that renders nothing, and an output check would then see an empty DOM and call the case a pass.
 */
export function missingWidgetOf(node: unknown, depth = 0): string | undefined {
  if (depth > 8 || node === null || typeof node !== "object") return undefined;
  if (Array.isArray(node)) {
    for (const n of node) {
      const f = missingWidgetOf(n, depth + 1);
      if (f) return f;
    }
    return undefined;
  }
  if (isValidElement(node)) {
    const t = (node as ReactElement).type as unknown as { __missingWidget?: unknown };
    if ((typeof t === "function" || typeof t === "object") && t !== null && typeof t.__missingWidget === "string") return t.__missingWidget;
    return missingWidgetOf((node as ReactElement).props, depth + 1);
  }
  for (const v of Object.values(node as Record<string, unknown>)) {
    const f = missingWidgetOf(v, depth + 1);
    if (f) return f;
  }
  return undefined;
}

/** True when a rendered DOM holds nothing at all (no node after N1/N2). */
export function isEmptyRender(root: ParentNode): boolean {
  return normalize(root).length === 0;
}

/**
 * THE ORACLE MUST RENDER SOMETHING. Two empty DOMs compare equal and every negative control then
 * attacks an element the mirror never rendered — a golden that proves nothing (Gate 3 R9). A case
 * whose correct output IS nothing (a hidden widget) says so with `expectEmpty`, and then its oracle
 * must be the REAL widget rendered with the hiding props (e.g. the client's ConditionalVisibilityWrapper
 * with `visible` false around the real widget), never a hand-written `<></>`. Used by every golden
 * wrapper (golden, goldenS3, goldenS8).
 */
export function expectOracleContent(oracleEmpty: boolean, expectEmpty: boolean | undefined, oracleHtml: string): void {
  if (expectEmpty) {
    expect(oracleEmpty, `the case is flagged expectEmpty, but the oracle rendered: ${oracleHtml}`).toBe(true);
  } else {
    expect(oracleEmpty, "the oracle rendered NOTHING: an empty golden proves nothing — render the real widget, or flag the case expectEmpty").toBe(false);
  }
}

/** Renders both, compares, and runs the controls. Use `golden()` to register it as tests. */
export async function runGolden(oracle: ReactElement, mirror: ReactElement): Promise<GoldenResult> {
  const o = await render(oracle);
  const m = await render(mirror);
  try {
    return {
      comparison: compareDom(o.container, m.container),
      controls: runControls(o.container, m.container),
      oracleHtml: o.container.innerHTML,
      mirrorHtml: m.container.innerHTML,
      oracleEmpty: isEmptyRender(o.container),
      missingWidget: missingWidgetOf(oracle),
    };
  } finally {
    await o.unmount();
    await m.unmount();
  }
}

export interface GoldenCase {
  /** Test name, e.g. "Container div". */
  name: string;
  /** The real Mendix widget, rendered with stub props (the oracle). */
  oracle: () => ReactElement;
  /** The mirror component that must match it. */
  mirror: () => ReactElement;
  /** The correct output is NOTHING (a hidden widget): the oracle must then render nothing, and be the real widget hidden. */
  expectEmpty?: boolean;
}

/**
 * Registers one golden case as six Vitest tests: the match, the oracle's content (non-empty, or empty
 * when flagged `expectEmpty`), and the four negative controls. The controls come from the mirror's
 * own rendered DOM, so no case can skip them.
 */
export function golden(c: GoldenCase): void {
  describe(`golden: ${c.name}`, () => {
    let result: Promise<GoldenResult> | undefined;
    const get = () => (result ??= runGolden(c.oracle(), c.mirror()));

    it("mirror matches the real widget", async (ctx) => {
      const r = skipIfOracleMissing(ctx, await get());
      expect(r.comparison.diffs, `oracle: ${r.oracleHtml}\nmirror: ${r.mirrorHtml}`).toEqual([]);
    });

    it(c.expectEmpty ? "the oracle renders nothing (expectEmpty)" : "the oracle renders something", async (ctx) => {
      const r = skipIfOracleMissing(ctx, await get());
      expectOracleContent(r.oracleEmpty, c.expectEmpty, r.oracleHtml);
    });

    for (const id of CONTROL_IDS) {
      it(`negative control ${id} makes the comparison fail`, async (ctx) => {
        const r = skipIfOracleMissing(ctx, await get());
        const ctl = r.controls.find((x) => x.id === id)!;
        expect(ctl.failed, `negative control ${id} (${ctl.mutation}) PASSED — harness bug`).toBe(true);
      });
    }
  });
}
