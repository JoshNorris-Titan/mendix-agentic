/**
 * The S6 translator: model JSON (pg_read_page) ⇄ TSX built from library components + a raw sidecar.
 *
 *   seed(json, { page })          → { tsx, sidecar, report }         ./seed.ts
 *   emit(tsx, sidecar)            → { json, unused }                  ./emit.ts   (parses the TSX, never runs it)
 *   roundtrip(json, { page })     → emit(seed(json)) deep-equal json  (key order included)
 *   compareTrees(a, b, allow)     → element-tree differences          ./compare.ts
 *   readCorpus(uiRoot)            → the round-trip corpus + the named exclusions  ./corpus.ts
 *
 * The sidecar format is documented in ./template.ts; which model key goes to which prop, in
 * ./specs.ts; the value conversions, in ./codecs.ts. `translator/patch/` is S7's. Node only.
 */
import { emit, type EmitResult } from "./emit.ts";
import { firstDifference, type JsonValue } from "./ir.ts";
import { seed, type SeedOptions, type SeedResult } from "./seed.ts";
import type { Sidecar } from "./template.ts";

export { seed, seedTree, pageNames, jsonKind, typeLabel, type SeedOptions, type SeedResult, type SeedTree, type SeedReport } from "./seed.ts";
export { loadDesignDefinitions } from "./design-defs.ts";
export { emit, emitFromRoot, EmitError, MissingSidecarEntry, type EmitResult } from "./emit.ts";
export { parseModule, TsxParseError, type ParsedModule } from "./parse.ts";
export { printModule, printNode } from "./print.ts";
export { compareTrees, type Allowance, type TreeDifference } from "./compare.ts";
export { readCorpus, corpusPageName, EXCLUDED, type CorpusFile, type ExcludedFile } from "./corpus.ts";
export { SIDECAR_FORMAT, MACROS, type Sidecar, type SidecarMeta, type Hole, type Template } from "./template.ts";
export { SPECS, LAYOUTS, COMPOSITES, specFor, specForComponent, type WidgetSpec, type Rule } from "./specs.ts";
export { CODECS, Refuse, parseStyle, serializeStyle, attributeVisibilityExpression, type Codec, type CodecEnv } from "./codecs.ts";
export { deepEqual, firstDifference, JsxElement, JsxFragment, JsxText, JsxExpression, type JsonValue, type PropValue } from "./ir.ts";

export interface RoundtripOutcome {
  ok: boolean;
  /** The first difference between emit(seed(json)) and json (key order counts). */
  difference?: { path: string; a: unknown; b: unknown };
  /** Emit threw (e.g. a sidecar entry is missing). */
  error?: string;
  seeded: SeedResult;
  emitted?: EmitResult;
}

/**
 * emit(seed(json)) against json. The sidecar goes through JSON text on the way, as it does on disk,
 * and the TSX is re-parsed from its source text.
 */
export function roundtrip(json: unknown, options: SeedOptions = {}): RoundtripOutcome {
  const seeded = seed(json, options);
  return check(json, seeded, seeded.tsx, JSON.parse(JSON.stringify(seeded.sidecar)) as Sidecar);
}

/** Emits `tsx` + `sidecar` and compares with `json` — for negative controls on a seeded pair. */
export function check(json: unknown, seeded: SeedResult, tsx: string, sidecar: Sidecar): RoundtripOutcome {
  let emitted: EmitResult;
  try {
    emitted = emit(tsx, sidecar);
  } catch (e) {
    return { ok: false, error: (e as Error).message, seeded };
  }
  const difference = firstDifference(emitted.json, json as JsonValue);
  return { ok: difference === undefined, ...(difference ? { difference } : {}), seeded, emitted };
}
