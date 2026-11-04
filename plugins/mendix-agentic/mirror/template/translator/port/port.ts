/**
 * The port — a design change in `ui/` carried back to the model (M5 plan §5 **P2**, decision **D2**).
 *
 * Two halves, deliberately split so the dangerous one is tiny and injectable:
 *
 *   `planPort(input)`  PURE. The read it was given → the request it would send, the pre-flight
 *                      verdict, the ledger and both revert paths. Writes nothing, calls nothing.
 *   `runPort(plan, client)`  the only thing that touches Studio Pro: write → settle → verify →
 *                      revert on failure. Every step is the plan's:
 *
 *   step 2  pre-flight (./preflight.ts) — five refusals, never a silent fall-back.
 *   step 3  write, then settle. `Request timed out` is NOT a failure (W7): re-read (the read waits
 *           for the write) and classify EDITED / ORIGINAL / NEITHER (./classify.ts).
 *   step 4  EDITED is required, modulo exactly two reported normalizations (W2, W6). Any
 *           `ped_check_errors` entry that was not there before is a failure (W5, parsed per G9).
 *   step 5  on failure, revert: root-replace the before-value and re-verify; if that is not
 *           byte-exact (W6), print the git path (./revert.ts) — the code cannot run it.
 *   step 6  the ledger is the whole `pg_read_page` before-value. Whole-page undo is simpler and
 *           safer, and a real loss of audit granularity: `revert.ts` → GRANULARITY says so, and the
 *           port prints it every run.
 *   step 7  **op-by-op stays the default** for edits it can express (D2); root replace is the
 *           escape hatch. Steps 2–5 apply to BOTH — op-by-op shares W3, W5 and W6. An edit that
 *           adds up to nothing is a **no-op**: no request is built and nothing is sent. A root
 *           replace sends the page as edited, never re-sorted, unless `allowNormalize`
 *           (`--allow-normalize`): a page with unsorted design-property maps is refused without it.
 *
 * What this never does: write to a checkout, run git, or decide on its own that a page may be
 * written. `runPort` needs a client built with `allowWrites: true` (./mcp.ts) and an explicit
 * `apply`; everything else is a dry run.
 */
import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import { clone, isPlainObject, type JsonValue } from "../ir.ts";
import type { DesignDefinitions } from "../../src/components/designProperties.ts";
import { prepareEdit, type DonorPage, type Refusal } from "../patch/edit.ts";
import { applyOps, type PatchOp } from "../patch/ops.ts";
import { buildPatch, type PatchFile } from "../patch/patch.ts";
import { compareModels, indexWidgets } from "../patch/tree.ts";
import { classifyWrite, newErrors, parseCheckErrors, type Classification, type CheckErrors, type Normalization } from "./classify.ts";
import type { PortClient } from "./mcp.ts";
import type { WidgetDefinitions } from "./mpk.ts";
import { preflight, sortDesignProperties, type DesignSort, type PreflightResult } from "./preflight.ts";
import { GRANULARITY, gitRevert, mcpRevert, type GitRevert, type McpRevert } from "./revert.ts";

export const PORT_FORMAT = "mendix-mirror/port@1";
export const LEDGER_FORMAT = "mendix-mirror/port-ledger@1";

export type PortMode = "auto" | "root-replace" | "op-by-op";
/** `no-op`: the edit changes nothing, so nothing is sent (no request, zero ops). */
export type ChosenMode = "root-replace" | "op-by-op" | "no-op";

export interface PortRequest {
  moduleName: string;
  pageName: string;
  patches: PatchOp[];
}

export interface PortChange {
  widget: string;
  /** "/appearance/class", or "" for the widget itself. */
  property: string;
  what: string;
}

export interface PortLedger {
  $ledger: typeof LEDGER_FORMAT;
  page: string;
  runId: string;
  generatedAt: string;
  instance: string;
  checkout: string;
  mode: ChosenMode;
  granularity: readonly string[];
  /** THE REVERT ARTIFACT: the full pg_read_page before-value (step 6). */
  before: JsonValue;
  /** The page the write should produce. */
  sent: JsonValue;
  /** What moved between them, widget by widget — the audit detail the whole-page ledger loses. */
  changes: PortChange[];
  /** `ped_check_errors` before the write (step 2f); null until `runPort` records it. */
  checkErrorsBefore: CheckErrors | null;
  revert: { mcp: McpRevert; git: GitRevert };
}

