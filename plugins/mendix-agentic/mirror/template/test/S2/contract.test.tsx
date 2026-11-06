/**
 * S2 published contract — behaviour the golden cases do not show: context.ts defaults and their
 * safety properties, the session gate, what the evaluator and resolver are handed, widget ids,
 * the index's exports and reserved names, system texts, and the throws for unverified mappings.
 */
import { describe, expect, it } from "vitest";
import * as Components from "../../src/components/index.ts";
import * as Marketplace from "../../src/components/marketplace/index.ts";
import {
  ActionButton,
  CheckBox,
  Container,
  DataView,
  datePickerMode,
  iconCollectionClass,
  ListView,
  RESERVED_COMPONENTS,
  systemText,
  TabContainer,
  TabPage,
  Text,
  TextBox,
} from "../../src/components/index.ts";
import {
  DataContext,
  defaultDataResolver,
  ExpressionContext,
  literalOnlyEvaluator,
  PageContext,
  PLANNED_ROLES,
  SessionContext,
  staticDataResolver,
  USER_ROLES,
  type ExpressionRequest,
  type WidgetRef,
} from "../../src/context.ts";
import { render } from "../golden/harness.ts";
import { PROJECT_ROLES } from "../../fixtures/data/roles.ts";
import { handFixture } from "./handFixture.tsx";
import { mirror, PAGE } from "./env.tsx";
import twoTabs from "./fixtures/TabContainer.two-tabs.html?raw";
import hiddenTab from "./fixtures/TabContainer.hidden-tab.html?raw";

const widget: WidgetRef = { name: "w", widgetId: "p.w" };

describe("context.ts: the default expression evaluator (literals only, else throw)", () => {
  it("evaluates literals", () => {
    expect(literalOnlyEvaluator.evaluate({ source: " 'badge-draft' ", kind: "dynamicClass", widget, scope: undefined })).toBe("badge-draft");
    expect(literalOnlyEvaluator.evaluate({ source: "'it''s'", kind: "dynamicClass", widget, scope: undefined })).toBe("it's");
    expect(literalOnlyEvaluator.evaluate({ source: "true", kind: "visible", widget, scope: undefined })).toBe(true);
    expect(literalOnlyEvaluator.evaluate({ source: "false", kind: "editable", widget, scope: undefined })).toBe(false);
  });

  it("throws on any non-literal, for every kind", () => {
    for (const kind of ["dynamicClass", "visible", "editable"] as const) {
      expect(() => literalOnlyEvaluator.evaluate({ source: "$currentObject/Status = 'Draft'", kind, widget, scope: undefined })).toThrow(
        /no expression evaluator is installed/,
      );
    }
  });

  it("an unevaluated expression on a real component throws instead of rendering silently", async () => {
    await expect(render(<Text name="t" dynamicClass="if $x then 'a' else 'b'">x</Text>)).rejects.toThrow(/no expression evaluator/);
    await expect(render(mirror(<TextBox name="tb" attribute="A" editable="Conditional" editabilityCondition="$currentObject/Open" />, { data: { attributes: { A: { displayValue: "" } } } }))).rejects.toThrow(
      /no expression evaluator/,
    );
  });
});

describe("context.ts: an installed evaluator", () => {
  it("receives the source, the kind, the widget (name + compiled id) and the object in scope", async () => {
    const seen: ExpressionRequest[] = [];
    const evaluator = {
      evaluate(r: ExpressionRequest) {
        seen.push(r);
        return r.kind === "dynamicClass" ? "badge-approved" : true;
      },
    };
    const customer = { id: 7 };
    const r = await render(
      <PageContext.Provider value={{ qualifiedName: "Shop.Order_Overview" }}>
        <DataContext.Provider value={staticDataResolver({ object: () => ({ object: customer, entity: "Shop.Customer" }) })}>
          <ExpressionContext.Provider value={evaluator}>
            <DataView name="dv" labelWidth={0} dataSource={{ $Type: "Pages$DataViewSource" }}>
              <Container name="cntStatus" class="status-badge" dynamicClass="$currentObject/Status" visible="$currentObject/Shown" />
            </DataView>
          </ExpressionContext.Provider>
        </DataContext.Provider>
      </PageContext.Provider>,
    );
    expect(r.container.querySelector(".mx-name-cntStatus")!.className).toBe("mx-name-cntStatus status-badge badge-approved");
    expect(seen.map((s) => s.kind)).toEqual(["visible", "dynamicClass"]);
    expect(seen[0]!.widget).toEqual({ name: "cntStatus", widgetId: "p.Shop.Order_Overview.cntStatus" });
    expect(seen[0]!.scope?.object).toBe(customer);
    expect(seen[1]!.source).toBe("$currentObject/Status");
    await r.unmount();
  });

  it("a dynamicClass that evaluates to a non-string throws", async () => {
    await expect(
      render(
        <ExpressionContext.Provider value={{ evaluate: () => true }}>
          <Container name="c" dynamicClass="$x" />
        </ExpressionContext.Provider>,
      ),
    ).rejects.toThrow(/not a string/);
  });
});

