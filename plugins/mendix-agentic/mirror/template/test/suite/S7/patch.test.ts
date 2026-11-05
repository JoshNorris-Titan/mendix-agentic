// @vitest-environment node
/**
 * S7 — `patch`: a TSX edit → a dry-run pg_patch_page file. Nothing here calls the model.
 *
 *   acceptance 1  one class changed in a page's TSX → exactly ONE `replace`, on that widget's
 *                 /appearance/class, with its name, its seed-time pointer and ONE ledger command in
 *                 page_edit_ledger.py's real `record` CLI (its argparse, read from the checkout's
 *                 tools/page_edit_ledger.py — the script is never run; NOT RUN when this checkout
 *                 has no tools/ folder);
 *   no change     the committed pages → an empty op list, exit 0, and the file says so;
 *   op shapes     remove / add / rename / caption / design-property key order, each proven by
 *                 applying the ops to the baseline in order and getting the edit back exactly;
 *   refusals      moves, reorders, a dropped model property, a new widget with no honest template
 *                 → exit 1, no ops;
 *   acceptance 6  a design-property op inside a custom-widget slot (Account_Overview's Data grid 2)
 *                 is refused — with controls: the same op outside any slot, and a class change
 *                 inside the slot, are emitted.
 *
 * THE PAGES are the ones the suite ships (../S6/shipped.ts): Account_Edit (a label with a class, a
 * spaced button), Account_New (a data view inside a data view), Account_Overview (a Data grid 2),
 * PopupSuccess (a text with design properties) — and this app's own mirrored pages, for the registry,
 * the provenance of a pulled fixture and the no-change check.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { deepEqual, type JsonValue } from "../../../translator/ir.ts";
import { runPatch } from "../../../translator/patch/cli.ts";
import { prepareEdit } from "../../../translator/patch/edit.ts";
import { applyOp, applyOps, designPropertyOps, OpError } from "../../../translator/patch/ops.ts";
import { HEADER, type PatchFile } from "../../../translator/patch/patch.ts";
import { readFixtureProvenance } from "../../../translator/patch/provenance.ts";
import { UI_ROOT } from "../../../src/config.ts";
import { getAt, indexWidgets } from "../../../translator/patch/tree.ts";
import { seed } from "../../../translator/seed.ts";
import { notHere } from "../support/not-here.ts";
import { ACCOUNT_EDIT, ACCOUNT_NEW, cfg, defs, editAfter, json, leafBlock, mirroredWithFixture, NO_MIRRORED_PAGE, OVERVIEW, patchOf, POPUP_SUCCESS, tempDir, tsxOf } from "./helpers.ts";

/** The shipped PopupSuccess's text1: a design-property change outside any slot (its Alignment, Center → Right). */
const DESIGN = POPUP_SUCCESS;
const DP_BEFORE = 'designProperties={{ Alignment: "Center", Spacing: { "margin-top": "L", "margin-bottom": "M" } }}';
const DP_AFTER = 'designProperties={{ Alignment: "Right", Spacing: { "margin-top": "L", "margin-bottom": "M" } }}';
const DP_MODEL_BEFORE = { "option:Alignment": "Center", "compound:Spacing": { "option:margin-top": "L", "option:margin-bottom": "M" } };
const DP_MODEL_AFTER = { "option:Alignment": "Right", "compound:Spacing": { "option:margin-top": "L", "option:margin-bottom": "M" } };
const designEdit = () => editAfter(tsxOf(DESIGN), 'name="text1"', DP_BEFORE, DP_AFTER);

/** This app's first mirrored page with a fixture (a registry page), or undefined. */
const APP_PAGE = mirroredWithFixture()[0];

const edit = tsxOf(ACCOUNT_EDIT);
const baseline = json(ACCOUNT_EDIT.fixture);
const index = indexWidgets(baseline);

/** Account_Edit's tsx with label4's class changed — the acceptance-1 edit. */
const oneClass = edit.replace('class="alert alert-warning"', 'class="alert alert-danger"');

/** The checkout's page_edit_ledger.py, when it has one (some model checkouts carry one; this app's does not). */
const LEDGER_SCRIPT = resolve(cfg.checkout, "tools", "page_edit_ledger.py");

