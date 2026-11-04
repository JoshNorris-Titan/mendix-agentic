/**
 * `npm run port -- <Page> [options]` — P2's command.
 *
 *   npm run port -- <Page>                          DRY RUN against the live model (the default):
 *                                                   read the page, build the request, run the
 *                                                   pre-flight, write the plan and the ledger, STOP.
 *   npm run port -- <Page> --fresh <file>           the same, against a saved read (no Studio Pro)
 *   npm run port -- <Page> --tsx <file>             port that TSX instead of the registry page's
 *   npm run port -- <Page> --no-tsx                 no TSX at all: an IDENTITY port, a no-op: the
 *                                                   page as it was read is pre-flighted (the
 *                                                   read/emit round trip) and nothing is sent —
 *                                                   without the page file being involved at all
 *   npm run port -- <Page> --donor <Other.Page>     (repeatable) when the TSX adds the FIRST widget of
 *                                                   a type this page does not carry, take its proven
 *                                                   pg_read_page shape from that page's live read —
 *                                                   same guards as a sibling template (edit.ts →
 *                                                   DonorPage). `--donor <Other.Page>=<file>` uses a
 *                                                   saved read instead, for dry runs only
 *   npm run port -- <Page> --rename old=new         as `patch`
 *   npm run port -- <Page> --mode op-by-op|root-replace   D2's default is op-by-op, falling back to
 *                                                   root replace when op-by-op refuses the edit
 *   npm run port -- <Page> --apply --i-have-a-gate --instance "<app name>"
 *                                                   THE ONLY FORM THAT WRITES. A model write is a
 *                                                   gated change: `--apply` also needs `--i-have-a-gate`,
 *                                                   and the instance must be named explicitly — the
 *                                                   port refuses to write to the configured `main`.
 *   npm run port -- <Page> --allow-normalize        accept a normalization a whole-page write cannot avoid (a root
 *                                                   replace of a page with unsorted design-property maps is REFUSED
 *                                                   without it)
 *   npm run port -- <Page> --apply … --identity     only matters for a page whose plan holds a byte-identical
 *                                                   request; an unchanged page is a no-op (nothing is sent)
 *
 *   npm run port -- <Page> --frozen-ok "<why>"    required for the frozen PDF documents
 *
 * `--out` inside the model checkout (or any folder holding a .mpr) is refused before anything is read.
 *
 * Exit: 0 ready / applied and verified · 1 refused, or a write that did not verify · 2 usage.
 *
 * Output goes to `out/ports/<Page>-<runId>/` — `plan.json` (the request, the pre-flight, both revert
 * paths), `ledger.json` (step 6's before-value) and `run.log`. Nothing is written to a checkout.
 * `plan.json` and `ledger.json` are on disk BEFORE anything is sent: the ledger is the only MCP
 * revert artifact, so it may not depend on the write succeeding. If `runPort` throws, `run.log` and
 * an `outcome.json` recording the throw are written too, and the exit is 1.
 */
import { isFrozenDocument } from "../../src/layouts/documentPageClasses.ts";
import { mkdirSync, existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { assertNotRealCheckout, loadConfig } from "../../src/config.ts";
import type { JsonValue } from "../ir.ts";
import { loadDesignDefinitions } from "../design-defs.ts";
import { isMaterialized, pageTsxFile, readJson, registryPage, UsageError } from "../patch/pages.ts";
import { WIDGET_NAME } from "../patch/edit.ts";
import { McpPortClient, type McpOptions, type PortClient } from "./mcp.ts";
import { loadWidgetDefinitions } from "./mpk.ts";
import { planPort, runPort, type PortMode, type PortPlan } from "./port.ts";

type Log = (s: string) => void;

/** The Studio Pro seam. Only the tests hand one in; `npm run port` always gets `McpPortClient`. */
export interface PortCliDeps {
  client?: (options: McpOptions) => PortClient & { readonly url: string };
}

const USAGE = [
  "usage: npm run port -- <Page> [--tsx <file> | --no-tsx] [--fresh <file>] [--donor <Module.Page>[=<file>]]… [--rename old=new]… [--mode auto|op-by-op|root-replace]",
  "                          [--out <dir>] [--apply --i-have-a-gate --instance <id> [--port <n>]] [--identity] [--allow-normalize] [--frozen-ok <why>]",
  "A model write is a gated change (Gate 4, build in the model, in the suite's gated workflow). Without --apply nothing is sent.",
].join("\n");

interface Parsed {
  positional: string[];
  values: Map<string, string[]>;
  flags: Set<string>;
}

function parseArgs(argv: readonly string[], valued: readonly string[], flags: readonly string[]): Parsed {
  const out: Parsed = { positional: [], values: new Map(), flags: new Set() };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (valued.includes(a)) {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith("--")) throw new UsageError(`${a} needs a value`);
      out.values.set(a, [...(out.values.get(a) ?? []), v]);
      i++;
    } else if (flags.includes(a)) out.flags.add(a);
    else if (a.startsWith("--")) throw new UsageError(`unknown option ${a}`);
    else out.positional.push(a);
  }
  return out;
}

