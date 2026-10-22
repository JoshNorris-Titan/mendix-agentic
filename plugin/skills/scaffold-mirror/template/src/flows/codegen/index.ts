/**
 * THE GENERATOR (M5 plan P4 steps 2–4) — `deployment/model/model.mdp` → `src/flows/generated/**`.
 * Node only: it reads the build's model. Nothing in the browser bundle imports this file; the
 * generated files and `../runtime.ts` are all the app loads.
 *
 * WHICH FLOWS. The closure of every mirrored page (P6; it was the six of plan §3h / Appendix C)
 * AND of the whole NAVIGATION DOCUMENT: every flow those name, closed over the flows they call. The
 * navigation document is a root in its own right because nothing in it is reachable from a page —
 * `Main.NAV_TitanManagerDashboard` (a menu item) and `Main.NAV_ProjectManager_Goto` (the project
 * manager's home page) both sat outside the closure and were neither generated nor refused, so "My
 * Dashboard" had nothing to run and signing in had nowhere to land. Each is generated if it CAN be —
 * `emitFlow` refuses anything it will not print (a Java action, a refused XPath constraint, a graph
 * that does not structure) and the refusal is REPORTED, with its reason, by `npm run flows:generate`
 * and by test/P4/codegen.test.ts. A refused flow is simply not registered, so it stays a sample
 * binding or a loud stub — exactly D7's resolution order.
 *
 * THE REGENERATE-AND-DIFF CHECK (`npm run flows:check`, modelled on `roundtrip`): every file under
 * `src/flows/generated/` is regenerated in memory and compared byte for byte with what is on disk.
 * A hand edit, or a model change nobody regenerated for, fails — so the generated tree cannot drift
 * from the model in silence. To change behaviour, write an override (`src/flows/overrides/`), which
 * the registry resolves ahead of the generated flow.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { UI_ROOT, type MirrorConfig } from "../../config.ts";
import { readMdp, readTexts, type Mdp } from "../../model/mdp.ts";
import { MIRRORED_PAGES } from "../../pages/registry.ts";
import { RESPONSIVE_MENU } from "../../layouts/navigation.ts";
import { flowClosure, readFlow, flowDocuments, type FlowIR } from "../read.ts";
import { emitFlow, safeExportName } from "./emit.ts";
import { CodegenRefusal } from "./expression.ts";

export { CodegenRefusal } from "./expression.ts";
export { emitFlow } from "./emit.ts";

/** Where the generated tree lives, relative to `ui/`. */
export const GENERATED_DIR = "src/flows/generated";

/**
 * The pages whose flows are in scope — **every mirrored page** (P6). It was the six the mirror held
 * before P3 widened it to 59 (the plan's own closure, §3h); P6 widened it to the registry, because a
 * page whose data source is a stub cannot show data at all, and the plan prefers a generated flow to
 * a hand-written binding (D1, D7) for exactly the reason R2 caught on ConsultantDashboard.
 *
 * Reading the registry rather than a list means a newly mirrored page brings its flows with it.
 */
export const SEED_PAGES: readonly string[] = MIRRORED_PAGES.map((p) => p.name);

export interface GeneratedFile {
  /** Qualified flow name. */
  flow: string;
  /** Path under `ui/`, e.g. `src/flows/generated/Main/DS_Timesheet_Get.ts`. */
  path: string;
  code: string;
}

export interface Refusal {
  flow: string;
  reason: string;
}

export interface GenerateResult {
  files: GeneratedFile[];
  refused: Refusal[];
  /** Every flow considered, in name order. */
  considered: string[];
}

/**
 * The flow closure of `SEED_PAGES` **and the navigation document**, read from `model.mdp`.
 *
 * `flowClosure` scans a seed for any string that names a flow, so the navigation document goes in
 * whole — its menu items' microflows and its role-based home pages' alike, wherever they sit — and
 * the strings in it that name no flow (its pages) are ignored. The mirror's own transcription of
 * the menu (`src/layouts/navigation.ts`) goes in beside it, so a flow it names that the document
 * somehow does not is generated too rather than quietly stubbed.
 */
export function closureFlows(mdp: Mdp, texts: ReadonlyMap<string, string>): FlowIR[] {
  const pages = SEED_PAGES.map((p) => JSON.parse(readFileSync(resolve(UI_ROOT, "fixtures", "model", `${p}.json`), "utf8")) as unknown);
  const navigation = mdp.documents.filter((d) => d.$Type === "Navigation$NavigationDocument");
  const names = new Set(flowClosure(mdp, [...pages, ...navigation, RESPONSIVE_MENU]));
  return flowDocuments(mdp)
    .filter((d) => typeof d.QualifiedName === "string" && names.has(d.QualifiedName))
    .map((d) => readFlow(d, { texts }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** The file a flow is generated into. */
export function fileFor(flow: FlowIR): string {
  return `${GENERATED_DIR}/${flow.module}/${flow.shortName}.ts`;
}

/** Generates every flow in scope; a flow the emitter refuses is reported, never half-written. */
export function generateFlows(cfg: MirrorConfig): GenerateResult {
  const mdp = readMdp(cfg);
  const flows = closureFlows(mdp, readTexts(cfg));
  const files: GeneratedFile[] = [];
  const refused: Refusal[] = [];
  for (const flow of flows) {
    try {
      files.push({ flow: flow.name, path: fileFor(flow), code: emitFlow(flow) });
    } catch (err) {
      if (!(err instanceof CodegenRefusal)) throw err;
      refused.push({ flow: flow.name, reason: err.message });
    }
  }
  files.push({ flow: "(index)", path: `${GENERATED_DIR}/index.ts`, code: indexFile(flows, files) });
  return { files, refused, considered: flows.map((f) => f.name) };
}

/** `src/flows/generated/index.ts` — the table the registry reads (D7 step 3: registering IS the move). */
function indexFile(flows: readonly FlowIR[], files: readonly GeneratedFile[]): string {
  const generated = flows.filter((f) => files.some((x) => x.flow === f.name));
  const imports = generated.map((f) => `import { ${safeExportName(f)} } from "./${f.module}/${f.shortName}.ts";`);
  const entries = generated.map((f) => `  ${safeExportName(f)},`);
  return [
    "/**",
    " * THE GENERATED FLOW TABLE (M5 plan P4 step 3) — GENERATED by `npm run flows:generate`.",
    " *",
    " * Registering a flow here is the whole move from a `sample.json` binding to generated code (D7):",
    " * `src/flows/registry.ts` resolves a hand-written override first, then this table, then the",
    " * binding adapter, then a loud stub — and no caller changes.",
    " *",
    ` * ${generated.length} flow(s), from the closure of all ${SEED_PAGES.length} mirrored pages and the navigation document.`,
    " *",
    " * DO NOT EDIT BY HAND — `npm run flows:check` fails when this tree drifts from the model.",
    " */",
    'import type { GeneratedFlow } from "../runtime.ts";',
    ...imports,
    "",
    "/** Every flow generated from the model, in name order. */",
    "export const GENERATED_FLOWS: readonly GeneratedFlow[] = [",
    ...entries,
    "];",
    "",
  ].join("\n");
}