/** page_edit_ledger.py's `record` subcommand: its flags and the required ones, from its argparse source. */
function ledgerRecordCli(): { flags: Set<string>; required: string[] } {
  const src = readFileSync(LEDGER_SCRIPT, "utf8");
  const block = /r = sub\.add_parser\("record"\)([\s\S]*?)\n\n/.exec(src)?.[1];
  if (!block) throw new Error("cannot find the record subparser in tools/page_edit_ledger.py");
  const flags = new Set<string>();
  const required: string[] = [];
  for (const m of block.matchAll(/r\.add_argument\("(--[a-z-]+)"([^)]*)\)/g)) {
    flags.add(m[1]!);
    if (/required=True/.test(m[2]!)) required.push(m[1]!);
  }
  return { flags, required };
}

/** The emitted JSON the ops must reproduce. */
function editedOf(page: string, fixture: string, tsx: string, renames?: Array<{ from: string; to: string }>): JsonValue {
  const e = prepareEdit({ page, baseline: json(fixture), tsx, tsxFile: "x.tsx", designDefinitions: defs, ...(renames ? { renames } : {}) });
  expect(e.refusals).toEqual([]);
  return e.edited!;
}

describe("acceptance 1: one class changed → exactly one replace on that widget's appearance/class", () => {
  it("one replace op with the widget's name, its seed-time pointer, before and after", () => {
    expect(oneClass).not.toBe(edit);
    const r = patchOf(ACCOUNT_EDIT.page, ACCOUNT_EDIT.fixture, oneClass);
    expect(r.exitCode).toBe(0);
    expect(r.file.status).toBe("ops");
    expect(r.file.refusals).toEqual([]);
    expect(r.file.ops).toHaveLength(1);
    const op = r.file.ops[0]!;
    const pointer = `${index.get("label4")!.pointer}/appearance/class`;
    expect(op).toMatchObject({ n: 1, op: "replace", path: pointer, seedPointer: pointer, widget: "label4", property: "/appearance/class", before: "alert alert-warning", value: "alert alert-danger" });
    // the pointer is valid at seed time: it addresses exactly the before-value in the fixture
    expect(getAt(baseline, pointer)).toBe("alert alert-warning");
    expect(op.resolve).toContain('"label4" by name');
    // exactly what pg_patch_page takes
    expect(r.file.pgPatchPage).toEqual({ moduleName: "Administration", pageName: "Account_Edit", patches: [{ op: "replace", path: pointer, value: "alert alert-danger" }] });
  });

  it("one ledger command, in page_edit_ledger.py's real `record` CLI, recording that before-value", (ctx) => {
    if (!existsSync(LEDGER_SCRIPT)) return notHere(ctx, "this checkout has no tools/page_edit_ledger.py");
    const r = patchOf(ACCOUNT_EDIT.page, ACCOUNT_EDIT.fixture, oneClass);
    const c = r.file.ledger.commands[0]!;
    const { flags, required } = ledgerRecordCli();
    expect(required.sort()).toEqual(["--ledger", "--page", "--pointer"]);
    const used = c.argv.filter((a) => a.startsWith("--"));
    for (const f of used) expect(flags, `${f} is a flag of page_edit_ledger.py record`).toContain(f);
    for (const f of required) expect(used).toContain(f);
  });

  it("one ledger command: the `record` argv the file carries, its shell-safe forms, and the before/after values", () => {
    const r = patchOf(ACCOUNT_EDIT.page, ACCOUNT_EDIT.fixture, oneClass);
    expect(r.file.ledger.commands).toHaveLength(1);
    const c = r.file.ledger.commands[0]!;
    expect(c.argv.slice(0, 3)).toEqual(["python", "tools/page_edit_ledger.py", "record"]);
    const arg = (f: string) => c.argv[c.argv.indexOf(f) + 1];
    expect(arg("--page")).toBe("Administration.Account_Edit");
    expect(arg("--pointer")).toBe(r.file.ops[0]!.path);
    expect(arg("--pointer")!.startsWith("/")).toBe(true); // check_pointer() would refuse anything else
    // one ledger file PER RUN (Gate 3 finding 9): reverting it undoes this patch only
    expect(arg("--ledger")).toBe(r.file.ledger.file);
    expect(arg("--ledger")).toMatch(/^\.edits\/mirror-Administration\.Account_Edit-\d{8}T\d{9}Z-[0-9a-f]{4}\.json$/);
    expect(r.file.ops[0]!.ledgerRevert).toBe("exact");
    expect(c.cwd).toBe(cfg.checkout);
    // the before/after files (shell-safe forms): what they will contain
    const values = new Map(r.ledgerValues.map((v) => [v.path, v.value]));
    expect(values.get(arg("--before-file")!)).toBe("alert alert-warning");
    expect(values.get(arg("--after-file")!)).toBe("alert alert-danger");
    expect(c.bash.startsWith("MSYS_NO_PATHCONV=1 python tools/page_edit_ledger.py record ")).toBe(true);
    expect(c.powershell).not.toMatch(/--(before|after) /); // never inline JSON (PowerShell 5.1 strips its quotes)
  });

  it("the file carries the page, the header, and a readable summary (and says the baseline is not a pulled fixture)", () => {
    const f = patchOf(ACCOUNT_EDIT.page, ACCOUNT_EDIT.fixture, oneClass).file;
    expect(f.page).toBe("Administration.Account_Edit");
    expect(f.baseline.file).toBe(ACCOUNT_EDIT.fixture);
    expect(f.notes.join("\n")).toMatch(/the baseline is not a pulled fixture/);
    expect(f.header).toEqual([...HEADER]);
    expect(f.header.join(" ")).toMatch(/RE-RESOLVE EVERY POINTER BY WIDGET NAME/);
    expect(f.summary).toEqual(["1 op(s), 1 ledger command(s) — apply in order, after a fresh pg_read_page:", '1. replace label4/appearance/class: "alert alert-warning" → "alert alert-danger"']);
  });

  it("a PULLED fixture's patch file carries the baseline's provenance (a page of this app)", (ctx) => {
    // What this asserts is that the patch file CARRIES the provenance of fixtures/SOURCE.md — not
    // that the baseline is from any particular day (a legitimate re-pull must not fail it).
    if (!APP_PAGE) return notHere(ctx, NO_MIRRORED_PAGE);
    if (!existsSync(resolve(cfg.uiRoot, "fixtures", "SOURCE.md"))) return notHere(ctx, "the app has no fixtures/SOURCE.md (no pull has been recorded)");
    const fixture = `fixtures/model/${APP_PAGE}.json`;
    const f = patchOf(APP_PAGE, fixture, seed(json(fixture), { page: APP_PAGE, designDefinitions: defs }).tsx).file;
    expect(f.baseline.file).toBe(fixture);
    const current = readFixtureProvenance(UI_ROOT);
    expect(f.baseline.provenance).toMatchObject({ head: current.head, mprMtime: current.mprMtime, compiledCssMtime: current.compiledCssMtime, problems: [] });
    expect(current.head).toMatch(/^[0-9a-f]{40}$/);
    expect(current.mprMtime).toMatch(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/);
    expect(current.compiledCssMtime).toMatch(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/);
  });

  it("through the CLI: writes out the patch file and the ledger's value files, exit 0 (a page outside the registry: --baseline and --tsx)", async () => {
    const dir = tempDir("patch-cli");
    const tsx = resolve(dir, "PopupSuccess.tsx");
    writeFileSync(tsx, designEdit());
    const out = resolve(dir, `${DESIGN.page}.json`);
    const log: string[] = [];
    expect(await runPatch([DESIGN.page, "--baseline", resolve(cfg.uiRoot, DESIGN.fixture), "--tsx", tsx, "--out", out], (s) => log.push(s))).toBe(0);
    const f = JSON.parse(readFileSync(out, "utf8")) as PatchFile;
    expect(f.ops.map((o) => [o.op, o.widget, o.property])).toEqual([["replace", "text1", "/appearance/designProperties"]]);
    expect(JSON.parse(readFileSync(resolve(dir, `${DESIGN.page}.ledger`, "op-01.before.json"), "utf8"))).toEqual(DP_MODEL_BEFORE);
    expect(JSON.parse(readFileSync(resolve(dir, `${DESIGN.page}.ledger`, "op-01.after.json"), "utf8"))).toEqual(DP_MODEL_AFTER);
    expect(log.join("\n")).toContain("nothing was applied");
  });
});