export interface PortPlan {
  $port: typeof PORT_FORMAT;
  page: string;
  runId: string;
  generatedAt: string;
  status: "ready" | "refused" | "no-change";
  mode: ChosenMode;
  /** Why that mode (D2: op-by-op unless it refuses). */
  why: string;
  /** Exactly what `pg_patch_page` would be sent. Null when refused. */
  request: PortRequest | null;
  /** The page the request should produce — what the post-write check compares against. */
  sent: JsonValue;
  /** True when `sent` is byte-identical to `fresh`: the write would be an identity write. */
  identity: boolean;
  preflight: PreflightResult;
  /**
   * The design-property maps the sort found out of order (W2). They are only SENT sorted when
   * `mode` is `root-replace`; op-by-op sends ops against the read, so it carries no W2 warning.
   */
  sorted: DesignSort[];
  /** The op-by-op patch file, when that mode was chosen or attempted. */
  patch?: PatchFile;
  /** Why op-by-op could not express the edit (D2's escape hatch, §3a's three edits). */
  opByOpRefusals: Refusal[];
  ledger: PortLedger;
  summary: string[];
  warnings: string[];
  notes: string[];
}

export interface PortInput {
  page: string;
  /** The `pg_read_page` taken IMMEDIATELY before writing (D2). */
  fresh: JsonValue;
  /** The design edit. Omit for an identity port (the proof that a round trip writes nothing). */
  tsx?: string;
  tsxFile?: string;
  renames?: ReadonlyArray<{ from: string; to: string }>;
  designDefinitions: DesignDefinitions;
  widgetDefinitions: WidgetDefinitions;
  /** The checkout the port targets — read for the git revert path; never written. */
  checkout: string;
  instance: string;
  uiRoot: string;
  mode?: PortMode;
  /**
   * Accept a normalization a whole-page write cannot avoid. Without it, a root replace of a page
   * whose design-property maps are not in sorted order is REFUSED (Studio Pro re-sorts them on a
   * whole-page write, which reorders the widgets' compiled classes). With it, the maps are sent
   * sorted and each is reported as W2. Never needed for op-by-op or a no-op.
   */
  allowNormalize?: boolean;
  /**
   * Donor pages (`--donor`): other pages' reads, searched ONLY for the first widget of a type this
   * page does not carry yet (../patch/edit.ts → `DonorPage`). Read live, like `fresh`, on a real port.
   */
  donors?: readonly DonorPage[];
  runId?: string;
  /** Fixed clock, for tests. */
  now?: Date;
}

function defaultRunId(generatedAt: string): string {
  return `${generatedAt.replace(/[-:]/g, "").replace(".", "")}-${randomBytes(2).toString("hex")}`;
}

const short = (v: unknown, max = 80): string => {
  const s = JSON.stringify(v);
  return s === undefined ? "(absent)" : s.length > max ? `${s.slice(0, max)}…` : s;
};

/** A readable widget-by-widget account of what the port would change — the ledger's audit detail. */
export function describeChanges(before: JsonValue, after: JsonValue): PortChange[] {
  const out: PortChange[] = [];
  let diff: ReturnType<typeof compareModels>;
  try {
    diff = compareModels(before, after);
  } catch (e) {
    return [{ widget: "$page", property: "", what: `cannot be described widget by widget: ${(e as Error).message}` }];
  }
  for (const m of diff.moved) out.push({ widget: m.name, property: "", what: `moved ${m.why}` });
  for (const r of diff.removed) out.push({ widget: r.name, property: "", what: `removed from ${r.list}` });
  for (const a of diff.added) out.push({ widget: a.name, property: "", what: `added to ${a.list} at index ${a.index}` });
  for (const d of diff.props) out.push({ widget: d.widget, property: d.path, what: `${short(d.a)} → ${short(d.b)}` });
  return out;
}

/** The whole-page root replace of `value`. */
function rootReplace(page: string, value: JsonValue): PortRequest {
  const [moduleName, ...rest] = page.split(".");
  return { moduleName: moduleName!, pageName: rest.join("."), patches: [{ op: "replace", path: "", value }] };
}

