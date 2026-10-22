/**
 * `patch <Page>` — a designer's TSX edit → a DRY-RUN patch file for pg_patch_page. NOTHING HERE
 * CALLS THE MODEL: the output is a file an agent may later apply over the Studio Pro MCP server,
 * after re-reading the page. Node only.
 *
 *   baseline  fixtures/model/<Page>.json (the seed-time truth), or --baseline <json>
 *   edited    the page's TSX in src/pages/ (through registry.ts), or --tsx <file>
 *   sidecar   seed(baseline) in memory (./edit.ts says why not out/seed/)
 *
 * emit(TSX, sidecar) is compared with the baseline widget by widget (./tree.ts), and every
 * difference becomes the NARROWEST op (./ops.ts):
 *   a property  → `replace` at <widget>/<property>, e.g. …/appearance/class
 *   design properties → `replace` of the map (+ `add` per key when key order needs it, §4.22 — also
 *                 INSIDE a compound value, at …/designProperties/compound:Spacing, the proven
 *                 .edits/mirror-fix.json recipe)
 *   a rename    → `replace` at <widget>/name  (only with --rename old=new; see ./edit.ts)
 *   a removed widget → `remove`;  a new widget → `add` of its full JSON into its list
 * Each op names its widget and carries the pointer valid at SEED TIME; the applying agent checks
 * them against ONE fresh pg_read_page taken before anything is applied (the file's header says how).
 *
 * NOT EVERY OP IS PROVEN TO TAKE EFFECT. Each op carries `warnings` when it is not: a `remove` (no
 * documented proof — the side-by-side recipe leaves deletions to Studio Pro, handoff §5b), a write
 * into a pluggable widget's `object` (§4.17: such writes have returned success and changed nothing),
 * and a write inside a Gallery / ListView / Data Grid 2 item template (§4.13: unproven). A rename or
 * remove of a widget other widgets name (`$name` in an expression, a page variable, a listen-to
 * source) is warned about too: pg_patch_page does not update those references.
 *
 * UNDO. page_edit_ledger.py records a before-value per pointer and reverts by REPLACING it. That is
 * right for a replace, so every replace gets a `record` command. It is wrong for a structural op:
 * recording the parent LIST would make a revert rewrite every sibling (PAGE-EDIT-SAFETY.md §1), so
 * removes and adds get NO ledger entry. And a ledger revert of a design-property change cannot
 * restore KEY ORDER (its replace keeps existing keys in place, §4.22 — and `verify` compares with
 * Python dict equality, which ignores order), which is simulated and flagged per op
 * (`ledgerRevert`). So the file carries its own `revert`: the ops that undo the whole patch, in
 * order — `add` (with the widget's JSON) for a remove, `remove` for an add, the recorded value for
 * a replace, the replace-then-add recipe reversed for design properties — proven by simulation to
 * give back the baseline exactly, key order included. Each run's ledger file has its own name
 * (`.edits/mirror-<Page>-<run id>.json`), so reverting it undoes this patch only.
 *
 * REFUSED (exit 1, no ops written): moves and reorders (pg_patch_page has no move), a widget whose
 * model properties the TSX no longer gives, a change of widget type, any design-property write
 * inside a custom-widget slot (pg_patch_page reports success and silently drops it —
 * tools/check_converted_pages.py, docs/handoffs/atlas-layout-to-css.md; the rule the plan cites as
 * PAGE-EDIT-SAFETY.md §3), a new widget with no honest template or no valid name (./edit.ts), an
 * added / removed / reordered item of a pluggable widget's list property (translator/emit.ts), and —
 * as guards — ops whose simulated application does not reproduce the edit exactly, or revert ops
 * that do not give back the baseline exactly.
 *
 * ORDER (so every seed-time pointer stays valid while the ops run in sequence): replaces (and their
 * design-property key adds) first, in document order; then removes, last-in-the-document first;
 * then adds, in document order of their FINAL position (an add's `path` is where the widget ends
 * up; its seed-time pointer is its parent list's).
 */
import { randomBytes } from "node:crypto";
import { resolve, relative, sep } from "node:path";
import { clone, deepEqual, firstDifference, isPlainObject, type JsonValue } from "../ir.ts";
import type { DesignDefinitions } from "../../src/components/designProperties.ts";
import { prepareEdit, type DonorPage, type EditedPage, type Refusal } from "./edit.ts";
import { applyOp, applyOps, designPropertyOps, isDesignPointer, OpError, parentPointer, type PatchOp } from "./ops.ts";
import { readFixtureProvenance, type FixtureProvenance } from "./provenance.ts";
import { comparePointers, compareModels, containsWidget, getAt, isCustomWidget, joinPointer, PAGE, splitPointer, widgetReferences, type ModelDiff, type WidgetInfo } from "./tree.ts";

export const PATCH_FORMAT = "mendix-mirror/patch@1";

