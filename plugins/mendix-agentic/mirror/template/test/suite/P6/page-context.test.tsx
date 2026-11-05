/**
 * The PAGE's own context: `$currentObject` for a widget that is not inside any data container.
 *
 * A pluggable widget placed directly on a page that takes a parameter — a Combobox with `source: "context"`,
 * its association steps starting on the parameter's entity — reads that parameter: in the client a page
 * parameter IS a context, and a widget placed on the page reads it without a data view. The mirror used to
 * resolve `$currentObject` from enclosing data containers only, so every such widget was marked "the widget is
 * not inside a data container" (src/data/runtime.ts → pageContext).
 *
 * Suite test (SPB-164): it runs in every app's mirror. The page and its widgets are picked from this app's own
 * mirrored pages by what they are, never by name: a page whose model takes an object parameter and holds a
 * pluggable widget with `source: "context"` outside every data container. Such a widget is often behind a
 * visibility condition (a tab of a dashboard), so the page is rendered in each of its sample cases (the dataset's
 * `byCase`, src/data/cases.ts) at its default role, and the test asserts on the cases that put the widgets ON
 * SCREEN — so a hidden block cannot pass it. An app with no such page, or whose sample data hides the widgets
 * in every case, is NOT RUN.
 *
 * The page sweep (P6 pages) cannot see this when the widgets are hidden under the default case, which is why it
 * is its own test.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createElement } from "react";
import { loadConfig } from "../../../src/config.ts";
import type { UserRole } from "../../../src/context.ts";
import { pageCases } from "../../../src/data/cases.ts";
import { bindingFor, SAMPLE_DATA } from "../../../src/data/dataset.ts";
import { findUnresolved } from "../../../src/data/unresolved.ts";
import { createWorld, installDocumentWorld, type MirrorWorld } from "../../../src/data/world.ts";
import { MIRRORED_PAGES } from "../../../src/pages/registry.ts";
import type { Rendered } from "../../golden/harness.ts";
import { notHere } from "../support/not-here.ts";

const cfg = loadConfig();

/** Model containers that give the widgets inside them their own context object. */
const CONTAINERS = new Set(["Pages$DataView", "Pages$ListView", "Pages$TemplateGrid", "Pages$DataGrid", "Pages$ReferenceSetSelector"]);

interface ContextWidget {
  name: string;
  widgetId: string;
  object: Record<string, unknown>;
}

interface Candidate {
  page: string;
  /** The page's object parameters, by name. */
  parameters: string[];
  widgets: ContextWidget[];
}

/** A pluggable widget with a data source of its own is a container for what it holds. */
function isPluggableContainer(object: Record<string, unknown>): boolean {
  if ("datasource" in object) return true;
  return Object.values(object).some((v) => {
    const t = (v as { $Type?: unknown } | null)?.$Type;
    return typeof t === "string" && /Source$/.test(t) && t !== "Pages$MicroflowSource";
  });
}

/** The mirrored pages that take an object parameter and place a context-reading pluggable widget outside every data container. */
function candidates(): Candidate[] {
  const out: Candidate[] = [];
  for (const p of MIRRORED_PAGES) {
    let model: { parameters?: Array<{ name: string; parameterType?: { $Type?: string } }>; widgets?: unknown };
    try {
      model = JSON.parse(readFileSync(resolve(cfg.uiRoot, "fixtures", "model", `${p.name}.json`), "utf8"));
    } catch {
      continue; // a page with no model fixture is the P6 sweep's to report, not this test's
    }
    const parameters = (model.parameters ?? []).filter((x) => x.parameterType?.$Type === "DataTypes$ObjectType").map((x) => x.name);
    if (parameters.length === 0) continue;
    const widgets: ContextWidget[] = [];
    const walk = (v: unknown, inContainer: boolean): void => {
      if (Array.isArray(v)) return v.forEach((x) => walk(x, inContainer));
      if (!v || typeof v !== "object") return;
      const o = v as Record<string, unknown>;
      let inside = inContainer || CONTAINERS.has(o.$Type as string);
      if (o.$Type === "CustomWidgets$CustomWidget") {
        const object = (o.object ?? {}) as Record<string, unknown>;
        if (object.source === "context" && !inContainer && typeof o.name === "string") widgets.push({ name: o.name, widgetId: String(o.widgetId), object });
        if (isPluggableContainer(object)) inside = true;
      }
      for (const x of Object.values(o)) walk(x, inside);
    };
    walk(model.widgets, false);
    if (widgets.length > 0) out.push({ page: p.name, parameters, widgets });
  }
  return out;
}

const FOUND = candidates();
const NONE = "no mirrored page takes an object parameter and places a context-reading pluggable widget (source: \"context\") outside every data container";

const roleOf = (page: string): UserRole => SAMPLE_DATA.pages[page]?.defaultRole ?? SAMPLE_DATA.defaultRole;
const casesOf = (page: string): Array<string | undefined> => [undefined, ...pageCases(SAMPLE_DATA.pages[page])];
const url = (page: string, pageCase: string | undefined): string => `/?role=${roleOf(page)}${pageCase ? `&case=${encodeURIComponent(pageCase)}` : ""}`;
const onScreen = (w: ContextWidget): boolean => document.querySelectorAll(`.mx-name-${w.name}`).length > 0;

