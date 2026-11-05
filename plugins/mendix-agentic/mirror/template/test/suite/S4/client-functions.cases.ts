/**
 * Gate 3 R10 — the mirror's expression functions against the CLIENT'S OWN (install
 * `getExpressionFunction`, found by name: ./client-chunks.ts), case by case — the reviewer's 90-case comparison.
 *
 * Fixed here: `max` / `min` of dates (the client compares `getTime()`), and `formatDateTime(d, 'u')`
 * (the client's day-of-week-number rule, BmrpiiWE.js `convertDayOfWeekPattern`). One difference is
 * kept on purpose and listed: `_format(<date>, '{}')` — the page compiler never emits it for a date
 * (a DateTime parameter always gets a `type`, src/expr/template.ts), so the mirror's fallback there
 * is unreachable. Three cases need a client SESSION and compare nothing here (NEEDS_SESSION). Any
 * OTHER difference fails the test.
 */
import Big from "big.js";
import { clientExports } from "./client-chunks.ts";
import { describe, expect, it } from "vitest";
import { systemText } from "../../../src/components/systemTexts.ts";
import { FUNCTIONS, type EvalHost } from "../../../src/expr/evaluate.ts";
import { EN_US } from "../../../src/expr/format.ts";
import "./client-env.ts";

const { getExpressionFunction } = await clientExports(["getExpressionFunction"]);

const host: EvalHost = {
  variable: () => undefined,
  attribute: () => undefined,
  follow: () => ({ objects: [], isList: false }),
  isA: () => false,
  currentUser: () => undefined,
  constant: () => undefined,
  hasSomeRole: () => false,
  enumerationCaption: (_e, v) => v,
  isNew: () => false,
  systemText,
  now: () => new Date(2026, 8, 13, 10, 30),
  locale: EN_US,
};

const show = (v: unknown) => (v instanceof Big ? `Big(${v.toString()})` : v instanceof Date ? `Date(${v.toISOString()})` : typeof v === "string" ? JSON.stringify(v) : String(v));

function client(name: string, args: unknown[]): string {
  try {
    const f = getExpressionFunction(name);
    return show((typeof f === "function" ? f : f.fn)(...args));
  } catch {
    return "THROW";
  }
}

function mirror(name: string, args: unknown[]): string {
  try {
    const fn = FUNCTIONS[name];
    if (!fn) return "MISSING";
    return show(fn(host, args as never));
  } catch {
    return "THROW";
  }
}