const one = (p: Parsed, flag: string): string | undefined => {
  const v = p.values.get(flag);
  if (v && v.length > 1) throw new UsageError(`${flag} is given twice`);
  return v?.[0];
};

const MODES: PortMode[] = ["auto", "op-by-op", "root-replace"];

export async function runPortCli(argv: readonly string[], log: Log = console.log, deps: PortCliDeps = {}): Promise<number> {
  const cfg = loadConfig();
  let page: string;
  let tsxFile: string | undefined;
  let freshFile: string | undefined;
  let outDir: string | undefined;
  let mode: PortMode;
  let renames: Array<{ from: string; to: string }>;
  let apply: boolean;
  let identity: boolean;
  let allowNormalize: boolean;
  let instance: string;
  let port: number;
  let donorArgs: Array<{ page: string; file?: string }>;
  try {
    const p = parseArgs(argv, ["--tsx", "--fresh", "--donor", "--rename", "--mode", "--out", "--instance", "--port", "--frozen-ok"], ["--apply", "--i-have-a-gate", "--identity", "--no-tsx", "--allow-normalize"]);
    if (p.positional.length !== 1) throw new UsageError(`port takes ONE page (got ${p.positional.length})`);
    page = registryPage(p.positional[0]!).name;
    // The PDF documents are frozen. Their look is owned by the document stylesheet and
    // proven only on a real cloud-generated PDF, so a page port -- the path a bulk restyle takes --
    // is refused unless it says why, in words that go into the log.
    if (isFrozenDocument(page)) {
      const why = one(p, "--frozen-ok")?.trim();
      if (!why) {
        throw new UsageError(`${page} is a frozen PDF document: its look is pinned in the document stylesheet and a change is accepted only on a before/after cloud-generated PDF. Port it only as part of a gated change to the document itself, with --frozen-ok "<ticket and reason>".`);
      }
      log(`port: ${page} is a frozen PDF document — ported under --frozen-ok: ${why}`);
    }
    const tsxArg = one(p, "--tsx");
    // An INTERPRETED page has no src/pages/*.tsx, so there is no edit to carry into the model —
    // and seeding its fixture and sending THAT would push the fixture's model back at a model that
    // may have moved since. Materialize it, edit it, then port it.
    if (!tsxArg && !p.flags.has("--no-tsx") && !isMaterialized(page)) {
      throw new UsageError(`${page} is interpreted: it has no src/pages/*.tsx, so there is no page edit to port. \`npm run materialize -- ${page} --why "<reason>"\` gives it one; \`--no-tsx\` ports the live page unchanged.`);
    }
    tsxFile = p.flags.has("--no-tsx") ? undefined : tsxArg ? resolve(tsxArg) : pageTsxFile(cfg.uiRoot, page);
    if (tsxFile && !existsSync(tsxFile)) throw new UsageError(`no such file: ${tsxFile}`);
    freshFile = one(p, "--fresh") ? resolve(one(p, "--fresh")!) : undefined;
    if (freshFile && !(existsSync(freshFile) && statSync(freshFile).isFile())) throw new UsageError(`--fresh: no such file: ${freshFile}`);
    const m = (one(p, "--mode") ?? "auto") as PortMode;
    if (!MODES.includes(m)) throw new UsageError(`--mode must be one of ${MODES.join(", ")}`);
    mode = m;
    outDir = one(p, "--out") ? resolve(one(p, "--out")!) : undefined;
    if (outDir) {
      // never write a plan or ledger inside the model checkout (refused before the model is read)
      try {
        assertNotRealCheckout(outDir, cfg);
      } catch (e) {
        throw new UsageError(`--out: ${(e as Error).message}`);
      }
    }
    renames = (p.values.get("--rename") ?? []).map((r) => {
      const mm = /^([^=\s]+)=([^=\s]+)$/.exec(r);
      if (!mm) throw new UsageError(`--rename needs old=new, got "${r}"`);
      if (!WIDGET_NAME.test(mm[2]!)) throw new UsageError(`--rename ${r}: "${mm[2]}" is not a widget name`);
      return { from: mm[1]!, to: mm[2]! };
    });
    donorArgs = (p.values.get("--donor") ?? []).map((d) => {
      const eq = d.indexOf("=");
      const donorPage = registryPage(eq < 0 ? d : d.slice(0, eq)).name;
      if (donorPage === page) throw new UsageError(`--donor ${d}: a page cannot be its own donor`);
      if (eq < 0) return { page: donorPage };
      const file = resolve(d.slice(eq + 1));
      if (!(existsSync(file) && statSync(file).isFile())) throw new UsageError(`--donor ${d}: no such file: ${file}`);
      return { page: donorPage, file };
    });
    apply = p.flags.has("--apply");
    identity = p.flags.has("--identity");
    allowNormalize = p.flags.has("--allow-normalize");
    instance = one(p, "--instance") ?? cfg.instance;
    port = Number(one(p, "--port") ?? cfg.mcpPort);
    if (apply) {
      if (!p.flags.has("--i-have-a-gate")) {
        throw new UsageError("--apply writes to the Mendix model, which is a gated change (Gate 4 of the suite's gated workflow). Add --i-have-a-gate to say the gate is open.");
      }
      if (one(p, "--instance") === undefined) throw new UsageError(`--apply needs --instance <app name>: naming the app ("${cfg.instance}") is what proves you meant this workspace`);
      if (freshFile) throw new UsageError("--apply reads the page itself: --fresh is for dry runs only (D2 gates on a read taken IMMEDIATELY before writing)");
      if (donorArgs.some((d) => d.file)) throw new UsageError("--apply reads each donor live: --donor <Page>=<file> is for dry runs only");
    }
  } catch (e) {
    if (e instanceof UsageError) {
      log(e.message);
      log(USAGE);
      return 2;
    }
    throw e;
  }

  const designDefinitions = loadDesignDefinitions(cfg.checkout);
  const widgetDefinitions = loadWidgetDefinitions(cfg.checkout);
  const clientOptions: McpOptions = { instance, port, allowWrites: apply };
  const client = deps.client ? deps.client(clientOptions) : new McpPortClient(clientOptions);

  // The read D2 gates on: live, taken immediately before the write — or a saved one for a dry run.
  let fresh: JsonValue;
  if (freshFile) {
    fresh = readJson(freshFile) as JsonValue;
    log(`fresh: ${freshFile} (a saved read — a DRY RUN only; --apply always reads live)`);
  } else {
    try {
      fresh = await client.readPage(page);
      log(`fresh: pg_read_page ${page} from ${client.url} (instance ${instance})`);
    } catch (e) {
      log(`cannot read ${page}: ${(e as Error).message}`);
      log("Is Studio Pro open on that instance with its MCP server enabled (G2)? Or pass --fresh <a saved pg_read_page> for an offline dry run.");
      return 1;
    }
  }

  const donors: Array<{ page: string; baseline: JsonValue }> = [];
  for (const d of donorArgs) {
    if (d.file) {
      donors.push({ page: d.page, baseline: readJson(d.file) as JsonValue });
      log(`donor: ${d.page} from ${d.file} (a saved read — a DRY RUN only)`);
      continue;
    }
    try {
      donors.push({ page: d.page, baseline: await client.readPage(d.page) });
      log(`donor: pg_read_page ${d.page} from ${client.url} (read only: a donor is never written)`);
    } catch (e) {
      log(`cannot read donor ${d.page}: ${(e as Error).message}`);
      return 1;
    }
  }

  const plan = planPort({
    page,
    fresh,
    ...(donors.length ? { donors } : {}),
    ...(tsxFile ? { tsx: readFileSync(tsxFile, "utf8"), tsxFile } : {}),
    ...(renames.length ? { renames } : {}),
    designDefinitions,
    widgetDefinitions,
    checkout: cfg.checkout,
    instance,
    uiRoot: cfg.uiRoot,
    mode,
    ...(allowNormalize ? { allowNormalize: true } : {}),
  });

  const dir = outDir ?? resolve(cfg.uiRoot, "out", "ports", `${page}-${plan.runId}`);
  mkdirSync(dir, { recursive: true });
  for (const l of plan.summary) log(l);
  for (const n of plan.notes) log(`note: ${n}`);
  for (const w of plan.warnings) log(`WARNING: ${w}`);

  const ledgerFile = resolve(dir, "ledger.json");
  const writePlan = (): void => {
    writeFileSync(resolve(dir, "plan.json"), `${JSON.stringify(plan, null, 2)}\n`);
    writeFileSync(ledgerFile, `${JSON.stringify(plan.ledger, null, 2)}\n`);
  };

  // `ledger.json` holds the whole-page before-value: it is the ONLY MCP revert artifact, and
  // `runPort` can throw with the model ALREADY WRITTEN (a transport error or a truncated read on
  // the post-write re-read, `ped_check_errors`, or the revert write itself). So it goes to disk
  // BEFORE anything is sent; it is rewritten afterwards to pick up `checkErrorsBefore`.
  writePlan();

  let exitCode = plan.status === "refused" ? 1 : 0;
  const runLog: string[] = [];
  if (apply) {
    let outcome;
    try {
      outcome = await runPort(plan, client, { apply: true, allowIdentity: identity, log: (s) => log(s) });
    } catch (e) {
      const err = e instanceof Error ? e : new Error(String(e));
      const lines = [
        `runPort THREW: ${err.message}`,
        `THE MODEL MAY HAVE BEEN WRITTEN. ${page} was not verified and was not reverted — the throw happened somewhere between the write and the verdict.`,
        `The revert artifact IS on disk: ${ledgerFile} — its \`before\` is the whole pg_read_page taken before the write, and \`revert.mcp\` is the one root replace that puts it back.`,
        "Take a fresh pg_read_page of the page and compare it against the ledger's `before` BEFORE doing anything else; if it differs, apply `revert.mcp`, and if that is not byte-exact take `revert.git`.",
        "W8: never use Ctrl+Z — MCP writes are not on Studio Pro's undo stack.",
      ];
      runLog.push(...lines, "", err.stack ?? "(no stack)");
      for (const l of lines) log(l);
      writeFileSync(
        resolve(dir, "outcome.json"),
        `${JSON.stringify({ page, runId: plan.runId, ok: false, applied: "unknown", threw: { message: err.message, name: err.name, stack: err.stack ?? null }, ledger: ledgerFile, lines }, null, 2)}\n`,
      );
      writeFileSync(resolve(dir, "run.log"), `${runLog.join("\n")}\n`);
      // The ledger is already on disk; this only adds `checkErrorsBefore` if runPort got that far.
      try {
        writePlan();
      } catch {
        /* the pre-write ledger stands — never let a rewrite failure take it away */
      }
      log(`port ${page}: plan.json, ledger.json → ${dir}`);
      return 1;
    }
    runLog.push(...outcome.lines);
    exitCode = outcome.ok ? 0 : 1;
    writeFileSync(resolve(dir, "outcome.json"), `${JSON.stringify(outcome, null, 2)}\n`);
  } else if (plan.mode === "no-op" && plan.status !== "refused") {
    log("NOTHING TO SEND: the edit changes nothing in the model, so no request was built (an --apply would send nothing either).");
  } else if (plan.status !== "refused") {
    log("DRY RUN: the request is in plan.json and NOTHING was sent. Add --apply --i-have-a-gate --instance <id> to write it.");
  }

  writePlan();
  writeFileSync(resolve(dir, "run.log"), `${runLog.join("\n")}\n`);
  log(`port ${page}: plan.json, ledger.json → ${dir}`);
  return exitCode;
}

/** The plan of a page, for a caller that wants it without the file output (tests, the runbook). */
export type { PortPlan };
