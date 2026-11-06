/**
 * S4 — the expression engine on its own: parser, lowering, and the evaluator's semantics
 * (ported from the client), with a tiny in-test host and a synthetic domain (./sample-domain.ts): nothing here is app data. Page-level behaviour is in the other files.
 */
import Big from "big.js";
import { describe, expect, it } from "vitest";
import { evaluateOutcome, evaluateTree, formatValue, UnresolvedError, type EvalHost, type Value } from "../../../src/expr/evaluate.ts";
import { dateFormatPlaceholder, formatDate, formatDateTimeFunction, formatNumber } from "../../../src/expr/format.ts";
import { compileExpression } from "../../../src/expr/lower.ts";
import { ExpressionSyntaxError, parseExpression } from "../../../src/expr/parse.ts";
import { templateTree } from "../../../src/expr/template.ts";
import { SAMPLE } from "./sample-domain.ts";

interface Obj {
  id: string;
  entity: string;
  [k: string]: unknown;
}

function host(vars: Record<string, Value>, opts: { role?: string; now?: Date } = {}): EvalHost {
  return {
    variable(name) {
      if (!(name in vars)) throw new UnresolvedError(`unknown variable $${name}`);
      return vars[name];
    },
    attribute: (o, name) => (o as Obj)[name] as Value,
    follow: (o, assoc) => {
      const v = (o as Obj)[assoc];
      return { objects: v === undefined ? [] : Array.isArray(v) ? (v as object[]) : [v as object], isList: Array.isArray(v) };
    },
    isA: (o, e) => (o as Obj).entity === e,
    currentUser: () => undefined,
    constant: (n) => (n === "Sample.CONST_IsTestEnv" ? false : undefined),
    hasSomeRole: (roles) => roles.includes(opts.role ?? "SampleRole"),
    enumerationCaption: (e, v) => (e === "Sample.ENUM_Status" && v === "Awaiting_Approval" ? "Awaiting Approval" : v),
    isNew: () => false,
    systemText: (k) => (k === "mxui.common.true" ? "Yes" : k === "mxui.common.false" ? "No" : "[No translation]"),
    now: () => opts.now ?? new Date(2026, 8, 9, 10, 30),
  };
}

const run = (src: string, vars: Record<string, Value> = {}, opts?: { role?: string; now?: Date }) => evaluateTree(compileExpression(src), host(vars, opts));

describe("S4 parser", () => {
  it("parses precedence as Mendix does: or < and < not < comparison < + < *", () => {
    expect(compileExpression("1 + 2 * 3 = 7 and not (false) or false")).toEqual({
      type: "conditional",
      condition: {
        type: "conditional",
        condition: {
          type: "function",
          name: "=",
          parameters: [
            { type: "function", name: "+", parameters: [{ type: "literalNumeric", value: "1" }, { type: "function", name: "*", parameters: [{ type: "literalNumeric", value: "2" }, { type: "literalNumeric", value: "3" }] }] },
            { type: "literalNumeric", value: "7" },
          ],
        },
        then: { type: "function", name: "not", parameters: [{ type: "literal", value: false }] },
        else: { type: "literal", value: false },
      },
      then: { type: "literal", value: true },
      else: { type: "literal", value: false },
    });
  });

  it("reads strings with '' escapes, tokens, constants, enumeration values, paths and empty", () => {
    expect(parseExpression("'it''s'")).toMatchObject({ k: "string", value: "it's" });
    expect(compileExpression("[%BeginOfCurrentDay%]")).toEqual({ type: "token", name: "beginOfCurrentDay" });
    expect(compileExpression("@Sample.CONST_IsTestEnv")).toEqual({ type: "constant", name: "Sample.CONST_IsTestEnv" });
    expect(compileExpression("Sample.ENUM_Status.Draft")).toEqual({ type: "literal", value: "Draft" });
    expect(compileExpression("$currentObject/Sample.Entry_Project/Sample.Project/StartDate")).toEqual({
      type: "variable",
      variable: "currentObject",
      path: "Sample.Entry_Project/Sample.Project/StartDate",
    });
    expect(compileExpression("$x = empty")).toEqual({ type: "function", name: "=", parameters: [{ type: "variable", variable: "x" }, { type: "literal", value: null }] });
    expect(compileExpression("-1")).toEqual({ type: "function", name: "-", parameters: [{ type: "literalNumeric", value: "1" }] });
  });

  it("if … else if … chains nest in the else branch", () => {
    const t = compileExpression("if $a then 'x' else if $b then 'y' else 'z'");
    expect(t).toMatchObject({ type: "conditional", else: { type: "conditional", else: { type: "literal", value: "z" } } });
  });

  it("rejects what it cannot read, with the offset", () => {
    expect(() => parseExpression("if $a then 'x'")).toThrow(ExpressionSyntaxError);
    expect(() => parseExpression("1 +")).toThrow(/offset 3/);
    expect(() => parseExpression("$a ? 1 : 2")).toThrow(ExpressionSyntaxError);
  });

  it("flattens a caption template into one + expression (literal pieces kept, empty ones dropped)", () => {
    const t = templateTree(
      { "t:template": { translations: [{ languageCode: "en_US", text: "Saved {1}" }] }, parameters: [{ expression: "formatDateTime($Helper/LastSavedDT, 'HH:mm')" }] },
      SAMPLE,
    );
    expect(t).toEqual({
      type: "function",
      name: "+",
      parameters: [
        { type: "literal", value: "Saved " },
        { type: "function", name: "formatDateTime", parameters: [{ type: "variable", variable: "Helper", path: "LastSavedDT" }, { type: "literal", value: "HH:mm" }] },
      ],
    });
  });
});

