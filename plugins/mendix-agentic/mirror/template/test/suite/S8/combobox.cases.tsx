/**
 * S8 golden — a Combo box as a page composes it: the real FormGroup (label, orientation) around the
 * real Combobox.mjs, inside a seeded shell of its data view (the DataView with its model props, no
 * other widgets). Mirror: the Combo box's model JSON, seeded, under <MirrorRuntime>. Oracle: the
 * compiled `<name>$formGroup` element — the real FormGroup — with the real Combobox fed its compiled
 * props (./oracle.tsx), in the same shell. The data view is BOUND by name to a synthetic object of its
 * entity and the Combo box's options to none, on both sides, so neither the resolver's logic nor the
 * app's sample data decides what is shown.
 *
 * Suite test (SPB-172): split from Titan Time's and WebCoQuote's test/S8/combobox.test.tsx. What it
 * picks from this app, by property (./golden.tsx → pickComposites): the first Combo box in ASSOCIATION
 * mode (the mode the oracle converts: an enumeration or Boolean one compiles to an AttributeProperty it
 * does not) of a named
 * corpus page the build compiled (with its `$formGroup`) that has no visibility condition and sits
 * directly in ONE data view whose data source a binding can pin and names its entity; the role is
 * the sample data's default. NOT RUN where the app has none. Loaded by ./combobox.test.tsx on a built
 * app only.
 *
 * Normalizations: the harness's N1–N4 and N6 (downshift's id counter, ./golden.tsx). The closed menu is
 * `visibility: hidden; position: fixed` on both sides (no measurement while closed).
 */
import { FormGroup as MxFormGroup } from "mendix/widgets/web/FormGroup";
import { createElement, type ReactNode } from "react";
import { describe, expect, it } from "vitest";
import type { ObjectScope } from "../../../src/context.ts";
import { DataView } from "../../../src/components/index.ts";
import { createRuntime, MirrorRuntime, SAMPLE_DATA, UnresolvedRegistry, type Binding, type Dataset } from "../../../src/data/index.ts";
import { seed } from "../../../translator/index.ts";
import { notHere } from "../support/not-here.ts";
import { adapterControl, elementsByName, entityOf, goldenS8, modelCaption, pickComposites, pinnable, type Json } from "./golden.tsx";
import { ROLE, synthetic } from "./list-golden.tsx";
import { oracleProps, type OracleEnv } from "./oracle.tsx";
import { irNode, irValue, seededJson } from "./support.tsx";

const COMBOBOX = "com.mendix.widget.web.combobox.Combobox";

const pick = ROLE
  ? pickComposites(
      (w, dvs) => w.widgetId === COMBOBOX && (w.object as Json | undefined)?.optionsSourceType === "association" && !w.conditionalVisibilitySettings && dvs.length === 1 && pinnable(dvs[0]!.dataSource as Json | undefined) && entityOf(dvs[0]!) !== undefined,
      { formGroup: true },
    )[0]
  : undefined;

if (!pick) {
  it("S8 Combobox (a picked Combo box)", (ctx) =>
    notHere(ctx, ROLE ? "no named corpus page the build compiled has an always-visible association-mode Combo box directly in one data view whose source a binding can pin and names its entity" : "the sample data's default role is not one of this app's user roles"));
} else {
  const p = pick;
  const role = ROLE!;
  const name = String(p.json.name);
  const dv = p.dataViews[0]!;
  const dvName = String(dv.name);
  const entity = entityOf(dv)!;
  const SCOPE = "s8-suite-scope";
  const data: Dataset = { ...SAMPLE_DATA, objects: { ...SAMPLE_DATA.objects, [entity]: [...(SAMPLE_DATA.objects[entity] ?? []), synthetic(entity, SCOPE, 1)] } };
  const bindings: Record<string, Binding> = { [dvName]: SCOPE, [name]: [] };

  /** The data view with its model props and none of its widgets. */
  const shellProps: Record<string, unknown> = (() => {
    const bare = { ...dv, widgets: [], footerWidgets: [] };
    const el = seed(bare).root;
    const props: Record<string, unknown> = {};
    for (const [k, v] of el.props) if (k !== "footer") props[k] = irValue(v);
    return props;
  })();
  const dvShell = (inner: ReactNode): ReactNode => createElement(DataView as never, shellProps, inner);

  const parts = createRuntime({ page: p.page, role, dataset: data, bindings });
  const o = parts.store.require(SCOPE);
  const scope = { object: o, entity: o.$entity, parent: undefined, widget: dvName } as ObjectScope;
  const env: OracleEnv = { page: p.page, parts, lists: {}, otherLists: [], mirror: elementsByName(p.tree), scope };
  const registry = new UnresolvedRegistry();
  const oracle = () => (
    <MirrorRuntime page={p.page} role={role} data={data} bindings={bindings} banner={false}>
      {dvShell(<MxFormGroup {...oracleProps(env, p.compiled)} />)}
    </MirrorRuntime>
  );

  const label = typeof p.compiled.props.label === "object" && p.compiled.props.label !== null && p.json["ct:labelTemplate"];
  if (label) {
    describe(`adapter control: ${p.page}.${name}`, () => {
      const changed = JSON.parse(JSON.stringify(p.json)) as Json;
      changed["ct:labelTemplate"] = modelCaption("Suite label (changed)");
      adapterControl("the label caption", {
        name: "label",
        oracle,
        mirror: () => (
          <MirrorRuntime page={p.page} role={role} data={data} bindings={bindings} banner={false}>
            {dvShell(irNode(seededJson(changed)))}
          </MirrorRuntime>
        ),
      });
    });
  }

  goldenS8({
    name: `S8 Combobox — ${p.page}.${name} (${p.file}) in ${dvName}, a synthetic ${entity}, as ${role}`,
    oracle,
    mirror: () => (
      <MirrorRuntime page={p.page} role={role} data={data} bindings={bindings} banner={false} registry={registry}>
        {dvShell(irNode(p.tree))}
      </MirrorRuntime>
    ),
    check: (_o, mirror) => {
      expect(registry.entries(), "the mirror resolved everything").toEqual([]);
      const g = mirror.querySelector(`.mx-name-${name}`)!;
      expect([...g.classList]).toEqual(expect.arrayContaining(["form-group"]));
      expect(g.querySelector(".widget-combobox"), "the real Combobox, inside the group").not.toBeNull();
    },
  });
}
