/**
 * A MODEL EXPRESSION AS TYPESCRIPT (M5 plan P4 step 2, D1: "an interpreter reproduces behaviour but
 * gives nothing to edit, and editing is the point").
 *
 * Input is the FAITHFUL parse of the model's string (`FlowExpression.tree`, `SourceNode`), not the
 * lowered tree — so `a and b` prints as an `and`, not as the conditional the page compiler lowers it
 * to. Output is TypeScript that calls `src/flows/runtime.ts`'s `FlowRuntime`, whose helpers are thin
 * wrappers over the SAME `FUNCTIONS` table `evaluateTree` runs (`src/expr/evaluate.ts`). So the
 * printed code and the evaluator agree by construction, function by function:
 *
 *   'text'                    "text"                       $Var                    Var
 *   42                        f.n("42")                    $Var/A/B/C              f.get(Var, "A/B/C")
 *   true / false              true / false                 [%CurrentDateTime%]     f.token("CurrentDateTime")
 *   empty                     f.empty                      @Mod.Const              f.constant("Mod.Const")
 *   Mod.Enum.Value            f.enumValue("Mod.Enum.Value")                        (returns "Value")
 *   a = b / a != b            f.eq(a, b) / f.ne(a, b)      a < b …                 f.lt / f.le / f.gt / f.ge
 *   a + b - c * d             f.plus / f.minus / f.times   a div b, a : b, a mod b f.div / f.divide / f.mod
 *   not a / -a                f.not(a) / f.neg(a)          toString(x)             f.fn.toString(x)
 *   if c then a else b        (c ? a : b)
 *
 * TWO SUGARS, both exact: `x = empty` prints `f.isEmpty(x)` and `x != empty` prints `f.notEmpty(x)`
 * (`equals(v, undefined)`, the same call `f.eq` would make).
 *
 * ONE SHAPE THAT IS NOT THE OBVIOUS TYPESCRIPT: `and` / `or` print as `(a ? b : false)` /
 * `(a ? true : b)`, which is what the compiler lowers them to and what the client evaluates —
 * `a && b` would yield `a`'s own falsy value (usually `undefined`) where Mendix yields `false`.
 * Both stay lazy, as the client is.
 *
 * Anything with no printing rule REFUSES (`CodegenRefusal`) rather than guessing, and the flow is
 * then not generated at all — never half-generated.
 */
import type { SourceNode } from "../../expr/ast.ts";

/** Why a flow (or one expression in it) cannot be generated. Never a silent gap. */
export class CodegenRefusal extends Error {
  /** Where in the flow, e.g. `activity "Create Date and time variable"`. */
  readonly where: string;
  constructor(where: string, reason: string) {
    super(`${where}: ${reason}`);
    this.name = "CodegenRefusal";
    this.where = where;
  }
}

/** How a model variable name (`$Timesheet`) becomes a TypeScript identifier. */
export interface ExprScope {
  /** The identifier for a model variable; throws CodegenRefusal for a name the flow does not bind. */
  identifier(variable: string): string;
}

/** A model binary operator → the FlowRuntime helper that runs the same `FUNCTIONS` entry. */
const BINARY: Readonly<Record<string, string>> = {
  "=": "eq",
  "!=": "ne",
  "<": "lt",
  "<=": "le",
  ">": "gt",
  ">=": "ge",
  "+": "plus",
  "-": "minus",
  "*": "times",
  div: "div",
  ":": "divide",
  mod: "mod",
};

/** A JS identifier, so `f.fn.<name>(…)` is valid TypeScript. */
const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

/** A model expression as TypeScript. `where` names the activity for a refusal. */
export function printExpression(node: SourceNode, scope: ExprScope, where: string): string {
  const go = (n: SourceNode): string => printExpression(n, scope, where);
  switch (node.k) {
    case "string":
      return JSON.stringify(node.value);
    case "number":
      return `f.n(${JSON.stringify(node.raw)})`;
    case "boolean":
      return String(node.value);
    case "empty":
      return "f.empty";
    case "variable":
      return node.path.length === 0 ? scope.identifier(node.name) : `f.get(${scope.identifier(node.name)}, ${JSON.stringify(node.path.join("/"))})`;
    case "token":
      return `f.token(${JSON.stringify(node.name)})`;
    case "constant":
      return `f.constant(${JSON.stringify(node.name)})`;
    case "enum":
      return `f.enumValue(${JSON.stringify(`${node.enumeration}.${node.value}`)})`;
    case "call":
      if (!IDENTIFIER.test(node.name)) throw new CodegenRefusal(where, `the function name ${JSON.stringify(node.name)} is not an identifier`);
      return `f.fn.${node.name}(${node.args.map(go).join(", ")})`;
    case "unary":
      return node.op === "not" ? `f.not(${go(node.arg)})` : `f.neg(${go(node.arg)})`;
    case "if":
      return `(${go(node.condition)} ? ${go(node.then)} : ${go(node.else)})`;
    case "binary": {
      // `and` / `or` are the conditionals the compiler lowers them to (see the header).
      if (node.op === "and") return `(${go(node.left)} ? ${go(node.right)} : false)`;
      if (node.op === "or") return `(${go(node.left)} ? true : ${go(node.right)})`;
      // `x = empty` / `x != empty`, either way round, read better as what they mean.
      if (node.op === "=" || node.op === "!=") {
        const helper = node.op === "=" ? "isEmpty" : "notEmpty";
        if (node.right.k === "empty") return `f.${helper}(${go(node.left)})`;
        if (node.left.k === "empty") return `f.${helper}(${go(node.right)})`;
      }
      const fn = BINARY[node.op];
      if (!fn) throw new CodegenRefusal(where, `the operator ${node.op} has no printing rule`);
      return `f.${fn}(${go(node.left)}, ${go(node.right)})`;
    }
  }
}

/** Every model variable an expression reads (so the generator can pass a retrieve's XPath its scope). */
export function variablesIn(node: SourceNode, into: Set<string> = new Set()): Set<string> {
  switch (node.k) {
    case "variable":
      into.add(node.name);
      break;
    case "call":
      for (const a of node.args) variablesIn(a, into);
      break;
    case "unary":
      variablesIn(node.arg, into);
      break;
    case "binary":
      variablesIn(node.left, into);
      variablesIn(node.right, into);
      break;
    case "if":
      variablesIn(node.condition, into);
      variablesIn(node.then, into);
      variablesIn(node.else, into);
      break;
    default:
      break;
  }
  return into;
}
