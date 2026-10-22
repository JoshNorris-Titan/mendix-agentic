/**
 * The one place a hole's model value is computed from its TSX value — shared by `emit` and by
 * `seed`'s per-hole check, so what seed verifies is exactly what emit will do.
 */
import { codec } from "./codecs.ts";
import { clone, deepEqual, isJsxNode, type JsonValue } from "./ir.ts";
import type { Hole } from "./template.ts";

/** "Leave this key out": the TSX no longer has the prop the key came from. */
export const DROP: unique symbol = Symbol("drop");

/**
 * The model value of a hole, given the TSX value (undefined: the prop is absent):
 * 1. a pin whose `tsx` still equals the TSX value (or both absent) → the pinned model value;
 * 2. absent → `empty` when the hole has one, the codec's empty value when `omitEmpty`, else DROP;
 * 3. otherwise the codec's canonical value (no codec: the TSX value itself).
 */
export function holeValue(hole: Hole, tsx: JsonValue | undefined): JsonValue | typeof DROP {
  const pin = hole.pin;
  if (pin) {
    const pinnedAbsent = !("tsx" in pin);
    if (tsx === undefined ? pinnedAbsent : !pinnedAbsent && deepEqual(tsx, pin.tsx)) return clone(pin.model);
  }
  if (tsx === undefined) {
    if ("empty" in hole) return clone(hole.empty as JsonValue);
    if (hole.omitEmpty) return hole.as ? codec(hole.as).fromTsx("", hole) : "";
    return DROP;
  }
  if (isJsxNode(tsx)) throw new Error(`prop "${hole.$tsx}" must be a literal value, not JSX`);
  return hole.as ? codec(hole.as).fromTsx(tsx, hole) : clone(tsx);
}
