/**
 * S8 golden — a ListView ON DATA: the mirror's ListView (the model JSON, seeded) against the REAL
 * ListView fed the compiled `$ListView` props (./oracle.tsx), the list's data source BOUND by widget
 * name on the mirror side and named as the same ids on the oracle side — so the golden is independent
 * of the resolver's XPath / microflow logic and of the app's sample data. Two cases: one synthetic
 * object of the list's entity (the item template sees it), and none (the "No items found" state). A
 * data control: the mirror bound to one more object must differ.
 *
 * Suite test (SPB-172): split from Titan Time's test/S8/listview.test.tsx. What it picks from this app,
 * by property (./golden.tsx → pickComposites): the first ListView of a named corpus page the build
 * compiled that sits at page level (in no data view) with no visibility condition, whose data source a widget binding can pin (not a flow the app
 * overrides), whose compiled data source names its entity, and whose
 * item template holds no other data container. NOT RUN where the app has none. Loaded by
 * ./listview.test.tsx on a built app only.
 */
import { ListView as MxListView } from "mendix/widgets/web/ListView";
import { describe, expect, it } from "vitest";
import { USER_ROLES, type UserRole } from "../../../src/context.ts";
import { createRuntime, MirrorRuntime, SAMPLE_DATA, UnresolvedRegistry, type Binding, type Dataset } from "../../../src/data/index.ts";
import { defaultRoleFor } from "../../../src/app/matrix.ts";
import { appDomain } from "../../../src/data/domain.ts";
import { notHere } from "../support/not-here.ts";
import { adapterControl, elementsByName, goldenS8, pickComposites, pinnable, type Json } from "./golden.tsx";
import { oracleProps, type OracleEnv } from "./oracle.tsx";
import { irNode } from "./support.tsx";

const DATA_CONTAINERS = new Set(["Pages$ListView", "Pages$DataView", "Pages$DataGrid", "Pages$TemplateGrid", "CustomWidgets$CustomWidget"]);
const holdsDataContainer = (json: unknown): boolean => {
  let found = false;
  const walk = (v: unknown) => {
    if (found || !v || typeof v !== "object") return;
    if (Array.isArray(v)) return v.forEach(walk);
    const o = v as Json;
    if (typeof o.$Type === "string" && DATA_CONTAINERS.has(o.$Type) && (o.$Type !== "CustomWidgets$CustomWidget" || o.object?.datasource)) found = true;
    Object.values(o).forEach(walk);
  };
  walk(json);
  return found;
};

const role = defaultRoleFor("", SAMPLE_DATA as never) as UserRole;
const PICK = (USER_ROLES as readonly string[]).includes(role)
  ? pickComposites((w, dvs) => w.$Type === "Pages$ListView" && dvs.length === 0 && !w.conditionalVisibilitySettings && pinnable(w.dataSource) && !holdsDataContainer(w.widgets)).find((p) => listOf(p.compiled.props) !== undefined)
  : undefined;
const NONE = (USER_ROLES as readonly string[]).includes(role)
  ? "no named corpus page the build compiled has a page-level, always-visible ListView whose compiled data source names its entity and whose template holds no other data container"
  : `the sample data's default role ${role} is not one of this app's user roles`;

/** A synthetic object of `entity`: every String attribute says which item it is, so two items differ. */
function synthetic(entity: string, $id: string, n: number): Record<string, unknown> & { $id: string } {
  const o: Record<string, unknown> & { $id: string } = { $id };
  for (const a of appDomain().entity(entity)?.attributes.values() ?? []) if (a.kind === "String") o[a.name] = `Suite item ${n}`;
  return o;
}

/** The compiled list's data source: its id (`p.N`) and entity, read from the build. */
function listOf(props: Record<string, unknown>): { ds: string; entity: string } | undefined {
  for (const v of Object.values(props)) {
    const c = v as { $call?: string; arg?: { dataSourceId?: unknown; entity?: unknown } } | null;
    if (c && typeof c.$call === "string" && c.$call.endsWith("ObjectListProperty") && typeof c.arg?.dataSourceId === "string" && typeof c.arg.entity === "string") return { ds: c.arg.dataSourceId, entity: c.arg.entity };
  }
  return undefined;
}

if (!PICK) {
  it("S8 ListView on data (a picked ListView)", (ctx) => notHere(ctx, NONE));
} else {
  const p = PICK;
  const name = String(p.json.name);
  const { ds, entity } = listOf(p.compiled.props)!;
  const ITEMS = ["s8-suite-item-1", "s8-suite-item-2"];
  const data: Dataset = { ...SAMPLE_DATA, objects: { ...SAMPLE_DATA.objects, [entity]: [...(SAMPLE_DATA.objects[entity] ?? []), ...ITEMS.map(($id, i) => synthetic(entity, $id, i + 1))] } };

  for (const [label, ids] of [
    ["one synthetic object", [ITEMS[0]!]],
    ["no objects", []],
  ] as const) {
    const bindings: Record<string, Binding> = { [name]: [...ids] };
    const parts = createRuntime({ page: p.page, role, dataset: data, bindings });
    const env: OracleEnv = { page: p.page, parts, lists: { [ds]: ids }, otherLists: [], mirror: elementsByName(p.tree), scope: undefined };
    const registry = new UnresolvedRegistry();
    const oracle = () => (
      <MirrorRuntime page={p.page} role={role} data={data} bindings={bindings} banner={false}>
        <MxListView {...oracleProps(env, p.compiled)} />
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
      name: `S8 ListView on data — ${p.page}.${name} (${p.file}), ${label}, as ${role}`,
      oracle,
      mirror: () => (
        <MirrorRuntime page={p.page} role={role} data={data} bindings={bindings} banner={false} registry={registry}>
          {irNode(p.tree)}
        </MirrorRuntime>
      ),
      check: (_o, mirror) => {
        expect(registry.entries(), "the mirror resolved everything").toEqual([]);
        const lv = mirror.querySelector(`.mx-name-${name}`)!;
        expect(lv.classList.contains("mx-listview")).toBe(true);
        if (ids.length > 0) expect(lv.querySelectorAll("li.mx-name-index-0")).toHaveLength(1);
        else expect(lv.querySelector(".mx-listview-empty")).not.toBeNull();
      },
    });
  }
}
