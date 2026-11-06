/**
 * Evaluates a compiled expression tree (`ExprNode`) with the Mendix client's semantics, ported
 * from deployment/web/dist/chunks/index-*.js (11.12.2): the `evaluator` object, `ExpressionContext`
 * (variables and association paths), the expression tokens, and the function tables
 * (`expressionLogicFunctions`, `expressionMathFunctions`, `expressionStringFunctions`,
 * `expressionFormatFunctions`, `expressionDateFunctions`, `length`, `isNew`, `_hasSomeRole`).
 *
 * Values are the client's: string, boolean, Big (every number), Date, undefined (empty), an
 * object handle (owned by the host), or an array of handles (a reference set).
 *
 * Three ways an evaluation can fail, kept apart because they render differently:
 * - `EmptyVariableError` — a variable (e.g. `$currentObject` in a data view with no object) is
 *   empty. The client makes the property *unavailable*; the mirror does the same (no marker).
 * - `UnresolvedError` — the mirror cannot know the answer: an unknown function, variable, token or
 *   constant, a path the domain model does not have, a date pattern it does not implement.
 *   Rendered as the visible `⚠ unresolved` marker.
 * - any other Error — the client would throw too (e.g. `>` on an empty value). Also marked, as
 *   `error`, so a mirror page never silently renders what the app could not.
 *
 * String comparison uses the OLD string behaviour — `(a ?? "") === (b ?? "")`, and `+` of two empty
 * values throws — because the project has `EnableNewStringBehavior = false`
 * (deployment/model/model.mdp, Forms$WebUIProjectSettingsPart, BSON boolean 0; read 2026-09-12).
 * Rounding is HALF_UP (model.mdp RoundingMode "HalfUp").
 */
import Big from "big.js";
import type { ExprNode } from "./ast.ts";
import {
  delocalizeDate,
  EN_US,
  formatDate,
  formatDateTimeFunction,
  formatNumber,
  localizeDate,
  toMendixPattern,
  type DateFormatConfig,
  type LocaleConfig,
} from "./format.ts";

/** A value as the client's evaluator sees it. */
export type Value = string | boolean | Big | Date | undefined | object | readonly object[];

export class UnresolvedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnresolvedError";
  }
}

export class EmptyVariableError extends Error {
  readonly variable: string;
  constructor(variable: string) {
    super(`variable $${variable} is empty`);
    this.name = "EmptyVariableError";
    this.variable = variable;
  }
}

/** What the evaluator needs from the data side. */
export interface EvalHost {
  /** `$name`: an object handle, a primitive, or undefined (empty). Throws UnresolvedError when the name is unknown. */
  variable(name: string): Value;
  /** One attribute of an object handle, typed (Big, Date, …). Throws UnresolvedError for a member the entity lacks. */
  attribute(object: object, name: string): Value;
  /** One association step. Throws UnresolvedError for an association the entity lacks. */
  follow(object: object, association: string): { objects: object[]; isList: boolean };
  /** True when `object` is (a specialization of) `entity`. */
  isA(object: object, entity: string): boolean;
  /** `[%CurrentUser%]`: the current user's object handle. */
  currentUser(): Value;
  /** `@Module.Constant`. Throws UnresolvedError when unknown. */
  constant(name: string): Value;
  /** The session's role check (`_hasSomeRole`). */
  hasSomeRole(roles: readonly string[]): boolean;
  /** The caption of one enumeration value. Throws UnresolvedError for an unknown enumeration. */
  enumerationCaption(enumeration: string, value: string): string;
  /**
   * The enumeration an attribute path reads (`("Line", "Shop.OrderLine_Order/Shop.Order/Status")` →
   * `"Shop.Enum_OrderStatus"`), or undefined when the path does not end at an enumeration attribute. Only
   * `getCaption(x)` with one argument needs it (see `enumerationOfArgument`); a host without it
   * turns that call into a marker.
   */
  enumerationOfPath?(variable: string, path: string): string | undefined;
  /** `isNew(object)`. */
  isNew(object: object): boolean;
  /** A system text, e.g. "mxui.common.true" → "Yes". */
  systemText(key: string): string;
  now(): Date;
  locale?: LocaleConfig;
}

