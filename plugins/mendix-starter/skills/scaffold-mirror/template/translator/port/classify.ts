/**
 * P2 steps 3 and 4 — what the page IS after a write, and whether that is acceptable.
 *
 * §3j says a `pg_patch_page` write can end three ways that all look alike from the client:
 *   - it landed (**EDITED**);
 *   - it did not (**ORIGINAL**) — and the call may still have reported success;
 *   - it landed as something else (**NEITHER**), which is the dangerous one.
 * **W7** adds a fourth shape: `Request timed out` after 30 s while the write is still running. That
 * is ambiguous, not a failure — Studio Pro serves one request at a time, so the next `pg_read_page`
 * blocks until the write finishes and then returns the written state. So the classification is
 * always made from a FRESH READ, never from the call's return message (rule 6 in the plan's §0).
 *
 * EDITED is required, and it is compared **modulo exactly two known normalizations, each reported**:
 *   - **W2** design-property key order (the port sends them sorted, so this should not fire; it is
 *     kept because an op-by-op write does not re-sort the whole page);
 *   - **W6** a parameter mapping Studio Pro stored for a parameter the page left implicit.
 * Anything else is a failure, and so is any `ped_check_errors` entry that was not there before
 * (**W5**) — whose text is parsed per **G9**: a clean result is exactly `No errors found.`, and a
 * non-clean one carries a `<system-reminder>` trailer that is tool output, not data.
 *
 * Pure: no IO, no MCP. The port hands it the three page values and the two error texts.
 */
import { deepEqual, isPlainObject, type JsonValue } from "../ir.ts";
import { joinPointer } from "../patch/tree.ts";

// ------------------------------------------------------------------------------ differences

export interface Difference {
  pointer: string;
  /** value: two different scalars / shapes · keys: an object's key SET differs · key-order: same keys, different order · length: an array's length differs */
  kind: "value" | "keys" | "key-order" | "length";
  a: JsonValue | undefined;
  b: JsonValue | undefined;
}

/** Every difference between two pages, at the narrowest pointer (key ORDER counts). */
export function differences(a: JsonValue | undefined, b: JsonValue | undefined, pointer = ""): Difference[] {
  if (deepEqual(a, b) && sameOrder(a, b)) return [];
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return [{ pointer, kind: "length", a, b }];
    return a.flatMap((x, i) => differences(x, b[i], joinPointer(pointer, i)));
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const ka = Object.keys(a);
    const kb = Object.keys(b);
    if (ka.length !== kb.length || ka.some((k) => !Object.prototype.hasOwnProperty.call(b, k))) return [{ pointer, kind: "keys", a, b }];
    const out: Difference[] = [];
    if (ka.some((k, i) => kb[i] !== k)) out.push({ pointer, kind: "key-order", a, b });
    for (const k of ka) out.push(...differences((a as Record<string, JsonValue>)[k], (b as Record<string, JsonValue>)[k], joinPointer(pointer, k)));
    return out;
  }
  return [{ pointer, kind: "value", a, b }];
}

/** deepEqual ignores key order; this is the rest of byte identity. */
function sameOrder(a: JsonValue | undefined, b: JsonValue | undefined): boolean {
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => sameOrder(x, b[i]));
  if (isPlainObject(a) && isPlainObject(b)) {
    const ka = Object.keys(a);
    const kb = Object.keys(b);
    return ka.length === kb.length && ka.every((k, i) => kb[i] === k) && ka.every((k) => sameOrder((a as Record<string, JsonValue>)[k], (b as Record<string, JsonValue>)[k]));
  }
  return true;
}

// ------------------------------------------------------------------------------ the two normalizations

export interface Normalization {
  kind: "design-property-key-order" | "added-parameter-mapping";
  pointer: string;
  detail: string;
}

const MAPPING_TYPE = /ParameterMapping$/;

/** The `parameter` of a mapping element, when it has one. */
function parameterOf(v: JsonValue): string | undefined {
  if (!isPlainObject(v)) return undefined;
  const o = v as Record<string, JsonValue>;
  return typeof o.$Type === "string" && MAPPING_TYPE.test(o.$Type) && typeof o.parameter === "string" ? o.parameter : undefined;
}

/** Is this pointer a `designProperties` map, or a compound value inside one? */
function insideDesignProperties(pointer: string): boolean {
  return /(^|\/)designProperties(\/|$)/.test(pointer);
}

/** Same keys and same values, different order (`deepEqual` with key order ignored). */
function isKeyOrderOnly(d: Difference): boolean {
  if (d.kind !== "key-order" || !isPlainObject(d.a) || !isPlainObject(d.b)) return false;
  return deepEqual(d.a, d.b, false);
}

/**
 * One difference explained as a known normalization, or undefined.
 *   W2 — a `designProperties` map (or a compound value in one) whose keys only moved.
 *   W6 — a `parameterMappings` array that gained mappings, each for a `parameter` the sent page did
 *        not map, with everything that was there kept in order.
 */