export interface PatchInput {
  page: string;
  baseline: JsonValue;
  /** Absolute path of the baseline file. */
  baselineFile: string;
  tsx: string;
  /** Absolute path of the TSX file. */
  tsxFile: string;
  renames?: ReadonlyArray<{ from: string; to: string }>;
  uiRoot: string;
  /** The checkout the ledger commands run in (tools/page_edit_ledger.py lives there). */
  checkout: string;
  /** Absolute folder for the ledger's before/after value files. */
  ledgerDir: string;
  designDefinitions?: DesignDefinitions;
  /** This run's id, in the ledger file's name (default: the generation time + 4 random hex digits). */
  runId?: string;
  /** Donor pages for a first-of-its-type widget (./edit.ts → `DonorPage`). */
  donors?: readonly DonorPage[];
}

/**
 * How page_edit_ledger.py's `revert` (newest first, `replace <pointer>` with the recorded before)
 * does on this op, SIMULATED:
 *   exact        it gives back exactly what the op changed;
 *   values-only  it restores the values but not the key order (a design-property change) — use `revert`;
 *   none         no ledger entry: a structural op (remove / add) — use `revert`.
 */
export type LedgerRevert = "exact" | "values-only" | "none";

export interface OpEntry {
  n: number;
  op: PatchOp["op"];
  /** The pointer the op applies at, in order (see ORDER in the header). */
  path: string;
  value?: JsonValue;
  /** The widget the op targets by name ("$page" for the page object); for an add, the new widget. */
  widget: string;
  /** replace: the path inside the widget, e.g. "/appearance/class". */
  property?: string;
  /** The JSON pointer valid at seed time: the target itself (replace, remove) or the parent list (add). */
  seedPointer: string;
  /** add: where it goes, by name — names as they are BEFORE this patch (an earlier add of this file may be one). */
  parent?: { widget: string; list: string; after: string | null };
  /** The baseline value it replaces / the widget it removes. */
  before?: JsonValue;
  /** How the applying agent checks the op against the fresh pg_read_page. */
  resolve: string;
  why?: string;
  ledgerRevert: LedgerRevert;
  /** What to re-read after applying this op, and why (see the header). */
  warnings?: string[];
}

export interface RevertEntry {
  n: number;
  op: PatchOp["op"];
  path: string;
  value?: JsonValue;
  /** The forward ops it undoes (a design-property recipe's ops are undone together). */
  undoes: number[];
  widget: string;
  resolve: string;
}

export interface LedgerCommand {
  /** The op it records the before-value of. */
  op: number;
  /** The pointer recorded (the op's own, or the design-property map / compound value it changes). */
  pointer: string;
  /** Run in the checkout. */
  cwd: string;
  argv: string[];
  /** Git Bash: MSYS_NO_PATHCONV=1 keeps the pointer's leading slash (PAGE-EDIT-SAFETY.md, shell hazards). */
  bash: string;
  /** PowerShell 5.1: no inline JSON anywhere (the --*-file forms), so no quotes to strip. */
  powershell: string;
  files: { before: string; after: string };
}

export interface PatchFile {
  $patch: typeof PATCH_FORMAT;
  header: string[];
  page: string;
  status: "ops" | "no-change" | "refused";
  generatedAt: string;
  baseline: { file: string; provenance: FixtureProvenance | null };
  edited: { file: string };
  sidecar: string;
  summary: string[];
  ops: OpEntry[];
  /** The ops exactly as pg_patch_page takes them, in order. Null when refused. */
  pgPatchPage: { moduleName: string; pageName: string; patches: PatchOp[] } | null;
  /** The ops that undo the whole patch, in order, proven by simulation to give back the baseline. */
  revert: { notes: string[]; ops: RevertEntry[]; pgPatchPage: { moduleName: string; pageName: string; patches: PatchOp[] } | null };
  ledger: { file: string; runId: string; cwd: string; commands: LedgerCommand[]; limits: string[] };
  refusals: Refusal[];
  warnings: string[];
  notes: string[];
}

export interface PatchResult {
  file: PatchFile;
  /** The ledger's value files to write (absolute path → JSON). */
  ledgerValues: Array<{ path: string; value: JsonValue }>;
  exitCode: 0 | 1;
}

export const HEADER: readonly string[] = [
  "DRY-RUN PATCH. Generated by the UI mirror (`npm run patch`, translator/patch/). Nothing in this file has been applied, and the mirror never calls the model.",
  "Each op uses one of pg_patch_page's JSON-Patch forms (replace / add / remove; never a root replace). The server ACCEPTING a form is not proof it took effect: a `remove`, a write into a pluggable widget's `object` (it has returned success and changed nothing, atlas-layout-to-css.md §4.17) and a write inside a Gallery / ListView / Data Grid 2 item template (unproven, §4.13) carry per-op `warnings` — re-read each such target after applying.",
  "ONE READ, BEFORE ANYTHING IS APPLIED: Ctrl+S in Studio Pro, then ONE pg_read_page of the page, and RE-RESOLVE EVERY POINTER BY WIDGET NAME against that one read. Every op, name and pointer in this file is stated against the page BEFORE this patch: each `resolve`, `widget`, and an add's `parent` / `after` name widgets by their PRE-PATCH names (a rename in this file is not applied yet when they are read; an `after` may name a widget an earlier add of this file creates). Check that read against the file — each op's widget at its `seedPointer`, the live value equal to its `before` — and if anything differs the fixture is stale: stop and run `npm run reconcile -- <Page> --fresh <the read>`. If it all matches, apply the `path`s AS WRITTEN, in order: they already account for the earlier ops of this file. Never re-resolve a later op against a read taken mid-patch.",
  "LEDGER: run each `ledger.commands` entry BEFORE the patch (Ctrl+Z does not undo an MCP change — tools/PAGE-EDIT-SAFETY.md §2). Only replaces are recorded: page_edit_ledger.py `revert` can only replace, so structural ops (remove / add) have NO entry, and it cannot restore a design-property KEY ORDER (a replace keeps existing keys in place, §4.22) — `verify` cannot see order either (Python dict equality). Each op says so in `ledgerRevert`. To undo this patch, apply the file's `revert` ops (after one fresh read, in order); the ledger is the record of before-values. Its before/after files hold the SEED-TIME values: if your read differs, write what you read into the before-file.",
  "APPLY IN ORDER: replaces first, then removes (last in the document first), then adds (each add's path is its FINAL position, after the removes). Then ped_check_errors, a fresh pg_read_page to confirm every op marked with a warning, Josh's Ctrl+S and F5, and the compiled checks in docs/handoffs/atlas-layout-to-css.md §6.",
];

