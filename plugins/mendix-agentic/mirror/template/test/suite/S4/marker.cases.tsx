/**
 * S4 acceptance — the `⚠ unresolved` marker is visible and machine-detectable.
 *
 * An unknown function / an unresolvable path, in each expression kind and in an input's attribute:
 * the page renders (the evaluator marks instead of throwing, unlike S2's literal-only default),
 * the marker is in place where the widget allows it, the banner lists every entry, and
 * `findUnresolved(document)` finds them all. A clean page has none.
 */
import { afterEach, describe, expect, it } from "vitest";
import { Container, DataView, EMPTY_CAPTION, Text, TextBox, Visible } from "../../../src/components/index.ts";
import { MirrorRuntime } from "../../../src/data/MirrorRuntime.tsx";
import {
  findUnresolved,
  UNRESOLVED_ATTR,
  UNRESOLVED_CLASS,
  UNRESOLVED_ENTRY_ATTR,
  UNRESOLVED_SELECTOR,
  UNRESOLVED_TEXT,
  UnresolvedRegistry,
} from "../../../src/data/unresolved.ts";
import { render, type Rendered } from "../../golden/harness.ts";
import type { Dataset } from "../../../src/data/dataset.ts";

// Synthetic: an edit page over a System.User parameter (System.User is in every app's domain,
// src/data/domain.ts), with the data view source a compiled edit page has.
const PAGE = "Sample.User_Edit";
const OTHER_PAGE = "Sample.User_Overview"; // takes no parameter
const ROLE = "SampleRole";
const SOURCE = {
  $Type: "Pages$DataViewSource",
  entityRef: { $Type: "DomainModels$DirectEntityRef", entity: "System.User" },
  sourceVariable: { $Type: "Pages$PageVariable", pageParameter: "User", useAllPages: false },
  forceFullObjects: false,
};
const DATA: Dataset = {
  now: "2026-09-09T10:30:00",
  defaultRole: ROLE,
  users: {},
  objects: { "System.User": [{ $id: "user-1", Name: "uma", Active: true }] },
  pages: { [PAGE]: { parameters: { User: "user-1" } } },
};

let mounted: Rendered | undefined;
afterEach(async () => {
  await mounted?.unmount();
  mounted = undefined;
});

