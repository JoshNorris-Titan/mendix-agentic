// @vitest-environment node
/**
 * S7 — a property an EXISTING widget does not store yet (translator/patch/edit.ts → `specHoles`), and
 * the keys a NEW widget may go without (translator/patch/edit.ts → `PROVEN_OPTIONAL`).
 *
 * `pg_read_page` leaves a property out when it holds nothing: an action button with no action has
 * no `action` key, one with no icon no `icon`. Before the fix a Gate 2 edit giving one of those to an
 * existing widget was refused as "no sidecar hole reads it". Each test below gives the prop to a
 * widget seeded from its fixture and checks the emitted key against a widget elsewhere in the
 * fixtures that stores it: the same value shape, and the same place among its keys.
 *
 * The widgets (the pages the suite ships, ../S6/shipped.ts): Account_Edit's footer buttons (no icon),
 * Account_Overview's row buttons (an icon-collection icon), and
 * a SYNTHETIC baseline — Account_Edit's saveButton1 with its `action` key taken out, which is what
 * the model stores for "Do nothing" — so the key's expected shape is the widget's own.
 */
import { existsSync, readdirSync } from "node:fs";
import { relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { emit, seed } from "../../../translator/index.ts";
import { deepEqual, isPlainObject, type JsonValue } from "../../../translator/ir.ts";
import { prepareEdit, PROVEN_OPTIONAL } from "../../../translator/patch/edit.ts";
import { indexWidgets } from "../../../translator/patch/tree.ts";
import { ACCOUNT_EDIT, cfg, defs, json, OVERVIEW } from "./helpers.ts";
import { notHere } from "../support/not-here.ts";

type Obj = Record<string, JsonValue>;

const widgetIn = (root: JsonValue, name: string): Obj => {
  const w = indexWidgets(root).get(name);
  if (!w) throw new Error(`no widget ${name}`);
  return w.json as Obj;
};

/** Seeds `baseline`, adds `props` (JSX attribute text) to the element named `name`, and runs the edit (patch / reconcile / port's common step). */
function emitWith(page: string, baseline: JsonValue, name: string, props: string): { after: Obj; emitted: JsonValue; tsx: string; sidecar: string } {
  const s = seed(baseline, { page, designDefinitions: defs });
  const anchor = `name="${name}"`;
  expect(s.tsx.split(anchor).length, `${name} appears once in the seeded TSX`).toBe(2);
  const tsx = s.tsx.replace(anchor, `${anchor} ${props}`);
  const e = prepareEdit({ page, baseline, tsx, tsxFile: `${page}.tsx`, designDefinitions: defs });
  if (e.refusals.length) throw new Error(e.refusals.map((r) => r.reason).join("; "));
  expect(e.warnings.some((w) => w.startsWith(`widget "${name}": prop `) && w.includes("spec"))).toBe(true);
  return { after: indexWidgets(e.edited!).get(name)!.json as Obj, emitted: e.edited!, tsx, sidecar: JSON.stringify(s.sidecar) };
}

const jsx = (v: JsonValue) => `{${JSON.stringify(v)}}`;

/** The model with `key` taken out of widget `name` again — what the emit must equal otherwise. */
function without(root: JsonValue, name: string, key: string): JsonValue {
  const out = JSON.parse(JSON.stringify(root)) as JsonValue;
  delete (indexWidgets(out).get(name)!.json as Obj)[key];
  return out;
}

describe("a property the model's widget does not store yet is emitted in the model's shape", () => {
  it("an action button's action (a synthetic 'Do nothing' button): the original action's shape, in the original's place among the keys", () => {
    const original = json(ACCOUNT_EDIT.fixture);
    const baseline = without(original, "saveButton1", "action");
    expect("action" in widgetIn(baseline, "saveButton1")).toBe(false);
    const reference = widgetIn(original, "saveButton1").action as Obj;
    expect(reference.$Type).toBe("Pages$SaveChangesClientAction");
    const { after, emitted } = emitWith(ACCOUNT_EDIT.page, baseline, "saveButton1", `action=${jsx(reference)}`);
    expect(after.action).toEqual(reference);
    expect(Object.keys(after.action as Obj)).toEqual(Object.keys(reference));
    // where every action button keeps it: the key order of the untouched widget
    expect(Object.keys(after)).toEqual(Object.keys(widgetIn(original, "saveButton1")));
    expect(deepEqual(without(emitted, "saveButton1", "action"), baseline)).toBe(true);
    expect(deepEqual(emitted, original)).toBe(true);
  });

  it("an action button's icon: an icon-collection icon, after the tooltip and before the action", () => {
    const baseline = json(ACCOUNT_EDIT.fixture);
    expect("icon" in widgetIn(baseline, "saveButton1")).toBe(false);
    // Account_Overview's actionButton3 carries an icon-collection icon.
    const reference = widgetIn(json(OVERVIEW.fixture), "actionButton3").icon as Obj;
    const { after, emitted } = emitWith(ACCOUNT_EDIT.page, baseline, "saveButton1", `icon="Atlas_Core.Atlas.checkmark-circle"`);
    expect(after.icon).toEqual({ ...reference, image: "Atlas_Core.Atlas.checkmark-circle" });
    expect(Object.keys(after.icon as Obj)).toEqual(Object.keys(reference));
    // an icon button with an action and no visibility condition: Account_Overview's actionButton3 is that shape
    expect(Object.keys(after)).toEqual(Object.keys(widgetIn(json(OVERVIEW.fixture), "actionButton3")));
    expect(deepEqual(without(emitted, "saveButton1", "icon"), baseline)).toBe(true);
  });

  it("a prop the widget's spec has no rule for is still refused", () => {
    expect(() => emitWith(ACCOUNT_EDIT.page, json(ACCOUNT_EDIT.fixture), "saveButton1", `notAProperty="x"`)).toThrow(/prop "notAProperty" has no place in the model JSON/);
  });

  it("emit itself stays strict: against the bare sidecar the same TSX is refused (so a sidecar that LOST a key still fails the round trip)", () => {
    const { tsx, sidecar } = emitWith(ACCOUNT_EDIT.page, json(ACCOUNT_EDIT.fixture), "saveButton1", `icon="Atlas_Core.Atlas.checkmark-circle"`);
    expect(() => emit(tsx, JSON.parse(sidecar))).toThrow(/prop "icon" has no place in the model JSON/);
  });
});

describe("PROVEN_OPTIONAL: every entry is a fact about the pulled fixtures", () => {
  const all = new Map<string, Obj>();
  // This app's pages and its corpus folders first, then the shipped stock pages: an entry's witness is
  // a stock module's page, which every app's mirror has in test/suite/S6/fixtures.
  const dirs = [resolve(cfg.uiRoot, "fixtures", "model"), ...cfg.corpusFolders, resolve(cfg.uiRoot, "test", "suite", "S6", "fixtures")];
  for (const dir of dirs.filter((d) => existsSync(d))) {
    for (const f of readdirSync(dir).filter((x) => x.endsWith(".json"))) {
      const page = f.slice(0, -".json".length);
      for (const w of indexWidgets(json(relative(cfg.uiRoot, resolve(dir, f)))).values()) all.set(`${page}:${w.name}`, w.json as Obj);
    }
  }
  /** `Module.Page:widget` names a widget in the fixtures; anything else says why the entry cannot be re-proved here. */
  const WITNESS = /^[A-Za-z0-9_]+\.[A-Za-z0-9_]+:[A-Za-z0-9_]+$/;

  it.for(PROVEN_OPTIONAL.map((k) => [`${k.$Type}${k.widgetId ? ` ${k.widgetId}` : ""} ${k.key}`, k] as const))("%s", ([, k], ctx) => {
    if (!WITNESS.test(k.seen)) {
      // Unverified: the entry is carried from the engine's origin and has no witness in the fixtures. NOT RUN, never a pass.
      expect(k.seen).toMatch(/not re-provable/); // the engine words it "not re-provable from a stock page"
      return notHere(ctx, `PROVEN_OPTIONAL ${k.$Type} ${k.key} has no witness in the fixtures (${k.seen})`);
    }
    const w = all.get(k.seen);
    expect(w, `${k.seen} is a widget in the fixtures`).toBeDefined();
    expect(w!.$Type).toBe(k.$Type);
    if (k.widgetId) expect(w!.widgetId).toBe(k.widgetId);
    expect(k.when(w!), `${k.seen} is in the configuration the entry covers`).toBe(true);
    // the parent object exists and the key does not
    const path = k.key.split("/").filter(Boolean);
    let parent: JsonValue = w!;
    for (const p of path.slice(0, -1)) parent = (parent as Obj)[p]!;
    expect(isPlainObject(parent)).toBe(true);
    expect(path.at(-1)! in (parent as Obj)).toBe(false);
  });
});
