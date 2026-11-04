/**
 * pg_patch_page operations — the JSON-Patch forms `patch` emits (tools/PAGE-EDIT-SAFETY.md,
 * docs/handoffs/atlas-layout-to-css.md §4, §5):
 *
 *   { "op": "replace", "path": "<pointer>", "value": <json> }   a targeted replace (a property, a name, a subtree)
 *   { "op": "add",     "path": "<list>/<index>", "value": <widget> }   insert a widget into a widget list
 *   { "op": "add",     "path": "<…>/designProperties[/<compound>]/<key>", "value": <json> }   append one design-property key (§4.22)
 *   { "op": "remove",  "path": "<pointer>" }                     remove a widget
 *
 * A root replace (`"path": ""`) is refused BY DEFAULT (CLAUDE.md / PAGE-EDIT-SAFETY.md §1) and
 * allowed only in **port mode** — `applyOp(root, op, { allowRoot: true })`, which is how
 * `translator/port/` sends a whole page (M5 plan D2, §3a: root replace on an existing page is a
 * supported and measured shape, byte-exact on 54 of the 59 pages of the first app it was measured on, and it dissolves every
 * structural refusal at once). `patch` never passes it: op-by-op stays the default for the edits it
 * can express, and root replace is the sanctioned escape hatch for the rest, behind P2's pre-flight.
 * The server accepting a form is not proof it takes effect everywhere — patch.ts attaches a warning to
 * the ops that are not proven (a `remove`, writes into a pluggable widget's `object`, writes inside an
 * item template).
 *
 * `applyOp` SIMULATES the server, so `patch` can prove its ops reproduce the edit before writing
 * them. It models the one documented deviation from plain JSON Patch: a `replace` of a design-property
 * map keeps the keys that already exist IN PLACE and appends new ones, whatever order the value lists
 * them in (handoff §4.22: "A replace with the keys in the right order is accepted and changes nothing
 * -- existing keys keep their position. What works: replace without the misplaced key, then add it
 * back, which appends it last"). The documented case (main2's `.edits/mirror-fix.json`) is a replace
 * AT A COMPOUND VALUE — `…/designProperties/compound:Spacing` — so the rule is applied at every level:
 * the map, and the keys inside each compound value, whether the replace targets the map or the
 * compound. The generated recipe (`designPropertyOps`) is correct under that rule AND under plain
 * JSON Patch: each replace carries only a prefix of the wanted key order, and the rest is appended.
 */
import { clone, deepEqual, isPlainObject, type JsonValue } from "../ir.ts";
import { getAt, joinPointer, splitPointer } from "./tree.ts";

export type PatchOp = { op: "replace"; path: string; value: JsonValue } | { op: "add"; path: string; value: JsonValue } | { op: "remove"; path: string };

export class OpError extends Error {}

const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

/**
 * The map a `replace` of a design-property map (or of a compound value inside one) leaves: existing
 * keys in place — recursively, inside compound values — new keys appended, keys the value lacks dropped.
 */
export function serverReplaceDesignProperties(before: Record<string, JsonValue>, value: Record<string, JsonValue>): Record<string, JsonValue> {
  const out: Record<string, JsonValue> = {};
  for (const k of Object.keys(before)) {
    if (!has(value, k)) continue;
    const b = before[k]!;
    const v = value[k]!;
    out[k] = isPlainObject(b) && isPlainObject(v) ? serverReplaceDesignProperties(b as Record<string, JsonValue>, v as Record<string, JsonValue>) : clone(v);
  }
  for (const [k, v] of Object.entries(value)) if (!has(before, k)) out[k] = clone(v);
  return out;
}

/** True when a pointer addresses a design-property map or something inside one. */
export function isDesignPointer(path: string): boolean {
  return splitPointer(path).includes("designProperties");
}

/** How an op is applied. `allowRoot` lifts the root-replace refusal — port mode only (see the header). */
export interface ApplyOptions {
  allowRoot?: boolean;
}

/** The message the root-replace refusal carries outside port mode. */
export const ROOT_REFUSAL =
  'a root operation (path "") is never emitted by `patch`: pg_patch_page root replace re-serializes the whole page (PAGE-EDIT-SAFETY.md §1). It is the PORT path (translator/port/, M5 plan D2) and needs its pre-flight — pass { allowRoot: true } only from there.';

function parentOf(path: string): { parent: string; key: string } {
  const parts = splitPointer(path);
  if (parts.length === 0) throw new OpError(ROOT_REFUSAL);
  const key = parts[parts.length - 1]!;
  const parent = parts.slice(0, -1).reduce((p, k) => joinPointer(p, k), "");
  return { parent, key };
}

