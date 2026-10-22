/**
 * Lowering: a parsed model expression string (`SourceNode`) → the tree the page compiler writes
 * (`ExprNode`). Each rule below is a transformation the compiler PROVABLY makes — every one was
 * read off a pair (model string, compiled tree) for the same widget in
 * `Main.ConsultantDashboard` and is re-proved by the oracle test (test/S4/oracle.test.ts), which
 * also counts how often each rule fires. Nothing else is normalized.
 *
 *   L1  `a and b`            → conditional(a, b, literal false)      (txtLastSaved visibility)
 *   L2  `a or b`             → conditional(a, literal true, b)       (imgHistoryDelete visibility)
 *   L3  `Module.Enum.Value`  → literal "Value"                        (txtHistoryStatus classes)
 *   L4  `empty`              → literal null                           (txtLastSaved visibility)
 *   L5  a number             → literalNumeric, value = the digits as written  (text4 classes)
 *   L6  `[%Name%]`           → token, name with its first letter lower-cased   (text10 classes)
 *   L7  `$v` / `$v/a/b`      → variable "v", path "a/b" (absent when there are no steps)
 *   L8  a binary operator    → function named by the operator (`=`, `!=`, `<`, `+`, `:` …)
 *   L9  `not x`, `-x`        → function "not" / "-" with one parameter
 *   L10 `if c then a else b` → conditional(c, a, b)
 *   L11 'text', true, false  → literal
 *   L12 `@Module.Const`      → constant "Module.Const"
 *   L13 `f(x, …)`            → function "f" with the lowered parameters
 *
 * `div` and `mod` are kept as functions of those names (the client implements both); no page in
 * the app uses them, so whether the compiler renames `div` is unverified.
 */
import type { CompiledExpression, ExprNode, SourceNode } from "./ast.ts";
import { parseExpression } from "./parse.ts";

/** Which lowering rules fired, with counts (the oracle reports them). */
export type LoweringStats = Map<string, number>;

function bump(stats: LoweringStats | undefined, rule: string): void {
  if (stats) stats.set(rule, (stats.get(rule) ?? 0) + 1);
}

/** Lowers a parsed model expression to the compiled tree shape. */
export function lower(node: SourceNode, stats?: LoweringStats): ExprNode {
  const go = (n: SourceNode) => lower(n, stats);
  switch (node.k) {
    case "string":
      bump(stats, "L11");
      return { type: "literal", value: node.value };
    case "boolean":
      bump(stats, "L11");
      return { type: "literal", value: node.value };
    case "number":
      bump(stats, "L5");
      return { type: "literalNumeric", value: node.raw };
    case "empty":
      bump(stats, "L4");
      return { type: "literal", value: null };
    case "enum":
      bump(stats, "L3");
      return { type: "literal", value: node.value };
    case "token":
      bump(stats, "L6");
      return { type: "token", name: node.name.charAt(0).toLowerCase() + node.name.slice(1) };
    case "constant":
      bump(stats, "L12");
      return { type: "constant", name: node.name };
    case "variable":
      bump(stats, "L7");
      return node.path.length > 0 ? { type: "variable", variable: node.name, path: node.path.join("/") } : { type: "variable", variable: node.name };
    case "call":
      bump(stats, "L13");
      return { type: "function", name: node.name, parameters: node.args.map(go) };
    case "unary":
      bump(stats, "L9");
      return { type: "function", name: node.op, parameters: [go(node.arg)] };
    case "if":
      bump(stats, "L10");
      return { type: "conditional", condition: go(node.condition), then: go(node.then), else: go(node.else) };
    case "binary":
      if (node.op === "and") {
        bump(stats, "L1");
        return { type: "conditional", condition: go(node.left), then: go(node.right), else: { type: "literal", value: false } };
      }
      if (node.op === "or") {
        bump(stats, "L2");
        return { type: "conditional", condition: go(node.left), then: { type: "literal", value: true }, else: go(node.right) };
      }
      bump(stats, "L8");
      return { type: "function", name: node.op, parameters: [go(node.left), go(node.right)] };
  }
}

/** Parses and lowers a model expression string. Throws ExpressionSyntaxError. */
export function compileExpression(source: string, stats?: LoweringStats): ExprNode {
  return lower(parseExpression(source), stats);
}

/** Every variable name a compiled tree reads (the keys its `args` must provide). */
export function variablesOf(node: ExprNode, into: Set<string> = new Set()): Set<string> {
  switch (node.type) {
    case "variable":
      into.add(node.variable);
      break;
    case "function":
      for (const p of node.parameters) variablesOf(p, into);
      break;
    case "conditional":
      variablesOf(node.condition, into);
      variablesOf(node.then, into);
      variablesOf(node.else, into);
      break;
    default:
      break;
  }
  return into;
}

/** A compiled expression with no widget arguments (for tests and hand-built trees). */
export function withoutArgs(expr: ExprNode): CompiledExpression {
  return { expr, args: {} };
}