describe("no change → an empty op list, exit 0, and the file says so", () => {
  for (const p of [ACCOUNT_EDIT, ACCOUNT_NEW, OVERVIEW, POPUP_SUCCESS, ...mirroredWithFixture().map((page) => ({ page, fixture: `fixtures/model/${page}.json` }))]) {
    it(`${p.page} (its own seeded page)`, () => {
      const r = patchOf(p.page, p.fixture, tsxOf(p));
      expect(r.exitCode).toBe(0);
      expect(r.file.status).toBe("no-change");
      expect(r.file.ops).toEqual([]);
      expect(r.file.pgPatchPage).toBeNull();
      expect(r.file.summary[0]).toMatch(/^NO CHANGE/);
      expect(r.file.ledger.commands).toEqual([]);
    });
  }

  it("through the CLI, a registry page (named by its short name) given its own seeded TSX: status no-change, no ledger folder", async (ctx) => {
    if (!APP_PAGE) return notHere(ctx, NO_MIRRORED_PAGE);
    const dir = tempDir("nochange");
    const tsx = resolve(dir, "Page.tsx");
    writeFileSync(tsx, tsxOf({ page: APP_PAGE, fixture: `fixtures/model/${APP_PAGE}.json` }));
    const out = resolve(dir, "out.json");
    expect(await runPatch([APP_PAGE.split(".")[1]!, "--tsx", tsx, "--out", out], () => {})).toBe(0);
    const f = JSON.parse(readFileSync(out, "utf8")) as PatchFile;
    expect(f.page).toBe(APP_PAGE);
    expect(f.status).toBe("no-change");
    expect(existsSync(resolve(dir, "out.ledger"))).toBe(false);
  });
});