const posix = (p: string) => p.split(sep).join("/");

function display(uiRoot: string, file: string): string {
  const rel = relative(uiRoot, file);
  return rel.startsWith("..") ? file : posix(rel);
}

function short(v: unknown, max = 100): string {
  const s = JSON.stringify(v);
  return s === undefined ? "(absent)" : s.length > max ? `${s.slice(0, max)}…` : s;
}

function nonEmptyDesign(w: Record<string, JsonValue>): boolean {
  const a = w.appearance;
  if (!isPlainObject(a)) return false;
  const dp = (a as Record<string, JsonValue>).designProperties;
  return isPlainObject(dp) && Object.keys(dp).length > 0;
}

/** True when a value holds a non-empty `designProperties` map anywhere. */
function carriesDesign(v: unknown): boolean {
  if (Array.isArray(v)) return v.some(carriesDesign);
  if (!isPlainObject(v)) return false;
  const dp = (v as Record<string, unknown>).designProperties;
  if (isPlainObject(dp) && Object.keys(dp).length > 0) return true;
  return Object.values(v).some(carriesDesign);
}

const SLOT_RULE =
  "pg_patch_page reports success and SILENTLY DROPS designProperties on a widget nested inside a custom widget's `object` (a Gallery / Data Grid 2 / Tooltip slot) — tools/check_converted_pages.py";
const SLOT_FIX = "put the styling in `class` instead (as the tt-btn-lg / tt-listview-plain swaps did), or set it by hand in Studio Pro";

const WARN = {
  remove: (name: string) =>
    `a pg_patch_page \`remove\` is not a documented proven shape (the side-by-side recipe leaves deletions to Studio Pro, atlas-layout-to-css.md §5b): after applying, re-read the page and confirm "${name}" is gone and its former siblings are all still there, in order`,
  structural: "structural op: NO ledger entry (page_edit_ledger.py can only replace, and recording the parent list would make a revert rewrite every sibling, PAGE-EDIT-SAFETY.md §1) — undo it with this file's `revert` ops",
  object: (target: string) =>
    `a write into a pluggable widget's \`object\` — such writes have returned success and changed nothing (atlas-layout-to-css.md §4.17): after applying, re-read ${target} and confirm it holds the new value`,
  template: (where: string) =>
    `inside ${where}: writing inside a Gallery / ListView item template is UNPROVEN (atlas-layout-to-css.md §4.13; a Data Grid 2 column's content is a per-row template too) — after applying, re-read the target and confirm the write landed`,
  order: "design-property KEY ORDER: page_edit_ledger.py `revert` would restore the values but not this order (its replace keeps existing keys in place, §4.22), and `verify` cannot see order (Python dict equality) — undo with this file's `revert` ops, and check the order in a fresh read",
};

function shQuote(s: string): string {
  return /^[A-Za-z0-9_./:=@%+,-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`;
}

function psQuote(s: string): string {
  return /^[A-Za-z0-9_./:=@%+,\\-]+$/.test(s) ? s : `'${s.replace(/'/g, "''")}'`;
}

function ledgerCommand(n: number, page: string, pointer: string, ledgerFile: string, checkout: string, files: { before: string; after: string }, note: string): LedgerCommand {
  const argv = ["python", "tools/page_edit_ledger.py", "record", "--ledger", ledgerFile, "--page", page, "--pointer", pointer, "--before-file", files.before, "--after-file", files.after, "--note", note];
  const bashArgv = argv.map((a) => (a === files.before || a === files.after ? posix(a) : a));
  return {
    op: n,
    pointer,
    cwd: checkout,
    argv,
    bash: `MSYS_NO_PATHCONV=1 ${bashArgv.map(shQuote).join(" ")}`,
    powershell: argv.map(psQuote).join(" "),
    files,
  };
}

/** A run id: the generation time (UTC, to the millisecond) and 4 random hex digits. */
function defaultRunId(generatedAt: string): string {
  return `${generatedAt.replace(/[-:]/g, "").replace(".", "")}-${randomBytes(2).toString("hex")}`;
}

