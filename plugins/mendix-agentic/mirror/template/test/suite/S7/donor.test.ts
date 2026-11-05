// @vitest-environment node
/**
 * S7 — DONOR PAGES (`npm run port -- <Page> --donor <Other.Page>`, translator/patch/edit.ts →
 * `DonorPage`). A first-of-its-type widget takes its proven pg_read_page shape from another page,
 * under the same guards a sibling template passes. Nothing here calls the model: every read is a
 * fixture shipped with the suite (../S6/shipped.ts).
 *
 *   without a donor   a page that has no widget of the new type refuses it with NO_PROVEN_SHAPE (H1);
 *   with a donor      it emits, the new widget names its donor, and the emitted page is the donor's
 *                     shape carrying the TSX's values — never the donor's own;
 *   the guards        a donor whose only candidates carry a literal the TSX does not say is
 *                     refused, not copied; a donor never lends to itself.
 *
 * THE PAGES: Account_Overview has no text box; Account_Edit has them. The new widget is a copy of
 * Account_Edit's textBox6 with another name, label and attribute, put after Account_Overview's
 * second label.
 */
import { describe, expect, it } from "vitest";
import type { JsonValue } from "../../../translator/ir.ts";
import { NO_PROVEN_SHAPE, prepareEdit, type DonorPage } from "../../../translator/patch/edit.ts";
import { getAt, indexWidgets } from "../../../translator/patch/tree.ts";
import { ACCOUNT_EDIT, defs, json, leafBlock, OVERVIEW, tsxOf } from "./helpers.ts";

const PAGE = OVERVIEW.page;
const baseline = json(OVERVIEW.fixture);
const overview = tsxOf(OVERVIEW);
const newTextBox = leafBlock(tsxOf(ACCOUNT_EDIT), "textBox6")
  .replace('name="textBox6"', 'name="tbNew"')
  .replace('label="Full name"', 'label="Nickname"')
  .replace('"Administration.Account.FullName"', '"Administration.Account.Email"');
const anchor = leafBlock(overview, "label2");
const tsx = overview.replace(anchor, `${anchor}\n${newTextBox}`);

const donor = (p: { page: string; fixture: string }): DonorPage => ({ page: p.page, baseline: json(p.fixture) });
const edit = (donors?: DonorPage[]) => prepareEdit({ page: PAGE, baseline, tsx, tsxFile: "AccountOverview.tsx", designDefinitions: defs, ...(donors ? { donors } : {}) });

describe("donor pages", () => {
  it("without a donor, a page with no widget of the new type refuses it (DIVERGENCES H1)", () => {
    const e = edit();
    expect(e.refusals.map((r) => r.widget)).toEqual(["tbNew"]);
    expect(e.refusals.every((r) => r.reason.includes(NO_PROVEN_SHAPE))).toBe(true);
  });

  it("with a donor, the new widget gets a shape, the page emits, and the donor is announced", () => {
    const e = edit([donor(ACCOUNT_EDIT)]);
    expect(e.refusals).toEqual([]);
    const fromDonor = e.newWidgets.filter((w) => w.templateFrom.includes(":"));
    expect(fromDonor.map((w) => [w.name, w.templateFrom])).toEqual([["tbNew", "Administration.Account_Edit:textBox6"]]);
    for (const w of fromDonor) expect(e.warnings.some((x) => x.includes(`"${w.name}"`) && x.includes("DONOR"))).toBe(true);
  });

  it("the donor lends its shape, the TSX's values land, and the donor's own values never arrive", () => {
    const e = edit([donor(ACCOUNT_EDIT)]);
    const tb = indexWidgets(e.edited!).get("tbNew")!.json;
    expect(getAt(tb, "/$Type")).toBe("Pages$TextBox");
    expect(getAt(tb, "/attributeRef/attribute")).toBe("Administration.Account.Email");
    expect(JSON.stringify(getAt(tb, "/ct:labelTemplate"))).toContain("Nickname");
    expect(JSON.stringify(tb)).not.toContain("Full name");
    expect(JSON.stringify(tb)).not.toContain("FullName");
    // and its key order is the donor widget's: the proven pg_read_page shape
    const donorBox = indexWidgets(json(ACCOUNT_EDIT.fixture)).get("textBox6")!.json as Record<string, JsonValue>;
    expect(Object.keys(tb as object)).toEqual(Object.keys(donorBox));
  });

  it("a donor whose candidates carry literals the TSX does not say is refused, not copied", () => {
    const poisoned = JSON.parse(JSON.stringify(donor(ACCOUNT_EDIT).baseline)) as JsonValue;
    const boxes = [...indexWidgets(poisoned).values()].filter((w) => w.$Type === "Pages$TextBox");
    expect(boxes.length).toBeGreaterThan(1); // so the test also proves a dirty candidate is skipped for a clean one — then poisons them all
    for (const box of boxes) {
      const node = getAt(poisoned, box.pointer) as Record<string, JsonValue>;
      // a role-restricted visibility is a model value the new widget's TSX never says
      node.conditionalVisibilitySettings = { $Type: "Pages$ConditionalVisibilitySettings", conditions: [], expression: "", moduleRoles: ["Administration.Administrator"], ignoreSecurity: false };
    }
    const e = edit([{ page: ACCOUNT_EDIT.page, baseline: poisoned }]);
    const r = e.refusals.find((x) => x.widget === "tbNew");
    expect(r?.reason, JSON.stringify({ refusals: e.refusals, from: e.newWidgets.find((w) => w.name === "tbNew") })).toContain("every donor candidate carries model values the TSX does not say");
  });

  it("a page is never its own donor", () => {
    const e = edit([{ page: PAGE, baseline }]);
    expect(e.refusals.every((r) => r.reason.includes(NO_PROVEN_SHAPE))).toBe(true);
  });
});