type Fn = (host: EvalHost, args: Value[]) => Value;

const isBig = (v: unknown): v is Big => v instanceof Big;
const isDate = (v: unknown): v is Date => v instanceof Date;
const isStr = (v: unknown): v is string => typeof v === "string";
const asString = (v: Value): string => (v === undefined ? "" : (v as string));
const opError = (op: string, args: Value[]) => new Error(`Operator ${op} not supported in expression ${op}(${args.map(String).join(", ")})`);

function need<T>(v: Value, test: (x: unknown) => x is T, op: string, args: Value[]): T {
  if (!test(v)) throw opError(op, args);
  return v;
}

function equals(a: Value, b: Value): boolean {
  if (isBig(a) && isBig(b)) return a.eq(b);
  if (isDate(a) && isDate(b)) return a.getTime() === b.getTime();
  if (isStr(a) || isStr(b)) return ((a ?? "") as unknown) === ((b ?? "") as unknown);
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x) => b.includes(x));
  if (Array.isArray(a) && b === undefined) return a.length === 0;
  if (a === undefined && Array.isArray(b)) return b.length === 0;
  // Two handles of the same object compare equal — the mirror's are per-version snapshots, and the
  // two sides may come from different views of one session (M5 P1; src/data/object-session.ts).
  if (isHandle(a) && isHandle(b)) return a.$id === b.$id;
  return a === b;
}

const isHandle = (v: unknown): v is { $id: string } => typeof v === "object" && v !== null && typeof (v as { $id?: unknown }).$id === "string";

function greater(op: string, a: Value, b: Value): boolean {
  if (isBig(a) && isBig(b)) return a.gt(b);
  if (isDate(a) && isDate(b)) return a.getTime() > b.getTime();
  if (a === undefined || b === undefined) throw opError(op, [a, b]);
  return (a as never) > (b as never);
}

function less(op: string, a: Value, b: Value): boolean {
  if (isBig(a) && isBig(b)) return a.lt(b);
  if (isDate(a) && isDate(b)) return a.getTime() < b.getTime();
  if (a === undefined || b === undefined) throw opError(op, [a, b]);
  return (a as never) < (b as never);
}

/**
 * The client's `max(...args)` / `min(...args)`: numbers when the first argument is a number, dates
 * when it is a date (`d1.getTime() > d2.getTime() ? d1 : d2`), else an error. A mixed list fails
 * (the client's comparison throws on it too).
 */
function extreme(op: "max" | "min", args: Value[]): Value {
  const first = args[0];
  if (isBig(first)) {
    return args.map((x) => need(x, isBig, op, args)).reduce((a, b) => ((op === "max" ? a.gt(b) : a.lt(b)) ? a : b));
  }
  if (isDate(first)) {
    return args.map((x) => need(x, isDate, op, args)).reduce((a, b) => ((op === "max" ? a.getTime() > b.getTime() : a.getTime() < b.getTime()) ? a : b));
  }
  throw opError(op, args);
}

function floor(v: Big): Big {
  const fractional = v.mod(1);
  if (fractional.eq(0)) return v.eq(-0) ? v.abs() : v;
  return v.minus(fractional).minus(v.lt(0) ? 1 : 0);
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const endOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);

function addDays(d: Date, n: number): Date {
  const r = new Date(d.getTime());
  r.setDate(r.getDate() + n);
  return r;
}

function addMonths(d: Date, n: number): Date {
  const r = new Date(d.getTime());
  if (!n) return r;
  const day = r.getDate();
  const endOfDesired = new Date(r.getTime());
  endOfDesired.setMonth(r.getMonth() + n + 1, 0);
  if (day >= endOfDesired.getDate()) return endOfDesired;
  r.setFullYear(endOfDesired.getFullYear(), endOfDesired.getMonth(), day);
  return r;
}