describe("op shapes: each patch, applied to the baseline in order, gives back exactly the edit", () => {
  const NEW = tsxOf(ACCOUNT_NEW);
  const newBaseline = json(ACCOUNT_NEW.fixture);
  const newIndex = indexWidgets(newBaseline);
  const proves = (p: { page: string; fixture: string }, tsx: string, renames?: Array<{ from: string; to: string }>) => {
    const r = patchOf(p.page, p.fixture, tsx, renames);
    expect(r.file.refusals).toEqual([]);
    expect(r.exitCode).toBe(0);
    const applied = applyOps(json(p.fixture), r.file.pgPatchPage!.patches);
    expect(deepEqual(applied, editedOf(p.page, p.fixture, tsx, renames))).toBe(true);
    // one record per REPLACE; structural ops (a widget's remove / add) have none (Gate 3 finding 7)
    const structural = (o: (typeof r.file.ops)[number]) => o.op === "remove" || (o.op === "add" && o.parent !== undefined);
    expect(r.file.ledger.commands.map((c) => c.op)).toEqual(r.file.ops.filter((o) => !structural(o)).map((o) => o.n));
    for (const o of r.file.ops) if (structural(o)) expect(o.ledgerRevert).toBe("none");
    // the file's own revert gives back the baseline exactly, key order included
    expect(deepEqual(applyOps(applied, r.file.revert.pgPatchPage!.patches), json(p.fixture))).toBe(true);
    return r.file;
  };

  it("a caption: the narrowest path (the en_US translation's text), not the widget", () => {
    const f = proves(ACCOUNT_EDIT, edit.replace(/Save\n/, "Save changes\n"));
    expect(f.ops.map((o) => [o.op, o.widget, o.property, o.value])).toEqual([["replace", "saveButton1", "/ct:caption/t:template/translations/0/text", "Save changes"]]);
  });

  it("two removes from one list: last in the document first; NO ledger entry (never the parent list) — the file's revert adds each back with its JSON", () => {
    const tsx = NEW.replace(leafBlock(NEW, "checkBox1"), "").replace(leafBlock(NEW, "checkBox2"), "");
    const f = proves(ACCOUNT_NEW, tsx);
    expect(f.ops.map((o) => [o.op, o.widget, o.path])).toEqual([
      ["remove", "checkBox2", newIndex.get("checkBox2")!.pointer],
      ["remove", "checkBox1", newIndex.get("checkBox1")!.pointer],
    ]);
    // Gate 3 finding 7: page_edit_ledger.py can only replace, so recording the parent list would make
    // a revert rewrite every sibling — structural ops get no ledger entry and no value files at all
    expect(f.ledger.commands).toEqual([]);
    expect(patchOf(ACCOUNT_NEW.page, ACCOUNT_NEW.fixture, tsx).ledgerValues).toEqual([]);
    expect(f.ops.map((o) => o.ledgerRevert)).toEqual(["none", "none"]);
    for (const o of f.ops) expect(o.warnings!.join("\n")).toMatch(/structural op: NO ledger entry/);
    // the revert: first-removed last, each an `add` at its old place with its baseline JSON
    expect(f.revert.ops.map((o) => [o.op, o.widget, o.path, o.undoes])).toEqual([
      ["add", "checkBox1", newIndex.get("checkBox1")!.pointer, [2]],
      ["add", "checkBox2", newIndex.get("checkBox2")!.pointer, [1]],
    ]);
    expect(f.revert.ops[0]!.value).toEqual(newIndex.get("checkBox1")!.json);
    expect(f.revert.ops[1]!.value).toEqual(newIndex.get("checkBox2")!.json);
    expect(f.warnings.join("\n")).toMatch(/op\(s\) 1, 2 cannot be undone through page_edit_ledger\.py/);
  });

  it("an added widget: its full JSON, shaped from a sibling of the same type, anchored after its predecessor by name", () => {
    const tb = leafBlock(NEW, "textBox9");
    const tsx = NEW.replace(tb, `${tb}\n${tb.replace('name="textBox9"', 'name="txtNewLine"')}`);
    const f = proves(ACCOUNT_NEW, tsx);
    expect(f.ops).toHaveLength(1);
    const op = f.ops[0]!;
    expect(op).toMatchObject({ op: "add", widget: "txtNewLine", parent: { widget: "dataView1", list: "dataView1/widgets", after: "textBox9" } });
    expect(op.seedPointer).toBe(newIndex.get("textBox9")!.arrayPointer);
    expect(Object.keys(op.value as object)).toEqual(Object.keys(newIndex.get("textBox9")!.json)); // the proven pg_read_page shape
    expect(f.notes.join("\n")).toContain("new widget txtNewLine (<TextBox>): model shape from textBox");
  });

  it("a rename with --rename: one replace of /name (without it: remove + add, and a note)", () => {
    const tsx = NEW.replace('name="textBox9"', 'name="textBoxRenamed"');
    const f = proves(ACCOUNT_NEW, tsx, [{ from: "textBox9", to: "textBoxRenamed" }]);
    expect(f.ops.map((o) => [o.op, o.path, o.value])).toEqual([["replace", `${newIndex.get("textBox9")!.pointer}/name`, "textBoxRenamed"]]);
    const g = proves(ACCOUNT_NEW, tsx);
    expect(g.ops.map((o) => o.op)).toEqual(["remove", "add"]);
    expect(g.notes.join("\n")).toContain("--rename textBox9=textBoxRenamed");
  });

  it("design properties: a replace of the map; when a new key must come first, replace + add (a replace keeps existing keys in place, §4.22)", () => {
    const simple = proves(DESIGN, designEdit());
    expect(simple.ops.map((o) => [o.op, o.widget, o.property, o.value])).toEqual([["replace", "text1", "/appearance/designProperties", DP_MODEL_AFTER]]);

    // microflowTrigger1 has {Spacing}; the TSX puts a new key FIRST
    const tsx = editAfter(edit, 'name="microflowTrigger1"', 'designProperties={{ Spacing: { "margin-bottom": "M" } }}', 'designProperties={{ Size: "Large", Spacing: { "margin-bottom": "M" } }}');
    const f = proves(ACCOUNT_EDIT, tsx);
    const ptr = `${index.get("microflowTrigger1")!.pointer}/appearance/designProperties`;
    expect(f.ops.map((o) => [o.op, o.path, o.value])).toEqual([
      ["replace", ptr, { "option:Size": "Large" }],
      ["add", `${ptr}/compound:Spacing`, { "option:margin-bottom": "M" }],
    ]);
    // the control: ONE naive replace would leave Spacing first — the order the compiled classes follow
    const naive = applyOp(baseline, { op: "replace", path: ptr, value: { "option:Size": "Large", "compound:Spacing": { "option:margin-bottom": "M" } } });
    expect(Object.keys(getAt(naive, ptr) as object)).toEqual(["compound:Spacing", "option:Size"]);
    expect(designPropertyOps(ptr, { "option:Size": "Large" }, { "option:Size": "Small" })).toHaveLength(1);
  });

  it("never a root replace: the simulator refuses path \"\"", () => {
    expect(() => applyOp(baseline, { op: "replace", path: "", value: {} })).toThrow(OpError);
  });
});

