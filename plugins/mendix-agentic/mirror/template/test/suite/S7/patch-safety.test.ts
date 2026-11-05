// @vitest-environment node
/**
 * S7 — `patch` safety (the Gate 3 review of the translator and patch pipeline). Each block is one
 * finding's regression test; each failed before its fix and has a control that still passes:
 *
 *   1   a Data Grid 2 column deleted / swapped in the TSX → refused (was: a replace that corrupted the grid)
 *   2   an <Unmodelled> widget's children reordered → refused (was: NO CHANGE)
 *   6   design-property key order INSIDE a compound value → the proven replace-then-add recipe at
 *       …/designProperties/compound:Spacing
 *   7   a remove / add has NO ledger entry (never the parent list) and a revert op in the file
 *   8   a design-property reorder: ledgerRevert "values-only", and the file's revert restores the order
 *   9   one ledger file per run
 *   10  a write into a pluggable widget's `object` warns to re-read it; the header no longer calls every op proven
 *   11  a write inside a Data Grid 2 item template warns (§4.13)
 *   12  no NUL (or other control) byte in the translator's sources
 *   13  a new button need not copy its sibling's design properties
 *   14  widget names are validated; auto-generated names and referenced names are warned about
 *   16  a TSX of another page is refused
 *   17  renames and new widgets inside a Data Grid 2 column's content work
 *   18  reconcile has no --baseline, and cli.ts no longer says it does
 *   19  the header: one pre-apply read; an add's `after` uses the pre-patch name
 *   20  every remove carries a warning to verify it
 *
 * THE PAGES are the ones the suite ships (../S6/shipped.ts): Account_Overview (a Data grid 2),
 * Account_Edit, Account_New, and FeedbackModule.PopupSuccess (a text with a two-key compound Spacing).
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { clone, deepEqual, type JsonValue } from "../../../translator/ir.ts";
import { runPatch, runReconcile } from "../../../translator/patch/cli.ts";
import { prepareEdit } from "../../../translator/patch/edit.ts";
import { applyOp, applyOps } from "../../../translator/patch/ops.ts";
import { buildPatch, HEADER, type PatchResult } from "../../../translator/patch/patch.ts";
import { getAt, indexWidgets } from "../../../translator/patch/tree.ts";
import { seed } from "../../../translator/seed.ts";
import { unmodelledWithChildrenPage } from "../S6/helpers.ts";
import { ACCOUNT_EDIT, ACCOUNT_NEW, cfg, defs, editAfter, json, leafBlock, OVERVIEW, patchOf, POPUP_SUCCESS, read, tempDir, tsxOf } from "./helpers.ts";

/** A design-property VALUE change outside any slot: the shipped PopupSuccess's text1, Alignment Center → Right. */
const designEdit = () =>
  editAfter(
    tsxOf(POPUP_SUCCESS),
    'name="text1"',
    'designProperties={{ Alignment: "Center", Spacing: { "margin-top": "L", "margin-bottom": "M" } }}',
    'designProperties={{ Alignment: "Right", Spacing: { "margin-top": "L", "margin-bottom": "M" } }}',
  );

/** buildPatch on an in-memory baseline (writes nothing). */
function patchJson(page: string, baseline: JsonValue, tsx: string, renames?: Array<{ from: string; to: string }>, runId?: string): PatchResult {
  return buildPatch({
    page,
    baseline,
    baselineFile: resolve(cfg.uiRoot, "test/suite/S7/(baseline).json"),
    tsx,
    tsxFile: resolve(cfg.uiRoot, "test/suite/S7/(edited).tsx"),
    ...(renames ? { renames } : {}),
    uiRoot: cfg.uiRoot,
    checkout: cfg.checkout,
    ledgerDir: resolve(cfg.uiRoot, "out", "never-written"),
    designDefinitions: defs,
    ...(runId ? { runId } : {}),
  });
}

const seeded = (page: string, baseline: JsonValue) => seed(baseline, { page, designDefinitions: defs }).tsx;