function weekStart(d: Date, locale: LocaleConfig): Date {
  const r = startOfDay(d);
  const diff = (r.getDay() < locale.weekStartsOn ? 7 : 0) + r.getDay() - locale.weekStartsOn;
  r.setDate(r.getDate() - diff);
  return r;
}

function weekEnd(d: Date, locale: LocaleConfig): Date {
  const r = weekStart(d, locale);
  r.setDate(r.getDate() + 6);
  r.setHours(23, 59, 59, 999);
  return r;
}

const DATE_ADD: Readonly<Record<string, (d: Date, n: number) => Date>> = {
  addMilliseconds: (d, n) => new Date(d.getTime() + n),
  addSeconds: (d, n) => new Date(d.getTime() + n * 1000),
  addMinutes: (d, n) => new Date(d.getTime() + n * 60000),
  addHours: (d, n) => new Date(d.getTime() + n * 3600000),
  addDays,
  addWeeks: (d, n) => addDays(d, 7 * n),
  addMonths,
  addQuarters: (d, n) => addMonths(d, 3 * n),
  addYears: (d, n) => addMonths(d, 12 * n),
};

const BETWEEN: Readonly<Record<string, number>> = {
  millisecondsBetween: 1,
  secondsBetween: 1e3,
  minutesBetween: 6e4,
  hoursBetween: 36e5,
  daysBetween: 864e5,
  weeksBetween: 6048e5,
};

function dateFns(): Record<string, Fn> {
  const out: Record<string, Fn> = {};
  const withUtc = (name: string, fn: (d: Date, n: number) => Date) => {
    const run = (utc: boolean): Fn => (_h, args) => {
      const d0 = args[0];
      const n = args[1];
      if (!(isDate(d0) && isBig(n))) throw opError(name, args);
      const d = utc ? localizeDate(d0) : d0;
      const r = fn(d, Number(n));
      return utc ? delocalizeDate(r) : r;
    };
    out[name] = run(false);
    out[`${name}UTC`] = run(true);
  };
  for (const [name, fn] of Object.entries(DATE_ADD)) {
    withUtc(name, fn);
    withUtc(name.replace(/^add/, "subtract"), (d, n) => fn(d, -n));
  }
  for (const [name, scale] of Object.entries(BETWEEN)) {
    out[name] = (_h, args) => {
      const [a, b] = args;
      if (isDate(a) && isDate(b)) return new Big(a.getTime()).sub(b.getTime()).abs().div(scale);
      throw opError(name, args);
    };
  }
  out.calendarMonthsBetween = (_h, args) => {
    const [a, b] = args;
    if (!(isDate(a) && isDate(b))) throw opError("calendarMonthsBetween", args);
    return new Big(12 * (a.getFullYear() - b.getFullYear()) + (a.getMonth() - b.getMonth())).abs();
  };
  out.calendarYearsBetween = (_h, args) => {
    const [a, b] = args;
    if (!(isDate(a) && isDate(b))) throw opError("calendarYearsBetween", args);
    return new Big(a.getFullYear() - b.getFullYear()).abs();
  };
  const oneDate = (name: string, fn: (d: Date, host: EvalHost) => Date) => {
    out[name] = (h, args) => {
      const d = args[0];
      if (!isDate(d)) throw opError(name, args);
      return fn(d, h);
    };
  };
  oneDate("beginOfDay", startOfDay);
  oneDate("endOfDay", endOfDay);
  oneDate("beginOfMonth", (d) => new Date(d.getFullYear(), d.getMonth(), 1));
  oneDate("endOfMonth", (d) => new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999));
  oneDate("beginOfYear", (d) => new Date(d.getFullYear(), 0, 1));
  oneDate("endOfYear", (d) => new Date(d.getFullYear(), 11, 31, 23, 59, 59, 999));
  oneDate("beginOfWeek", (d, h) => weekStart(d, h.locale ?? EN_US));
  oneDate("endOfWeek", (d, h) => weekEnd(d, h.locale ?? EN_US));
  out.dateTime = (_h, args) => {
    const n = args.map((a) => need(a, isBig, "dateTime", args)).map(Number);
    if (n.length === 1) n.push(1);
    n[1] = n[1]! - 1;
    return new Date(n[0]!, n[1]!, n[2] ?? 1, n[3] ?? 0, n[4] ?? 0, n[5] ?? 0);
  };
  return out;
}