describe("refusals: exit 1, no ops, a reason and a fix", () => {
  const NEW = tsxOf(ACCOUNT_NEW);
  const refused = (tsx: string, p: { page: string; fixture: string } = ACCOUNT_NEW) => {
    const r = patchOf(p.page, p.fixture, tsx);
    expect(r.exitCode).toBe(1);
    expect(r.file.status).toBe("refused");
    expect(r.file.ops).toEqual([]);
    expect(r.file.pgPatchPage).toBeNull();
    expect(r.file.ledger.commands).toEqual([]);
    return r.file.refusals;
  };

  it("a reorder (pg_patch_page has no move)", () => {
    const a = leafBlock(NEW, "textBox6");
    const b = leafBlock(NEW, "textBox9");
    const refusals = refused(NEW.replace(a, "@@A@@").replace(b, a).replace("@@A@@", b));
    expect(refusals.map((x) => x.widget)).toEqual(["textBox6"]);
    expect(refusals[0]!.reason).toMatch(/^moved reordered within dataView1\/widgets/);
  });

  it("a move into another container", () => {
    const tb = leafBlock(NEW, "textBox5");
    const moved = NEW.replace(tb, "");
    const anchor = leafBlock(NEW, "textBox6");
    const refusals = refused(moved.replace(anchor, `${tb}\n${anchor}`));
    expect(refusals.map((x) => x.widget)).toEqual(["textBox5"]);
    expect(refusals[0]!.reason).toContain("moved from dataView2/widgets to dataView1/widgets");
  });

  it("TSX that does not parse", () => {
    expect(refused(NEW.replace('<TextBox\n', "<TextBox ="))[0]!.reason).toMatch(/^the TSX does not parse as a page/);
  });

  it("a model property the TSX no longer gives", () => {
    const tb = leafBlock(NEW, "textBox6");
    const refusals = refused(NEW.replace(tb, tb.replace(/\s*editable="Always"/, "")));
    expect(refusals).toEqual([{ widget: "textBox6", reason: expect.stringContaining('no longer gives model property "editable"'), fix: 'put the prop back (baseline: editable = "Always")' }]);
  });

  it("a new widget missing model values its type has (a patch file does not guess them)", () => {
    const tb = leafBlock(NEW, "textBox9");
    const bare = tb.replace('name="textBox9"', 'name="txtNewLine"').replace(/\s*maxLengthCode=\{-1\}/, "");
    const refusals = refused(NEW.replace(tb, `${tb}\n${bare}`));
    expect(refusals[0]!.reason).toContain("/maxLengthCode");
  });

  it("a new <Unmodelled> widget (its whole JSON would be another widget's)", () => {
    const tb = leafBlock(NEW, "textBox9");
    const refusals = refused(NEW.replace(tb, `${tb}\n<Unmodelled type="Pages$SnippetCallWidget" name="snippetCallNew" />`));
    expect(refusals[0]!.reason).toContain("a new <Unmodelled> widget has no template of its own");
  });

  it("an unknown prop (emit refuses what the model JSON would lose)", () => {
    expect(refused(NEW.replace('name="textBox6"', 'name="textBox6" colour="red"'))[0]!.reason).toMatch(/emit refused the TSX: .*prop "colour" has no place in the model JSON/);
  });
});