/** Byte identity (key order counts). */
function identical(a: JsonValue, b: JsonValue): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** `op N (replace layoutGrid2/appearance/class): …` — how buildPatch attributes a per-op warning. */
const OP_WARNING = /^op (\d+) \([^)]*\): ([\s\S]+)$/;

/**
 * The op-by-op patch's warnings, for the plan that sends it. `patch.warnings` already carries both
 * the page-level ones (custom widgets on the page, structural ops, the edit's own) and one line per
 * per-op warning; the per-op lines are re-attributed here to the op's PATH — the thing an operator
 * re-reads after applying — and everything is deduped, so a warning a plan already holds (the same
 * edit's warnings, which `planPort` pushes itself) is not said twice.
 */
function patchWarnings(patch: PatchFile): string[] {
  const where = new Map(patch.ops.map((e) => [e.n, `op ${e.n} (${e.op} ${e.path})`]));
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (key: string, line: string): void => {
    if (seen.has(key)) return;
    seen.add(key);
    out.push(line);
  };
  for (const w of patch.warnings) {
    const m = OP_WARNING.exec(w);
    const at = m ? where.get(Number(m[1])) : undefined;
    if (m && at) push(`${m[1]}\u0000${m[2]}`, `${at}: ${m[2]}`);
    else push(`\u0000${w}`, w);
  }
  // Defensive: an op warning buildPatch did not also put in `patch.warnings` still reaches the plan.
  for (const e of patch.ops) for (const w of e.warnings ?? []) push(`${e.n}\u0000${w}`, `${where.get(e.n)!}: ${w}`);
  return out;
}

/**
 * The port plan. PURE except for reading the checkout's `mprcontents` (for the git revert path) —
 * it writes nothing, and calls nothing.
 */
