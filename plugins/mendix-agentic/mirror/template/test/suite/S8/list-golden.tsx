/**
 * The suite's S8 golden for a pluggable LIST widget (Gallery, Data grid 2) picked from this app: the
 * mirror (its model JSON, seeded) against the REAL widget fed its compiled props (./oracle.tsx), the
 * widget's data source BOUND by name on the mirror side and named as the same ids on the oracle side,
 * so the golden is independent of the resolver's XPath / flow logic and of the app's sample data.
 * Cases: one synthetic object of the list's entity (the item template sees it) and none; a data
 * control (one more object must change the mirror).
 *
 * The pick, by property (./golden.tsx → pickComposites): the first widget of the kind on a named corpus
 * page the build compiled that sits at page level (in no data view), has no visibility condition, whose
 * data source a binding can pin (not a flow the app overrides) and whose compiled data source names its
 * entity, and whose templates hold no other data container. The role is the sample data's default.
 *
 * Suite helper (SPB-172), for ./gallery.cases.tsx and ./datagrid.cases.tsx. Needs the app's build.
 */
import { describe, expect, it } from "vitest";
import { defaultRoleFor } from "../../../src/app/matrix.ts";
import { USER_ROLES, type UserRole } from "../../../src/context.ts";
import { appDomain } from "../../../src/data/domain.ts";
import { createRuntime, MirrorRuntime, SAMPLE_DATA, UnresolvedRegistry, type Binding, type Dataset } from "../../../src/data/index.ts";
import { notHere } from "../support/not-here.ts";
import { adapterControl, elementsByName, goldenS8, pickComposites, pinnable, type Json, type Pick } from "./golden.tsx";
import { OracleWidget, type OracleEnv } from "./oracle.tsx";
import { irNode } from "./support.tsx";

const DATA_CONTAINERS = new Set(["Pages$ListView", "Pages$DataView", "Pages$DataGrid", "Pages$TemplateGrid"]);

/** Does a model subtree hold a data container (a list, a data view, a pluggable widget with a data source)? */
export function holdsDataContainer(json: unknown): boolean {
  let found = false;
  const walk = (v: unknown) => {
    if (found || !v || typeof v !== "object") return;
    if (Array.isArray(v)) return v.forEach(walk);
    const o = v as Json;
    if (typeof o.$Type === "string" && (DATA_CONTAINERS.has(o.$Type) || (o.$Type === "CustomWidgets$CustomWidget" && (o.object as Json | undefined)?.datasource))) found = true;
    Object.values(o).forEach(walk);
  };
  walk(json);
  return found;
}

/** The compiled list data source of a widget: its id (`p.N`) and entity, read from the build. */
export function listOf(props: Record<string, unknown>): { ds: string; entity: string } | undefined {
  for (const v of Object.values(props)) {
    const c = v as { $call?: string; arg?: { dataSourceId?: unknown; entity?: unknown } } | null;
    if (c && typeof c.$call === "string" && c.$call.endsWith("ObjectListProperty") && typeof c.arg?.dataSourceId === "string" && typeof c.arg.entity === "string") return { ds: c.arg.dataSourceId, entity: c.arg.entity };
  }
  return undefined;
}

/** A synthetic object of `entity`: every String attribute says which item it is, so two items differ. */
export function synthetic(entity: string, $id: string, n: number): Record<string, unknown> & { $id: string } {
  const o: Record<string, unknown> & { $id: string } = { $id };
  for (const a of appDomain().entity(entity)?.attributes.values() ?? []) if (a.kind === "String") o[a.name] = `Suite item ${n}`;
  return o;
}

/** The sample data's default role, when it is one of this app's user roles. */
export const ROLE: UserRole | undefined = (() => {
  const r = defaultRoleFor("", SAMPLE_DATA as never);
  return (USER_ROLES as readonly string[]).includes(r) ? r : undefined;
})();

/** Registers the goldens for the first pluggable list widget with `widgetId` (or one NOT RUN test). */
export function listWidgetGoldens(label: string, widgetId: string, check: (mirror: HTMLElement, name: string, count: number) => void): void {
  const pick: Pick | undefined = ROLE
    ? pickComposites((w, dvs) => {
        if (w.widgetId !== widgetId || dvs.length > 0 || w.conditionalVisibilitySettings) return false;
        const object = (w.object ?? {}) as Json;
        if (!pinnable(object.datasource as Json | undefined)) return false;
        return !Object.entries(object).some(([k, v]) => k !== "datasource" && holdsDataContainer(v));
      }).find((p) => listOf(p.compiled.props) !== undefined)
    : undefined;
  if (!pick) {
    const why = ROLE
      ? `no named corpus page the build compiled has a page-level, always-visible ${label} whose data source a binding can pin and whose templates hold no other data container`
      : `the sample data's default role ${defaultRoleFor("", SAMPLE_DATA as never)} is not one of this app's user roles`;
    it(`S8 ${label} (a picked ${label})`, (ctx) => notHere(ctx, why));
    return;
  }
  const p = pick;
  const role = ROLE!;
  const name = String(p.json.name);
  const { ds, entity } = listOf(p.compiled.props)!;
  const pageSize = typeof p.compiled.props.pageSize === "number" ? p.compiled.props.pageSize : undefined;
  const ITEMS = ["s8-suite-item-1", "s8-suite-item-2"];
  const data: Dataset = { ...SAMPLE_DATA, objects: { ...SAMPLE_DATA.objects, [entity]: [...(SAMPLE_DATA.objects[entity] ?? []), ...ITEMS.map(($id, i) => synthetic(entity, $id, i + 1))] } };

  for (const [what, ids] of [
    ["one synthetic object", [ITEMS[0]!]],
    ["no objects", []],
  ] as const) {
    const bindings: Record<string, Binding> = { [name]: [...ids] };
    const parts = createRuntime({ page: p.page, role, dataset: data, bindings });
    const env: OracleEnv = {
      page: p.page,
      parts,
      lists: { [ds]: ids },
      otherLists: [],
      ...(pageSize ? { pageSizes: { [ds]: pageSize } } : {}),
      mirror: elementsByName(p.tree),
      scope: undefined,
    };
    const registry = new UnresolvedRegistry();
    const oracle = () => (
      <MirrorRuntime page={p.page} role={role} data={data} bindings={bindings} banner={false}>
        <OracleWidget env={env} el={p.compiled} />
      </MirrorRuntime>
    );
    if (ids.length > 0) {
      describe(`data control: ${p.page}.${name}`, () => {
        adapterControl("the data source yields one more object", {
          name: "dataSource",
          oracle,
          mirror: () => (
            <MirrorRuntime page={p.page} role={role} data={data} bindings={{ [name]: [...ITEMS] }} banner={false}>
              {irNode(p.tree)}
            </MirrorRuntime>
          ),
        });
      });
    }
    goldenS8({
      name: `S8 ${label} — ${p.page}.${name} (${p.file}), ${what}, as ${role}`,
      oracle,
      mirror: () => (
        <MirrorRuntime page={p.page} role={role} data={data} bindings={bindings} banner={false} registry={registry}>
          {irNode(p.tree)}
        </MirrorRuntime>
      ),
      check: (_o, mirror) => {
        expect(registry.entries(), "the mirror resolved everything").toEqual([]);
        check(mirror, name, ids.length);
      },
    });
  }
}