/** Exit 0, and the ops reproduce the edit AND the file's revert gives back the baseline (key order included). */
function provesJson(page: string, baseline: JsonValue, tsx: string, renames?: Array<{ from: string; to: string }>): PatchResult {
  const r = patchJson(page, baseline, tsx, renames);
  expect(r.file.refusals).toEqual([]);
  expect(r.exitCode).toBe(0);
  const e = prepareEdit({ page, baseline, tsx, tsxFile: "x.tsx", designDefinitions: defs, ...(renames ? { renames } : {}) });
  const applied = applyOps(baseline, r.file.pgPatchPage!.patches);
  expect(deepEqual(applied, e.edited!)).toBe(true);
  expect(deepEqual(applyOps(applied, r.file.revert.pgPatchPage!.patches), baseline)).toBe(true);
  return r;
}

const widgetJson = (root: JsonValue, name: string) => getAt(root, indexWidgets(root).get(name)!.pointer) as Record<string, JsonValue>;

/** The [start, end) of the n-th top-level item of the `columns={[` array. */
function columnSpan(tsx: string, n: number): [number, number] {
  let i = tsx.indexOf("columns={[") + "columns={[".length;
  let item = -1;
  let depth = 0;
  let start = -1;
  for (; i < tsx.length; i++) {
    const ch = tsx[i]!;
    if ("{([".includes(ch)) {
      if (depth === 0 && ch === "{" && ++item === n) start = i;
      depth++;
    } else if ("})]".includes(ch)) {
      if (depth === 0) break;
      depth--;
      if (depth === 0 && item === n) {
        let end = i + 1;
        while (/[\s,]/.test(tsx[end]!)) end++;
        return [start, end];
      }
    }
  }
  throw new Error(`no column ${n}`);
}

const GRID = "dataGrid21";
const COLS = 8;