export function planPort(input: PortInput): PortPlan {
  const generatedAt = (input.now ?? new Date()).toISOString();
  const runId = input.runId ?? defaultRunId(generatedAt);
  const mode = input.mode ?? "auto";
  const warnings: string[] = [];
  const notes: string[] = [];
  const summary: string[] = [];
  const opByOpRefusals: Refusal[] = [];

  // ---- the edited page, emitted against the FRESH read (D2: the gate is on this read, not on the fixture)
  let edited: JsonValue = input.fresh;
  let patch: PatchFile | undefined;
  if (input.tsx !== undefined) {
    const edit = prepareEdit({
      page: input.page,
      baseline: input.fresh,
      tsx: input.tsx,
      tsxFile: input.tsxFile ?? "(tsx)",
      ...(input.renames ? { renames: input.renames } : {}),
      designDefinitions: input.designDefinitions,
      ...(input.donors?.length ? { donors: input.donors } : {}),
      // A whole-page root replace can carry a Data Grid 2 column reorder (§3a, U1); op-by-op cannot,
      // and `patch` below is run WITHOUT this, so it still refuses and the port falls back.
      allowListReorder: true,
    });
    if (edit.refusals.length || edit.edited === undefined) {
      const pf = preflight({ page: input.page, fresh: input.fresh, request: input.fresh, designDefinitions: input.designDefinitions, widgetDefinitions: input.widgetDefinitions });
      return refused(input, runId, generatedAt, edit.refusals, pf, [
        "the TSX could not be turned into model JSON against this read: nothing is sent.",
        ...edit.refusals.map((r) => `REFUSED ${r.widget}: ${r.reason}`),
      ]);
    }
    edited = edit.edited;
    for (const s of edit.stripped) notes.push(`ignored mirror-only prop <${s.component} ${s.prop}> (DIVERGENCES.md ${s.divergence}: not model data)`);
    warnings.push(...edit.warnings);
  }

  // ---- step 2d (W2): the root-replace candidate. A port never reorders what it was not asked to
  // change, so the candidate is the edited page AS IT IS (the TSX is seeded from the read, so every
  // key the designer did not touch keeps the model's own order). `sorted` lists the design-property
  // maps in it that are not in sorted order: Studio Pro re-sorts those on a whole-page write, so
  // sending the page would reorder the widgets' compiled classes. That is refused unless
  // `allowNormalize`, in which case the sorted page is what goes on the wire and each re-sort is a
  // W2 warning. Either way this only matters if root replace is what gets chosen below — op-by-op
  // sends ops against the read — and a no-op sends nothing at all.
  const { page: sortedPage, sorted } = sortDesignProperties(edited);
  const rootValue = input.allowNormalize ? sortedPage : edited;

  // ---- step 7 (D2): op-by-op is the default; root replace is the escape hatch
  let chosen = "root-replace" as ChosenMode; // reassigned in the `noOp` closure, which TS does not track
  let why = "";
  let sent: JsonValue = rootValue;
  let request = rootReplace(input.page, rootValue) as PortRequest | null;
  const noOp = (reason: string): void => {
    chosen = "no-op";
    why = reason;
    sent = input.fresh;
    request = null;
  };

  if (identical(edited, input.fresh)) {
    // An identity port, or an edit that emits exactly the page that was read: nothing to send. It
    // must not become a root replace — that would rewrite (and re-sort) properties nobody changed.
    noOp(input.tsx === undefined ? "no TSX edit was given: this is an identity port — nothing is sent (zero ops); the read/emit round trip is proven by the pre-flight, not by a write." : "the TSX emits exactly the page that was read: nothing is sent (zero ops).");
  } else if (mode !== "root-replace" && input.tsx !== undefined) {
    patch = buildPatch({
      page: input.page,
      baseline: input.fresh,
      baselineFile: "(the fresh pg_read_page)",
      tsx: input.tsx,
      tsxFile: input.tsxFile ?? "(tsx)",
      ...(input.renames ? { renames: input.renames } : {}),
      uiRoot: input.uiRoot,
      checkout: input.checkout,
      ledgerDir: resolve(input.uiRoot, "out", "ports", `${input.page}-${runId}.ledger`),
      designDefinitions: input.designDefinitions,
      ...(input.donors?.length ? { donors: input.donors } : {}),
      runId,
    }).file;
    // pg_patch_page refuses a `replace` whose value is a list ("Invalid input"; seen on 11.15.0,
    // a caption's parameters): such a patch is an op-by-op refusal, so auto falls back.
    const listReplaces = patch.status === "ops" && patch.pgPatchPage ? patch.pgPatchPage.patches.filter((o) => o.op === "replace" && o.path !== "" && Array.isArray((o as { value?: unknown }).value)) : [];
    if (listReplaces.length) {
      patch.refusals.push(...listReplaces.map((o) => ({ widget: "$page", reason: `op ${o.path} replaces a whole list, which pg_patch_page refuses`, fix: "root replace (auto falls back to it)" })));
      patch.status = "refused" as typeof patch.status;
    }
    if (patch.status === "ops" && patch.pgPatchPage) {
      chosen = "op-by-op";
      why = `op-by-op expresses this edit in ${patch.ops.length} op(s) — D2 keeps it the default: its per-op warnings and ledger granularity are real information.`;
      request = { moduleName: patch.pgPatchPage.moduleName, pageName: patch.pgPatchPage.pageName, patches: patch.pgPatchPage.patches };
      sent = applyOps(input.fresh, patch.pgPatchPage.patches);
    } else if (patch.status === "no-change") {
      noOp("the TSX's changes amount to no model change: nothing is sent (zero ops).");
      opByOpRefusals.push(...patch.refusals);
    } else {
      opByOpRefusals.push(...patch.refusals);
      if (mode === "op-by-op") {
        const pf = preflight({ page: input.page, fresh: input.fresh, request: sortedPage, designDefinitions: input.designDefinitions, widgetDefinitions: input.widgetDefinitions });
        return refused(input, runId, generatedAt, patch.refusals, pf, [
          "--mode op-by-op was asked for and op-by-op refuses this edit; nothing is sent.",
          "Root replace is the sanctioned escape hatch (D2): re-run without --mode, or with --mode root-replace.",
        ]);
      }
      why = `op-by-op refuses this edit (${patch.refusals.length} refusal(s)) — root replace is D2's sanctioned escape hatch, and §3a proved it on exactly these shapes (a sibling reorder, a class write inside a Gallery item template, a Data Grid 2 column reorder).`;
      for (const r of patch.refusals) notes.push(`op-by-op refusal, dissolved by the whole-page port — ${r.widget}: ${r.reason}`);
    }
  } else if (mode === "root-replace") {
    why = "--mode root-replace was asked for.";
  }

  // ---- the chosen mode's own warnings. Each half is only true for the mode that is actually sent.
  if (chosen === "op-by-op" && patch) {
    // The op-by-op patch computes real danger signals — an unproven `remove`, a write inside a
    // Gallery / ListView / DG2 item template, a page holding custom widgets — and they used to be
    // dropped on the floor, though the `why` above sells op-by-op ON them.
    for (const w of patchWarnings(patch)) if (!warnings.includes(w)) warnings.push(w);
  } else if (chosen === "root-replace") {
    // step 2d (W2): only with --allow-normalize is the sorted page what goes on the wire, so only
    // then is every re-sort a real diff. Without it the pre-flight below refuses.
    if (input.allowNormalize) for (const s of sorted) {
      warnings.push(
        `W2 — ${s.widget}'s designProperties keys were re-sorted before sending (${s.before.join(", ")} → ${s.after.join(", ")}). Studio Pro sorts them on write anyway; sending them sorted makes the write its own fixed point. The compiled class order follows the model key order, so this DOES reorder this widget's classes — re-pull the fixture and re-seed the page afterwards.`,
      );
    }
  }

  // ---- step 2 (a–e). Op-by-op sends parts of a page, so it may not demand the WHOLE page be
  // sorted: W2 then shows up as a reported post-write normalization instead of a refusal.
  const pf = preflight({
    page: input.page,
    fresh: input.fresh,
    request: sent,
    designDefinitions: input.designDefinitions,
    widgetDefinitions: input.widgetDefinitions,
    sortedRequired: chosen === "root-replace",
    reportUnsorted: chosen !== "no-op",
  });

  const identity = chosen === "no-op" || identical(sent, input.fresh);
  const changes = describeChanges(input.fresh, sent);
  const ledger: PortLedger = {
    $ledger: LEDGER_FORMAT,
    page: input.page,
    runId,
    generatedAt,
    instance: input.instance,
    checkout: input.checkout,
    mode: chosen,
    granularity: GRANULARITY,
    before: clone(input.fresh),
    sent: clone(sent),
    changes,
    checkErrorsBefore: null,
    revert: { mcp: mcpRevert(input.page, clone(input.fresh)), git: gitRevert(input.checkout, input.page, input.fresh) },
  };

  const status: PortPlan["status"] = !pf.ok ? "refused" : identity ? "no-change" : "ready";
  if (!pf.ok) request = null;

  summary.push(
    `port ${input.page}: ${status.toUpperCase()} — ${chosen}`,
    why,
    identity ? "the request would be an IDENTITY write: what would be sent is byte-identical to what was read." : `${changes.length} change(s): ${changes.slice(0, 6).map((c) => `${c.widget}${c.property}`).join(", ")}${changes.length > 6 ? ", …" : ""}`,
  );
  for (const c of pf.checks) summary.push(`  pre-flight ${c.ok ? "PASS" : "REFUSE"}  ${c.check} — ${c.what}`);
  for (const p of pf.problems) summary.push(`  REFUSED ${p.widget}${p.pointer ? ` (${p.pointer})` : ""}: ${p.detail}`);
  if (chosen === "root-replace" && !input.allowNormalize && !pf.ok && sorted.length) {
    summary.push(
      `REFUSED — root replace would reorder the design properties of ${sorted.length} widget(s) the edit did not ask to change (${[...new Set(sorted.map((s) => s.widget))].join(", ")}): Studio Pro re-sorts a map's keys on a whole-page write, which reorders those widgets' compiled classes and means MCP can no longer revert the page exactly. Nothing is sent. Express the edit op-by-op, or re-run with --allow-normalize to accept the re-sort (it is then reported as W2).`,
    );
  }
  notes.push(...pf.notes);
  notes.push(...GRANULARITY);
  if (ledger.revert.git.problem) warnings.push(`the git revert path could not be resolved: ${ledger.revert.git.problem}`);

  return {
    $port: PORT_FORMAT,
    page: input.page,
    runId,
    generatedAt,
    status,
    mode: chosen,
    why,
    request,
    sent,
    identity,
    preflight: pf,
    sorted,
    ...(patch ? { patch } : {}),
    opByOpRefusals,
    ledger,
    summary,
    warnings,
    notes,
  };
}