function formatConfigType(v: Value): "Decimal" | "DateTime" | "Boolean" | "String" {
  return isBig(v) ? "Decimal" : isDate(v) ? "DateTime" : typeof v === "boolean" ? "Boolean" : "String";
}

/** The client's `_format(value, configJson)` (the compiler's formatting of attribute parameters). */
export function formatValue(host: EvalHost, v: Value, configJson: string): string {
  const config = JSON.parse(configJson) as { groupDigits?: boolean; decimalPrecision?: number } & Partial<DateFormatConfig>;
  if (v === undefined) return "";
  switch (formatConfigType(v)) {
    case "Decimal":
      return formatNumber(v as Big, config.groupDigits, config.decimalPrecision, host.locale);
    case "DateTime":
      return formatDate(v as Date, (config.type ? config : { type: "datetime" }) as DateFormatConfig, host.locale);
    case "Boolean":
      return host.systemText(`mxui.common.${String(v)}`);
    default:
      return String(v);
  }
}

/** Every function the evaluator knows, by the name the compiled trees use. */
export const FUNCTIONS: Readonly<Record<string, Fn>> = {
  // logic
  not: (_h, [a]) => !a,
  "=": (_h, [a, b]) => equals(a, b),
  "!=": (_h, [a, b]) => !equals(a, b),
  ">": (_h, [a, b]) => greater(">", a, b),
  ">=": (_h, [a, b]) => equals(a, b) || greater(">=", a, b),
  "<": (_h, [a, b]) => less("<", a, b),
  "<=": (_h, [a, b]) => equals(a, b) || less("<=", a, b),
  contains: (_h, [a, b]) =>
    Array.isArray(a) && isStr(b) ? a.includes(b) : Array.isArray(a) && Array.isArray(b) ? b.every((x) => a.includes(x)) : asString(a).includes(asString(b)),
  // math
  "+": (_h, args) => {
    const [a, b] = args;
    if (isBig(a) && isBig(b)) return a.plus(b);
    if (isStr(a)) return a + (b !== undefined ? String(b) : "");
    if (isStr(b)) return (a !== undefined ? String(a) : "") + b;
    throw opError("+", args);
  },
  "-": (_h, args) => {
    const [a, b] = args;
    if (args.length === 1 && isBig(a)) return a.times(-1);
    if (isBig(a) && isBig(b)) return a.minus(b);
    throw opError("-", args);
  },
  "*": (_h, args) => need(args[0], isBig, "*", args).times(need(args[1], isBig, "*", args)),
  div: (_h, args) => need(args[0], isBig, "div", args).div(need(args[1], isBig, "div", args)),
  ":": (_h, args) => need(args[0], isBig, ":", args).div(need(args[1], isBig, ":", args)),
  mod: (_h, args) => need(args[0], isBig, "mod", args).mod(need(args[1], isBig, "mod", args)),
  round: (_h, args) => need(args[0], isBig, "round", args).round(args[1] === undefined ? 0 : Number(args[1]), Big.roundHalfUp),
  floor: (_h, args) => floor(need(args[0], isBig, "floor", args)),
  ceil: (_h, args) => {
    const r = floor(need(args[0], isBig, "ceil", args).times(-1));
    return r.eq(0) ? r : r.times(-1);
  },
  abs: (_h, args) => need(args[0], isBig, "abs", args).abs(),
  max: (_h, args) => extreme("max", args),
  min: (_h, args) => extreme("min", args),
  pow: (_h, args) => {
    const [a, e] = [need(args[0], isBig, "pow", args), need(args[1], isBig, "pow", args)];
    return Number(e) === Math.floor(Number(e)) ? a.pow(Number(e)) : new Big(Math.pow(Number(a), Number(e)));
  },
  sqrt: (_h, args) => need(args[0], isBig, "sqrt", args).sqrt(),
  // strings
  toUpperCase: (_h, [a]) => asString(a).toUpperCase(),
  toLowerCase: (_h, [a]) => asString(a).toLowerCase(),
  trim: (_h, [a]) => asString(a).trim(),
  startsWith: (_h, [a, b]) => asString(a).startsWith(asString(b)),
  endsWith: (_h, [a, b]) => asString(a).endsWith(asString(b)),
  substring: (_h, args) => {
    const s = asString(args[0]);
    const start = args[1];
    if (isBig(start) && start.gte(0)) {
      if (args.length === 2) return s.substr(Number(start));
      const len = args[2];
      if (isBig(len) && len.gte(0)) return s.substr(Number(start), Number(len));
    }
    throw opError("substring", args);
  },
  find: (_h, args) => {
    const s = asString(args[0]);
    const needle = asString(args[1]);
    if (args.length === 2) return new Big(s.indexOf(needle));
    if (args[2] !== undefined) return new Big(s.indexOf(needle, Number(args[2])));
    throw opError("find", args);
  },
  findLast: (_h, args) => {
    const s = asString(args[0]);
    const needle = asString(args[1]);
    if (args.length === 2) return new Big(s.lastIndexOf(needle));
    if (args[2] !== undefined) return new Big(s.lastIndexOf(needle, Number(args[2])));
    throw opError("findLast", args);
  },
  isMatch: (_h, args) => {
    if (args[1] === undefined) throw opError("isMatch", args);
    return new RegExp(`^(${String(args[1])})$`).test(asString(args[0]));
  },
  replaceAll: (_h, args) => {
    if (args[1] === undefined || args[2] === undefined) throw opError("replaceAll", args);
    return asString(args[0]).replace(new RegExp(String(args[1]), "g"), String(args[2]).replace(/\$/g, "$$$$"));
  },
  replaceFirst: (_h, args) => {
    if (args[1] === undefined || args[2] === undefined) throw opError("replaceFirst", args);
    return asString(args[0]).replace(new RegExp(String(args[1])), String(args[2]).replace(/\$/g, "$$$$"));
  },
  urlEncode: (_h, [a]) => encodeURIComponent(asString(a)),
  urlDecode: (_h, [a]) => decodeURIComponent(asString(a).replace(/\+/g, "%20")),
  length: (_h, [a]) => (Array.isArray(a) ? new Big(a.length) : new Big(asString(a).length)),
  // formatting
  // `toString` is also an Object.prototype member, so the key loses contextual typing: annotate.
  toString: (h: EvalHost, args: Value[]): string => {
    const a = args[0];
    return isBig(a) ? a.toString() : a === undefined ? "" : isDate(a) ? formatDate(a, { type: "datetime" }, h.locale) : String(a);
  },
  formatDecimal: (h, args) => formatNumber(need(args[0], isBig, "formatDecimal", args), undefined, undefined, h.locale),
  formatDate: (h, args) => formatDate(need(args[0], isDate, "formatDate", args), { type: "custom", pattern: (h.locale ?? EN_US).nanoflowPatterns.date }, h.locale),
  formatTime: (h, args) => formatDate(need(args[0], isDate, "formatTime", args), { type: "custom", pattern: (h.locale ?? EN_US).nanoflowPatterns.time }, h.locale),
  formatDateTime: (h, args) => formatDateTimeFunction(need(args[0], isDate, "formatDateTime", args), isStr(args[1]) ? args[1] : undefined, h.locale),
  formatDateTimeUTC: (h, args) =>
    formatDateTimeFunction(localizeDate(need(args[0], isDate, "formatDateTimeUTC", args)), isStr(args[1]) ? args[1] : undefined, h.locale),
  parseInteger: (_h, args) => {
    const s = args[0];
    if (!isStr(s)) throw opError("parseInteger", args);
    if (/^-?\d+$/.test(s)) {
      const r = new Big(s);
      return r.eq(0) ? r.abs() : r;
    }
    if (args[1] === undefined) throw new Error(`Not parsable to Integer: ${s}`);
    return args[1];
  },
  getCaption: (h, args) => {
    const [v, e] = args;
    if (v === undefined) return "";
    if (isStr(v) && isStr(e)) return h.enumerationCaption(e, v);
    throw opError("getCaption", args);
  },
  getKey: (_h, args) => {
    const v = args[0];
    if (v === undefined) return "";
    if (isStr(v)) return v;
    throw opError("getKey", args);
  },
  _format: (h, args) => {
    if (!isStr(args[1])) throw opError("_format", args);
    return formatValue(h, args[0], args[1]);
  },
  // objects and session
  isNew: (h, [a]) => a !== undefined && typeof a === "object" && !Array.isArray(a) && !isBig(a) && !isDate(a) && h.isNew(a),
  _hasSomeRole: (h, args) => h.hasSomeRole(args.map((a) => String(a))),
  ...dateFns(),
};