describe("context.ts: the session's role gate", () => {
  it("the project's user roles, then the planned ones, then Anonymous", () => {
    // The app's own roles (fixtures/data/roles.ts, written by npm run generate), then the planned
    // roles the model does not have (mirror.plannedRoles), then Anonymous.
    // A model's own role named Anonymous is listed once, last.
    expect(USER_ROLES).toEqual([...PROJECT_ROLES.filter((r) => r !== "Anonymous"), ...PLANNED_ROLES, "Anonymous"]);
    expect(USER_ROLES.filter((r) => r === "Anonymous")).toHaveLength(1);
    for (const r of PLANNED_ROLES) expect(PROJECT_ROLES).not.toContain(r);
  });

  it("a gated-off widget is absent and its own expressions are never evaluated", async () => {
    const session = { role: "Viewer" as const, isAllowed: (w: WidgetRef) => w.name !== "btnAdminOnly" };
    const r = await render(
      <SessionContext.Provider value={session}>
        <Container name="cnt">
          <Container name="btnAdminOnly" visible="$currentObject/IsMine" dynamicClass="$x" />
          <Text name="txtAlways">Always</Text>
        </Container>
      </SessionContext.Provider>,
    );
    expect(r.container.querySelector(".mx-name-btnAdminOnly")).toBeNull();
    expect(r.container.querySelector(".mx-name-txtAlways")).not.toBeNull();
    await r.unmount();
  });

  it("gates tab pages too", async () => {
    const session = { role: "Editor" as const, isAllowed: (w: WidgetRef) => w.name !== "tabAdmin" };
    const r = await render(
      <SessionContext.Provider value={session}>
        <TabContainer name="tabs">
          <TabPage name="tabMine" caption="Mine" />
          <TabPage name="tabAdmin" caption="Admin" />
        </TabContainer>
      </SessionContext.Provider>,
    );
    expect(r.container.querySelectorAll("li").length).toBe(1);
    expect(r.container.querySelectorAll(".tab-pane").length).toBe(2);
    await r.unmount();
  });
});

describe("context.ts: the data resolver", () => {
  it("default: data throws, actions are executable", async () => {
    await expect(render(<TextBox name="tb" attribute="Shop.Customer.CompanyName" />)).rejects.toThrow(/no data resolver is installed/);
    await expect(render(<DataView name="dv" labelWidth={0} dataSource={{}} />)).rejects.toThrow(/no data resolver is installed/);
    await expect(render(<ListView name="lv" dataSource={{}} />)).rejects.toThrow(/no data resolver is installed/);
    expect(defaultDataResolver.canExecute({ action: true, widget, scope: undefined })).toBe(true);
    const r = await render(<ActionButton name="b" action={true}>Go</ActionButton>);
    expect(r.container.querySelector("button")!.disabled).toBe(false);
    await r.unmount();
  });

  it("a DataView without a dataSource adds no scope and needs no resolver", async () => {
    const r = await render(<DataView name="dv" labelWidth={3} noEntityMessage="none"><Text name="t">x</Text></DataView>);
    expect(r.container.querySelector(".mx-dataview-message")).toBeNull();
    expect(r.container.firstElementChild!.className).toBe("mx-dataview mx-name-dv form-horizontal");
    await r.unmount();
  });

  it("staticDataResolver refuses an attribute it does not know", async () => {
    await expect(render(mirror(<TextBox name="tb" attribute="Shop.X.Unknown" />))).rejects.toThrow(/no state for attribute Shop\.X\.Unknown/);
  });

  it("the attribute request carries the formatting info and the widget's raw model JSON", async () => {
    let seen: unknown;
    const data = staticDataResolver({
      attributes: {
        A: (req) => {
          seen = req;
          return { displayValue: "1.50" };
        },
      },
    });
    const raw = { attributeRef: { entityRef: { steps: [] } } };
    const r = await render(mirror(<TextBox name="tb" attribute="A" formattingInfo={{ decimalPrecision: 2 }} raw={raw} />, { data }));
    expect(seen).toMatchObject({ attribute: "A", formattingInfo: { decimalPrecision: 2 }, raw, widget: { name: "tb", widgetId: `p.${PAGE}.tb` } });
    await r.unmount();
  });
});

