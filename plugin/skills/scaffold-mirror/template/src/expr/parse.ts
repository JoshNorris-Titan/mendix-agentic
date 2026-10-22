/**
 * Parser for Mendix expression strings, as the model stores them (`dynamicClasses`,
 * `conditionalVisibilitySettings.expression`, caption-template parameter expressions, action
 * parameter mappings, …). The result is a faithful `SourceNode` tree: nothing is lowered here.
 *
 * Grammar (lowest precedence first):
 *   expr        := or
 *   or          := and ("or" and)*
 *   and         := not ("and" not)*
 *   not         := "not" not | comparison
 *   comparison  := additive (("=" | "!=" | "<" | "<=" | ">" | ">=") additive)?
 *   additive    := multiplicative (("+" | "-") multiplicative)*
 *   mult        := unary (("*" | ":" | "div" | "mod") unary)*
 *   unary       := "-" unary | primary
 *   primary     := "(" expr ")" | "if" expr "then" expr "else" expr
 *                | string | number | "true" | "false" | "empty"
 *                | "$" name ("/" qualified-name)*          variable, optionally a path (whitespace around "/")
 *                | "[%" name "%]"                           token
 *                | "@" qualified-name                        constant
 *                | name "(" (expr ("," expr)*)? ")"          function call
 *                | Module "." Enumeration "." Value         enumeration value
 *
 * `not` binds looser than a comparison (`not $a = $b` is `not ($a = $b)`); the app always writes
 * `not (…)` with parentheses, so either reading gives the same tree for every expression in use.
 * `if … else` extends as far right as it can. Keywords are lower case.
 */
import type { BinaryOp, SourceNode } from "./ast.ts";

export class ExpressionSyntaxError extends Error {
  readonly offset: number;
  readonly source: string;
  constructor(message: string, source: string, offset: number) {
    super(`${message} at offset ${offset} in expression: ${source}`);
    this.name = "ExpressionSyntaxError";
    this.offset = offset;
    this.source = source;
  }
}

type TokKind = "string" | "number" | "name" | "variable" | "token" | "constant" | "op" | "punct" | "eof";

interface Tok {
  kind: TokKind;
  /** name / op / punct text; string value; number raw; variable name; token name; constant name. */
  text: string;
  /** For variables: the `/`-separated path steps. */
  path?: string[];
  at: number;
}

const KEYWORDS = new Set(["and", "or", "not", "div", "mod", "if", "then", "else", "true", "false", "empty"]);

const isIdentStart = (c: string) => /[A-Za-z_]/.test(c);
const isIdent = (c: string) => /[A-Za-z0-9_]/.test(c);
const isSpace = (c: string) => c === " " || c === "\t" || c === "\n" || c === "\r";

function lex(src: string): Tok[] {
  const toks: Tok[] = [];
  let i = 0;
  const err = (m: string, at = i): never => {
    throw new ExpressionSyntaxError(m, src, at);
  };
  const readQualified = (): string => {
    const start = i;
    if (!isIdentStart(src[i] ?? "")) err("expected a name");
    while (i < src.length && (isIdent(src[i]!) || (src[i] === "." && isIdentStart(src[i + 1] ?? "")))) i++;
    return src.slice(start, i);
  };
  while (i < src.length) {
    const c = src[i]!;
    if (isSpace(c)) {
      i++;
      continue;
    }
    const at = i;
    if (c === "'") {
      let value = "";
      i++;
      for (;;) {
        if (i >= src.length) err("unterminated string", at);
        if (src[i] === "'") {
          if (src[i + 1] === "'") {
            value += "'";
            i += 2;
            continue;
          }
          i++;
          break;
        }
        value += src[i];
        i++;
      }
      toks.push({ kind: "string", text: value, at });
      continue;
    }
    if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(src[i + 1] ?? ""))) {
      const m = /^(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?/.exec(src.slice(i));
      toks.push({ kind: "number", text: m![0], at });
      i += m![0].length;
      continue;
    }
    if (c === "$") {
      i++;
      const start = i;
      if (!isIdentStart(src[i] ?? "")) err("expected a variable name after $");
      while (i < src.length && isIdent(src[i]!)) i++;
      const name = src.slice(start, i);
      // Path steps may be broken over lines: the model stores
      // `$It/Main.AssignmentEntry_Assignment/\nMain.Assignment/…` (Main.DS_ApprovalHelper_PM,
      // Main.DS_ApprovalHelper_MonthStatus). Whitespace — newlines included — is skipped on both
      // sides of a `/`; it cannot mean anything else, as `/` has no other use in an expression.
      const path: string[] = [];
      const slashAhead = (): number => {
        let j = i;
        while (j < src.length && isSpace(src[j]!)) j++;
        return src[j] === "/" ? j : -1;
      };
      for (let slash = slashAhead(); slash >= 0; slash = slashAhead()) {
        i = slash + 1;
        while (i < src.length && isSpace(src[i]!)) i++;
        path.push(readQualified());
      }
      toks.push({ kind: "variable", text: name, path, at });
      continue;
    }
    if (c === "[" && src[i + 1] === "%") {
      const end = src.indexOf("%]", i + 2);
      if (end < 0) err("unterminated token [%…%]");
      toks.push({ kind: "token", text: src.slice(i + 2, end), at });
      i = end + 2;
      continue;
    }
    if (c === "@") {
      i++;
      toks.push({ kind: "constant", text: readQualified(), at });
      continue;
    }
    if (isIdentStart(c)) {
      toks.push({ kind: "name", text: readQualified(), at });
      continue;
    }
    const two = src.slice(i, i + 2);
    if (two === "!=" || two === "<=" || two === ">=") {
      toks.push({ kind: "op", text: two, at });
      i += 2;
      continue;
    }
    if ("=<>+-*:".includes(c)) {
      toks.push({ kind: "op", text: c, at });
      i++;
      continue;
    }
    if ("(),".includes(c)) {
      toks.push({ kind: "punct", text: c, at });
      i++;
      continue;
    }
    err(`unexpected character ${JSON.stringify(c)}`);
  }
  toks.push({ kind: "eof", text: "", at: src.length });
  return toks;
}