describe("finding 1: a Data Grid 2 column deleted or reordered in the TSX is refused", () => {
  /** The reviewer's baseline: the grid's last column holds no widgets. */
  const lastEmpty = (): JsonValue => {
    const j = clone(json(OVERVIEW.fixture));
    ((widgetJson(j, GRID).object as Record<string, JsonValue>).columns as Array<Record<string, JsonValue>>)[COLS - 1]!.content = [];
    return j;
  };

  it("deleting the last (widget-free) column: refused, no ops (was: exit 0 and ONE replace …/columns/7 with a bare WidgetObject)", () => {
    const base = lastEmpty();
    const tsx = seeded(OVERVIEW.page, base);
    const [a, b] = columnSpan(tsx, COLS - 1);
    const r = patchJson(OVERVIEW.page, base, tsx.slice(0, a) + tsx.slice(b));
    expect([r.exitCode, r.file.status, r.file.ops, r.file.pgPatchPage]).toEqual([1, "refused", [], null]);
    expect(r.file.refusals[0]!.reason).toMatch(/emit refused the TSX: <Datagrid name="dataGrid21">: columns has 7 item\(s\), the model has 8/);
  });

  it("swapping two widget-free columns: refused as a reorder", () => {
    const base = lastEmpty();
    const cols = (widgetJson(base, GRID).object as Record<string, JsonValue>).columns as Array<Record<string, JsonValue>>;
    cols[5]!.filter = [];
    cols[6]!.filter = [];
    const tsx = seeded(OVERVIEW.page, base);
    const [a5, b5] = columnSpan(tsx, 5);
    const [a6, b6] = columnSpan(tsx, 6);
    const swapped = tsx.slice(0, a5) + tsx.slice(a6, b6) + tsx.slice(b5, a6) + tsx.slice(a5, b5) + tsx.slice(b6);
    const r = patchJson(OVERVIEW.page, base, swapped);
    expect(r.exitCode).toBe(1);
    expect(r.file.refusals[0]!.reason).toMatch(/columns\.5 now matches the seed-time columns\.6 .* better than its own/);
  });

  it("CONTROL: a header edited in place is one replace inside the grid's object — with the §4.17 re-read warning (finding 10)", () => {
    const base = lastEmpty();
    const tsx = seeded(OVERVIEW.page, base).replace('header: "Full name",', 'header: "Name",');
    const r = provesJson(OVERVIEW.page, base, tsx);
    expect(r.file.ops.map((o) => [o.op, o.widget, o.property])).toEqual([["replace", GRID, "/object/columns/0/ct:header/t:template/translations/0/text"]]);
    expect(r.file.ops[0]!.warnings!.join("\n")).toMatch(/write into a pluggable widget's `object` .*§4\.17.*re-read "dataGrid21"\/object\/columns\/0/);
  });
});

describe("finding 2: an <Unmodelled> widget's children reordered → refused (was: NO CHANGE)", () => {
  // The marker with nested widgets is SYNTHETIC (test/S6/helpers.ts): a custom widget with a widget
  // id no library will ever have, around two real text boxes.
  const page = "Corpus.unmodelled";

  it("swapping the marker's two children", () => {
    const base = unmodelledWithChildrenPage() as unknown as JsonValue;
    const tsx = seeded(page, base);
    const b1 = leafBlock(tsx, "textBox6");
    const b2 = leafBlock(tsx, "textBox9");
    const swapped = tsx.replace(b1, "@@").replace(b2, b1).replace("@@", b2);
    expect(patchJson(page, base, tsx).file.status).toBe("no-change"); // control
    const r = patchJson(page, base, swapped);
    expect([r.exitCode, r.file.status]).toEqual([1, "refused"]);
    expect(r.file.refusals[0]!.reason).toMatch(/neverModelled1.*children are in another order/);
  });
});

describe("finding 6: key order INSIDE a compound design property (PopupSuccess text1, §4.22)", () => {
  const base = json(POPUP_SUCCESS.fixture);
  const ptr = `${indexWidgets(base).get("text1")!.pointer}/appearance/designProperties`;

  it("the fixture's text1: option:Alignment, then compound:Spacing {margin-top, margin-bottom}", () => {
    expect(getAt(base, ptr)).toEqual({ "option:Alignment": "Center", "compound:Spacing": { "option:margin-top": "L", "option:margin-bottom": "M" } });
  });

  it("the documented fix, generated: model {mb, mt}, TSX {mt, mb} → replace the compound with its first key, then add the rest", () => {
    // a damaged state: margin-bottom before margin-top
    const damaged = clone(base);
    (getAt(damaged, ptr) as Record<string, JsonValue>)["compound:Spacing"] = { "option:margin-bottom": "M", "option:margin-top": "L" };
    const r = provesJson(POPUP_SUCCESS.page, damaged, seeded(POPUP_SUCCESS.page, base));
    expect(r.file.pgPatchPage!.patches).toEqual([
      { op: "replace", path: `${ptr}/compound:Spacing`, value: { "option:margin-top": "L" } },
      { op: "add", path: `${ptr}/compound:Spacing/option:margin-bottom`, value: "M" },
    ]);
    expect(r.file.ops.map((o) => o.property)).toEqual(["/appearance/designProperties/compound:Spacing", "/appearance/designProperties/compound:Spacing/option:margin-bottom"]);
    expect(r.file.ops[0]!.before).toEqual({ "option:margin-bottom": "M", "option:margin-top": "L" });
  });

  it("the reviewer's edit (TSX Spacing keys reordered to {mb, mt}): replace + add at the compound pointer", () => {
    const tsx = seeded(POPUP_SUCCESS.page, base).replace('Spacing: { "margin-top": "L", "margin-bottom": "M" }', 'Spacing: { "margin-bottom": "M", "margin-top": "L" }');
    expect(tsx).not.toBe(seeded(POPUP_SUCCESS.page, base));
    const r = provesJson(POPUP_SUCCESS.page, base, tsx);
    expect(r.file.pgPatchPage!.patches).toEqual([
      { op: "replace", path: `${ptr}/compound:Spacing`, value: { "option:margin-bottom": "M" } },
      { op: "add", path: `${ptr}/compound:Spacing/option:margin-top`, value: "L" },
    ]);
  });

  it("the simulator: a replace keeps a compound's existing keys in place, whether it targets the map or the compound (was: map only)", () => {
    const wanted = { "option:margin-bottom": "M", "option:margin-top": "L" };
    const viaMap = applyOp(base, { op: "replace", path: ptr, value: { "option:Alignment": "Center", "compound:Spacing": wanted } });
    const viaCompound = applyOp(base, { op: "replace", path: `${ptr}/compound:Spacing`, value: wanted });
    for (const out of [viaMap, viaCompound]) expect(Object.keys(getAt(out, `${ptr}/compound:Spacing`) as object)).toEqual(["option:margin-top", "option:margin-bottom"]);
  });
});

describe("finding 7 (+20): a remove has no ledger entry, a revert op in the file, and a warning to verify it", () => {
  const base = json(ACCOUNT_NEW.fixture);
  const tsx0 = tsxOf(ACCOUNT_NEW);

  it("removing textBox7 on Account_New: no ledger command and no value file (was: a before-file of its whole parent list)", () => {
    const tsx = tsx0.replace(leafBlock(tsx0, "textBox7"), "");
    const r = provesJson(ACCOUNT_NEW.page, base, tsx);
    const w = indexWidgets(base).get("textBox7")!;
    expect(r.file.ops.map((o) => [o.op, o.widget, o.path, o.ledgerRevert])).toEqual([["remove", "textBox7", w.pointer, "none"]]);
    expect(r.file.ledger.commands).toEqual([]);
    expect(r.ledgerValues).toEqual([]);
    expect(r.file.revert.ops).toEqual([expect.objectContaining({ n: 1, op: "add", path: w.pointer, value: w.json, undoes: [1], widget: "textBox7" })]);
    const warn = r.file.ops[0]!.warnings!.join("\n");
    expect(warn).toMatch(/`remove` is not a documented proven shape .*re-read the page and confirm "textBox7" is gone/); // finding 20
    expect(warn).toMatch(/structural op: NO ledger entry/);
    expect(r.file.warnings.join("\n")).toMatch(/op 1 \(remove textBox7\): a pg_patch_page `remove` is not a documented proven shape/);
  });

  it("an add: no ledger entry; its revert is a remove", () => {
    const tb = leafBlock(tsx0, "textBox9");
    const added = tsx0.replace(tb, `${tb}\n${tb.replace('name="textBox9"', 'name="txtNewLine"')}`);
    const r = provesJson(ACCOUNT_NEW.page, base, added);
    expect(r.file.ops.map((o) => [o.op, o.ledgerRevert])).toEqual([["add", "none"]]);
    expect(r.file.ledger.commands).toEqual([]);
    expect(r.file.revert.ops.map((o) => [o.op, o.path])).toEqual([["remove", r.file.ops[0]!.path]]);
  });
});

describe("finding 8: a design-property reorder is marked values-only for the ledger, and the file's revert restores the order", () => {
  const base = json(POPUP_SUCCESS.fixture);
  const tsx = seeded(POPUP_SUCCESS.page, base).replace('designProperties={{ Alignment: "Center", Spacing: { "margin-top": "L", "margin-bottom": "M" } }}', 'designProperties={{ Spacing: { "margin-top": "L", "margin-bottom": "M" }, Alignment: "Center" }}');
  const ptr = `${indexWidgets(base).get("text1")!.pointer}/appearance/designProperties`;

  it("page_edit_ledger.py's revert (newest first, replace with the recorded before) would NOT restore the order — so each op says so", () => {
    expect(tsx).not.toBe(seeded(POPUP_SUCCESS.page, base));
    const r = provesJson(POPUP_SUCCESS.page, base, tsx);
    const applied = applyOps(base, r.file.pgPatchPage!.patches);
    expect(Object.keys(getAt(applied, ptr) as object)).toEqual(["compound:Spacing", "option:Alignment"]);
    // what the ledger would do: its record values, reverted newest first by replace
    const values = new Map(r.ledgerValues.map((v) => [v.path, v.value]));
    let back = applied;
    for (const c of [...r.file.ledger.commands].reverse()) back = applyOp(back, { op: "replace", path: c.pointer, value: values.get(c.files.before)! });
    expect(Object.keys(getAt(back, ptr) as object)).toEqual(["compound:Spacing", "option:Alignment"]); // values back, order not
    expect(deepEqual(back, base, false)).toBe(true);
    for (const o of r.file.ops) {
      expect(o.ledgerRevert).toBe("values-only");
      expect(o.warnings!.join("\n")).toMatch(/KEY ORDER: page_edit_ledger\.py `revert` would restore the values but not this order .*`verify` cannot see order/);
    }
    expect(r.file.ledger.limits.join("\n")).toMatch(/`verify` compares with Python dict equality: it cannot see design-property key order/);
    // the file's revert does: the same recipe, reversed
    expect(Object.keys(getAt(applyOps(applied, r.file.revert.pgPatchPage!.patches), ptr) as object)).toEqual(["option:Alignment", "compound:Spacing"]);
  });

  it("CONTROL: a design-property VALUE change is exactly revertible through the ledger", () => {
    const r = provesJson(POPUP_SUCCESS.page, json(POPUP_SUCCESS.fixture), designEdit());
    expect(r.file.ops.map((o) => [o.op, o.ledgerRevert, o.warnings])).toEqual([["replace", "exact", undefined]]);
  });
});

describe("finding 9: one ledger file per run", () => {
  const tsx = tsxOf(ACCOUNT_EDIT).replace('class="alert alert-warning"', 'class="alert alert-danger"');
  it("two runs → two ledger files; a given run id is used verbatim", () => {
    const a = patchOf(ACCOUNT_EDIT.page, ACCOUNT_EDIT.fixture, tsx).file.ledger;
    const b = patchOf(ACCOUNT_EDIT.page, ACCOUNT_EDIT.fixture, tsx).file.ledger;
    expect(a.file).not.toBe(b.file);
    for (const l of [a, b]) expect(l.file).toBe(`.edits/mirror-Administration.Account_Edit-${l.runId}.json`);
    const c = patchJson(ACCOUNT_EDIT.page, json(ACCOUNT_EDIT.fixture), tsx, undefined, "run-42");
    expect(c.file.ledger.file).toBe(".edits/mirror-Administration.Account_Edit-run-42.json");
    expect(c.file.ledger.commands[0]!.argv).toContain(".edits/mirror-Administration.Account_Edit-run-42.json");
  });
});

describe("finding 10: the header no longer calls every op proven", () => {
  it("it says acceptance is not proof, and names the ops that carry warnings", () => {
    const h = HEADER.join("\n");
    expect(h).not.toMatch(/Each op is a pg_patch_page operation of a proven shape/);
    expect(h).toMatch(/ACCEPTING a form is not proof it took effect/);
    expect(h).toMatch(/write into a pluggable widget's `object` .*§4\.17/);
  });

  it("a Data grid 2's own property (dataGrid21 pageSize) → the §4.17 re-read warning on that op", () => {
    const tsx = editAfter(tsxOf(OVERVIEW), 'name="dataGrid21"', "pageSize={20}", "pageSize={10}");
    const r = provesJson(OVERVIEW.page, json(OVERVIEW.fixture), tsx);
    expect(r.file.ops.map((o) => [o.op, o.widget, o.property])).toEqual([["replace", "dataGrid21", "/object/pageSize"]]);
    expect(r.file.ops[0]!.warnings!.join("\n")).toMatch(/re-read "dataGrid21"\/object\/pageSize and confirm it holds the new value/);
  });
});

describe("finding 11: a write inside an item template carries the §4.13 warning", () => {
  it("a class inside a Data Grid 2 column's content", () => {
    const dash = tsxOf(OVERVIEW);
    const tsx = dash.replace(/(name="actionButton3"[\s\S]*?)(tabIndex=\{0\})/, '$1class="btn-extra" $2');
    const grid = provesJson(OVERVIEW.page, json(OVERVIEW.fixture), tsx);
    expect(grid.file.ops[0]!.warnings!.join("\n")).toMatch(/inside Data Grid 2 dataGrid21's column content/);
  });

  it("CONTROL: the same kind of write outside any template carries no such warning", () => {
    const r = provesJson(POPUP_SUCCESS.page, json(POPUP_SUCCESS.fixture), designEdit());
    expect(r.file.ops[0]!.warnings).toBeUndefined();
  });
});

describe("finding 12: the translator's sources are text", () => {
  it("no NUL or other control byte (bar tab / LF / CR) in any translator/**/*.ts — ops.ts had two NULs, so git saw it as binary", () => {
    const bad: string[] = [];
    const walk = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = resolve(dir, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (p.endsWith(".ts")) {
          const b = readFileSync(p);
          const n = b.filter((x) => x < 9 || (x > 10 && x < 13) || (x > 13 && x < 32)).length;
          if (n) bad.push(`${p}: ${n}`);
        }
      }
    };
    walk(resolve(cfg.uiRoot, "translator"));
    expect(bad).toEqual([]);
  });
});

describe("finding 13: a new widget need not copy its sibling's design properties or visibility settings", () => {
  // Account_Edit's microflowTrigger1 (an ActionButton) has design properties AND a visibility condition.
  const page = tsxOf(ACCOUNT_EDIT);
  const original = leafBlock(page, "microflowTrigger1");
  const copyOf = original.replace('name="microflowTrigger1"', 'name="btnNewOne"');
  const withCopy = (el: string) => page.replace(original, `${original}\n${el}`);
  const stripped = copyOf.replace(/\s*designProperties=\{\{[^\n]*\}\}/, "").replace(/\s*visible="[^"]*"/, "");

  it("a new ActionButton beside microflowTrigger1 WITHOUT designProperties or visibility → one add (was: refused for lacking option:Spacing)", () => {
    expect(stripped).not.toBe(copyOf);
    const r = provesJson(ACCOUNT_EDIT.page, json(ACCOUNT_EDIT.fixture), withCopy(stripped));
    expect(r.file.ops.map((o) => [o.op, o.widget])).toEqual([["add", "btnNewOne"]]);
    expect((r.file.ops[0]!.value as Record<string, Record<string, JsonValue>>).appearance!.designProperties).toEqual({});
  });

  it("CONTROL: a model key the TSX does not give is still refused", () => {
    const noRender = stripped.replace(/\s*renderType="[^"]*"/, "");
    expect(noRender).not.toBe(stripped);
    const r = patchJson(ACCOUNT_EDIT.page, json(ACCOUNT_EDIT.fixture), withCopy(noRender));
    expect(r.exitCode).toBe(1);
    expect(r.file.refusals[0]!.reason).toMatch(/lacks model properties its type has .*\/renderType/);
  });

  it("finding 14: a new name that is not a widget name is refused; an auto-generated one is warned about", () => {
    const bad = patchJson(ACCOUNT_EDIT.page, json(ACCOUNT_EDIT.fixture), withCopy(stripped.replace("btnNewOne", "btn-new one")));
    expect(bad.exitCode).toBe(1);
    expect(bad.file.refusals[0]).toMatchObject({ widget: "btn-new one", reason: expect.stringMatching(/"btn-new one" is not a widget name/) });
    const auto = provesJson(ACCOUNT_EDIT.page, json(ACCOUNT_EDIT.fixture), withCopy(stripped.replace("btnNewOne", "actionButton99")));
    expect(auto.file.warnings.join("\n")).toMatch(/new widget "actionButton99" has a name in Studio Pro's auto-generated form/);
    const good = provesJson(ACCOUNT_EDIT.page, json(ACCOUNT_EDIT.fixture), withCopy(stripped));
    expect(good.file.warnings.join("\n")).not.toMatch(/auto-generated/);
  });
});

describe("finding 14: renames — the name is validated, and references to it are warned about", () => {
  /** Account_Edit with label4's dynamic classes naming $dataView1 (as a dashboard's classes name its data view). */
  const referencing = () => {
    const base = clone(json(ACCOUNT_EDIT.fixture));
    (widgetJson(base, "label4").appearance as Record<string, JsonValue>).dynamicClasses = "if $dataView1/IsLocalUser then 'muted' else ''";
    return base;
  };

  it("--rename to a non-name: refused by buildPatch (exit 1) and by the CLI (usage, exit 2)", async () => {
    const r = patchJson(ACCOUNT_EDIT.page, json(ACCOUNT_EDIT.fixture), tsxOf(ACCOUNT_EDIT).replace('name="label4"', 'name="lbl-x"'), [{ from: "label4", to: "lbl-x" }]);
    expect(r.exitCode).toBe(1);
    expect(r.file.refusals[0]!.reason).toMatch(/"lbl-x" is not a widget name/);
    const log: string[] = [];
    const dir = tempDir("rename-cli");
    const tsxFile = resolve(dir, "AccountEdit.tsx");
    writeFileSync(tsxFile, tsxOf(ACCOUNT_EDIT));
    expect(await runPatch([ACCOUNT_EDIT.page, "--baseline", resolve(cfg.uiRoot, ACCOUNT_EDIT.fixture), "--tsx", tsxFile, "--rename", "label4=lbl-x", "--out", resolve(dir, "p.json")], (s) => log.push(s))).toBe(2);
    expect(log.join("\n")).toMatch(/"lbl-x" is not a widget name/);
  });

  it("renaming dataView1, which `$dataView1` expressions name: the rename op warns about the reference", () => {
    const base = referencing();
    const r = provesJson(ACCOUNT_EDIT.page, base, seeded(ACCOUNT_EDIT.page, base).replace('name="dataView1"', 'name="dvAccount"'), [{ from: "dataView1", to: "dvAccount" }]);
    expect(r.file.ops.map((o) => [o.op, o.property, o.value])).toEqual([["replace", "/name", "dvAccount"]]);
    expect(r.file.ops[0]!.warnings!.join("\n")).toMatch(/"dataView1" is named elsewhere on the page — 6 reference\(s\) \(expression at .*dynamicClasses; variable at .*sourceVariable\/widget/);
  });

  it("removing a widget named from OUTSIDE its subtree warns; a widget no one names does not", () => {
    const base = clone(json(ACCOUNT_NEW.fixture));
    // a text box outside textBox6 names textBox6 in an expression
    (widgetJson(base, "textBox9").appearance as Record<string, JsonValue>).dynamicClasses = "if $textBox6/Name then 'muted' else ''";
    const tsx = seeded(ACCOUNT_NEW.page, base);
    const r = provesJson(ACCOUNT_NEW.page, base, tsx.replace(leafBlock(tsx, "textBox6"), ""));
    expect(r.file.ops.map((o) => [o.op, o.widget])).toEqual([["remove", "textBox6"]]);
    expect(r.file.ops[0]!.warnings!.join("\n")).toMatch(/removing "textBox6" leaves 1 reference\(s\) to "textBox6" dangling \(expression at .*dynamicClasses\)/);
    const quiet = provesJson(ACCOUNT_NEW.page, base, tsx.replace(leafBlock(tsx, "textBox7"), ""));
    expect(quiet.file.ops[0]!.warnings!.join("\n")).not.toMatch(/dangling/);
  });
});

describe("finding 16: a TSX of another page is refused", () => {
  it("Account_Edit's TSX patched as Account_New", () => {
    const r = patchOf(ACCOUNT_NEW.page, ACCOUNT_NEW.fixture, tsxOf(ACCOUNT_EDIT));
    expect(r.exitCode).toBe(1);
    expect(r.file.refusals).toEqual([expect.objectContaining({ widget: "$page", reason: expect.stringMatching(/the TSX is <MirrorRuntime page="Administration\.Account_Edit">, not the page being patched \(Administration\.Account_New\)/) })]);
  });
});

describe("finding 17: renames and new widgets inside a Data Grid 2 column's content", () => {
  const po = tsxOf(OVERVIEW);
  const base = json(OVERVIEW.fixture);

  it("--rename actionButton3=btnEditRow → one replace of /name (was: refused, \"the TSX has 0 elements named\")", () => {
    const r = provesJson(OVERVIEW.page, base, po.replace('name="actionButton3"', 'name="btnEditRow"'), [{ from: "actionButton3", to: "btnEditRow" }]);
    expect(r.file.ops.map((o) => [o.op, o.widget, o.property, o.value])).toEqual([["replace", "actionButton3", "/name", "btnEditRow"]]);
  });

  it("a new button inside a column's content → one add into that content list (was: refused, the sidecar has no entry)", () => {
    const sibling = leafBlock(po, "actionButton3");
    const fresh = sibling.replace('name="actionButton3"', 'name="btnNewCell"').replace(/\s*designProperties=\{\{[^\n]*\}\}/, "");
    const tsx = po.replace(sibling, `${sibling}\n${fresh}`);
    expect(tsx).not.toBe(po);
    const r = provesJson(OVERVIEW.page, base, tsx);
    expect(r.file.ops.map((o) => [o.op, o.widget, o.parent])).toEqual([["add", "btnNewCell", expect.objectContaining({ after: "actionButton3" })]]);
    expect(r.file.ops[0]!.warnings!.join("\n")).toMatch(/inside Data Grid 2 dataGrid21's column content/);
  });
});

describe("finding 18: reconcile has no --baseline", () => {
  it("the parser refuses it (usage, exit 2), and cli.ts's header no longer claims it", async () => {
    const log: string[] = [];
    expect(await runReconcile(["Sample.Page", "--baseline", "fixtures/model/Sample.Page.json"], (s) => log.push(s))).toBe(2);
    expect(log[0]).toBe("unknown option --baseline");
    const header = read("translator/patch/cli.ts").split("*/")[0]!;
    expect(header).not.toMatch(/`reconcile` on a page\s+\* outside the registry need --baseline/);
    expect(header).toMatch(/`reconcile` and `stale` take registry pages only/);
  });
});

describe("finding 19: everything is resolved against ONE read taken before the patch", () => {
  it("the header says so; an add after a widget renamed in the same patch names it by its PRE-patch name", () => {
    expect(HEADER.join("\n")).toMatch(/ONE READ, BEFORE ANYTHING IS APPLIED.*PRE-PATCH names.*Never re-resolve a later op against a read taken mid-patch/s);
    const base = tsxOf(ACCOUNT_NEW);
    const tb = leafBlock(base, "textBox9");
    const renamed = tb.replace('name="textBox9"', 'name="textBoxRenamed"');
    const tsx = base.replace(tb, `${renamed}\n${tb.replace('name="textBox9"', 'name="txtNewLine"')}`);
    const r = provesJson(ACCOUNT_NEW.page, json(ACCOUNT_NEW.fixture), tsx, [{ from: "textBox9", to: "textBoxRenamed" }]);
    expect(r.file.ops.map((o) => o.op)).toEqual(["replace", "add"]);
    expect(r.file.ops[1]!.parent).toMatchObject({ after: "textBox9" });
    expect(r.file.ops[1]!.resolve).toMatch(/names as they are BEFORE this patch/);
  });
});