describe("widget and element ids", () => {
  it("without a page in context the widget id is p.{name}", async () => {
    const r = await render(<ActionButton name="btnSave">Save</ActionButton>);
    expect(r.container.querySelector("button")!.getAttribute("data-button-id")).toBe("p.btnSave");
    await r.unmount();
  });

  it("inside ListView items, element ids are unique per item (nested lists too)", async () => {
    const r = await render(
      mirror(
        <ListView name="outer" items={[1, 2]}>
          <ListView name="inner" items={[1, 2]}>
            <TextBox name="tb" attribute="A" />
          </ListView>
        </ListView>,
        { data: { attributes: { A: { displayValue: "x" } } } },
      ),
    );
    const ids = [...r.container.querySelectorAll("input")].map((i) => i.id);
    expect(ids).toEqual([`p.${PAGE}.tb_0_0`, `p.${PAGE}.tb_0_1`, `p.${PAGE}.tb_1_0`, `p.${PAGE}.tb_1_1`]);
    await r.unmount();
  });
});

describe("index.ts", () => {
  it("exports every S2 component", () => {
    for (const name of ["Container", "Text", "Label", "Visible", "DataView", "ListView", "TextBox", "TextArea", "CheckBox", "RadioButtonGroup", "DatePicker", "ActionButton", "Icon", "TabContainer", "TabPage", "FormGroup"]) {
      expect(typeof (Components as Record<string, unknown>)[name], name).toBe("function");
    }
  });

  it("exports the S3 marketplace widgets Badge, Image, Tooltip (the same components as ./marketplace)", () => {
    for (const name of ["Badge", "Image", "Tooltip"] as const) {
      expect(typeof Components[name], name).toBe("function");
      expect(Components[name], name).toBe(Marketplace[name]);
    }
  });

  it("reserves nothing any more: S8 exports the composites it was holding Datagrid, Gallery, Combobox for", () => {
    expect(RESERVED_COMPONENTS).toEqual({});
    for (const name of ["Datagrid", "Gallery", "Combobox", "DatagridTextFilter", "DatagridNumberFilter", "DatagridDateFilter", "DatagridDropdownFilter"]) {
      expect(typeof (Components as Record<string, unknown>)[name]).toBe("function");
    }
  });
});

describe("unverified mappings throw instead of guessing", () => {
  it("icon collections: only the two verified ones", () => {
    expect(iconCollectionClass("Atlas_Core.Atlas.add")).toBe("mx-icon-lined mx-icon-add");
    expect(iconCollectionClass("Atlas_Core.Atlas_Filled.pencil")).toBe("mx-icon-filled mx-icon-pencil");
    expect(() => iconCollectionClass("MyIcons.Set.star")).toThrow(/unknown icon collection/);
  });

  it("CheckBox label position BeforeControl", async () => {
    await expect(render(mirror(<CheckBox name="cb" attribute="A" labelPosition="BeforeControl" />))).rejects.toThrow(/BeforeControl/);
  });

  it("DatePicker mode from the date format", () => {
    expect(datePickerMode(undefined)).toBe("date");
    expect(datePickerMode({ dateFormat: "DateTime" })).toBe("datetime");
    expect(datePickerMode({ dateFormat: "Time" })).toBe("time");
    expect(datePickerMode({ dateFormat: "Custom", customDateFormat: "MM/dd/yyyy" })).toBe("date");
    expect(datePickerMode({ dateFormat: "Custom", customDateFormat: "HH:mm 'on' dd" })).toBe("datetime");
    expect(datePickerMode({ dateFormat: "Custom", customDateFormat: "HH:mm" })).toBe("time");
  });
});