describe("S4 evaluator — the client's semantics", () => {
  const ts = (status?: string): Obj => ({ id: "t", entity: "Sample.Project", Status: status, StartDate: new Date(2026, 8, 6), EndDate: new Date(2026, 8, 12) });

  it("compares strings the OLD way (empty equals '') and numbers as Big", () => {
    expect(run("$o/Status = ''", { o: ts(undefined) })).toBe(true);
    expect(run("$o/Status = empty", { o: ts(undefined) })).toBe(true);
    expect(run("$o/Status = 'Draft'", { o: ts("Draft") })).toBe(true);
    expect(run("0.1 + 0.2 = 0.3")).toBe(true);
    expect(run("7 : 2")).toEqual(new Big("3.5"));
  });

  it("and / or short-circuit like the compiled conditional", () => {
    // the right side would throw (> on empty) — never evaluated
    expect(run("false and $o/Missing > 1", { o: ts() })).toBe(false);
    expect(run("true or $o/Missing > 1", { o: ts() })).toBe(true);
  });

  it("> on an empty value is an error, as in the client", () => {
    expect(evaluateOutcome(compileExpression("$o/Missing > 1"), host({ o: ts() })).status).toBe("error");
  });

  it("dates: addDays, tokens, between, formatDateTime", () => {
    const o = ts("Draft");
    expect(run("addDays($o/StartDate, 3) = [%BeginOfCurrentDay%]", { o })).toBe(true);
    expect(run("formatDateTime($o/StartDate, 'MMM d')", { o })).toBe("Sep 6");
    expect(run("formatDateTime($o/EndDate, 'd')", { o })).toBe("12");
    expect(run("formatDateTime($o/StartDate, 'EEEE dd MMMM yyyy')", { o })).toBe("Sunday 06 September 2026");
    expect(run("formatDateTime([%CurrentDateTime%], 'HH:mm')", {})).toBe("10:30");
    expect(run("daysBetween($o/StartDate, $o/EndDate)", { o })).toEqual(new Big(6));
    expect(run("floor(weeksBetween($o/StartDate, [%CurrentDateTime%]))", { o })).toEqual(new Big(0));
  });

  it("a week-range caption template renders 'This week · Sep 6 – 12' on the current week", () => {
    const tree = templateTree(
      {
        "t:template": { translations: [{ languageCode: "en_US", text: "{1} · {2} – {3}" }] },
        parameters: [
          {
            expression:
              "if $currentObject/StartDate <= [%CurrentDateTime%] and [%CurrentDateTime%] < addDays($currentObject/StartDate, 7)\nthen 'This week'\nelse if $currentObject/StartDate > [%CurrentDateTime%]\nthen 'Next week' else 'Last week'",
          },
          { attributeRef: { attribute: "Sample.Project.StartDate" }, formattingInfo: { dateFormat: "Custom", customDateFormat: "MMM d" } },
          { expression: "if formatDateTime($currentObject/StartDate, 'MMM') = formatDateTime($currentObject/EndDate, 'MMM')\nthen formatDateTime($currentObject/EndDate, 'd')\nelse formatDateTime($currentObject/EndDate, 'MMM d')" },
        ],
      },
      SAMPLE,
    );
    expect(evaluateTree(tree, host({ currentObject: ts("Draft") }))).toBe("This week · Sep 6 – 12");
  });

  // SPB-174: a caption with a fallback text compiles to `_catchEmptyVar(<+ expression>, "<fallback>")`
  // (11.15.0, Ameristar's Main.Order_FinalExam_Details tbCorrected); the client's function is
  // `arg1 ?? arg2`, an empty variable read in arg1 counting as undefined.
  it("a caption with a fallback text: wrapped as the compiler wraps it, and shown when the caption is unavailable", () => {
    const tree = templateTree(
      {
        "t:template": { translations: [{ languageCode: "en_US", text: "Corrected value for {1}" }] },
        "t:fallback": { translations: [{ languageCode: "en_US", text: "Corrected value" }] },
        parameters: [{ expression: "$currentObject/Status" }],
      },
      SAMPLE,
    );
    expect(tree).toEqual({
      type: "function",
      name: "_catchEmptyVar",
      parameters: [
        { type: "function", name: "+", parameters: [{ type: "literal", value: "Corrected value for " }, { type: "variable", variable: "currentObject", path: "Status" }] },
        { type: "literal", value: "Corrected value" },
      ],
    });
    expect(evaluateTree(tree, host({ currentObject: ts("Draft") }))).toBe("Corrected value for Draft");
    // an empty $currentObject: unavailable without the wrapper, the fallback with it
    expect(evaluateOutcome((tree as unknown as { parameters: Parameters<typeof evaluateOutcome>[0][] }).parameters[0]!, host({ currentObject: undefined })).status).toBe("unavailable");
    expect(evaluateOutcome(tree, host({ currentObject: undefined }))).toEqual({ status: "available", value: "Corrected value" });
    // an empty fallback compiles to no wrapper
    const plain = templateTree(
      { "t:template": { translations: [{ languageCode: "en_US", text: "/ {1}" }] }, "t:fallback": { translations: [{ languageCode: "en_US", text: "" }] }, parameters: [{ expression: "$o/Status" }] },
      SAMPLE,
    );
    expect((plain as { name: string }).name).toBe("+");
  });

  it("_catchEmptyVar: a non-empty first argument wins; an error other than an empty variable still fails", () => {
    const tree = (first: string) => ({ type: "function" as const, name: "_catchEmptyVar", parameters: [compileExpression(first), { type: "literal" as const, value: "fb" }] });
    expect(evaluateTree(tree("$o/Status"), host({ o: ts("Draft") }))).toBe("Draft");
    expect(evaluateTree(tree("$o/Status"), host({ o: ts(undefined) }))).toBe("fb"); // empty value: `undefined ?? "fb"`
    expect(evaluateOutcome(tree("$o/Missing > 1"), host({ o: ts() })).status).toBe("error");
  });

  it("numbers: round HALF_UP, floor/ceil, toString, formatDecimal, _format", () => {
    expect(run("round(2.5)")).toEqual(new Big(3));
    expect(run("round(-2.5)")).toEqual(new Big(-3));
    expect(run("round(1.005, 2)")).toEqual(new Big("1.01"));
    expect(run("floor(-1.5)")).toEqual(new Big(-2));
    expect(run("ceil(1.2)")).toEqual(new Big(2));
    expect(run("toString(40)")).toBe("40");
    expect(run("formatDecimal(1234.5)")).toBe("1234.5");
    const h = host({});
    expect(formatValue(h, new Big("40"), '{"decimalPrecision":2}')).toBe("40.00");
    expect(formatValue(h, new Big("1234567.891"), '{"groupDigits":true,"decimalPrecision":2}')).toBe("1,234,567.89");
    expect(formatValue(h, new Big("3"), "{}")).toBe("3");
    expect(formatValue(h, true, "{}")).toBe("Yes");
    expect(formatValue(h, undefined, "{}")).toBe("");
    expect(formatValue(h, new Date(2026, 8, 6), '{"type":"custom","pattern":"MMM dd, YYYY"}')).toBe("Sep 06, 2026");
  });

  it("strings: + concatenates (empty → ''), + of two empties throws, substring/find/length/trim", () => {
    expect(run("'Hours: ' + $o/Missing", { o: ts() })).toBe("Hours: ");
    expect(run("'n=' + 3")).toBe("n=3");
    expect(evaluateOutcome(compileExpression("$o/A + $o/B"), host({ o: ts() })).status).toBe("error");
    expect(run("substring('Worksheet', 4)")).toBe("sheet");
    expect(run("substring('Worksheet', 0, 4)")).toBe("Work");
    expect(run("find('Worksheet', 'sheet')")).toEqual(new Big(4));
    expect(run("length(' ab ')")).toEqual(new Big(4));
    expect(run("toLowerCase(trim(' AB '))")).toBe("ab");
  });

  it("getCaption, getKey, _hasSomeRole, isNew, constants", () => {
    expect(run("getCaption($o/Status, 'Sample.ENUM_Status')", { o: ts("Awaiting_Approval") })).toBe("Awaiting Approval");
    expect(run("getCaption($o/Status, 'Sample.ENUM_Status')", { o: ts(undefined) })).toBe("");
    expect(run("getKey($o/Status)", { o: ts("Draft") })).toBe("Draft");
    const gate = { type: "function" as const, name: "_hasSomeRole", parameters: [{ type: "literal" as const, value: "SampleRole" }] };
    expect(evaluateTree(gate, host({}, { role: "SampleRole" }))).toBe(true);
    expect(evaluateTree(gate, host({}, { role: "OtherRole" }))).toBe(false);
    expect(run("isNew($o)", { o: ts() })).toBe(false);
    expect(run("@Sample.CONST_IsTestEnv")).toBe(false);
  });

  it("classifies failures: unknown function and variable → unresolved; empty variable → unavailable", () => {
    expect(evaluateOutcome(compileExpression("frobnicate(1)"), host({}))).toMatchObject({ status: "unresolved", reason: "unknown function frobnicate()" });
    expect(evaluateOutcome(compileExpression("$nope/X"), host({})).status).toBe("unresolved");
    expect(evaluateOutcome(compileExpression("$o/X"), host({ o: undefined })).status).toBe("unavailable");
    expect(evaluateOutcome(compileExpression("[%NoSuchToken%]"), host({})).status).toBe("unresolved");
    expect(evaluateOutcome(compileExpression("formatDateTime([%CurrentDateTime%], 'QQQ')"), host({})).status).toBe("unresolved");
  });
});

