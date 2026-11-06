/**
 * S8 goldens — the filter widgets, one case per filter type this app uses, each inside a HOST that
 * gives the filter its context the way the client does: the real Datagrid, the filter in the header
 * of a column showing the filter's attribute ("auto" mode takes its attribute from its column). The
 * host is the SAME real widget with the SAME stub props on both sides — only the filter differs:
 *   oracle  the real filter .mjs fed the compiled page's props (./oracle.tsx);
 *   mirror  the filter's model JSON, seeded, rendered as the mirror component.
 *
 * Suite test (SPB-172): split from Titan Time's and WebCoQuote's test/S8/filters.test.tsx. What it
 * picks from this app, by property (./golden.tsx → pickComposites): per filter type (Text, Number,
 * Date, Drop-down), the first such filter of a named corpus page the build compiled that sits in a Data
 * grid 2 column over a DIRECT attribute (no association path) the app's domain knows; for a Drop-down
 * filter, one in "auto" mode with no options of its own. A type the app has none of is NOT RUN. The
 * grid holds no rows (the filter is in the header). Loaded by ./filters.test.tsx on a built app only.
 *
 * Normalizations: N1–N4 and N6 (./golden.tsx: the Date filter's DateFilter<n> / datepicker_<random>
 * ids, downshift's). The filters' floating menus sit at left/top 0 on both sides (jsdom lays nothing
 * out; closed menus are hidden).
 */
import RealDatagrid from "@checkout/deployment/web/widgets/com/mendix/widget/web/datagrid/Datagrid.mjs";
import { cloneElement, type ReactElement } from "react";
import { describe, expect, it } from "vitest";
import { appDomain } from "../../../src/data/domain.ts";
import { createRuntime, MirrorRuntime, SAMPLE_DATA, UnresolvedRegistry, type MirrorRuntimeParts } from "../../../src/data/index.ts";
import * as S from "../../golden/stubs.ts";
import { datagridProps } from "../S0/datagridProps.ts";
import { notHere } from "../support/not-here.ts";
import { adapterControl, goldenS8, modelCaption, pickComposites, type Json, type Pick } from "./golden.tsx";
import { ROLE } from "./list-golden.tsx";
import { hostAttribute, OracleWidget, type OracleEnv } from "./oracle.tsx";
import { irNode, seededJson } from "./support.tsx";

/** The client's attribute type for a domain attribute kind. */
const CLIENT_TYPE: Readonly<Record<string, string>> = { Enumeration: "Enum" };

/** A one-column real Datagrid with no rows, its column showing `attribute`, with `filter` in the column header. */
function gridHost(parts: MirrorRuntimeParts, entity: string, attribute: string, type: string) {
  const column = { ...datagridProps("hostGrid").columns[0]!, attribute: hostAttribute(parts, entity, attribute, type, "host.0"), header: S.text(attribute) };
  const base = { ...datagridProps("hostGrid"), datasource: S.listValue([], { limit: 20 }) };
  return function hostGrid(filter: ReactElement) {
    return <RealDatagrid {...base} columnsFilterable={true} columns={[{ ...column, filter: [filter] }]} />;
  };
}

/** Every filter in a Data grid 2 column, with the column's attribute. */
function columnFilters(): Array<{ pick: Pick; attribute: string }> {
  const columnOf = new Map<string, Json>();
  const grids = pickComposites((w) => {
    if (w.widgetId !== "com.mendix.widget.web.datagrid.Datagrid") return false;
    for (const c of ((w.object as Json | undefined)?.columns ?? []) as Json[]) for (const f of (c.filter ?? []) as Json[]) if (typeof f?.name === "string") columnOf.set(f.name, c);
    return false; // the grid itself is not a pick; its columns are remembered
  });
  void grids;
  const out: Array<{ pick: Pick; attribute: string }> = [];
  for (const pick of pickComposites((w) => typeof w.widgetId === "string" && /\.datagrid[a-z]*filter\./i.test(w.widgetId) && columnOf.has(String(w.name)))) {
    const col = columnOf.get(String(pick.json.name))!;
    const ref = col.attribute as Json | undefined;
    if (!ref || ref.entityRef || typeof ref.attribute !== "string") continue;
    if (!appDomain().attributeByQualifiedName(ref.attribute)) continue;
    out.push({ pick, attribute: ref.attribute });
  }
  return out;
}