/** Tokens (`[%CurrentDateTime%]` → "currentDateTime"), after the client's `createExpressionTokens`. */
function token(name: string, host: EvalHost): Value {
  const locale = host.locale ?? EN_US;
  if (name === "currentUser") return host.currentUser();
  if (name === "currentDateTime") return host.now();
  const utc = name.endsWith("UTC");
  const base = utc ? name.slice(0, -3) : name;
  const fn: Record<string, (d: Date) => Date> = {
    beginOfCurrentMinute: (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()),
    endOfCurrentMinute: (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), 59, 999),
    beginOfCurrentHour: (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()),
    endOfCurrentHour: (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), 59, 59, 999),
    beginOfCurrentDay: startOfDay,
    endOfCurrentDay: endOfDay,
    beginOfCurrentWeek: (d) => weekStart(d, locale),
    endOfCurrentWeek: (d) => weekEnd(d, locale),
    beginOfCurrentMonth: (d) => new Date(d.getFullYear(), d.getMonth(), 1),
    endOfCurrentMonth: (d) => new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999),
    beginOfCurrentYear: (d) => new Date(d.getFullYear(), 0, 1),
    endOfCurrentYear: (d) => new Date(d.getFullYear(), 11, 31, 23, 59, 59, 999),
    beginOfYesterday: (d) => addDays(startOfDay(d), -1),
    endOfYesterday: (d) => addDays(endOfDay(d), -1),
    beginOfTomorrow: (d) => addDays(startOfDay(d), 1),
    endOfTomorrow: (d) => addDays(endOfDay(d), 1),
  };
  const f = fn[base];
  if (!f) throw new UnresolvedError(`unknown token [%${name.charAt(0).toUpperCase()}${name.slice(1)}%]`);
  return utc ? delocalizeDate(f(localizeDate(host.now()))) : f(host.now());
}

