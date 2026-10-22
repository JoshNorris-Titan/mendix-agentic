/**
 * The Mendix expression engine (S4): parse a model expression string, lower it to the compiled
 * tree shape, evaluate a compiled tree with the client's semantics. Browser-safe except
 * `readCompiledPage` needs @babel/parser (fine in both, but heavy — Node tools only in practice).
 */
export { exprEquals, functionNames, type CompiledExpression, type ExprNode, type SourceNode } from "./ast.ts";
export { parseExpression, ExpressionSyntaxError } from "./parse.ts";
export { compileExpression, lower, variablesOf, type LoweringStats } from "./lower.ts";
export { templateTree, templatePieces, englishText, type RawClientTemplate } from "./template.ts";
export { evaluateTree, evaluateOutcome, formatValue, FUNCTIONS, UnresolvedError, EmptyVariableError, type EvalHost, type Outcome, type Value } from "./evaluate.ts";
export {
  EN_US,
  formatNumber,
  formatDate,
  formatDateTimeFunction,
  dateFormatPlaceholder,
  dateConfigFromFormatting,
  UnsupportedFormatError,
  type DateFormatConfig,
  type LocaleConfig,
} from "./format.ts";
export { readCompiledPage, expressionsIn, widgetNameOf, isCall, type CompiledElement, type CompiledPage, type FoundExpression } from "./compiled.ts";
export { runOracle, modelExpressions, splitRoleGate, type OracleCase, type OracleReport } from "./oracle.ts";