describe("S4 marker", () => {
  it("an unknown function in a caption, a dynamic class and a visibility; an unknown attribute in an input — all marked and found", async () => {
    const registry = new UnresolvedRegistry();
    mounted = await render(
      <MirrorRuntime page={PAGE} data={DATA} registry={registry}>
        <Container name="cntPage" dynamicClass="frobnicate('x')">
          <Text name="txtCaption">{{ template: "Total: {1}", parameters: [{ expression: "frobnicate($currentObject)" }] }}</Text>
          <Visible name="cntGated" visible="frobnicate(1) = 1">
            <Text name="txtInside">shown, not hidden</Text>
          </Visible>
          <DataView name="dataView1" labelWidth={0} dataSource={SOURCE}>
            <TextBox name="textBox1" attribute="System.User.NoSuchAttribute" label="Name" />
          </DataView>
        </Container>
      </MirrorRuntime>,
    );
    const root = mounted.container;

    // visible to a person: in place …
    expect(root.querySelector(".mx-name-cntPage")!.classList.contains(UNRESOLVED_CLASS)).toBe(true);
    expect(root.querySelector(".mx-name-txtCaption")!.textContent).toBe(`Total: ${UNRESOLVED_TEXT}`);
    expect(root.querySelector(".mx-name-txtInside")!.textContent).toBe("shown, not hidden");
    expect((root.querySelector(".mx-name-textBox1 input") as HTMLInputElement).value).toBe(UNRESOLVED_TEXT);
    // … and in the banner, which names widget, kind and reason
    const banner = root.querySelector(`[${UNRESOLVED_ATTR}]`)!;
    expect(banner.getAttribute(UNRESOLVED_ATTR)).toBe("4");
    expect(banner.getAttribute("role")).toBe("alert");
    const entries = Array.from(banner.querySelectorAll(`[${UNRESOLVED_ENTRY_ATTR}]`)).map((e) => e.getAttribute(UNRESOLVED_ENTRY_ATTR));
    expect(entries.sort()).toEqual([`p.${PAGE}.cntGated`, `p.${PAGE}.cntPage`, `p.${PAGE}.textBox1`, `p.${PAGE}.txtCaption`].sort());
    expect(banner.textContent).toContain("unknown function frobnicate()");
    expect(banner.textContent).toContain("attribute System.User.NoSuchAttribute is not in the domain model");

    // machine-detectable
    const found = findUnresolved(document);
    expect(found.filter((f) => f.how === "banner-entry")).toHaveLength(4);
    expect(found.filter((f) => f.how === "class")).toHaveLength(1);
    expect(found.filter((f) => f.how === "text")).toHaveLength(1);
    expect(found.filter((f) => f.how === "value")).toHaveLength(1);
    expect(document.querySelectorAll(UNRESOLVED_SELECTOR).length).toBe(2); // banner + marker class
    expect(registry.entries().map((e) => e.kind).sort()).toEqual(["attribute", "caption", "dynamicClass", "visible"]);
  });

  it("$currentObject outside any data container, and an unbound microflow data source, are marked too", async () => {
    // The page MUST have no parameter of its own. A page parameter IS a context in the client, so a
    // widget sitting loose on such a page resolves $currentObject from it and is correctly NOT
    // marked -- that is a page-context property. OTHER_PAGE takes none,
    // which leaves $currentObject genuinely unresolvable, which is what this asserts.
    mounted = await render(
      <MirrorRuntime page={OTHER_PAGE} role={ROLE} data={DATA}>
        <Text name="txtLoose">{{ template: "{1}", parameters: [{ expression: "$currentObject/Status" }] }}</Text>
        <DataView name="dvUnbound" labelWidth={0} dataSource={{ $Type: "Pages$MicroflowSource", microflowSettings: { microflow: "Sample.DS_Nothing" } }} noEntityMessage="none">
          <Text name="txtIn">x</Text>
        </DataView>
      </MirrorRuntime>,
    );
    const text = findUnresolved(mounted.container).map((f) => f.text).join("\n");
    expect(text).toContain("the widget is not inside a data container");
    expect(text).toContain("data source microflow Sample.DS_Nothing has no binding");
    expect(mounted.container.querySelector(".mx-name-dvUnbound .mx-dataview-message")?.textContent).toBe("none");
  });

  it("a data view with NO object is not unresolved: its expressions are unavailable, as in the client", async () => {
    mounted = await render(
      <MirrorRuntime page={PAGE} data={DATA} parameters={{ User: null }}>
        <DataView name="dataView1" labelWidth={0} dataSource={SOURCE}>
          <Text name="txtName" dynamicClass="if $currentObject/Active then 'active' else 'inactive'">
            {{ template: "{1}", parameters: [{ expression: "$currentObject/Name" }] }}
          </Text>
        </DataView>
      </MirrorRuntime>,
    );
    const t = mounted.container.querySelector(".mx-name-txtName")!;
    expect(t.textContent).toBe(EMPTY_CAPTION); // an empty caption renders U+00A0
    expect([...t.classList].sort()).toEqual(["mx-name-txtName", "mx-text"]);
    expect(findUnresolved(mounted.container)).toEqual([]);
  });

  it("a clean page has no marker and no banner", async () => {
    mounted = await render(
      <MirrorRuntime page={PAGE} data={DATA}>
        <DataView name="dataView1" labelWidth={0} dataSource={SOURCE}>
          <TextBox name="textBox1" attribute="System.User.Name" label="Name" />
        </DataView>
      </MirrorRuntime>,
    );
    expect(findUnresolved(document)).toEqual([]);
    expect(document.querySelector(`[${UNRESOLVED_ATTR}]`)).toBeNull();
  });
});
