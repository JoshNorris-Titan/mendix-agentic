/**
 * Gate 3 R8 — data-source bindings are keyed by widget AND property.
 *
 * A Combobox asks the DataResolver twice: for its OPTIONS (its data-source property) and for its
 * current VALUE — the object its association property points at, which is not a data source. A
 * binding keyed by the widget's name used to answer both, so pinning the options also replaced the
 * object's own reference. Now:
 *   "<widget>"             the widget's data source(s) only — never the association value;
 *   "<widget>#<property>"  exactly that property (a data source or the association).
 *
 * The widget is a synthetic Combo box over System.User_Language (./fixtures/combobox.reference.json),
 * over the synthetic System dataset in ./world.ts: no app's own domain or sample data is needed.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadConfig } from "../../../src/config.ts";
import type { ObjectScope } from "../../../src/context.ts";
import { createRuntime, MirrorRuntime, type Dataset } from "../../../src/data/index.ts";
import { ObjectContext } from "../../../src/context.ts";
import { render, type Rendered } from "../../golden/harness.ts";
import { irNode, seededJson } from "./support.tsx";
import { PAGE, ROLE, WORLD } from "./world.ts";

const COMBOBOX = (JSON.parse(readFileSync(resolve(loadConfig().uiRoot, "test", "suite", "S8", "fixtures", "combobox.reference.json"), "utf8")) as { widget: Record<string, unknown> }).widget;
const CB = { name: "cbLanguage", widgetId: `p.${PAGE}.cbLanguage` };
const OPTIONS = { $Type: "CustomWidgets$CustomWidgetXPathSource", entityRef: { $Type: "DomainModels$DirectEntityRef", entity: "System.Language" }, xPathConstraint: "" };
const VALUE = {
  $Type: "Pages$AssociationSource",
  entityRef: { $Type: "DomainModels$IndirectEntityRef", steps: [{ association: "System.User_Language", destinationEntity: "System.Language" }] },
};
const ids = (scopes: readonly ObjectScope[]) => scopes.map((s) => (s.object as { $id: string }).$id);

function scopeOf(parts: ReturnType<typeof createRuntime>): ObjectScope {
  const user = parts.store.require("user-ada"); // its language: lang-en
  return { object: user, entity: user.$entity, parent: undefined };
}

describe("R8 the resolver", () => {
  it("a widget binding pins the OPTIONS but not the association VALUE (the reviewer's case)", () => {
    const parts = createRuntime({ page: PAGE, role: ROLE, dataset: WORLD, bindings: { cbLanguage: ["lang-de"] } });
    const scope = scopeOf(parts);
    const options = parts.resolver.list({ dataSource: OPTIONS, widget: CB, scope, property: "optionsSourceAssociationDataSource" });
    expect(ids(options)).toEqual(["lang-de"]);
    const value = parts.resolver.object({ dataSource: VALUE, widget: CB, scope, property: "attributeAssociation", reference: true });
    expect((value?.object as { $id: string } | undefined)?.$id).toBe("lang-en");
  });

  it("a `<widget>#<property>` binding answers exactly that property — the value when asked for", () => {
    const parts = createRuntime({ page: PAGE, role: ROLE, dataset: WORLD, bindings: { "cbLanguage#attributeAssociation": "lang-nl" } });
    const scope = scopeOf(parts);
    const value = parts.resolver.object({ dataSource: VALUE, widget: CB, scope, property: "attributeAssociation", reference: true });
    expect((value?.object as { $id: string }).$id).toBe("lang-nl");
    // … and not the options, which still come from the data source (every language).
    const options = parts.resolver.list({ dataSource: OPTIONS, widget: CB, scope, property: "optionsSourceAssociationDataSource" });
    expect(ids(options)).toEqual(["lang-en", "lang-nl", "lang-de"]);
  });

  it("a dataset binding by widget name, with no property (the sample.json form), still answers the widget's data source", () => {
    const dataset: Dataset = { ...WORLD, pages: { [PAGE]: { dataSources: { gallery1: { byRole: { [ROLE]: ["user-ned", "user-ada"] }, default: [] } } } } };
    const parts = createRuntime({ page: PAGE, role: ROLE, dataset });
    const gallery = { name: "gallery1", widgetId: `p.${PAGE}.gallery1` };
    const ds = { $Type: "Pages$MicroflowSource", microflowSettings: { microflow: "Sample.DS_Accounts" } };
    expect(ids(parts.resolver.list({ dataSource: ds, widget: gallery, scope: undefined, property: "datasource" }))).toEqual(["user-ned", "user-ada"]);
  });
});

describe("R8 the rendered Combobox", () => {
  let mounted: Rendered | undefined;
  afterEach(async () => {
    await mounted?.unmount();
    mounted = undefined;
  });

  it("pinning the Combobox's options leaves its shown value the object's own reference", async () => {
    const parts = createRuntime({ page: PAGE, role: ROLE, dataset: WORLD });
    mounted = await render(
      <MirrorRuntime page={PAGE} role={ROLE} data={WORLD} banner={false} bindings={{ cbLanguage: ["lang-de", "lang-nl"] }}>
        <ObjectContext.Provider value={scopeOf(parts)}>{irNode(seededJson(COMBOBOX))}</ObjectContext.Provider>
      </MirrorRuntime>,
    );
    const g = mounted.container.querySelector(".mx-name-cbLanguage")!;
    expect(g.querySelector(".widget-combobox-caption-text")?.textContent).toBe("English, United States");
  });
});