const D = new Date(2026, 0, 31, 9, 5, 7, 123); // a Saturday
const D2 = new Date(2026, 8, 13, 23, 59); // a Sunday
const CASES: Array<[string, unknown[]]> = [
  ["+", ["a", new Big("1.50")]], ["+", [new Big("1.50"), "x"]], ["+", ["", undefined]], ["+", [undefined, undefined]], ["+", [true, "x"]],
  ["=", ["", undefined]], ["=", [undefined, new Big(0)]], ["!=", ["a", undefined]],
  [">", [new Big(1), undefined]], ["<", ["a", "b"]], [">=", [undefined, undefined]],
  ["round", [new Big("2.5")]], ["round", [new Big("-2.5")]], ["round", [new Big("1.005"), new Big(2)]], ["round", [new Big("1.2345"), new Big(3)]],
  ["formatDecimal", [new Big("1234.5")]], ["formatDecimal", [new Big("-1234567.891")]], ["formatDecimal", [new Big("0.1")]],
  ["toString", [new Big("1e21")]], ["toString", [new Big("0.0000001")]], ["toString", [D]], ["toString", [true]],
  ["formatDate", [D]], ["formatTime", [D]], ["formatDateTime", [D]], ["formatDateTime", [D, "EEEE d MMM yyyy"]], ["formatDateTime", [D, "yyyy-MM-dd'T'HH:mm:ss.SSS"]],
  ["formatDateTime", [D, "dd/MM/yy hh a"]], ["formatDateTime", [D, "D w"]], ["formatDateTime", [D, "E EE EEE"]], ["formatDateTime", [D, "MMMMM"]], ["formatDateTime", [D, "u"]], ["formatDateTime", [D, "Z"]], ["formatDateTime", [D, "yyy"]],
  ["formatDateTime", [D, "k K H h"]], ["formatDateTime", [D2, "a aa"]], ["formatDateTime", [D, "S SS SSSS"]],
  // the day-of-week-number rule, beyond the reviewer's single case
  ["formatDateTime", [D2, "u"]], ["formatDateTime", [D, "uu"]], ["formatDateTime", [D, "EEE u"]], ["formatDateTime", [D, "yyyy-MM-dd u"]],
  ["substring", ["hello", new Big(1)]], ["substring", ["hello", new Big(1), new Big(10)]], ["substring", ["hello", new Big(-1)]], ["substring", [undefined, new Big(0), new Big(1)]],
  ["find", ["a b c", " "]], ["find", ["abc", "z"]], ["length", [undefined]], ["length", ["héllo"]],
  [":", [new Big(1), new Big(3)]], ["div", [new Big(10), new Big(4)]], ["mod", [new Big(-7), new Big(3)]],
  ["max", [new Big(1), new Big(5), new Big(3)]], ["max", [D, D2]], ["min", [D, D2]], ["max", [D2, D]], ["min", [D2, D, D2]], ["min", [new Big(2), new Big(-1)]],
  ["floor", [new Big("-1.5")]], ["ceil", [new Big("-1.5")]], ["ceil", [new Big("1.2")]],
  ["beginOfWeek", [D2]], ["endOfWeek", [D2]], ["beginOfMonth", [D]], ["endOfMonth", [D]], ["endOfYear", [D]],
  ["addMonths", [D, new Big(1)]], ["addDays", [D, new Big(1.5)]], ["subtractMonths", [D, new Big(1)]], ["addYearsUTC", [D, new Big(1)]],
  ["daysBetween", [D, D2]], ["calendarMonthsBetween", [D, D2]], ["weeksBetween", [D2, D]],
  ["dateTime", [new Big(2026), new Big(9), new Big(13)]], ["dateTime", [new Big(2026)]],
  ["parseInteger", ["-0"]], ["parseInteger", ["12a", new Big(5)]], ["parseInteger", [" 12"]],
  ["trim", ["  a  "]], ["startsWith", ["abc", ""]], ["contains", ["abc", undefined]], ["replaceAll", ["a.b.c", ".", "$"]],
  ["not", [undefined]], ["not", [""]], ["getKey", [undefined]], ["_format", [new Big("1234.5"), "{}"]], ["_format", [new Big("1234.5"), '{"decimalPrecision":2}']],
  ["_format", [D, '{"type":"custom","pattern":"MMM d"}']], ["_format", [true, "{}"]], ["_format", [D, "{}"]],
  ["pow", [new Big(2), new Big(0.5)]], ["sqrt", [new Big(-1)]], ["abs", [new Big(-0)]],
  ["urlEncode", ["a b&c"]], ["isMatch", ["abc", "a.c"]],
];

/** Differences kept on purpose (see the header). */
const ACCEPTED = new Set([`_format(${show(D)}, "{}")`]);

/**
 * Cases the client cannot answer OUTSIDE a session, so they compare nothing here (listed, never
 * silently dropped): `=` / `!=` with a string operand read the session's `enableNewStringBehavior`
 * (CqX6Z2Pw.js useNewStringBehavior → getSession(), which throws without one); and a full month name
 * reads the session's formatting-context month names (`dates.shortMonths` in CUBAEwgG.js
 * createDateFnsLocale), which the test locale cannot know. The mirror's answers (old string
 * behaviour — model.mdp EnableNewStringBehavior false; "January") are its documented choices.
 */
const NEEDS_SESSION = new Set([`=("", undefined)`, `!=("a", undefined)`, `formatDateTime(${show(D)}, "MMMMM")`]);

describe("R10 mirror FUNCTIONS vs the client's expression functions", () => {
  it("agree on every case but the accepted, unreachable one", () => {
    const diffs: string[] = [];
    const accepted: string[] = [];
    for (const [name, args] of CASES) {
      const call = `${name}(${args.map(show).join(", ")})`;
      const c = client(name, args);
      const m = mirror(name, args);
      if (c === m || NEEDS_SESSION.has(call)) continue;
      (ACCEPTED.has(call) ? accepted : diffs).push(`${call}: client ${c} | mirror ${m}`);
    }
    expect(diffs).toEqual([]);
    expect(accepted, "the accepted difference is still a difference (else drop it from ACCEPTED)").toHaveLength(ACCEPTED.size);
    expect(CASES.length).toBeGreaterThanOrEqual(90);
  });

  it("the reviewer's R10 cases, spelled out", () => {
    expect(mirror("formatDateTime", [D, "u"])).toBe(client("formatDateTime", [D, "u"]));
    expect(mirror("formatDateTime", [D, "u"])).toBe('"6"');
    expect(mirror("max", [D, D2])).toBe(`Date(${D2.toISOString()})`);
    expect(mirror("min", [D, D2])).toBe(`Date(${D.toISOString()})`);
    expect(mirror("max", [D, new Big(1)])).toBe("THROW");
  });
});