describe("S4 formatting helpers", () => {
  it("formatNumber / formatDate / placeholders match the client's rules", () => {
    expect(formatNumber(new Big("-1234.5"), true, 2)).toBe("-1,234.50");
    expect(formatNumber(new Big("8"), false, undefined)).toBe("8");
    expect(formatDate(new Date(2026, 8, 6, 14, 5), { type: "date" })).toBe("9/6/2026");
    expect(formatDate(new Date(2026, 8, 6, 14, 5), { type: "datetime" })).toBe("9/6/2026 2:05 PM");
    expect(formatDate(new Date(2026, 8, 6, 14, 5), { type: "custom", pattern: "hh:mm aa, dd MMMM YYYY" })).toBe("02:05 PM, 06 September 2026");
    expect(formatDate(new Date(2026, 8, 6), { type: "custom", pattern: "MMMd,yyy" })).toBe("Sep6,2026");
    // `E` in formatDateTime goes through toMendixPattern (E → EEE).
    expect(formatDateTimeFunction(new Date(2026, 8, 6), "E")).toBe("Sun");
    expect(dateFormatPlaceholder({ type: "custom", pattern: "MM/dd/yyyy" })).toBe("mm/dd/yyyy");
    expect(dateFormatPlaceholder({ type: "time" })).toBe("h:mm AM/PM");
  });
});