function refused(input: PortInput, runId: string, generatedAt: string, refusals: readonly Refusal[], pf: PreflightResult, summary: string[]): PortPlan {
  const ledger: PortLedger = {
    $ledger: LEDGER_FORMAT,
    page: input.page,
    runId,
    generatedAt,
    instance: input.instance,
    checkout: input.checkout,
    mode: "root-replace",
    granularity: GRANULARITY,
    before: clone(input.fresh),
    sent: clone(input.fresh),
    changes: [],
    checkErrorsBefore: null,
    revert: { mcp: mcpRevert(input.page, clone(input.fresh)), git: gitRevert(input.checkout, input.page, input.fresh) },
  };
  return {
    $port: PORT_FORMAT,
    page: input.page,
    runId,
    generatedAt,
    status: "refused",
    mode: "root-replace",
    why: "refused before any request was built",
    request: null,
    sent: clone(input.fresh),
    identity: true,
    preflight: pf,
    sorted: [],
    opByOpRefusals: [...refusals],
    ledger,
    summary: [`port ${input.page}: REFUSED`, ...summary],
    warnings: [],
    notes: [...GRANULARITY],
  };
}

// ------------------------------------------------------------------------------------ the write

export interface PortOutcome {
  page: string;
  runId: string;
  /** true only when the page is EDITED, no new errors, and nothing was reverted. */
  ok: boolean;
  applied: boolean;
  /** What pg_patch_page said (W7: a timeout is not a failure). */
  write?: { message?: string; timedOut: boolean; ms: number };
  classification?: Classification;
  errorsBefore?: CheckErrors;
  errorsAfter?: CheckErrors;
  newErrors: string[];
  normalizations: Normalization[];
  /** The revert, when one was attempted. */
  revert?: {
    attempted: true;
    why: string;
    exact: boolean;
    classification?: Classification;
    /** Printed when the MCP revert was not byte-exact: the git path, to run by hand. */
    git: GitRevert;
    lines: string[];
  };
  lines: string[];
}