describe("acceptance 6: a design-property op inside a custom-widget slot is refused (Account_Overview's Data grid 2)", () => {
  const dash = tsxOf(OVERVIEW);
  const dashIndex = indexWidgets(json(OVERVIEW.fixture));

  it("actionButton3 sits in dataGrid21's column content and has design properties (the real target)", () => {
    expect(dashIndex.get("actionButton3")).toMatchObject({ customSlot: "dataGrid21" });
    expect(dashIndex.get("dataGrid21")).toMatchObject({ $Type: "CustomWidgets$CustomWidget", widgetId: "com.mendix.widget.web.datagrid.Datagrid" });
    expect(dashIndex.get("dataGrid21")!.customSlot).toBeUndefined();
    expect(dashIndex.get("actionButton3")!.json).toMatchObject({ appearance: { designProperties: { "option:Size": "Large" } } });
  });

  it("changing its design property → refused, no ops", () => {
    const tsx = editAfter(dash, 'name="actionButton3"', 'designProperties={{ Size: "Large" }}', 'designProperties={{ Size: "Small" }}');
    const r = patchOf(OVERVIEW.page, OVERVIEW.fixture, tsx);
    expect(r.exitCode).toBe(1);
    expect(r.file.ops).toEqual([]);
    expect(r.file.refusals).toHaveLength(1);
    expect(r.file.refusals[0]).toMatchObject({ widget: "actionButton3" });
    expect(r.file.refusals[0]!.reason).toContain("inside custom widget dataGrid21's slot");
    expect(r.file.refusals[0]!.reason).toContain("SILENTLY DROPS designProperties");
    expect(r.file.refusals[0]!.fix).toContain("`class`");
  });

  it("adding design properties to a widget in the slot, or a new widget carrying them → refused", () => {
    const onText = editAfter(dash, 'name="text2"', 'name="text2"', 'name="text2" designProperties={{ Color: "Detail color" }}');
    expect(patchOf(OVERVIEW.page, OVERVIEW.fixture, onText).file.refusals.map((x) => x.widget)).toEqual(["text2"]);
    // a new text next to text2 (both in the same column content), first without, then with design properties
    const block = leafBlock(dash, "text2");
    const fresh = block.replace('name="text2"', 'name="textNewInSlot"').replace(/\s*designProperties=\{\{[^}]*\}\}/, "");
    const plain = patchOf(OVERVIEW.page, OVERVIEW.fixture, dash.replace(block, `${block}\n${fresh}`));
    expect(plain.file.refusals.map((x) => x.widget)).not.toContain("textNewInSlot"); // control: without them it is not refused for design properties
    const withDp = fresh.replace('name="textNewInSlot"', 'name="textNewInSlot" designProperties={{ Color: "Detail color" }}');
    const r = patchOf(OVERVIEW.page, OVERVIEW.fixture, dash.replace(block, `${block}\n${withDp}`));
    expect(r.exitCode).toBe(1);
    expect(r.file.refusals.map((x) => x.widget)).toContain("textNewInSlot");
    expect(r.file.refusals.find((x) => x.widget === "textNewInSlot")!.reason).toContain("SILENTLY DROPS designProperties");
  });

  it("CONTROLS: the same design-property change outside any slot, and a class change inside the slot, are emitted", () => {
    // outside any slot: PopupSuccess's text1
    const a = patchOf(DESIGN.page, DESIGN.fixture, designEdit());
    expect(a.exitCode).toBe(0);
    expect(a.file.ops.map((o) => [o.op, o.widget, o.property])).toEqual([["replace", "text1", "/appearance/designProperties"]]);

    const classInSlot = editAfter(dash, 'name="actionButton3"', "<ActionButton", "<ActionButton").replace(/(name="actionButton3"[\s\S]*?)(tabIndex=\{0\})/, '$1class="btn-extra" $2');
    const b = patchOf(OVERVIEW.page, OVERVIEW.fixture, classInSlot);
    expect(b.exitCode, JSON.stringify(b.file.refusals)).toBe(0);
    expect(b.file.ops.map((o) => [o.op, o.widget, o.property])).toEqual([["replace", "actionButton3", "/appearance/class"]]);
    // every patch on a page with custom widgets carries the §4.17 warning
    expect(b.file.warnings[0]).toMatch(/custom widget\(s\): dataGrid21 .*§4\.17/);
  });

  it("the unedited page is no change (the slot rule never fires on nothing)", () => {
    const r = patchOf(OVERVIEW.page, OVERVIEW.fixture, dash);
    expect([r.exitCode, r.file.status, r.file.ops.length]).toEqual([0, "no-change", 0]);
  });
});