/** The pointer of the object or array that holds `path`'s target. */
export function parentPointer(path: string): string {
  return parentOf(path).parent;
}

/** Applies one op to a copy of `root` (the server's semantics, see the header). */
export function applyOp(root: JsonValue, op: PatchOp, options: ApplyOptions = {}): JsonValue {
  if (op.path === "" && options.allowRoot) {
    // A root replace re-serializes the whole page: the result IS the value (§3a — the LightPage's
    // five keys; the PED document layer around it is untouched and was byte-identical before/after).
    if (op.op !== "replace") throw new OpError(`a root operation must be a replace, not an ${op.op}`);
    return clone(op.value);
  }
  const out = clone(root);
  const { parent, key } = parentOf(op.path);
  const container = getAt(out, parent);
  if (Array.isArray(container)) {
    const i = key === "-" ? container.length : /^(0|[1-9]\d*)$/.test(key) ? Number(key) : NaN;
    if (Number.isNaN(i)) throw new OpError(`${op.path}: "${key}" is not an array index`);
    if (op.op === "add") {
      if (i > container.length) throw new OpError(`${op.path}: index ${i} is past the end (${container.length})`);
      container.splice(i, 0, clone(op.value));
    } else {
      if (i >= container.length) throw new OpError(`${op.path}: no element ${i} (length ${container.length})`);
      if (op.op === "remove") container.splice(i, 1);
      else container[i] = clone(op.value);
    }
    return out;
  }
  if (isPlainObject(container)) {
    const obj = container as Record<string, JsonValue>;
    const exists = has(obj, key);
    if (op.op === "remove") {
      if (!exists) throw new OpError(`${op.path}: nothing to remove`);
      delete obj[key];
    } else if (op.op === "replace") {
      if (!exists) throw new OpError(`${op.path}: replace needs an existing member`);
      const before = obj[key]!;
      obj[key] = isDesignPointer(op.path) && isPlainObject(before) && isPlainObject(op.value) ? serverReplaceDesignProperties(before as Record<string, JsonValue>, op.value as Record<string, JsonValue>) : clone(op.value);
    } else {
      obj[key] = clone(op.value); // add: a new member is appended; an existing one is replaced in place
    }
    return out;
  }
  throw new OpError(`${op.path}: the parent ${parent || "(root)"} is not an object or array`);
}

export function applyOps(root: JsonValue, ops: readonly PatchOp[], options: ApplyOptions = {}): JsonValue {
  return ops.reduce((r, op) => applyOp(r, op, options), root);
}

const sameKeys = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((k, i) => k === b[i]);

/**
 * The ops that turn design-property map `before` into `after` INCLUDING key order — at every level —
 * given the server's replace semantics (see the header):
 *   1. `replace` the map with the longest prefix of `after`'s keys that a replace reproduces
 *      (skipped when it would change nothing);
 *   2. `add` each remaining key in order (each lands last, with its value exactly as given);
 *   3. for a compound value the replace merged into place whose own keys are still out of order,
 *      the same recipe AT THAT COMPOUND's pointer — the proven `.edits/mirror-fix.json` shape:
 *      `replace …/designProperties/compound:Spacing` without the misplaced key, then
 *      `add …/compound:Spacing/<key>`.
 * Used for the forward ops and, with the arguments swapped, for their revert.
 */
export function designPropertyOps(pointer: string, before: Record<string, JsonValue>, after: Record<string, JsonValue>): PatchOp[] {
  if (deepEqual(before, after)) return [];
  const keys = Object.keys(after);
  for (let n = keys.length; n >= 0; n--) {
    const head: Record<string, JsonValue> = {};
    for (const k of keys.slice(0, n)) head[k] = clone(after[k]!);
    const reached = serverReplaceDesignProperties(before, head);
    if (!sameKeys(Object.keys(reached), keys.slice(0, n))) continue;
    const ops: PatchOp[] = [];
    let state: Record<string, JsonValue> = clone(before);
    if (!deepEqual(reached, before)) {
      ops.push({ op: "replace", path: pointer, value: head });
      state = reached;
    }
    for (const k of keys.slice(n)) {
      ops.push({ op: "add", path: joinPointer(pointer, k), value: clone(after[k]!) });
      state[k] = clone(after[k]!);
    }
    for (const k of keys.slice(0, n)) {
      const s = state[k];
      const a = after[k];
      if (isPlainObject(s) && isPlainObject(a) && !deepEqual(s, a)) ops.push(...designPropertyOps(joinPointer(pointer, k), s as Record<string, JsonValue>, a as Record<string, JsonValue>));
    }
    return ops;
  }
  /* c8 ignore next */
  throw new Error("unreachable: an empty replace always reproduces the empty prefix");
}
