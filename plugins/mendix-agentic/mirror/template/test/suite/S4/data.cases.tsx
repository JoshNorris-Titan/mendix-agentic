/**
 * S4 — the sample data and the data resolver.
 *
 * - The app's sample dataset (fixtures/data/sample.json) is valid against its domain model, and the
 *   store rejects an unknown entity, attribute or association.
 * - Values are typed by the domain model, and an omitted attribute takes the model's default.
 * - Data sources: a page-parameter data view (and a parameters override), a microflow source
 *   through a byRole / byScope binding and a widget binding, an XPath list sorted for the viewing
 *   user, an unbound microflow (unresolved).
 * - Attributes: caption parameters (`$<widget>` variables, `$currentObject`, an association step),
 *   formatting by type (integers, dates, booleans, decimals, enumerations).
 *
 * Suite test (SPB-172): split from Titan Time's and WebCoQuote's test/S4/data.test.tsx. The resolver
 * cases run on a SYNTHETIC dataset over the System members every app's domain has (System.User,
 * System.UserRole, System.Language; src/data/domain.ts), with made-up page, flow and role names. What
 * only the app has is picked from it BY PROPERTY: an attribute with a model default, a String attribute
 * with a declared length, a Decimal attribute, an enumeration attribute — NOT RUN when it has none.
 */
import Big from "big.js";
import { afterEach, describe, expect, it } from "vitest";
import { DataView, Text, TextBox } from "../../../src/components/index.ts";
import { MirrorRuntime } from "../../../src/data/MirrorRuntime.tsx";
import { SAMPLE_DATA, type Dataset } from "../../../src/data/dataset.ts";
import { appDomain, type AttributeInfo } from "../../../src/data/domain.ts";
import { ENUMERATIONS } from "../../../src/data/enumerations.ts";
import { createRuntime } from "../../../src/data/runtime.ts";
import { DataStore } from "../../../src/data/store.ts";
import { findUnresolved } from "../../../src/data/unresolved.ts";
import { render, type Rendered } from "../../golden/harness.ts";
import { notHere } from "../support/not-here.ts";

const domain = appDomain();
const PAGE = "Sample.User_Edit";
const ROLE_A = "SampleRoleA";
const ROLE_B = "SampleRoleB";
const ROLE_C = "SampleRoleC";
const ref = (name: string) => ({ name, widgetId: `p.${PAGE}.${name}` });
const idOf = (r: { object?: unknown } | null | undefined) => (r?.object as { $id: string } | undefined)?.$id;

/** System members only: users, their roles (with what each may grant), their languages. */
const DATA: Dataset = {
  now: "2026-09-09T10:30:00",
  defaultRole: ROLE_A,
  users: { [ROLE_A]: "u-ada", [ROLE_B]: "u-bea" },
  objects: {
    "System.UserRole": [
      { $id: "role-a", Name: ROLE_A, "System.grantableRoles": ["role-a", "role-b"] },
      { $id: "role-b", Name: ROLE_B },
    ],
    "System.Language": [
      { $id: "lang-en", Code: "en_US", Description: "English" },
      { $id: "lang-nl", Code: "nl_NL", Description: "Dutch" },
    ],
    "System.User": [
      { $id: "u-ada", Name: "ada", FailedLogins: 2, LastLogin: "2026-09-07T09:15:00", Active: true, "System.UserRoles": ["role-a"], "System.User_Language": "lang-en" },
      { $id: "u-bea", Name: "bea", "System.UserRoles": ["role-b"], "System.User_Language": "lang-nl" },
      { $id: "u-cy", Name: "cy", "System.UserRoles": ["role-a"] },
      { $id: "u-none", Name: "nora" },
    ],
  },
  pages: { [PAGE]: { parameters: { User: "u-ada" } } },
};

let mounted: Rendered | undefined;
afterEach(async () => {
  await mounted?.unmount();
  mounted = undefined;
});

/** The app's own (non-System) attributes, with their entity, in name order. */
function appAttributes(): Array<{ entity: string; info: AttributeInfo }> {
  const out: Array<{ entity: string; info: AttributeInfo }> = [];
  for (const [q, e] of [...domain.entities].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    if (e.builtin) continue;
    for (const info of e.attributes.values()) if (!info.builtin) out.push({ entity: q, info });
  }
  return out;
}