function resolvePath(host: EvalHost, variable: string, path: string): Value {
  const steps = path.split("/");
  const attribute = steps.length % 2 === 1 ? steps.pop() : undefined;
  const start = host.variable(variable);
  if (start === undefined) throw new EmptyVariableError(variable);
  if (typeof start !== "object" || Array.isArray(start) || isBig(start) || isDate(start)) {
    throw new UnresolvedError(`$${variable} is not an object, so ${path} cannot be read from it`);
  }
  let objects: object[] = [start];
  let isList = false;
  for (let i = 0; i < steps.length; i += 2) {
    const association = steps[i]!;
    const entity = steps[i + 1]!;
    const next: object[] = [];
    for (const o of objects) {
      const r = host.follow(o, association);
      if (r.isList) isList = true;
      for (const x of r.objects) if (!next.includes(x)) next.push(x);
    }
    objects = next.filter((o) => host.isA(o, entity));
  }
  if (attribute === undefined) return isList ? objects : objects[0];
  if (isList) throw new UnresolvedError(`$${variable}/${path} reads an attribute through a reference set`);
  return objects.length ? host.attribute(objects[0]!, attribute) : undefined;
}

/**
 * The enumeration the single argument of `getCaption(x)` reads, through the host. Only a variable
 * with a path can name one (`$Entry/Status`, `$Entry/Assoc/Entity/Status`); anything else, and any
 * host that cannot resolve it, is an unresolved marker rather than a guessed caption.
 */