let mounted: Rendered | undefined;
async function reset(): Promise<void> {
  await mounted?.unmount();
  mounted = undefined;
  installDocumentWorld(undefined);
  history.replaceState(null, "", "/");
  document.body.innerHTML = "";
}
afterEach(reset);

/**
 * Renders the page in `pageCase` with `world` installed (the dataset itself stays SAMPLE_DATA, because
 * <MirrorRuntime> adopts the installed world only when it holds the same dataset).
 */
async function renderPage(page: string, pageCase: string | undefined, world: MirrorWorld = createWorld(SAMPLE_DATA)): Promise<void> {
  await reset();
  installDocumentWorld(world);
  history.replaceState(null, "", url(page, pageCase));
  // Loaded on first use: they read the checkout's build (its compiled client, its Mendix version), which an app
  // with no candidate page need not have.
  const { loadPage } = await import("../../../src/pages/pages.ts");
  const { render } = await import("../../golden/harness.ts");
  const Page = await loadPage(page);
  mounted = await render(createElement(Page));
}

/** The first candidate page and case whose render puts every one of its context widgets on screen. */
async function shown(): Promise<{ c: Candidate; pageCase: string | undefined } | undefined> {
  for (const c of FOUND) {
    for (const pageCase of casesOf(c.page)) {
      await renderPage(c.page, pageCase);
      if (c.widgets.every(onScreen)) return { c, pageCase };
    }
  }
  return undefined;
}

describe("a widget on the page reads the page's parameter as $currentObject", () => {
  it("the context widgets render, with no unresolved marker", { timeout: 120_000 }, async (ctx) => {
    if (FOUND.length === 0) return notHere(ctx, NONE);
    let checked = 0;
    for (const c of FOUND) {
      for (const pageCase of casesOf(c.page)) {
        await renderPage(c.page, pageCase);
        // Only a case that puts the widgets on screen says anything: a hidden block would pass the marker check.
        if (!c.widgets.every(onScreen)) continue;
        checked++;
        const where = `${c.page} as ${roleOf(c.page)}${pageCase ? `, case ${pageCase}` : ""}`;
        expect(findUnresolved(document).map((f) => f.text.trim().replace(/\s+/g, " ")), where).toEqual([]);
      }
    }
    if (checked === 0) return notHere(ctx, `the sample data hides the context widgets of ${FOUND.map((c) => c.page).join(", ")} in every case`);
  });

  it("the selected object is read THROUGH the page parameter", { timeout: 120_000 }, async (ctx) => {
    // Not just "no marker": a Combobox on an association reads the association from the page's own parameter
    // object, so setting it there has to be what the widget shows.
    if (FOUND.length === 0) return notHere(ctx, NONE);
    const hit = await shown();
    if (!hit) return notHere(ctx, `the sample data hides the context widgets of ${FOUND.map((c) => c.page).join(", ")} in every case`);
    const { c, pageCase } = hit;
    const role = roleOf(c.page);
    // The parameter object: the page has one object parameter bound in this case (pageContext needs exactly one).
    const bound = c.parameters
      .map((name) => bindingFor(SAMPLE_DATA.pages[c.page]?.parameters?.[name], role, undefined, pageCase))
      .filter((b): b is string => typeof b === "string");
    if (bound.length !== 1) return notHere(ctx, `${c.page} binds ${bound.length} object parameter(s) in this case; this check needs exactly one`);
    const paramId = bound[0]!;
    const objects = SAMPLE_DATA.objects as unknown as Record<string, ReadonlyArray<Record<string, unknown>>>;
    const paramObject = Object.values(objects).flat().find((o) => o.$id === paramId);
    if (!paramObject) return notHere(ctx, `${c.page}'s parameter object ${paramId} is not in the sample objects`);

    // A Combobox on an association, with an attribute caption: set the association to an object whose caption
    // the widget does not show yet.
    for (const w of c.widgets) {
      const step = (w.object.attributeAssociation as { steps?: Array<{ association?: string; destinationEntity?: string }> } | undefined)?.steps;
      const caption = (w.object.optionsSourceAssociationCaptionAttribute as { attribute?: string } | undefined)?.attribute;
      if (w.object.optionsSourceType !== "association" || step?.length !== 1 || !step[0]!.association || !step[0]!.destinationEntity || !caption) continue;
      const association = step[0]!.association;
      const attr = caption.slice(caption.lastIndexOf(".") + 1);
      const current = paramObject[association];
      const currentCaption = (objects[step[0]!.destinationEntity] ?? []).find((o) => o.$id === current)?.[attr];
      const target = (objects[step[0]!.destinationEntity] ?? []).find((o) => typeof o[attr] === "string" && o[attr] !== "" && o.$id !== current && o[attr] !== currentCaption);
      if (!target) continue;
      const world = createWorld(SAMPLE_DATA);
      world.objects.set(paramId, association, target.$id as string);
      await renderPage(c.page, pageCase, world);
      const group = document.querySelector(`.mx-name-${w.name}`);
      expect(group, `${w.name} is on screen`).not.toBeNull();
      expect(group!.textContent, `${c.page} ${w.name}: ${association} → ${String(target.$id)}`).toContain(target[attr] as string);
      expect(findUnresolved(document)).toEqual([]);
      return;
    }
    return notHere(ctx, `no context widget of ${c.page} is a Combobox on one association with an attribute caption and a second sample object to select`);
  });
});