describe("S4 sample data", () => {
  it("the app's sample dataset is valid against its domain model; the store rejects an unknown entity, attribute or association", () => {
    expect(() => new DataStore(domain, SAMPLE_DATA.objects)).not.toThrow();
    expect(() => new DataStore(domain, { "System.User": [{ $id: "x", Nme: "typo" }] })).toThrow(/has no attribute Nme/);
    expect(() => new DataStore(domain, { "System.User": [{ $id: "x", "System.User_Nothing": "y" }] })).toThrow(/unknown association/);
    expect(() => new DataStore(domain, { "Sample.Nothing": [{ $id: "x" }] })).toThrow(/unknown entity/);
  });

  it("types values by the domain model (a number is a Big, a date a local Date, a boolean a boolean)", () => {
    const store = new DataStore(domain, DATA.objects);
    const ada = store.require("u-ada");
    expect(store.value(ada, "FailedLogins")).toEqual(new Big(2));
    expect(store.value(ada, "LastLogin")).toEqual(new Date(2026, 8, 7, 9, 15));
    expect(store.value(ada, "Active")).toBe(true);
    expect(store.value(store.require("u-bea"), "Blocked")).toBe(false); // omitted: a boolean's default
  });

  it("an omitted attribute takes the model's default value (an attribute of the app's with a default)", (ctx) => {
    const pick = appAttributes().find(({ info }) => info.defaultValue !== "" && ["Boolean", "Integer", "Long", "Decimal"].includes(info.kind));
    if (!pick) return notHere(ctx, "no attribute of the app's domain has a Boolean or number default");
    const store = new DataStore(domain, { [pick.entity]: [{ $id: "x" }] });
    const want = pick.info.kind === "Boolean" ? pick.info.defaultValue === "true" : new Big(pick.info.defaultValue);
    expect(store.value(store.require("x"), pick.info.name), `${pick.entity}.${pick.info.name}`).toEqual(want);
  });
});

describe("S4 resolver — a page-parameter data view", () => {
  const pick = () => appAttributes().find(({ entity, info }) => info.kind === "String" && (info.length ?? 0) > 0 && domain.entity(entity)?.persistable);
  const page = (entity: string, attr: string, values: [string, string]) => {
    const data: Dataset = { ...DATA, objects: { ...DATA.objects, [entity]: [{ $id: "o-1", [attr]: values[0] }, { $id: "o-2", [attr]: values[1] }] }, pages: { [PAGE]: { parameters: { Obj: "o-1" } } } };
    const source = {
      $Type: "Pages$DataViewSource",
      entityRef: { $Type: "DomainModels$DirectEntityRef", entity },
      sourceVariable: { $Type: "Pages$PageVariable", pageParameter: "Obj", useAllPages: false },
      forceFullObjects: false,
    };
    return { data, source };
  };

  it("shows the object the page's parameters name, with the attribute's length as the input's maxlength; a parameters override picks another", async (ctx) => {
    const p = pick();
    if (!p) return notHere(ctx, "no persistable entity of the app's domain has a String attribute with a declared length");
    const attr = `${p.entity}.${p.info.name}`;
    const { data, source } = page(p.entity, p.info.name, ["First value", "Second value"]);
    const view = (parameters?: Record<string, string>) => (
      <MirrorRuntime page={PAGE} role={ROLE_A} data={data} {...(parameters ? { parameters } : {})}>
        <DataView name="dataView1" labelWidth={0} dataSource={source}>
          <TextBox name="textBox1" attribute={attr} label="Value" />
        </DataView>
      </MirrorRuntime>
    );
    mounted = await render(view());
    const input = mounted.container.querySelector(".mx-name-textBox1 input") as HTMLInputElement;
    expect(input.value).toBe("First value");
    expect(input.getAttribute("maxlength")).toBe(String(p.info.length));
    expect(findUnresolved(mounted.container)).toEqual([]);
    await mounted.unmount();
    mounted = await render(view({ Obj: "o-2" }));
    expect((mounted.container.querySelector(".mx-name-textBox1 input") as HTMLInputElement).value).toBe("Second value");
  });
});