export function asNormalization(d: Difference): Normalization | undefined {
  if (isKeyOrderOnly(d) && insideDesignProperties(d.pointer)) {
    return {
      kind: "design-property-key-order",
      pointer: d.pointer,
      detail: `design-property keys were re-sorted on write (W2): ${Object.keys(d.a as object).join(", ")} → ${Object.keys(d.b as object).join(", ")}. The values are unchanged; the compiled class order follows the model key order, so this reorders classes on this widget.`,
    };
  }
  if (d.kind === "length" && /\/parameterMappings$/.test(d.pointer) && Array.isArray(d.a) && Array.isArray(d.b) && d.b.length > d.a.length) {
    const sentList: JsonValue[] = d.a;
    const afterList: JsonValue[] = d.b;
    const sentParams = new Set(sentList.map(parameterOf).filter((p): p is string => p !== undefined));
    if (sentList.length !== sentParams.size) return undefined; // something in the sent list is not a mapping: not W6
    const kept = afterList.filter((x) => sentList.some((y) => deepEqual(x, y)));
    if (kept.length !== sentList.length) return undefined; // an existing mapping changed: not W6
    const added = afterList.filter((x) => !sentList.some((y) => deepEqual(x, y)));
    const params = added.map(parameterOf);
    if (params.some((p) => p === undefined || sentParams.has(p))) return undefined;
    return {
      kind: "added-parameter-mapping",
      pointer: d.pointer,
      detail: `Studio Pro stored ${added.length} parameter mapping(s) the page left implicit (W6): ${params.join(", ")}. Every later write keeps them, INCLUDING a root replace of the original value — so this page can no longer be restored byte-for-byte over MCP; the exact revert is git. Whether the explicit mapping means the same as the implicit one is residual R-W6, not established.`,
    };
  }
  return undefined;
}

export interface Explanation {
  equal: boolean;
  normalizations: Normalization[];
  unexplained: Difference[];
}

/** `after` against `sent`: which differences are the two known normalizations, and which are not. */
export function explain(sent: JsonValue, after: JsonValue): Explanation {
  const normalizations: Normalization[] = [];
  const unexplained: Difference[] = [];
  const ds = differences(sent, after);
  for (const d of ds) {
    const n = asNormalization(d);
    if (n) normalizations.push(n);
    else unexplained.push(d);
  }
  return { equal: ds.length === 0, normalizations, unexplained };
}

// ------------------------------------------------------------------------------ the classification

export type PageState = "EDITED" | "ORIGINAL" | "NEITHER";

export interface Classification {
  state: PageState;
  /** True when `after` is byte-identical to what was sent (no normalization needed). */
  exact: boolean;
  normalizations: Normalization[];
  /** The differences that are NOT a known normalization — empty for EDITED and ORIGINAL. */
  unexplained: Difference[];
  /** What the state means, in the port's output. */
  detail: string;
}

/**
 * The page after a write, against what was sent and what was there before.
 * EDITED wins over ORIGINAL when the two coincide (an identity write is a successful write).
 */
export function classifyWrite(input: { sent: JsonValue; before: JsonValue; after: JsonValue }): Classification {
  const vsSent = explain(input.sent, input.after);
  if (vsSent.unexplained.length === 0) {
    return {
      state: "EDITED",
      exact: vsSent.equal,
      normalizations: vsSent.normalizations,
      unexplained: [],
      detail: vsSent.equal
        ? "the page re-read byte-identical to what was sent"
        : `the page re-read equal to what was sent, modulo ${vsSent.normalizations.length} known normalization(s), each reported`,
    };
  }
  const vsBefore = explain(input.before, input.after);
  if (vsBefore.unexplained.length === 0) {
    return {
      state: "ORIGINAL",
      exact: vsBefore.equal,
      normalizations: vsBefore.normalizations,
      unexplained: vsSent.unexplained,
      detail: "the write did not land: the page still reads as it did before (W7's timeout is not this — the re-read waits for the write)",
    };
  }
  return {
    state: "NEITHER",
    exact: false,
    normalizations: vsSent.normalizations,
    unexplained: vsSent.unexplained,
    detail: `the page is neither what was sent nor what was there before — ${vsSent.unexplained.length} unexplained difference(s) against what was sent, ${vsBefore.unexplained.length} against the before-value`,
  };
}

// ------------------------------------------------------------------------------ ped_check_errors (G9)

export interface CheckErrors {
  clean: boolean;
  entries: string[];
  /** The text as the server gave it, trailer included. */
  raw: string;
}

const CLEAN = "No errors found.";
const TRAILER = /<system-reminder>[\s\S]*?<\/system-reminder>\s*$/;

/**
 * `ped_check_errors`' text → a verdict. G9: a clean result is EXACTLY `No errors found.`; a
 * non-clean one carries a `<system-reminder>…</system-reminder>` trailer that is tool output
 * addressed to an LLM client, not data. Never parse by line count.
 */
export function parseCheckErrors(raw: string): CheckErrors {
  const body = raw.replace(TRAILER, "").trim();
  if (body === CLEAN) return { clean: true, entries: [], raw };
  const entries = body
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "" && l !== CLEAN);
  return { clean: false, entries, raw };
}

/** Error entries present after the write that were not present before (W5). Multiplicity counts. */
export function newErrors(before: CheckErrors, after: CheckErrors): string[] {
  const left = new Map<string, number>();
  for (const e of before.entries) left.set(e, (left.get(e) ?? 0) + 1);
  const out: string[] = [];
  for (const e of after.entries) {
    const n = left.get(e) ?? 0;
    if (n > 0) left.set(e, n - 1);
    else out.push(e);
  }
  return out;
}