describe("system texts", () => {
  it("come from the project's deployment/web/index.js", () => {
    expect(systemText("mxui.widget.ListView.no_items")).toBe("No items found");
    expect(systemText("mxui.widget.DatePicker.open_datepicker")).toBe("Show date picker");
    expect(systemText("mendix.lib.MxDataSource.status", "1", "10", "25")).toBe("1 to 10 of 25");
    expect(systemText("no.such.key")).toBe("[No translation]");
  });
});

describe("hand fixtures are substantive", () => {
  it("each fixture parses to the tab container it describes", async () => {
    const a = await render(handFixture(twoTabs));
    expect(a.container.querySelectorAll(":scope > .mx-tabcontainer").length).toBe(1);
    expect(a.container.querySelectorAll("li").length).toBe(2);
    expect(a.container.querySelector(".mx-tabcontainer-badge")!.getAttribute("style")).toBe("display: inline-block;");
    await a.unmount();
    const b = await render(handFixture(hiddenTab));
    expect(b.container.querySelectorAll("li").length).toBe(2);
    expect(b.container.querySelectorAll(".tab-pane").length).toBe(3);
    expect(b.container.querySelector(".tab-pane[style]")!.childNodes.length).toBe(0);
    await b.unmount();
  });
});

describe("captions with parameters", () => {
  const TEMPLATE = { template: "{1} of {2}", parameters: [{ attribute: "Shop.X.Done" }, { expression: "$currentObject/Total" }] };

  it("a plain string caption never reaches the resolver or the evaluator", async () => {
    // No providers: the default resolver and evaluator would throw if asked.
    const r = await render(<Text name="t">{"{1} stays literal"}</Text>);
    expect(r.container.textContent).toBe("{1} stays literal");
    await r.unmount();
  });

  it("without a resolver or an evaluator, a parameterized caption throws", async () => {
    await expect(render(<Text name="t">{TEMPLATE}</Text>)).rejects.toThrow(/no data resolver is installed/);
    await expect(
      render(mirror(<Text name="t">{TEMPLATE}</Text>, { data: { attributes: { "Shop.X.Done": { displayValue: "1" } } } })),
    ).rejects.toThrow(/no expression evaluator is installed/);
  });

  it("a literal expression parameter needs no evaluator (like a literal dynamic class)", async () => {
    const r = await render(<Text name="t">{{ template: "Status: {1}", parameters: [{ expression: "'Draft'" }] }}</Text>);
    expect(r.container.textContent).toBe("Status: Draft");
    await r.unmount();
  });

  it("the evaluator gets kind 'caption' with the widget and scope; the resolver gets the parameter's formatting and locating JSON", async () => {
    const evaluated: ExpressionRequest[] = [];
    const attributes: unknown[] = [];
    const entityRef = { steps: [{ association: "Shop.Order_Customer" }] };
    const sourceVariable = { pageParameter: "Helper" };
    const r = await render(
      <PageContext.Provider value={{ qualifiedName: "Shop.Order_Overview" }}>
        <DataContext.Provider
          value={staticDataResolver({
            object: () => ({ object: "ts-1" }),
            attributes: {
              "Shop.Customer.Name": (req) => {
                attributes.push(req);
                return { displayValue: "Ada" };
              },
            },
          })}
        >
          <ExpressionContext.Provider value={{ evaluate: (req) => (evaluated.push(req), "3") }}>
            <DataView name="dv" labelWidth={0} dataSource={{}}>
              <Text name="txtWho">
                {{
                  template: "{1}: {2} weeks",
                  parameters: [
                    { attribute: "Shop.Customer.Name", formattingInfo: { enumFormat: "Text" }, entityRef, sourceVariable },
                    { expression: "$currentObject/Weeks" },
                  ],
                }}
              </Text>
            </DataView>
          </ExpressionContext.Provider>
        </DataContext.Provider>
      </PageContext.Provider>,
    );
    expect(r.container.querySelector(".mx-name-txtWho")!.textContent).toBe("Ada: 3 weeks");
    expect(evaluated).toHaveLength(1);
    expect(evaluated[0]).toMatchObject({ source: "$currentObject/Weeks", kind: "caption", widget: { name: "txtWho", widgetId: "p.Shop.Order_Overview.txtWho" } });
    expect(evaluated[0]!.scope?.object).toBe("ts-1");
    expect(attributes[0]).toMatchObject({ attribute: "Shop.Customer.Name", formattingInfo: { enumFormat: "Text" }, raw: { entityRef, sourceVariable } });
    await r.unmount();
  });

  it("an expression parameter must evaluate to a string", async () => {
    await expect(
      render(mirror(<Text name="t">{{ template: "{1}", parameters: [{ expression: "$x" }] }}</Text>, { evaluator: { evaluate: () => true } })),
    ).rejects.toThrow(/caption of widget "t" evaluated to true, not a string/);
  });

  it("{n} beyond the parameters throws; a fallback text shows only when the caption is unavailable (SPB-174)", async () => {
    await expect(render(<Text name="t">{{ template: "{1} {2}", parameters: [{ expression: "'a'" }] }}</Text>)).rejects.toThrow(
      /uses \{2\} but has 1 parameter/,
    );
    for (const fallback of ["", "n/a"]) {
      const r = await render(<Text name="t">{{ template: "{1}", parameters: [{ expression: "'a'" }], fallback }}</Text>);
      expect(r.container.textContent).toBe("a");
      await r.unmount();
    }
    // the client's _catchEmptyVar: an unavailable caption (a parameter read through an empty variable) shows the fallback
    const caption = { template: "Corrected value for {1}", parameters: [{ attribute: "Shop.X.Label" }], fallback: "Corrected value" };
    const r = await render(mirror(<Text name="t">{caption}</Text>, { data: { attributes: { "Shop.X.Label": { displayValue: "", unavailable: true } } } }));
    expect(r.container.textContent).toBe("Corrected value");
    await r.unmount();
  });

  it("a tab badge is a template too; an empty one is display: none", async () => {
    const r = await render(
      mirror(
        <TabContainer name="tabs">
          <TabPage name="tabOpen" caption="Open" badge={{ template: "{1}", parameters: [{ attribute: "Shop.X.OpenCount" }] }} />
          <TabPage name="tabDone" caption="Done" badge={{ template: "{1}", parameters: [{ attribute: "Shop.X.DoneCount" }] }} />
        </TabContainer>,
        { data: { attributes: { "Shop.X.OpenCount": { displayValue: "4" }, "Shop.X.DoneCount": { displayValue: "" } } } },
      ),
    );
    const badges = [...r.container.querySelectorAll(".mx-tabcontainer-badge")].map((b) => [b.textContent, b.getAttribute("style")]);
    expect(badges).toEqual([
      ["4", "display: inline-block;"],
      ["", "display: none;"],
    ]);
    await r.unmount();
  });
});

describe("Container and Text: model names", () => {
  it("an old prop name throws at runtime instead of being silently ignored", async () => {
    const legacy = { name: "c", onClick: true } as unknown as Parameters<typeof Container>[0];
    await expect(render(<Container {...legacy} />)).rejects.toThrow(/prop "onClick" is now "onClickAction"/);
    const legacy2 = { name: "c", ariaHidden: true } as unknown as Parameters<typeof Container>[0];
    await expect(render(<Container {...legacy2} />)).rejects.toThrow(/prop "ariaHidden" is now "screenReaderHidden"/);
  });

  it("a compiled tag passed as a Text render mode throws at runtime", async () => {
    const legacy = { name: "t", renderMode: "h2" } as unknown as Parameters<typeof Text>[0];
    await expect(render(<Text {...legacy} />)).rejects.toThrow(/renderMode "h2" is not a Studio Pro value/);
  });
});
