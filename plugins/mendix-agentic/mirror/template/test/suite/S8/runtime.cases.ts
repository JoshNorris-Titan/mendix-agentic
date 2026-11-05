/**
 * What S8 added to S4's runtime (grant c) — each needed by pluggable widgets that read the object in
 * scope (a Combobox's option constraint, its custom editability):
 * 1. src/data/xpath.ts: `$currentObject` (and a path from it) as a comparison VALUE —
 *    `[<assoc> = $currentObject/<assoc> and …]`; an empty reference compares like `empty`; a bare
 *    `false` / `true` as the model writes it. (Since M5 P4 step 1a every `$Name` lexes, so a variable
 *    the page's scope does not know is refused when it is RESOLVED, not at parse time; the list is
 *    marked either way.)
 * 2. src/data/runtime.ts: a one-step path to an ASSOCIATION read as a value —
 *    `$currentObject/<assoc> != empty` (the compiler's `path: "<assoc>"`), which S4's evaluator read
 *    as an attribute.
 *
 * Over the synthetic System dataset in ./world.ts: accounts reference their language through
 * System.User_Language; the accounts of one language are "the siblings".
 */
import { describe, expect, it } from "vitest";
import type { ObjectScope } from "../../../src/context.ts";
import { createRuntime, type Dataset } from "../../../src/data/index.ts";
import { parseXPath } from "../../../src/data/xpath.ts";
import { PAGE, ROLE, WORLD } from "./world.ts";

const ASSOC = "System.User_Language";
const DATA: Dataset = WORLD;
const parts = createRuntime({ page: PAGE, role: ROLE, dataset: DATA });
const scopeOf = (id: string): ObjectScope => ({ object: parts.store.require(id), parent: undefined });
const widget = { name: "cbSiblings", widgetId: `p.${PAGE}.cbSiblings` };

const SIBLINGS = {
  $Type: "CustomWidgets$CustomWidgetXPathSource",
  entityRef: { $Type: "DomainModels$DirectEntityRef", entity: "System.User" },
  sortBar: { $Type: "Pages$GridSortBar", sortItems: [] },
  forceFullObjects: false,
  xPathConstraint: `[${ASSOC} = $currentObject/${ASSOC} and Name != 'uma']`,
};

const ids = (scopes: readonly ObjectScope[]) => scopes.map((s) => (s.object as { $id: string }).$id);

describe("XPath: $currentObject as a value", () => {
  it("lists the accounts of the current account's language", () => {
    expect(ids(parts.resolver.list({ dataSource: SIBLINGS, widget, scope: scopeOf("user-ada") }))).toEqual(["user-ada"]);
    expect(ids(parts.resolver.list({ dataSource: { ...SIBLINGS, xPathConstraint: `[${ASSOC} = $currentObject/${ASSOC}]` }, widget, scope: scopeOf("user-uma") }))).toEqual(["user-ada", "user-uma"]);
    expect(ids(parts.resolver.list({ dataSource: SIBLINGS, widget, scope: scopeOf("user-ned") }))).toEqual(["user-ned"]);
  });

  it("an empty reference compares like `empty`: a new account lists the accounts with no language (only itself)", () => {
    expect(ids(parts.resolver.list({ dataSource: SIBLINGS, widget, scope: scopeOf("user-new") }))).toEqual(["user-new"]);
    const notSame = { ...SIBLINGS, xPathConstraint: `[${ASSOC} != $currentObject/${ASSOC}]` };
    expect(ids(parts.resolver.list({ dataSource: notSame, widget, scope: scopeOf("user-new") }))).toEqual(["user-ada", "user-uma", "user-ned"]);
    expect(parts.registry.entries()).toEqual([]);
  });

  it("bare `false` is the boolean, as with `false()`", () => {
    expect(parseXPath("[Active = false]")).toEqual(parseXPath("[Active = false()]"));
  });

  it("a variable the page's scope does not know is refused, not guessed", () => {
    // M5 P4 step 1a lexes every `$Name`, so these now parse; the page's variable lookup
    // (src/data/runtime.ts) is what refuses them, and the list is marked unresolved as before.
    expect(() => parseXPath("[Status = $Variable]")).not.toThrow();
    expect(() => parseXPath("[Status = $currentObjectX]")).not.toThrow();
    const unknown = { ...SIBLINGS, xPathConstraint: `[${ASSOC} = $Variable]` };
    const parts2 = createRuntime({ page: PAGE, role: ROLE, dataset: DATA });
    expect(parts2.resolver.list({ dataSource: unknown, widget, scope: { object: parts2.store.require("user-ada"), parent: undefined } })).toEqual([]);
    expect(parts2.registry.entries().map((e) => e.reason).join(" ")).toMatch(/unknown variable \$Variable/);
  });
});

describe("an expression reading a reference", () => {
  const editable = (id: string, source: string) => parts.evaluator.evaluate({ source, kind: "editable", widget, scope: scopeOf(id) });

  it("`$currentObject/Module.Assoc != empty` is the reference, not an attribute", () => {
    const src = `if $currentObject/${ASSOC} != empty then false else true`;
    expect(editable("user-ada", src)).toBe(false);
    expect(editable("user-new", src)).toBe(true);
    expect(parts.registry.entries()).toEqual([]);
  });
});