/** Parses one Mendix expression string. Throws ExpressionSyntaxError. */
export function parseExpression(source: string): SourceNode {
  const toks = lex(source);
  let p = 0;
  const peek = () => toks[p]!;
  const next = () => toks[p++]!;
  const err = (m: string, t: Tok = peek()): never => {
    throw new ExpressionSyntaxError(m, source, t.at);
  };
  const isKw = (t: Tok, kw: string) => t.kind === "name" && t.text === kw;
  const expectKw = (kw: string) => {
    if (!isKw(peek(), kw)) err(`expected "${kw}"`);
    next();
  };
  const expectPunct = (c: string) => {
    const t = peek();
    if (t.kind !== "punct" || t.text !== c) err(`expected "${c}"`);
    next();
  };

  const parseOr = (): SourceNode => {
    let left = parseAnd();
    while (isKw(peek(), "or")) {
      const at = next().at;
      left = { k: "binary", op: "or", left, right: parseAnd(), at };
    }
    return left;
  };
  const parseAnd = (): SourceNode => {
    let left = parseNot();
    while (isKw(peek(), "and")) {
      const at = next().at;
      left = { k: "binary", op: "and", left, right: parseNot(), at };
    }
    return left;
  };
  const parseNot = (): SourceNode => {
    if (isKw(peek(), "not")) {
      const at = next().at;
      return { k: "unary", op: "not", arg: parseNot(), at };
    }
    return parseComparison();
  };
  const COMPARISON = new Set(["=", "!=", "<", "<=", ">", ">="]);
  const parseComparison = (): SourceNode => {
    const left = parseAdditive();
    const t = peek();
    if (t.kind === "op" && COMPARISON.has(t.text)) {
      next();
      return { k: "binary", op: t.text as BinaryOp, left, right: parseAdditive(), at: t.at };
    }
    return left;
  };
  const parseAdditive = (): SourceNode => {
    let left = parseMultiplicative();
    for (;;) {
      const t = peek();
      if (t.kind === "op" && (t.text === "+" || t.text === "-")) {
        next();
        left = { k: "binary", op: t.text, left, right: parseMultiplicative(), at: t.at };
      } else return left;
    }
  };
  const parseMultiplicative = (): SourceNode => {
    let left = parseUnary();
    for (;;) {
      const t = peek();
      if ((t.kind === "op" && (t.text === "*" || t.text === ":")) || isKw(t, "div") || isKw(t, "mod")) {
        next();
        left = { k: "binary", op: t.text as BinaryOp, left, right: parseUnary(), at: t.at };
      } else return left;
    }
  };
  const parseUnary = (): SourceNode => {
    const t = peek();
    if (t.kind === "op" && t.text === "-") {
      next();
      return { k: "unary", op: "-", arg: parseUnary(), at: t.at };
    }
    return parsePrimary();
  };
  const parsePrimary = (): SourceNode => {
    const t = next();
    switch (t.kind) {
      case "string":
        return { k: "string", value: t.text, at: t.at };
      case "number":
        return { k: "number", raw: t.text, at: t.at };
      case "variable":
        return { k: "variable", name: t.text, path: t.path ?? [], at: t.at };
      case "token":
        return { k: "token", name: t.text, at: t.at };
      case "constant":
        return { k: "constant", name: t.text, at: t.at };
      case "punct":
        if (t.text === "(") {
          const inner = parseOr();
          expectPunct(")");
          return inner;
        }
        return err(`unexpected "${t.text}"`, t);
      case "name": {
        if (t.text === "true" || t.text === "false") return { k: "boolean", value: t.text === "true", at: t.at };
        if (t.text === "empty") return { k: "empty", at: t.at };
        if (t.text === "if") {
          const condition = parseOr();
          expectKw("then");
          const then = parseOr();
          expectKw("else");
          const otherwise = parseOr();
          return { k: "if", condition, then, else: otherwise, at: t.at };
        }
        if (KEYWORDS.has(t.text)) return err(`unexpected keyword "${t.text}"`, t);
        const la = peek();
        if (la.kind === "punct" && la.text === "(") {
          if (t.text.includes(".")) return err(`"${t.text}" is not a function name`, t);
          next();
          const args: SourceNode[] = [];
          if (!(peek().kind === "punct" && peek().text === ")")) {
            args.push(parseOr());
            while (peek().kind === "punct" && peek().text === ",") {
              next();
              args.push(parseOr());
            }
          }
          expectPunct(")");
          return { k: "call", name: t.text, args, at: t.at };
        }
        const parts = t.text.split(".");
        if (parts.length === 3) {
          return { k: "enum", enumeration: `${parts[0]}.${parts[1]}`, value: parts[2]!, at: t.at };
        }
        return err(`unexpected name "${t.text}" (not a function call or Module.Enumeration.Value)`, t);
      }
      default:
        return err(t.kind === "eof" ? "unexpected end of expression" : `unexpected ${t.kind}`, t);
    }
  };

  const tree = parseOr();
  if (peek().kind !== "eof") err(`unexpected ${JSON.stringify(peek().text)} after the expression`);
  return tree;
}