function enumerationOfArgument(arg: ExprNode, host: EvalHost): Value {
  const where = arg.type === "variable" ? `$${arg.variable}${arg.path ? `/${arg.path}` : ""}` : `a ${arg.type}`;
  const found = arg.type === "variable" && arg.path ? host.enumerationOfPath?.(arg.variable, arg.path) : undefined;
  if (found === undefined) throw new UnresolvedError(`getCaption(${where}): the mirror cannot tell which enumeration ${where} belongs to, and will not guess it from the value`);
  return found;
}

/** Evaluates a compiled tree. Throws UnresolvedError, EmptyVariableError or an evaluation Error. */
export function evaluateTree(node: ExprNode, host: EvalHost): Value {
  switch (node.type) {
    case "literal":
      return node.value ?? undefined;
    case "literalNumeric":
      return new Big(node.value);
    case "token":
      return token(node.name, host);
    case "constant":
      return host.constant(node.name);
    case "conditional":
      return evaluateTree(evaluateTree(node.condition, host) ? node.then : node.else, host);
    case "variable": {
      if (!node.path) return host.variable(node.variable);
      if (node.path.includes("/")) return resolvePath(host, node.variable, node.path);
      const obj = host.variable(node.variable);
      if (obj === undefined) throw new EmptyVariableError(node.variable);
      if (typeof obj !== "object" || Array.isArray(obj) || isBig(obj) || isDate(obj)) {
        throw new UnresolvedError(`$${node.variable} is not an object, so ${node.path} cannot be read from it`);
      }
      return host.attribute(obj, node.path);
    }
    case "function": {
      // The client's `_catchEmptyVar(a, b)` (the compiler's wrapper for a caption with a fallback
      // text, src/expr/template.ts): `a ?? b`, where an empty variable read inside `a` makes `a`
      // undefined instead of making the whole expression unavailable. Read in 11.12.6's and 11.15.0's
      // mendix package (expressionFunctions._catchEmptyVar), identical in both.
      if (node.name === "_catchEmptyVar" && node.parameters.length === 2) {
        let first: Value;
        try {
          first = evaluateTree(node.parameters[0]!, host);
        } catch (e) {
          if (!(e instanceof EmptyVariableError)) throw e;
          first = undefined;
        }
        return first ?? evaluateTree(node.parameters[1]!, host);
      }
      const fn = FUNCTIONS[node.name];
      if (!fn) throw new UnresolvedError(`unknown function ${node.name}()`);
      const args = node.parameters.map((p) => evaluateTree(p, host));
      // `getCaption(x)` with ONE argument: Mendix allows it and the page compiler adds the
      // attribute's enumeration as a second argument. The mirror compiles the MODEL's string, which
      // has only one, so the enumeration is supplied here — from the attribute the argument reads
      // (`host.enumerationOfPath`), never guessed from the value (several of the app's enumerations
      // share values: "Draft" and "Rejected" are each in two). Unknown = an unresolved marker.
      if (node.name === "getCaption" && args.length === 1) args.push(enumerationOfArgument(node.parameters[0]!, host));
      return fn(host, args);
    }
  }
}

export type Outcome =
  | { status: "available"; value: Value }
  | { status: "unavailable"; reason: string }
  | { status: "unresolved"; reason: string }
  | { status: "error"; reason: string };

/** Evaluates a tree and classifies the result (see the header). Never throws. */
export function evaluateOutcome(node: ExprNode, host: EvalHost): Outcome {
  try {
    return { status: "available", value: evaluateTree(node, host) };
  } catch (e) {
    if (e instanceof EmptyVariableError) return { status: "unavailable", reason: e.message };
    if (e instanceof UnresolvedError || (e instanceof Error && e.name === "UnsupportedFormatError")) return { status: "unresolved", reason: e.message };
    return { status: "error", reason: e instanceof Error ? e.message : String(e) };
  }
}

/** Re-exported for callers that format outside an expression. */
export { toMendixPattern };
