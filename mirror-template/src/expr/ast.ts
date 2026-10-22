/**
 * Expression trees, in two shapes.
 *
 * `ExprNode` is the shape the Mendix page compiler writes into `deployment/web/pages/*.js`
 * (`ExpressionProperty({ expression: { expr, args } })`, `DynamicClassProperty({ dynamicClasses })`,
 * `AttributeProperty({ isEditable })`, action `argMap[…].expression`) and the shape the client's
 * evaluator runs (`deployment/web/dist/chunks/index-*.js`, `evaluator.evaluate`). The mirror
 * evaluates this shape, with the client's semantics, so a tree read from a compiled page and a
 * tree lowered from a model string run through the same code.
 *
 * `SourceNode` is a faithful parse of the model's expression *string* — nothing lowered, every
 * operator as written. `lower()` (./lower.ts) turns it into an `ExprNode` by applying exactly the
 * transformations the compiler provably makes; the oracle test compares the two.
 */

/** A node of a compiled expression tree (the client's own format). */
export type ExprNode =
  | { type: "literal"; value: string | boolean | null }
  | { type: "literalNumeric"; value: string }
  | { type: "variable"; variable: string; path?: string }
  | { type: "function"; name: string; parameters: ExprNode[] }
  | { type: "conditional"; condition: ExprNode; then: ExprNode; else: ExprNode }
  | { type: "token"; name: string }
  | { type: "constant"; name: string };

/** `args` of a compiled expression: where each variable comes from (a widget, a page parameter). */
export type ExpressionArgs = Readonly<Record<string, { widget?: string; source?: string } & Record<string, unknown>>>;

/** `{ expr, args }` as the compiler writes it. */
export interface CompiledExpression {
  expr: ExprNode;
  args: ExpressionArgs;
}

/** A binary operator as written in a model expression string. */
export type BinaryOp = "or" | "and" | "=" | "!=" | "<" | "<=" | ">" | ">=" | "+" | "-" | "*" | ":" | "div" | "mod";

/** A node of a parsed model expression string. Positions are offsets into the source. */
export type SourceNode =
  | { k: "string"; value: string; at: number }
  | { k: "number"; raw: string; at: number }
  | { k: "boolean"; value: boolean; at: number }
  | { k: "empty"; at: number }
  /** `$name` or `$name/step/step…` (steps as written: associations, entities, attribute). */
  | { k: "variable"; name: string; path: string[]; at: number }
  /** `[%Name%]` as written, e.g. "CurrentDateTime". */
  | { k: "token"; name: string; at: number }
  /** `@Module.Constant`. */
  | { k: "constant"; name: string; at: number }
  /** `Module.Enumeration.Value`. */
  | { k: "enum"; enumeration: string; value: string; at: number }
  | { k: "call"; name: string; args: SourceNode[]; at: number }
  | { k: "unary"; op: "-" | "not"; arg: SourceNode; at: number }
  | { k: "binary"; op: BinaryOp; left: SourceNode; right: SourceNode; at: number }
  | { k: "if"; condition: SourceNode; then: SourceNode; else: SourceNode; at: number };

/** Structural equality of two compiled trees (key order ignored, `path` absent = undefined). */
export function exprEquals(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    const bb = b as unknown[];
    return a.length === bb.length && a.every((x, i) => exprEquals(x, bb[i]));
  }
  const ao = a as Record<string, unknown>;
  const bo = b as Record<string, unknown>;
  const keys = new Set([...Object.keys(ao), ...Object.keys(bo)]);
  for (const k of keys) {
    if (!exprEquals(ao[k], bo[k])) return false;
  }
  return true;
}

/** Every function name used in a compiled tree, with counts. */
export function functionNames(node: ExprNode, into: Map<string, number> = new Map()): Map<string, number> {
  switch (node.type) {
    case "function":
      into.set(node.name, (into.get(node.name) ?? 0) + 1);
      for (const p of node.parameters) functionNames(p, into);
      break;
    case "conditional":
      functionNames(node.condition, into);
      functionNames(node.then, into);
      functionNames(node.else, into);
      break;
    default:
      break;
  }
  return into;
}