describe("S4 resolver — data sources", () => {
  const microflow = (name: string) => ({ $Type: "Pages$MicroflowSource", microflowSettings: { microflow: name } });

  it("bindings: a microflow source through a byRole binding (the viewer's account), its default for a role it does not name; a widget binding by role, and a list", () => {
    const data: Dataset = {
      ...DATA,
      microflows: { "Sample.DS_Me": { byRole: { [ROLE_A]: "u-ada", [ROLE_B]: "u-bea" }, default: null } },
      pages: { [PAGE]: { dataSources: { dvHelper: { byRole: { [ROLE_A]: "u-cy" }, default: "u-none" }, galUsers: ["u-bea", "u-ada"] } } },
    };
    const as = (role: string) => createRuntime({ page: PAGE, role, dataset: data }).resolver;
    expect(idOf(as(ROLE_A).object({ dataSource: microflow("Sample.DS_Me"), widget: ref("dvMe"), scope: undefined }))).toBe("u-ada");
    expect(idOf(as(ROLE_B).object({ dataSource: microflow("Sample.DS_Me"), widget: ref("dvMe"), scope: undefined }))).toBe("u-bea");
    expect(as(ROLE_C).object({ dataSource: microflow("Sample.DS_Me"), widget: ref("dvMe"), scope: undefined }), "the binding's default").toBeNull();
    const helper = { $Type: "Pages$MicroflowSource" };
    expect(idOf(as(ROLE_A).object({ dataSource: helper, widget: ref("dvHelper"), scope: undefined }))).toBe("u-cy");
    expect(idOf(as(ROLE_B).object({ dataSource: helper, widget: ref("dvHelper"), scope: undefined })), "the default, for a role byRole does not name").toBe("u-none");
    expect(as(ROLE_A).list({ dataSource: helper, widget: ref("galUsers"), scope: undefined }).map(idOf)).toEqual(["u-bea", "u-ada"]);
  });

  it("an XPath list source with a [reversed()] path and a sort, for the viewing user", () => {
    const source = {
      $Type: "Pages$DatabaseSource",
      entityRef: { $Type: "DomainModels$DirectEntityRef", entity: "System.UserRole" },
      xPathConstraint: "[System.grantableRoles[reversed()]/System.UserRole/System.UserRoles = '[%CurrentUser%]']",
      sortBar: { sortItems: [{ attributeRef: { attribute: "System.UserRole.Name" }, sortDirection: "Descending" }] },
    };
    const idsFor = (user: string) =>
      createRuntime({ page: PAGE, role: ROLE_A, user, dataset: DATA })
        .resolver.list({ dataSource: source, widget: ref("galRoles"), scope: undefined })
        .map(idOf);
    expect(idsFor("u-ada")).toEqual(["role-b", "role-a"]); // what role A may grant, sorted by name, descending
    expect(idsFor("u-bea")).toEqual([]); // role B may grant nothing
  });

  it("byScope bindings resolve a per-row microflow source", () => {
    const data: Dataset = { ...DATA, microflows: { "Sample.DS_LanguageOf": { byScope: { "u-ada": "lang-en", "u-bea": "lang-nl" }, default: null } } };
    const rt = createRuntime({ page: PAGE, role: ROLE_A, dataset: data });
    const of = (user: string) => idOf(rt.resolver.object({ dataSource: microflow("Sample.DS_LanguageOf"), widget: ref("dvLanguage"), scope: { object: rt.store.require(user) } }));
    expect(of("u-ada")).toBe("lang-en");
    expect(of("u-bea")).toBe("lang-nl");
    expect(of("u-cy")).toBeUndefined(); // the default: no object
  });

  it("an unbound microflow source is unresolved: no object, and the marker names the flow", async () => {
    mounted = await render(
      <MirrorRuntime page={PAGE} role={ROLE_A} data={DATA}>
        <DataView name="dvUnbound" labelWidth={0} dataSource={microflow("Sample.DS_NoSuchBinding")}>
          <Text name="txtInside">inside</Text>
        </DataView>
      </MirrorRuntime>,
    );
    expect(findUnresolved(mounted.container).length).toBeGreaterThan(0);
    expect(mounted.container.textContent).toContain("Sample.DS_NoSuchBinding");
  });
});

