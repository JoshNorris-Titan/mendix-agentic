/**
 * A Data grid 2 / Gallery FILTER, applied (M5 P1 step 4). A filter widget builds the client's
 * FilterCondition with `mendix/filters/builders` and hands it to the list's `setFilter`
 * (src/components/composites/values.ts); the adapter passes it on as ObjectRequest.filter, and the
 * runtime (src/data/runtime.ts) applies the predicate built here in the same place as the data
 * source's XPath constraint — for a database source inside the one database-read seam
 * (./read-policy.ts), so a filter is evaluated on the committed values like the rest of the query.
 *
 * THE AST (install mendix/filters/builders.js — frozen plain objects):
 *   condition  { type: "function", name: "and" | "or", args: [condition…] }
 *              { type: "function", name: "not", arg: condition }
 *              { type: "function", name: OP, arg1: value, arg2: value }
 *                 OP: = != > < >= <= contains starts-with ends-with day:= day:!= day:> day:< day:>= day:<=
 *   value      { type: "attribute", attributeId }          — an id the mirror registered (values.ts); read
 *                                                            over its association steps when the column has them
 *              { type: "association", associationId }      — not registered by the mirror: unsupported
 *              { type: "literal", value, valueType }       — string, boolean, Big ("Numeric"), Date
 *                                                            ("DateTime"), undefined (empty), an item id
 *                                                            ("Reference") or ids ("ReferenceSet")
 *
 * SEMANTICS, as the database evaluates the XPath the client makes of it: `=` / `!=` compare values
 * (`= empty` holds for an empty value); an ordered comparison with an empty side is false; `contains`,
 * `starts-with`, `ends-with` and string equality are case-insensitive (the Mendix database's
 * comparison; ./xpath.ts's contains does the same); `day:` compares the calendar day (local time)
 * only. Anything else throws FilterUnsupportedError, and the runtime marks the list instead of
 * guessing.
 */
import Big from "big.js";
import type { Value } from "../expr/evaluate.ts";
import type { MirrorObject, ObjectView } from "./store.ts";

export class FilterUnsupportedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FilterUnsupportedError";
  }
}

/** A predicate over one object, read through `view`. */
export type ObjectPredicate = (object: MirrorObject, view: ObjectView) => boolean;

type Node = { readonly type: string; readonly [key: string]: unknown };

/** Maps a registered attribute id back to the qualified attribute name (values.ts → attributeNameOf). */
export type AttributeNames = (attributeId: string) => string;

/**
 * The object an attribute id is read from, starting at `o`: `o` itself for a direct attribute, the object its
 * association steps reach otherwise (undefined: the path reaches nothing, which reads as an empty value).
 */
export type AttributeOwner = (o: MirrorObject, view: ObjectView, attributeId: string) => MirrorObject | undefined;

const SELF: AttributeOwner = (o) => o;

/** A FilterCondition (or undefined: no filter) → a predicate, or undefined when nothing is filtered. */
export function filterPredicate(condition: unknown, attributeName: AttributeNames, owner: AttributeOwner = SELF): ObjectPredicate | undefined {
  if (condition === undefined || condition === null) return undefined;
  return build(condition as Node, attributeName, owner);
}

function build(node: Node, attributeName: AttributeNames, owner: AttributeOwner): ObjectPredicate {
  if (node.type !== "function") throw new FilterUnsupportedError(`a filter condition of type ${String(node.type)}`);
  const name = String(node.name);
  switch (name) {
    case "and":
    case "or": {
      const parts = (node.args as Node[]).map((a) => build(a, attributeName, owner));
      return name === "and" ? (o, v) => parts.every((p) => p(o, v)) : (o, v) => parts.some((p) => p(o, v));
    }
    case "not": {
      const inner = build(node.arg as Node, attributeName, owner);
      return (o, v) => !inner(o, v);
    }
    default: {
      const left = operand(node.arg1 as Node, attributeName, owner);
      const right = operand(node.arg2 as Node, attributeName, owner);
      const test = comparison(name);
      return (o, v) => test(left(o, v), right(o, v));
    }
  }
}

function operand(node: Node, attributeName: AttributeNames, owner: AttributeOwner): (o: MirrorObject, v: ObjectView) => Value {
  switch (node.type) {
    case "attribute": {
      const id = String(node.attributeId);
      const qualified = attributeName(id);
      const short = qualified.slice(qualified.lastIndexOf(".") + 1);
      return (o, v) => {
        const target = owner(o, v, id);
        return target ? v.value(target, short) : undefined;
      };
    }
    case "literal": {
      const value = node.value as Value;
      return () => value;
    }
    case "association":
      throw new FilterUnsupportedError(`a filter on an association (${String(node.associationId)})`);
    default:
      throw new FilterUnsupportedError(`a filter value of type ${String(node.type)}`);
  }
}

const lower = (x: Value): string | undefined => (typeof x === "string" ? x.toLowerCase() : undefined);
const dayOf = (x: Value): number | undefined => (x instanceof Date ? new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime() : undefined);

/** -1 / 0 / 1, or undefined when the two cannot be ordered (an empty side, different types). */
function order(a: Value, b: Value): number | undefined {
  if (a === undefined || b === undefined) return undefined;
  if (a instanceof Big && b instanceof Big) return a.cmp(b);
  if (a instanceof Date && b instanceof Date) return Math.sign(a.getTime() - b.getTime());
  if (typeof a === "string" && typeof b === "string") {
    const x = a.toLowerCase();
    const y = b.toLowerCase();
    return x < y ? -1 : x > y ? 1 : 0;
  }
  return undefined;
}

function equal(a: Value, b: Value): boolean {
  const empty = (x: Value) => x === undefined || x === "";
  if (empty(a) || empty(b)) return empty(a) && empty(b);
  if (typeof a === "boolean" || typeof b === "boolean") return a === b;
  return order(a, b) === 0;
}

function comparison(name: string): (a: Value, b: Value) => boolean {
  switch (name) {
    case "=":
      return equal;
    case "!=":
      return (a, b) => !equal(a, b);
    case ">":
      return ordered((c) => c > 0);
    case "<":
      return ordered((c) => c < 0);
    case ">=":
      return ordered((c) => c >= 0);
    case "<=":
      return ordered((c) => c <= 0);
    case "contains":
      return (a, b) => lower(stringOf(a)) !== undefined && lower(b) !== undefined && lower(stringOf(a))!.includes(lower(b)!);
    case "starts-with":
      return (a, b) => lower(stringOf(a)) !== undefined && lower(b) !== undefined && lower(stringOf(a))!.startsWith(lower(b)!);
    case "ends-with":
      return (a, b) => lower(stringOf(a)) !== undefined && lower(b) !== undefined && lower(stringOf(a))!.endsWith(lower(b)!);
    default: {
      const day = /^day:(=|!=|>|<|>=|<=)$/.exec(name);
      if (!day) throw new FilterUnsupportedError(`the filter function ${name}`);
      const inner = comparison(day[1]!);
      return (a, b) => {
        const x = dayOf(a);
        const y = dayOf(b);
        return inner(x === undefined ? undefined : new Date(x), y === undefined ? undefined : new Date(y));
      };
    }
  }
}

/** An ordered comparison: false when the two cannot be ordered (an empty side). */
function ordered(test: (c: number) => boolean): (a: Value, b: Value) => boolean {
  return (a, b) => {
    const c = order(a, b);
    return c !== undefined && test(c);
  };
}

/** `contains` on a numeric attribute (the builders allow Integer, Long, Decimal) compares its digits. */
function stringOf(x: Value): Value {
  return x instanceof Big ? x.toString() : x;
}
