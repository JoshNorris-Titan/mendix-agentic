/**
 * Gate 3 R10 — two runtime nits.
 *
 * - An input whose CUSTOM date format has a token the mirror does not implement threw uncaught
 *   during render (DataResolver.attribute let UnsupportedFormatError through). It is now the
 *   `⚠ unresolved` marker, like every other thing the mirror cannot work out.
 * - A sort item whose attribute sits at the end of an association path
 *   (`attributeRef.entityRef` steps) was read from the listed object itself, ignoring the path.
 */
import { afterEach, describe, expect, it } from "vitest";
import { DataView, DatePicker } from "../../../src/components/index.ts";
import { createRuntime, MirrorRuntime } from "../../../src/data/index.ts";
import { findUnresolved, UnresolvedRegistry, UNRESOLVED_TEXT } from "../../../src/data/unresolved.ts";
import type { Dataset } from "../../../src/data/dataset.ts";
import { render, type Rendered } from "../../golden/harness.ts";

// Synthetic: a page and role the runtime only uses as names, and System members every domain has
// (src/data/domain.ts): users, and the language each one has (System.User_Language).
const PAGE = "Sample.Page";
const ROLE = "SampleRole";
const DATA: Dataset = {
  now: "2026-09-09T10:30:00",
  defaultRole: ROLE,
  users: {},
  objects: {
    "System.Language": [
      { $id: "lang-nl", Code: "nl_NL", Description: "Dutch" },
      { $id: "lang-en", Code: "en_US", Description: "English" },
      { $id: "lang-fr", Code: "fr_FR", Description: "French" },
    ],
    // listed out of order on purpose; two users share English
    "System.User": [
      { $id: "u-fr", Name: "francoise", LastLogin: "2026-09-08T08:00:00", "System.User_Language": "lang-fr" },
      { $id: "u-en-b", Name: "bob", LastLogin: "2026-09-07T08:00:00", "System.User_Language": "lang-en" },
      { $id: "u-nl", Name: "noor", "System.User_Language": "lang-nl" },
      { $id: "u-en-a", Name: "alice", "System.User_Language": "lang-en" },
    ],
  },
  pages: {},
};

let mounted: Rendered | undefined;
afterEach(async () => {
  await mounted?.unmount();
  mounted = undefined;
});

describe("R10 an unsupported token in an input's custom date format", () => {
  it("renders the marker instead of throwing", async () => {
    const registry = new UnresolvedRegistry();
    mounted = await render(
      <MirrorRuntime page={PAGE} role={ROLE} data={DATA} registry={registry} bindings={{ dvX: "u-fr" }}>
        <DataView name="dvX" labelWidth={0} dataSource={{ $Type: "Pages$MicroflowSource", microflowSettings: { microflow: "Sample.DS_X" } }}>
          <DatePicker name="dpStart" attribute="System.User.LastLogin" label="Start" formattingInfo={{ dateFormat: "Custom", customDateFormat: "qqq yyyy" }} />
        </DataView>
      </MirrorRuntime>,
    );
    const input = mounted.container.querySelector(".mx-name-dpStart input") as HTMLInputElement;
    expect(input.value).toBe(UNRESOLVED_TEXT);
    expect(registry.entries().map((e) => [e.widget, e.kind])).toEqual([["dpStart", "attribute"]]);
    expect(registry.entries()[0]!.reason).toMatch(/date pattern token "qqq"/);
    expect(findUnresolved(mounted.container).length).toBeGreaterThan(0);
  });
});

describe("a list over an association with no start variable starts at the object in scope", () => {
  // Ameristar's lstFields (11.15.0): a Pages$ListViewXPathSource whose entityRef is indirect and which
  // has NO sourceVariable — compiled with the enclosing data view as its scope. Refused before.
  it("follows the steps from $currentObject, and sorts what it reached", () => {
    const parts = createRuntime({ page: PAGE, role: ROLE, dataset: DATA });
    const list = parts.resolver.list({
      dataSource: {
        $Type: "Pages$ListViewXPathSource",
        entityRef: { $Type: "DomainModels$IndirectEntityRef", steps: [{ association: "System.User_Language", destinationEntity: "System.Language" }] },
        sortBar: { sortItems: [] },
      },
      widget: { name: "lstLanguage", widgetId: `p.${PAGE}.lstLanguage` },
      scope: { object: parts.store.require("u-fr"), entity: "System.User" },
    });
    expect(parts.registry.entries()).toEqual([]);
    expect(list.map((s) => (s.object as { $id: string }).$id)).toEqual(["lang-fr"]);
  });
});

describe("R10 sorting by an attribute through an association path", () => {
  const byLanguage = (direction: string, then?: { attribute: string; sortDirection: string }) => ({
    $Type: "Pages$DatabaseSource",
    entityRef: { $Type: "DomainModels$DirectEntityRef", entity: "System.User" },
    xPathConstraint: "",
    sortBar: {
      sortItems: [
        {
          attributeRef: {
            attribute: "System.Language.Description",
            entityRef: { $Type: "DomainModels$IndirectEntityRef", steps: [{ association: "System.User_Language", destinationEntity: "System.Language" }] },
          },
          sortDirection: direction,
        },
        ...(then ? [{ attributeRef: { attribute: then.attribute }, sortDirection: then.sortDirection }] : []),
      ],
    },
  });
  const ids = (ds: Record<string, unknown>) => {
    const parts = createRuntime({ page: PAGE, role: ROLE, dataset: DATA });
    const list = parts.resolver.list({ dataSource: ds, widget: { name: "lv", widgetId: `p.${PAGE}.lv` }, scope: undefined });
    expect(parts.registry.entries()).toEqual([]);
    return list.map((s) => (s.object as { $id: string }).$id);
  };

  it("orders by the language's description (Dutch, English, French), not by a member of the user", () => {
    // It is the LANGUAGE that orders these (the two English users stay together, in dataset order),
    // which is the whole point of the test.
    expect(ids(byLanguage("Ascending"))).toEqual(["u-nl", "u-en-b", "u-en-a", "u-fr"]);
    expect(ids(byLanguage("Descending"))).toEqual(["u-fr", "u-en-b", "u-en-a", "u-nl"]);
  });

  it("… then by the next item (the two English users by Name, ascending: the tie is broken, not left in dataset order)", () => {
    expect(ids(byLanguage("Ascending", { attribute: "System.User.Name", sortDirection: "Ascending" }))).toEqual(["u-nl", "u-en-a", "u-en-b", "u-fr"]);
    expect(ids(byLanguage("Descending", { attribute: "System.User.Name", sortDirection: "Descending" }))).toEqual(["u-fr", "u-en-b", "u-en-a", "u-nl"]);
  });
});