/** The pointer of `ptr` relative to a widget pointer, for display ("/appearance/designProperties/compound:Spacing"). */
function within(widgetPointer: string, ptr: string): string {
  return splitPointer(ptr).slice(splitPointer(widgetPointer).length).reduce((p, k) => joinPointer(p, k), "");
}

/** Where a widget sits inside an item template (a Gallery item, a ListView item, a Data Grid 2 column's content), if it does. */
function itemTemplate(w: WidgetInfo | undefined, index: Map<string, WidgetInfo>): string | undefined {
  if (!w) return undefined;
  for (const name of [...w.ancestors].reverse()) {
    const a = index.get(name);
    if (!a) continue;
    const rel = w.pointer.slice(a.pointer.length);
    if (a.$Type === "Pages$ListView" && rel.startsWith("/widgets/")) return `ListView ${a.name}'s item template`;
    if (a.widgetId === "com.mendix.widget.web.gallery.Gallery" && rel.startsWith("/object/content/")) return `Gallery ${a.name}'s item template`;
    if (a.widgetId === "com.mendix.widget.web.datagrid.Datagrid" && /^\/object\/columns\/\d+\/content\//.test(rel)) return `Data Grid 2 ${a.name}'s column content (a per-row template)`;
  }
  return undefined;
}

/** Builds the patch file for one page (writes nothing). */
export function buildPatch(input: PatchInput): PatchResult {
  const { page, uiRoot } = input;
  const inFixtures = ["model", "expr"].some((d) => !relative(resolve(uiRoot, "fixtures", d), input.baselineFile).startsWith(".."));
  const generatedAt = new Date().toISOString();
  const runId = input.runId ?? defaultRunId(generatedAt);
  const ledgerFile = `.edits/mirror-${page}-${runId}.json`;
  const [moduleName, ...rest] = page.split(".");
  const pageRef = { moduleName: moduleName!, pageName: rest.join(".") };
  const file: PatchFile = {
    $patch: PATCH_FORMAT,
    header: [...HEADER],
    page,
    status: "refused",
    generatedAt,
    baseline: { file: display(uiRoot, input.baselineFile), provenance: inFixtures ? readFixtureProvenance(uiRoot) : null },
    edited: { file: display(uiRoot, input.tsxFile) },
    sidecar: "seed(baseline), computed in memory — out/seed/ is not read (gitignored output that can lag the fixture)",
    summary: [],
    ops: [],
    pgPatchPage: null,
    revert: { notes: [], ops: [], pgPatchPage: null },
    ledger: {
      file: ledgerFile,
      runId,
      cwd: input.checkout,
      commands: [],
      limits: [
        "one ledger file per run: `page_edit_ledger.py revert` of it undoes THIS patch only",
        "replaces only: structural ops (remove / add) have no entry — see each op's `ledgerRevert` and the file's `revert`",
        "`verify` compares with Python dict equality: it cannot see design-property key order",
      ],
    },
    refusals: [],
    warnings: [],
    notes: [],
  };
  if (!inFixtures) file.notes.push("the baseline is not a pulled fixture (fixtures/model or fixtures/expr): no recorded provenance");
  const refuse = (): PatchResult => {
    file.status = "refused";
    file.summary.unshift(`REFUSED — ${file.refusals.length} refusal(s); no ops are emitted (a partial patch leaves a state that is neither the design nor the model).`);
    return { file, ledgerValues: [], exitCode: 1 };
  };

  const edit: EditedPage = prepareEdit({
    page,
    baseline: input.baseline,
    tsx: input.tsx,
    tsxFile: input.tsxFile,
    ...(input.renames ? { renames: input.renames } : {}),
    ...(input.designDefinitions ? { designDefinitions: input.designDefinitions } : {}),
    ...(input.donors ? { donors: input.donors } : {}),
  });
  for (const s of edit.stripped) file.notes.push(`ignored mirror-only prop <${s.component} ${s.prop}> (DIVERGENCES.md ${s.divergence}: not model data)`);
  for (const nw of edit.newWidgets) file.notes.push(`new widget ${nw.name} (<${nw.component}>): model shape from ${nw.templateFrom}, values from its props`);
  if (edit.refusals.length || edit.edited === undefined || edit.editedForDiff === undefined) {
    file.refusals.push(...edit.refusals);
    return refuse();
  }

  const diff: ModelDiff = compareModels(input.baseline, edit.editedForDiff);
  const aIdx = diff.aIndex;
  const bIdx = diff.bIndex;

  // ---- refusals that no op shape can express
  for (const m of diff.moved) {
    file.refusals.push({
      widget: m.name,
      reason: `moved ${m.why}: pg_patch_page has no move, and re-creating the subtree from a read is the side-by-side recipe (docs/handoffs/atlas-layout-to-css.md §5b) — renames to _old and a manual delete in Studio Pro — which a patch file cannot do`,
      fix: "keep the widget where it is in the TSX, or do the move in Studio Pro",
    });
  }
  for (const d of diff.props) {
    if (d.kind === "type") {
      file.refusals.push({ widget: d.widget, reason: `its widget type changed (${String(d.a)} → ${String(d.b)}): a patch cannot change a widget's type`, fix: "remove it and add a new widget under another name" });
    } else if (d.kind === "keyset" && d.path === "") {
      const ka = Object.keys((d.a ?? {}) as object);
      const kb = Object.keys((d.b ?? {}) as object);
      const lost = ka.filter((k) => !kb.includes(k));
      const gained = kb.filter((k) => !ka.includes(k));
      file.refusals.push({
        widget: d.widget,
        reason:
          d.widget === PAGE
            ? `the page object's keys changed (${[...lost.map((k) => `-${k}`), ...gained.map((k) => `+${k}`)].join(" ") || "order"})`
            : `the TSX no longer gives model propert${lost.length === 1 ? "y" : "ies"} ${lost.map((k) => `"${k}"`).join(", ") || "(key order changed)"}${gained.length ? ` and adds ${gained.join(", ")}` : ""}: a patch changes values, it cannot delete a model property`,
        fix: lost.length ? `put the prop back (baseline: ${lost.map((k) => `${k} = ${short((d.a as Record<string, JsonValue>)[k], 60)}`).join("; ")})` : undefined,
      });
    } else if (containsWidget(d.a) || containsWidget(d.b)) {
      file.refusals.push({ widget: d.widget, reason: `${d.path} changed shape and holds widgets: replacing it would re-write them from the fixture (PAGE-EDIT-SAFETY.md §1: prefer targeted ops)` });
    }
  }
  if (file.refusals.length) return refuse();

  // ---- ops
  interface Pending {
    op: PatchOp;
    entry: Omit<OpEntry, "n" | "op" | "path" | "value" | "ledgerRevert">;
    /** Pointer the ledger records (the op's target, or the design-property map / compound value it changes); null: structural, no ledger entry. */
    ledgerPointer: string | null;
    /** Ops with the same step are undone together (a design-property recipe). */
    step: number;
    /** What the step is, for its revert: a plain replace, a design-property recipe, a widget remove / add. */
    kind: "replace" | "design" | "remove" | "add";
    /** replace / design: the pointer the step's revert works at (the property; the design-property map). */
    target: string;
    /** The target widget's pointer (for display). */
    widgetPointer: string;
  }
  let steps = 0;
  const replaces: Pending[] = [];
  const slotRefusal = (w: WidgetInfo, what: string) =>
    file.refusals.push({ widget: w.name, reason: `${what} inside custom widget ${w.customSlot}'s slot: ${SLOT_RULE}`, fix: SLOT_FIX });
  /** Per-op warnings for a write at `ptr` on widget `w` (object writes, item templates). */
  const placeWarnings = (w: WidgetInfo | undefined, index: Map<string, WidgetInfo>, property: string): string[] => {
    const out: string[] = [];
    if (w && ((isCustomWidget(w.json) && property.startsWith("/object/")) || w.customSlot)) out.push(WARN.object(`"${w.name}"${property}`));
    const tpl = itemTemplate(w, index);
    if (tpl) out.push(WARN.template(tpl));
    return out;
  };

  const props = [...diff.props].sort((x, y) => comparePointers(x.widgetPointer + x.path, y.widgetPointer + y.path));
  for (const d of props) {
    const ptr = d.widgetPointer + d.path;
    const w = d.widget === PAGE ? undefined : aIdx.get(d.widget);
    const resolveText = `find widget "${d.widget}" by name in the fresh pg_read_page (seed-time pointer ${d.widgetPointer || "(page)"}); apply at <its pointer>${d.path}; the live value must equal \`before\``;
    const step = ++steps;
    if (d.path.endsWith("/designProperties") || /\/designProperties(\/|$)/.test(d.path)) {
      if (w?.customSlot) {
        slotRefusal(w, `design properties ${short(d.a, 80)} → ${short(d.b, 80)}`);
        continue;
      }
      const before = d.a;
      const after = d.b;
      const ops = isPlainObject(before) && isPlainObject(after) && d.path.endsWith("/designProperties") ? designPropertyOps(ptr, before as Record<string, JsonValue>, after as Record<string, JsonValue>) : [{ op: "replace" as const, path: ptr, value: clone(after ?? null) }];
      const placed = placeWarnings(w, aIdx, d.path); // a ListView item template (a custom slot is refused above)
      ops.forEach((op, i) => {
        const rel = within(d.widgetPointer, op.path);
        const first = i === 0 && op.op === "replace" && op.path === ptr;
        replaces.push({
          op,
          step,
          kind: "design",
          target: ptr,
          widgetPointer: d.widgetPointer,
          ledgerPointer: op.op === "add" ? parentPointer(op.path) : op.path,
          entry: {
            widget: d.widget,
            property: rel,
            seedPointer: op.op === "add" ? parentPointer(op.path) : op.path,
            ...(i === 0 ? { before: clone(getAt(input.baseline, op.op === "add" ? parentPointer(op.path) : op.path) ?? null) } : {}),
            resolve: first
              ? resolveText
              : op.op === "replace"
                ? `${i === 0 ? resolveText.replace(`apply at <its pointer>${d.path}`, `apply at <its pointer>${rel}`) : `right after the op(s) above: replace "${d.widget}"'s ${rel}`} — existing keys keep their place (§4.22); the keys it leaves out are re-added next`
                : `right after the op(s) above: add this key to "${d.widget}"'s ${within(d.widgetPointer, parentPointer(op.path))} — it lands LAST, which is the point`,
            ...(ops.length > 1 ? { why: "designProperties key order: a replace keeps existing keys in place — in the map and inside a compound value (docs/handoffs/atlas-layout-to-css.md §4.22, main2 .edits/mirror-fix.json) — so the keys that must move are re-added after it" } : {}),
            ...(placed.length ? { warnings: [...placed] } : {}),
          },
        });
      });
      continue;
    }
    if (w?.customSlot && carriesDesign(d.b)) {
      slotRefusal(w, `${d.path} (carrying design properties)`);
      continue;
    }
    const warnings = placeWarnings(w, aIdx, d.path);
    replaces.push({
      op: { op: "replace", path: ptr, value: clone(d.b ?? null) },
      step,
      kind: "replace",
      target: ptr,
      widgetPointer: d.widgetPointer,
      ledgerPointer: ptr,
      entry: { widget: d.widget, property: d.path, seedPointer: ptr, before: clone(d.a ?? null), resolve: resolveText, ...(warnings.length ? { warnings } : {}) },
    });
  }
  for (const r of edit.renames) {
    const w = aIdx.get(r.from)!;
    const ptr = joinPointer(w.pointer, "name");
    const refs = widgetReferences(input.baseline, r.from);
    const warnings = [...placeWarnings(w, aIdx, "/name")];
    if (refs.length) warnings.push(`"${r.from}" is named elsewhere on the page — ${refs.length} reference(s) (${refs.slice(0, 5).map((x) => `${x.kind} at ${x.pointer}`).join("; ")}${refs.length > 5 ? "; …" : ""}): pg_patch_page does not rename them, so each must be updated too (in the TSX, or in Studio Pro)`);
    replaces.push({
      op: { op: "replace", path: ptr, value: r.to },
      step: ++steps,
      kind: "replace",
      target: ptr,
      widgetPointer: w.pointer,
      ledgerPointer: ptr,
      entry: {
        widget: r.from,
        property: "/name",
        seedPointer: ptr,
        before: r.from,
        resolve: `find widget "${r.from}" by name (seed-time pointer ${w.pointer}); replace its /name — e2e selects on mx-name-*, so check the suite first`,
        why: `--rename ${r.from}=${r.to}`,
        ...(warnings.length ? { warnings } : {}),
      },
    });
  }

  const removes: Pending[] = [...diff.removed]
    .sort((x, y) => comparePointers(y.pointer, x.pointer))
    .map((w) => {
      const gone = new Set([w.name, ...[...aIdx.values()].filter((x) => x.ancestors.includes(w.name)).map((x) => x.name)]);
      const outside = [...gone].flatMap((n) => widgetReferences(input.baseline, n).filter((ref) => !ref.pointer.startsWith(`${w.pointer}/`)).map((ref) => ({ n, ref })));
      const warnings = [WARN.remove(w.name), WARN.structural, ...placeWarnings(w, aIdx, "")];
      if (outside.length) warnings.push(`removing "${w.name}" leaves ${outside.length} reference(s) to ${[...new Set(outside.map((x) => `"${x.n}"`))].join(", ")} dangling (${outside.slice(0, 5).map((x) => `${x.ref.kind} at ${x.ref.pointer}`).join("; ")}${outside.length > 5 ? "; …" : ""}) — pg_patch_page does not update them`);
      return {
        op: { op: "remove" as const, path: w.pointer },
        step: ++steps,
        kind: "remove" as const,
        target: w.pointer,
        widgetPointer: w.pointer,
        ledgerPointer: null,
        entry: { widget: w.name, seedPointer: w.pointer, before: clone(w.json), resolve: `find widget "${w.name}" by name in the fresh pg_read_page (seed-time pointer ${w.pointer}); remove it there`, warnings },
      };
    });

  const edited = edit.editedForDiff;
  const adds: Pending[] = [];
  for (const w of [...diff.added].sort((x, y) => comparePointers(x.pointer, y.pointer))) {
    const subtree = [...bIdx.values()].filter((x) => x.name === w.name || x.ancestors.includes(w.name));
    for (const x of subtree) if (x.customSlot && nonEmptyDesign(x.json)) slotRefusal(x, `new widget ${x.name} with design properties ${short((x.json.appearance as Record<string, JsonValue>).designProperties, 80)}`);
    const list = getAt(edited, w.arrayPointer) as JsonValue[];
    const prev = w.index > 0 ? (list[w.index - 1] as Record<string, JsonValue>).name : null;
    const rel = w.list.slice(w.owner.length);
    const ownerSeed = w.owner === PAGE ? "" : aIdx.get(w.owner)?.pointer;
    const seedList = ownerSeed === undefined ? w.arrayPointer : ownerSeed + rel;
    const warnings = [WARN.structural, ...placeWarnings(w, bIdx, "")];
    adds.push({
      op: { op: "add", path: w.pointer, value: clone(w.json) },
      step: ++steps,
      kind: "add",
      target: w.pointer,
      widgetPointer: w.pointer,
      ledgerPointer: null,
      entry: {
        widget: w.name,
        seedPointer: seedList,
        parent: { widget: w.owner, list: w.list, after: typeof prev === "string" ? prev : null },
        resolve: `find "${w.owner}" by name (${w.owner === PAGE ? "the page" : `seed-time pointer ${ownerSeed}`}); in its list ${rel || "(itself)"} insert ${typeof prev === "string" ? `right after "${prev}"` : "as the FIRST element"} (names as they are BEFORE this patch; docs/handoffs/atlas-layout-to-css.md §4.19: never append with /- unless it is last)`,
        warnings,
      },
    });
  }
  if (file.refusals.length) return refuse();

  const pending = [...replaces, ...removes, ...adds];

  // ---- simulate: every op must apply, in order, and together reproduce the edit exactly
  const ledgerValues: Array<{ path: string; value: JsonValue }> = [];
  let working: JsonValue = clone(input.baseline);
  const entries: OpEntry[] = [];
  const commands: LedgerCommand[] = [];
  /** Per step: the state before its first op and after its last, and its op numbers. */
  const stepStates = new Map<number, { before: JsonValue; after: JsonValue; ops: number[]; ledger: Array<{ pointer: string; before: JsonValue }> }>();
  for (const [i, p] of pending.entries()) {
    const n = i + 1;
    let next: JsonValue;
    try {
      next = applyOp(working, p.op);
    } catch (e) {
      if (!(e instanceof OpError)) throw e;
      file.refusals.push({ widget: p.entry.widget, reason: `internal: op ${n} does not apply to the baseline in sequence (${e.message}) — nothing is emitted` });
      return refuse();
    }
    const st = stepStates.get(p.step) ?? stepStates.set(p.step, { before: working, after: working, ops: [], ledger: [] }).get(p.step)!;
    st.ops.push(n);
    if (p.ledgerPointer !== null) {
      const before = getAt(working, p.ledgerPointer) ?? null;
      const after = getAt(next, p.ledgerPointer) ?? null;
      const files = { before: resolve(input.ledgerDir, `op-${String(n).padStart(2, "0")}.before.json`), after: resolve(input.ledgerDir, `op-${String(n).padStart(2, "0")}.after.json`) };
      ledgerValues.push({ path: files.before, value: before }, { path: files.after, value: after });
      commands.push(ledgerCommand(n, page, p.ledgerPointer, ledgerFile, input.checkout, files, `mirror patch ${runId} op ${n}: ${p.op.op} ${p.entry.widget}${p.entry.property ?? ""}`));
      st.ledger.push({ pointer: p.ledgerPointer, before: clone(before) });
    }
    working = next;
    st.after = working;
    entries.push({ n, op: p.op.op, path: p.op.path, ...("value" in p.op ? { value: p.op.value } : {}), ...p.entry, ledgerRevert: p.ledgerPointer === null ? "none" : "exact" });
  }
  const mismatch = firstDifference(working, edit.edited);
  if (mismatch) {
    file.refusals.push({ widget: "$page", reason: `internal: the ops do not reproduce the edit (first difference at ${mismatch.path}: ${short(mismatch.a)} vs ${short(mismatch.b)}) — nothing is emitted` });
    return refuse();
  }

  // ---- what page_edit_ledger.py's revert would do, per step (newest first: replace <pointer> with before)
  for (const st of stepStates.values()) {
    if (st.ledger.length === 0) continue;
    let back: JsonValue = st.after;
    try {
      for (const e of [...st.ledger].reverse()) back = applyOp(back, { op: "replace", path: e.pointer, value: e.before });
    } catch (e) {
      if (!(e instanceof OpError)) throw e;
      back = null;
    }
    if (deepEqual(back, st.before)) continue;
    const valuesOnly = back !== null && deepEqual(back, st.before, false);
    for (const n of st.ops) {
      const e = entries[n - 1]!;
      e.ledgerRevert = valuesOnly ? "values-only" : "none";
      e.warnings = [...(e.warnings ?? []), valuesOnly ? WARN.order : "page_edit_ledger.py `revert` would not restore this op — undo it with this file's `revert` ops"];
    }
  }

  // ---- revert: the inverse of every step, last step first, proven to give back the baseline exactly
  const reverts: Array<Omit<RevertEntry, "n">> = [];
  for (const [step, st] of [...stepStates.entries()].reverse()) {
    const first = pending.find((p) => p.step === step)!;
    const e0 = entries[st.ops[0]! - 1]!;
    const push = (op: PatchOp, resolveText: string) => reverts.push({ op: op.op, path: op.path, ...("value" in op ? { value: op.value } : {}), undoes: st.ops, widget: e0.widget, resolve: resolveText });
    if (first.kind === "remove") {
      const w = aIdx.get(e0.widget)!;
      const siblings = getAt(input.baseline, w.arrayPointer) as Array<Record<string, JsonValue>>;
      const prev = w.index > 0 ? siblings[w.index - 1]!.name : null;
      push({ op: "add", path: first.op.path, value: clone(e0.before!) }, `put "${e0.widget}" back into "${w.owner}"'s ${w.list.slice(w.owner.length) || "list"} ${typeof prev === "string" ? `right after "${prev}"` : "as the FIRST element"}, with this JSON (its baseline JSON)`);
    } else if (first.kind === "add") {
      push({ op: "remove", path: first.op.path }, `find the added widget "${e0.widget}" by name and remove it`);
    } else {
      // a replace step: back to the value at its target — a design-property recipe reversed as one recipe
      const ptr = first.target;
      const before = getAt(st.before, ptr);
      const after = getAt(st.after, ptr);
      const inverse = isDesignPointer(ptr) && isPlainObject(before) && isPlainObject(after) ? designPropertyOps(ptr, after as Record<string, JsonValue>, before as Record<string, JsonValue>) : [{ op: "replace" as const, path: ptr, value: clone(before ?? null) }];
      for (const op of inverse) push(op, `find widget "${e0.widget}" by name; ${op.op} at <its pointer>${within(first.widgetPointer, op.path)} — back to what it was before op(s) ${st.ops.join(", ")}`);
    }
  }
  const revertPatches: PatchOp[] = reverts.map((r) => (r.op === "remove" ? { op: "remove", path: r.path } : { op: r.op, path: r.path, value: r.value! }));
  let restored: JsonValue;
  try {
    restored = applyOps(working, revertPatches);
  } catch (e) {
    if (!(e instanceof OpError)) throw e;
    file.refusals.push({ widget: "$page", reason: `internal: the revert ops do not apply to the patched page (${e.message}) — nothing is emitted` });
    return refuse();
  }
  const unrestored = firstDifference(restored, input.baseline);
  if (unrestored) {
    file.refusals.push({ widget: "$page", reason: `internal: the revert ops do not give back the baseline (first difference at ${unrestored.path}) — nothing is emitted` });
    return refuse();
  }

  // ---- the file
  file.ops = entries;
  file.ledger.commands = commands;
  file.pgPatchPage = entries.length ? { ...pageRef, patches: entries.map((e) => (e.op === "remove" ? { op: "remove", path: e.path } : { op: e.op, path: e.path, value: e.value! })) } : null;
  file.revert.ops = reverts.map((r, i) => ({ n: i + 1, ...r }));
  file.revert.pgPatchPage = revertPatches.length ? { ...pageRef, patches: revertPatches } : null;
  if (revertPatches.length) {
    file.revert.notes.push(
      "Undoes the whole patch, AFTER it was applied in full: take one fresh pg_read_page, check each target by name, then apply these in order. Proven by simulation to give back the baseline exactly, key order included.",
      "A partial application (a timed-out or failed patch) needs a fresh read first: undo only the ops that landed, by name.",
    );
  }
  file.status = entries.length ? "ops" : "no-change";
  file.summary.push(entries.length ? `${entries.length} op(s), ${commands.length} ledger command(s) — apply in order, after a fresh pg_read_page:` : "NO CHANGE — the TSX emits exactly the baseline; the op list is empty.");
  for (const e of entries) {
    if (e.op === "replace") file.summary.push(`${e.n}. replace ${e.widget}${e.property}: ${short(e.before, 80)} → ${short(e.value, 80)}`);
    else if (e.op === "remove") file.summary.push(`${e.n}. remove  ${e.widget} (${String((e.before as Record<string, JsonValue>).$Type)}) from ${aIdx.get(e.widget)?.list}`);
    else if (e.op === "add" && e.parent) file.summary.push(`${e.n}. add     ${e.widget} (${String((e.value as Record<string, JsonValue>).$Type)}) to ${e.parent.list}, ${e.parent.after ? `after ${e.parent.after}` : "first"}`);
    else file.summary.push(`${e.n}. add     ${e.widget}${e.property ?? ""}: ${short(e.value, 60)} (a design-property key, re-added so it lands last)`);
  }
  for (const r of diff.removed) {
    const a = diff.added.find((x) => x.list === r.list && x.index === r.index && x.$Type === r.$Type);
    if (a) file.notes.push(`${a.name} took ${r.name}'s place: if that is a rename, re-run with --rename ${r.name}=${a.name} (one replace of /name instead of remove + add)`);
  }
  if (entries.length) {
    const customs = [...aIdx.values()].filter((w) => isCustomWidget(w.json)).map((w) => `${w.name} (${w.widgetId})`);
    if (customs.length) {
      file.warnings.push(
        `the page holds ${customs.length} custom widget(s): ${customs.join(", ")}. A patch has reset a custom widget's mode-specific settings ANYWHERE on its page, even when no op touched it (docs/handoffs/atlas-layout-to-css.md §4.17). After applying, re-read the whole page and diff it against the pre-edit read.`,
      );
    }
    file.warnings.push(...edit.warnings);
    const structural = entries.filter((e) => e.ledgerRevert === "none").map((e) => e.n);
    if (structural.length) file.warnings.push(`op(s) ${structural.join(", ")} cannot be undone through page_edit_ledger.py (structural, or not restorable by a replace) — the file's \`revert\` ops undo them`);
    for (const e of entries) for (const w of e.warnings ?? []) file.warnings.push(`op ${e.n} (${e.op} ${e.widget}${e.property ?? ""}): ${w}`);
  }
  return { file, ledgerValues, exitCode: 0 };
}