export interface RunOptions {
  /** Nothing is written unless this is true. */
  apply?: boolean;
  /** An identity write is refused unless this is true (it changes nothing; it is a proof, not a port). */
  allowIdentity?: boolean;
  log?: (s: string) => void;
}

/**
 * Steps 3–5, against a live Studio Pro. `client` must be built with `allowWrites: true` and
 * `options.apply` must be true, or nothing is written.
 */
export async function runPort(plan: PortPlan, client: PortClient, options: RunOptions = {}): Promise<PortOutcome> {
  const lines: string[] = [];
  const log = (s: string) => {
    lines.push(s);
    options.log?.(s);
  };
  const out: PortOutcome = { page: plan.page, runId: plan.runId, ok: false, applied: false, newErrors: [], normalizations: [], lines };

  const served = await client.instance();
  log(`instance: the server serves "${served}" (guarded, plan §0 rule 3)`);
  if (plan.status === "refused") {
    log("REFUSED by pre-flight: nothing was sent.");
    return out;
  }
  if (plan.mode === "no-op" || !plan.request) {
    log("NOTHING TO SEND: the edit changes nothing in the model (an identity port writes nothing, so there is nothing to prove by writing). No request was built.");
    return out;
  }
  if (plan.identity && !options.allowIdentity) {
    log("the request is an IDENTITY write (byte-identical to what was read): pass allowIdentity to send it as a proof, or make an edit first.");
    return out;
  }
  if (!options.apply) {
    log("DRY RUN: the request above was built and pre-flighted, and nothing was sent.");
    return out;
  }

  // step 2f — the error state before the write
  const errorsBefore = parseCheckErrors(await client.checkErrors(plan.page));
  out.errorsBefore = errorsBefore;
  plan.ledger.checkErrorsBefore = errorsBefore;
  log(`ped_check_errors BEFORE: ${errorsBefore.clean ? "No errors found." : `${errorsBefore.entries.length} entr(ies)`}`);

  // step 3 — write, then settle
  const write = await client.patchPage(plan.page, plan.request.patches);
  out.write = write;
  out.applied = true;
  log(write.timedOut ? `pg_patch_page TIMED OUT after ${write.ms} ms — W7: NOT a failure. Studio Pro serves one request at a time, so the re-read below waits for the write and then returns what it wrote.` : `pg_patch_page returned after ${write.ms} ms: ${write.message ?? "(no message)"}`);

  const after = await client.readPage(plan.page);
  const classification = classifyWrite({ sent: plan.sent, before: plan.ledger.before, after });
  out.classification = classification;
  out.normalizations = classification.normalizations;
  log(`settled: ${classification.state} — ${classification.detail}`);
  for (const n of classification.normalizations) log(`  normalization (${n.kind}) at ${n.pointer}: ${n.detail}`);
  for (const d of classification.unexplained) log(`  UNEXPLAINED ${d.kind} at ${d.pointer}: ${short(d.a)} vs ${short(d.b)}`);

  // step 4 — post-write verification
  const errorsAfter = parseCheckErrors(await client.checkErrors(plan.page));
  out.errorsAfter = errorsAfter;
  const fresh = newErrors(errorsBefore, errorsAfter);
  out.newErrors = fresh;
  log(`ped_check_errors AFTER: ${errorsAfter.clean ? "No errors found." : `${errorsAfter.entries.length} entr(ies)`}${fresh.length ? ` — ${fresh.length} NEW` : ""}`);
  for (const e of fresh) log(`  NEW ERROR (W5): ${e}`);

  const failed = classification.state !== "EDITED" || fresh.length > 0;
  if (!failed) {
    out.ok = true;
    log(`PORT OK — the page is EDITED${classification.exact ? " (byte-exact)" : ` modulo ${classification.normalizations.length} reported normalization(s)`}, and no new ped_check_errors entry.`);
    for (const g of GRANULARITY) log(`note: ${g}`);
    return out;
  }

  // step 5 — revert
  const why = classification.state !== "EDITED" ? `the page settled ${classification.state}, not EDITED` : `${fresh.length} ped_check_errors entr(ies) that were not there before (W5)`;
  const revertLines: string[] = [`REVERTING: ${why}.`];
  log(revertLines[0]!);
  const mcp = plan.ledger.revert.mcp;
  const back = await client.patchPage(plan.page, mcp.request.patches);
  revertLines.push(back.timedOut ? `revert write TIMED OUT after ${back.ms} ms (W7): settling by re-reading.` : `revert write returned after ${back.ms} ms.`);
  const restored = await client.readPage(plan.page);
  const revertClass = classifyWrite({ sent: plan.ledger.before, before: plan.sent, after: restored });
  const exact = revertClass.state === "EDITED" && revertClass.exact;
  revertLines.push(exact ? "the page is back to the before-value, BYTE for byte." : `the MCP revert is NOT byte-exact (${revertClass.state}${revertClass.normalizations.length ? `, ${revertClass.normalizations.map((n) => n.kind).join(", ")}` : ""}) — W6. Take the git path:`);
  if (!exact) {
    for (const s of plan.ledger.revert.git.steps) revertLines.push(`  ${s}`);
    for (const c of plan.ledger.revert.git.commands) revertLines.push(`  $ ${c}`);
    revertLines.push("  W8: never use Ctrl+Z — MCP writes are not on Studio Pro's undo stack.");
  }
  for (const l of revertLines.slice(1)) log(l);
  out.revert = { attempted: true, why, exact, classification: revertClass, git: plan.ledger.revert.git, lines: revertLines };
  return out;
}

/** True when a value is a page-shaped LightPage (the five top-level keys §3a names). */
export function looksLikeLightPage(v: JsonValue): boolean {
  return isPlainObject(v) && ["title", "layout", "parameters", "variables", "widgets"].every((k) => k in (v as Record<string, JsonValue>));
}

/** Widget names of a page, for a quick sanity line in the port's output. */
export function widgetCount(page: JsonValue): number {
  try {
    return indexWidgets(page).size;
  } catch {
    return -1;
  }
}