const TYPES: ReadonlyArray<{ label: string; widgetId: string; root: string; accept?: (j: Json) => boolean; controls: Array<[string, (j: Json) => void]> }> = [
  {
    label: "Text filter",
    widgetId: "com.mendix.widget.web.datagridtextfilter.DatagridTextFilter",
    root: "filter-container",
    controls: [["the placeholder", (j) => (j.object["ct:placeholder"] = modelCaption("Suite placeholder"))]],
  },
  {
    label: "Number filter",
    widgetId: "com.mendix.widget.web.datagridnumberfilter.DatagridNumberFilter",
    root: "filter-container",
    controls: [["the placeholder", (j) => (j.object["ct:placeholder"] = modelCaption("Suite placeholder"))]],
  },
  {
    label: "Date filter",
    widgetId: "com.mendix.widget.web.datagriddatefilter.DatagridDateFilter",
    root: "filter-container",
    controls: [["the placeholder", (j) => (j.object["ct:placeholder"] = modelCaption("Suite placeholder"))]],
  },
  {
    label: "Drop-down filter",
    widgetId: "com.mendix.widget.web.datagriddropdownfilter.DatagridDropdownFilter",
    root: "widget-dropdown-filter",
    accept: (j) => (j.object as Json | undefined)?.auto === true && ((j.object as Json).filterOptions as unknown[] | undefined)?.length === 0,
    controls: [],
  },
];

const FOUND = ROLE ? columnFilters() : [];

for (const t of TYPES) {
  const found = FOUND.find((f) => f.pick.json.widgetId === t.widgetId && (t.accept?.(f.pick.json) ?? true));
  if (!found) {
    it(`S8 ${t.label} (a picked filter)`, (ctx) =>
      notHere(ctx, ROLE ? `no named corpus page the build compiled has a ${t.label} in a Data grid 2 column over a direct attribute the domain knows` : "the sample data's default role is not one of this app's user roles"));
    continue;
  }
  const { pick: p, attribute } = found;
  const role = ROLE!;
  const name = String(p.json.name);
  const { entity, info } = appDomain().attributeByQualifiedName(attribute)!;
  const parts = createRuntime({ page: p.page, role, dataset: SAMPLE_DATA });
  const host = gridHost(parts, entity, info.name, CLIENT_TYPE[info.kind] ?? info.kind);
  const env: OracleEnv = { page: p.page, parts, lists: {}, otherLists: [], mirror: new Map(), scope: undefined };
  const registry = new UnresolvedRegistry();
  const oracle = () => (
    <MirrorRuntime page={p.page} role={role} banner={false}>
      {host(<OracleWidget key="filter" env={env} el={p.compiled} />)}
    </MirrorRuntime>
  );
  if (t.controls.length) {
    describe(`adapter controls: ${p.page}.${name}`, () => {
      for (const [label, mutate] of t.controls) {
        const changed = JSON.parse(JSON.stringify(p.json)) as Json;
        mutate(changed);
        adapterControl(label, {
          name: label,
          oracle,
          mirror: () => (
            <MirrorRuntime page={p.page} role={role} banner={false}>
              {host(cloneElement(irNode(seededJson(changed)), { key: "filter" }))}
            </MirrorRuntime>
          ),
        });
      }
    });
  }
  goldenS8({
    name: `S8 ${t.label} — ${p.page}.${name} (${p.file}), auto, in a Datagrid column over ${attribute}`,
    oracle,
    mirror: () => (
      <MirrorRuntime page={p.page} role={role} banner={false} registry={registry}>
        {host(cloneElement(irNode(p.tree), { key: "filter" }))}
      </MirrorRuntime>
    ),
    check: (_o, mirror) => {
      expect(registry.entries(), "the mirror resolved everything").toEqual([]);
      expect(mirror.querySelector(`.mx-name-${name}`)?.classList.contains(t.root), `.mx-name-${name} is a .${t.root}`).toBe(true);
      expect(mirror.querySelector(".alert-danger, .alert"), "the filter found its host (no widget error message)").toBeNull();
    },
  });
}