describe("S4 resolver — attributes", () => {
  it("caption parameters: $<widget> variables and $currentObject", async () => {
    mounted = await render(
      <MirrorRuntime page={PAGE} role={ROLE_A} data={DATA} bindings={{ dvUser: "u-ada" }}>
        <DataView name="dvUser" labelWidth={0} dataSource={{ $Type: "Pages$MicroflowSource" }}>
          <Text name="txtName">{{ template: "{1} <{2}>", parameters: [{ expression: "$dvUser/Name" }, { expression: "$currentObject/Name" }] }}</Text>
          <Text name="txtFails">{{ template: "{1} failed logins", parameters: [{ expression: "toString($dvUser/FailedLogins)" }] }}</Text>
        </DataView>
      </MirrorRuntime>,
    );
    const q = (n: string) => mounted!.container.querySelector(`.mx-name-${n}`)?.textContent;
    expect(q("txtName")).toBe("ada <ada>");
    expect(q("txtFails")).toBe("2 failed logins");
    expect(findUnresolved(mounted.container)).toEqual([]);
  });

  it("caption parameters through an association step: an attribute of the user's language", async () => {
    const step = { $Type: "DomainModels$EntityRefStep", association: "System.User_Language", destinationEntity: "System.Language" };
    mounted = await render(
      <MirrorRuntime page={PAGE} role={ROLE_A} data={DATA} bindings={{ dvUser: "u-bea" }}>
        <DataView name="dvUser" labelWidth={0} dataSource={{ $Type: "Pages$MicroflowSource" }}>
          <Text name="txtLanguage">{{ template: "Language: {1}", parameters: [{ attribute: "System.Language.Description", entityRef: { $Type: "DomainModels$IndirectEntityRef", steps: [step] } as never }] }}</Text>
        </DataView>
      </MirrorRuntime>,
    );
    expect(mounted.container.querySelector(".mx-name-txtLanguage")?.textContent).toBe("Language: Dutch");
    expect(findUnresolved(mounted.container)).toEqual([]);
  });

  const attributeOf = (data: Dataset, id: string, attribute: string, formattingInfo?: object) => {
    const rt = createRuntime({ page: PAGE, role: ROLE_A, dataset: data });
    return rt.resolver.attribute({ attribute, formattingInfo: formattingInfo as never, widget: ref("x"), scope: { object: rt.store.require(id) } as never, raw: undefined });
  };

  it("formats input values by type and formatting (an integer takes no decimal precision, dates, booleans)", () => {
    const at = (attribute: string, formattingInfo?: object) => attributeOf(DATA, "u-ada", attribute, formattingInfo);
    expect(at("System.User.FailedLogins", { decimalPrecision: 2 }).displayValue).toBe("2");
    expect(at("System.User.Active").universe).toEqual([
      { value: "true", caption: "Yes" },
      { value: "false", caption: "No" },
    ]);
    expect(at("System.User.LastLogin", { dateFormat: "Date" }).displayValue).toBe("9/7/2026");
    expect(at("System.User.LastLogin", { dateFormat: "Custom", customDateFormat: "MMM dd, YYYY" }).formatPlaceholder).toBe("mmm dd, yyyy");
  });

  it("a Decimal is shown with its decimal precision (a Decimal attribute of the app's)", (ctx) => {
    const p = appAttributes().find(({ info }) => info.kind === "Decimal");
    if (!p) return notHere(ctx, "no attribute of the app's domain is a Decimal");
    const data: Dataset = { ...DATA, objects: { ...DATA.objects, [p.entity]: [{ $id: "d-1", [p.info.name]: 8 }] } };
    expect(attributeOf(data, "d-1", `${p.entity}.${p.info.name}`, { decimalPrecision: 2 }).displayValue).toBe("8.00");
  });

  it("an enumeration shows its value's caption and offers every value (an enumeration attribute of the app's)", (ctx) => {
    const p = appAttributes().find(({ info }) => info.kind === "Enumeration" && (ENUMERATIONS[info.enumeration ?? ""]?.length ?? 0) > 0);
    if (!p) return notHere(ctx, "no attribute of the app's domain is of an enumeration with a value (fixtures/data/enumerations.json)");
    const values = ENUMERATIONS[p.info.enumeration!]!;
    const data: Dataset = { ...DATA, objects: { ...DATA.objects, [p.entity]: [{ $id: "e-1", [p.info.name]: values[0]!.value }] } };
    const state = attributeOf(data, "e-1", `${p.entity}.${p.info.name}`);
    expect(state.displayValue).toBe(values[0]!.caption);
    expect(state.universe?.map((u) => u.value)).toEqual(values.map((v) => v.value));
  });
});
