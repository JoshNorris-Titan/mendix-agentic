/**
 * Number and date formatting, ported from the Mendix client (deployment/web/dist/chunks/index-*.js,
 * 11.12.2): `formatNumber`, `formatValue$1` (the `_format` function), `formatDate$1`,
 * `toMendixPattern`, `toDateFnsPattern`, `getDateFormatPlaceholder`, and the subset of date-fns
 * `format` those patterns reach.
 *
 * The LOCALE is the one thing not read from the build: the client gets it from the runtime's session
 * at login. `EN_US` below uses the values S2's test environment uses (test/S2/env.tsx) — the
 * project has one language, en_US (deployment/model/metadata.json → Languages). Change them here
 * if a running app shows otherwise.
 */
import Big from "big.js";

export interface LocaleConfig {
  /** Mendix date/time patterns by formatter type. */
  patterns: { date: string; time: string; datetime: string };
  /** Patterns the nanoflow functions (formatDate, formatTime, formatDateTime without a pattern) use. */
  nanoflowPatterns: { date: string; time: string; datetime: string };
  numbers: { decimalSeparator: string; groupingSeparator: string; minusSign: string };
  months: readonly string[];
  shortMonths: readonly string[];
  weekdays: readonly string[];
  shortWeekdays: readonly string[];
  dayPeriods: readonly [string, string];
  /** date-fns weekStartsOn (0 = Sunday) and firstWeekContainsDate. */
  weekStartsOn: number;
  firstWeekContainsDate: number;
}

export const EN_US: LocaleConfig = {
  patterns: { date: "M/d/yyyy", time: "h:mm a", datetime: "M/d/yyyy h:mm a" },
  nanoflowPatterns: { date: "M/d/yyyy", time: "h:mm a", datetime: "M/d/yyyy h:mm a" },
  numbers: { decimalSeparator: ".", groupingSeparator: ",", minusSign: "-" },
  months: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  shortMonths: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  weekdays: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
  shortWeekdays: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
  dayPeriods: ["AM", "PM"],
  weekStartsOn: 0,
  firstWeekContainsDate: 1,
};

/** Thrown for a date pattern token the mirror does not implement (never guessed). */
export class UnsupportedFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsupportedFormatError";
  }
}

// ------------------------------------------------------------------------------------ numbers

/** The client's `formatNumber(value, groupDigits, decimalsCount)`. */
export function formatNumber(value: Big, groupDigits: boolean | undefined, decimalsCount: number | undefined, locale: LocaleConfig = EN_US): string {
  const isNegative = value.lt(0);
  const precision = decimalsCount !== undefined && decimalsCount < 0 ? undefined : decimalsCount;
  const fixed = precision === undefined ? value.toFixed() : value.toFixed(precision, Big.roundHalfUp);
  let [intPart = "", decimalPart = ""] = fixed.split(".");
  if (!intPart) throw new Error(`Value '${value.toString()}' cannot be formatted as number.`);
  if (isNegative) intPart = intPart.slice(1);
  if (groupDigits) {
    const parts: string[] = [];
    let rest = intPart;
    while (rest.length > 3) {
      parts.unshift(rest.slice(rest.length - 3));
      rest = rest.slice(0, rest.length - 3);
    }
    if (rest) parts.unshift(rest);
    intPart = parts.join(locale.numbers.groupingSeparator);
  }
  if (decimalPart) decimalPart = locale.numbers.decimalSeparator + decimalPart;
  return (isNegative ? locale.numbers.minusSign : "") + intPart + decimalPart;
}

// -------------------------------------------------------------------------------------- dates

/** `{ type: "date" | "time" | "datetime" }` or `{ type: "custom", pattern }` — the client's formatter config. */
export type DateFormatConfig = { type: "date" | "time" | "datetime" } | { type: "custom"; pattern: string };

function replaceSymbols(haystack: string, symbols: ReadonlyArray<[string, string]>): string {
  const groups: string[] = haystack.match(/''|'(?:''|[^'])+(?:'|$)|(.)\1*/g) ?? [];
  return symbols.reduce((acc, [existing, replacement]) => acc.map((g) => (g === existing ? replacement : g)), groups).join("");
}

/** The client's `toDateFnsPattern`. */
export function toDateFnsPattern(mendixPattern: string): string {
  return replaceSymbols(mendixPattern, [
    ["yyy", "yyyy"],
    ["E", "e"],
    ["EE", "ee"],
    ["YYY", "YYYY"],
    ["Z", "XX"],
    ["ZZ", "XX"],
    ["ZZZ", "XX"],
    ["ZZZZ", "zzzz"],
  ]);
}

/** The client's `toMendixPattern` (applied to formatDateTime's pattern argument). */
export function toMendixPattern(runtimePattern: string): string {
  const quoted = (s: string): [string, string] => [s, `'${s}'`];
  return replaceSymbols(runtimePattern, [
    ["GGGG", "GGG"],
    ["GGGGG", "GGG"],
    ["GGGGGG", "GGG"],
    ["MMMMM", "MMMM"],
    ["E", "EEE"],
    ["EE", "EEE"],
    ["EEEEE", "EEEE"],
    ["EEEEEE", "EEEE"],
    ["S", "SSS"],
    ["SS", "SSS"],
    ["SSSS", "'0'SSS"],
    ["SSSSS", "'00'SSS"],
    ["SSSSSS", "'000'SSS"],
    ...["W", "WW", "WWW", "WWWW", "WWWWW", "WWWWWW", "F", "FF", "FFF", "FFFF", "FFFFF", "FFFFFF"].map(quoted),
    ...["Z", "ZZ", "ZZZ", "ZZZZ", "ZZZZZ", "ZZZZZZ", "z", "zz", "zzz", "zzzz", "zzzzz", "zzzzzz"].map(quoted),
    ...["X", "XX", "XXX", "XXXX", "XXXXX", "XXXXXX"].map(quoted),
  ]);
}

/** The Mendix pattern for a formatter config (the client's `getDateTimePattern`). */
export function dateTimePattern(config: DateFormatConfig, locale: LocaleConfig = EN_US): string {
  return config.type === "custom" ? config.pattern : locale.patterns[config.type];
}

const pad = (n: number, width: number) => String(Math.abs(n)).padStart(width, "0");

function startOfWeek(d: Date, locale: LocaleConfig): Date {
  const r = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diff = (r.getDay() < locale.weekStartsOn ? 7 : 0) + r.getDay() - locale.weekStartsOn;
  r.setDate(r.getDate() - diff);
  return r;
}

/** date-fns `getWeekYear` (local week-numbering year). */
function weekYear(d: Date, locale: LocaleConfig): number {
  const year = d.getFullYear();
  const firstOfNext = new Date(year + 1, 0, locale.firstWeekContainsDate);
  const firstOfThis = new Date(year, 0, locale.firstWeekContainsDate);
  const startNext = startOfWeek(firstOfNext, locale);
  const startThis = startOfWeek(firstOfThis, locale);
  if (d.getTime() >= startNext.getTime()) return year + 1;
  if (d.getTime() >= startThis.getTime()) return year;
  return year - 1;
}

/** date-fns `getWeek` (local week number). */
function weekNumber(d: Date, locale: LocaleConfig): number {
  const wy = weekYear(d, locale);
  const firstWeek = startOfWeek(new Date(wy, 0, locale.firstWeekContainsDate), locale);
  const start = startOfWeek(d, locale);
  return Math.round((start.getTime() - firstWeek.getTime()) / 604800000) + 1;
}

function dayOfYear(d: Date): number {
  const start = new Date(d.getFullYear(), 0, 1);
  return Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - start.getTime()) / 86400000) + 1;
}

const TOKEN_RE = /[yYQqMLwIdDecihHKkms]o|(\w)\1*|''|'(''|[^'])+('|$)|./g;

/** date-fns `format(date, pattern)` for the tokens the app's patterns use (others throw). */
export function formatWithDateFnsPattern(date: Date, pattern: string, locale: LocaleConfig = EN_US): string {
  const tokens = pattern.match(TOKEN_RE) ?? [];
  let out = "";
  for (const token of tokens) {
    if (token === "''") {
      out += "'";
      continue;
    }
    const c = token[0]!;
    if (c === "'") {
      const m = /^'([^]*?)'?$/.exec(token);
      out += (m?.[1] ?? "").replace(/''/g, "'");
      continue;
    }
    if (!/[A-Za-z]/.test(c)) {
      out += token;
      continue;
    }
    const n = token.length;
    const h24 = date.getHours();
    switch (c) {
      case "y": {
        const y = date.getFullYear();
        out += n === 2 ? pad(y % 100, 2) : pad(y, n);
        break;
      }
      case "Y": {
        const y = weekYear(date, locale);
        out += n === 2 ? pad(y % 100, 2) : pad(y, n);
        break;
      }
      case "M":
      case "L": {
        const m = date.getMonth();
        out += n <= 2 ? pad(m + 1, n) : n === 3 ? locale.shortMonths[m] : n === 4 ? locale.months[m] : locale.months[m]!.charAt(0);
        break;
      }
      case "d":
        out += pad(date.getDate(), n);
        break;
      case "D":
        out += pad(dayOfYear(date), n);
        break;
      case "w":
        out += pad(weekNumber(date, locale), n);
        break;
      case "E":
      case "e":
      case "c": {
        const dow = date.getDay();
        if ((c === "e" || c === "c") && n <= 2) {
          out += pad(((dow - locale.weekStartsOn + 7) % 7) + 1, n);
        } else {
          out += n <= 3 ? locale.shortWeekdays[dow] : n === 4 ? locale.weekdays[dow] : n === 5 ? locale.weekdays[dow]!.charAt(0) : locale.shortWeekdays[dow]!.slice(0, 2);
        }
        break;
      }
      case "i": {
        // date-fns ISO day of week (Monday = 1 … Sunday = 7); reached through the client's "u" rule.
        const dow = date.getDay();
        const iso = dow === 0 ? 7 : dow;
        out += n <= 2 ? pad(iso, n) : n === 3 ? locale.shortWeekdays[dow] : n === 4 ? locale.weekdays[dow] : n === 5 ? locale.weekdays[dow]!.charAt(0) : locale.shortWeekdays[dow]!.slice(0, 2);
        break;
      }
      case "H":
        out += pad(h24, n);
        break;
      case "h":
        out += pad(h24 % 12 === 0 ? 12 : h24 % 12, n);
        break;
      case "k":
        out += pad(h24 === 0 ? 24 : h24, n);
        break;
      case "K":
        out += pad(h24 % 12, n);
        break;
      case "m":
        out += pad(date.getMinutes(), n);
        break;
      case "s":
        out += pad(date.getSeconds(), n);
        break;
      case "S":
        out += pad(Math.floor((date.getMilliseconds() * 10 ** n) / 1000), n);
        break;
      case "a": {
        const period = locale.dayPeriods[h24 < 12 ? 0 : 1]!;
        out += n <= 2 ? period : n === 3 ? period.toLowerCase() : n === 5 ? period.charAt(0).toLowerCase() : `${period.charAt(0).toLowerCase()}.${period.charAt(1).toLowerCase()}.`;
        break;
      }
      default:
        throw new UnsupportedFormatError(`date pattern token "${token}" (in "${pattern}") is not implemented by the mirror`);
    }
  }
  return out;
}

/**
 * The client's `formatDate$1(date, config)` (install mendix/BmrpiiWE.js `formatDate`), including its
 * day-of-week-NUMBER rule: when the date-fns pattern contains a "u" anywhere (the check is a plain
 * `includes`, quoted text too), every run of "u" becomes date-fns "i" (ISO day of week, Monday = 1),
 * and the output gets `lastIndexOf("u") - indexOf("u")` zeros inserted at `indexOf("u")` — indexes
 * into the PATTERN, applied to the formatted text, exactly as the client does it
 * (`convertDayOfWeekPattern`). So "u" → "6" on a Saturday, "uu" → "06".
 */
export function formatDate(date: Date, config: DateFormatConfig, locale: LocaleConfig = EN_US): string {
  const pattern = toDateFnsPattern(dateTimePattern(config, locale));
  if (pattern.includes("u")) {
    const start = pattern.indexOf("u");
    const end = pattern.lastIndexOf("u");
    const formatted = formatWithDateFnsPattern(date, pattern.replace(/u+/g, "i"), locale);
    return formatted.slice(0, start) + "0".repeat(end - start) + formatted.slice(start);
  }
  return formatWithDateFnsPattern(date, pattern, locale);
}

/** The client's `formatDateTime(date, pattern)` nanoflow/expression function (not UTC). */
export function formatDateTimeFunction(date: Date, pattern: string | undefined, locale: LocaleConfig = EN_US): string {
  const config: DateFormatConfig = pattern === undefined ? { type: "custom", pattern: locale.nanoflowPatterns.datetime } : { type: "custom", pattern: toMendixPattern(pattern) };
  return formatDate(date, config, locale);
}

/** The client's `getDateFormatPlaceholder` (a DatePicker's placeholder, e.g. "m/d/yyyy"). */
export function dateFormatPlaceholder(config: DateFormatConfig, locale: LocaleConfig = EN_US): string {
  return dateTimePattern(config, locale).replace(/('.*?(?:'|$))|(\w)+/g, (match, quoted: string | undefined, word: string | undefined) =>
    quoted ? (quoted === "''" ? "'" : quoted.replace(/'/g, "")) : word === "a" ? locale.dayPeriods.join("/") : match.toLowerCase(),
  );
}

/** Shifts a date so local formatting shows its UTC fields (the client's `localizeDate`). */
export function localizeDate(d: Date): Date {
  return new Date(d.getTime() + d.getTimezoneOffset() * 60000);
}

/** The inverse of localizeDate (the client's `delocalizeDate`). */
export function delocalizeDate(d: Date): Date {
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000);
}

// ------------------------------------------------------------------------------------- parsing
// What an input typed by a person turns into (M5 P1 — src/data/runtime.ts → setAttribute). Not a
// port of the client's parser: a strict reading of the SAME pattern the value is formatted with, so
// every value the mirror shows parses back to itself. Anything else is "not a number" / "not a date".

/** Typed text → a number (Big), `undefined` for empty text, `null` when it is not a number. `integer`: no fraction. */
export function parseNumberText(text: string, integer: boolean, locale: LocaleConfig = EN_US): Big | undefined | null {
  const t = text.trim();
  if (t === "") return undefined;
  const { groupingSeparator, decimalSeparator, minusSign } = locale.numbers;
  let s = t.split(groupingSeparator).join("");
  if (s.startsWith(minusSign)) s = `-${s.slice(minusSign.length)}`;
  s = s.split(decimalSeparator).join(".");
  if (!(integer ? /^-?\d+$/ : /^-?(\d+\.?\d*|\.\d+)$/).test(s)) return null;
  return new Big(s);
}

/** Typed text → a local Date by a Mendix date pattern, `undefined` for empty text, `null` when it does not match. */
export function parseDateText(text: string, mendixPattern: string, locale: LocaleConfig = EN_US): Date | undefined | null {
  const t = text.trim();
  if (t === "") return undefined;
  const tokens = toDateFnsPattern(mendixPattern).match(TOKEN_RE) ?? [];
  const f = { y: NaN, M: 1, d: 1, h: 0, m: 0, s: 0, pm: undefined as boolean | undefined, twelve: false };
  let i = 0;
  const num = (min: number, max: number): number | null => {
    const m = new RegExp(`^\\d{${min},${max}}`).exec(t.slice(i));
    if (!m) return null;
    i += m[0].length;
    return Number(m[0]);
  };
  const word = (list: readonly string[]): number | null => {
    const rest = t.slice(i).toLowerCase();
    const at = list.findIndex((w) => rest.startsWith(w.toLowerCase()));
    if (at < 0) return null;
    i += list[at]!.length;
    return at;
  };
  const literal = (lit: string): number | null => {
    if (!t.startsWith(lit, i)) return null;
    i += lit.length;
    return 0;
  };
  for (const token of tokens) {
    let v: number | null;
    const c = token[0]!;
    if (token === "''") v = literal("'");
    else if (c === "'") v = literal(token.replace(/^'|'$/g, "").replace(/''/g, "'"));
    else if (c === "y") {
      v = token.length === 2 ? num(2, 2) : num(1, 4);
      if (v !== null && token.length === 2) v += 2000;
    } else if (c === "M" || c === "L") v = token.length >= 4 ? word(locale.months) : token.length === 3 ? word(locale.shortMonths) : num(1, 2);
    else if ("dHhms".includes(c)) v = num(1, 2);
    else if (c === "a") v = word(locale.dayPeriods);
    else if (c === "E" || c === "e") v = token.length >= 4 ? word(locale.weekdays) : word(locale.shortWeekdays);
    else if (/[A-Za-z]/.test(c)) throw new UnsupportedFormatError(`date pattern token "${token}" in "${mendixPattern}" is not parsed by the mirror`);
    else v = literal(token);
    if (v === null) return null;
    if (c === "y") f.y = v;
    else if (c === "M" || c === "L") f.M = token.length >= 3 ? v + 1 : v;
    else if (c === "d") f.d = v;
    else if (c === "H") f.h = v;
    else if (c === "h") {
      f.h = v;
      f.twelve = true;
    } else if (c === "m") f.m = v;
    else if (c === "s") f.s = v;
    else if (c === "a") f.pm = v === 1;
  }
  if (i !== t.length || Number.isNaN(f.y)) return null;
  const hours = f.twelve ? (f.h % 12) + (f.pm ? 12 : 0) : f.h;
  const d = new Date(f.y, f.M - 1, f.d, hours, f.m, f.s);
  // No rolling over: 2/30 is not a date.
  if (d.getFullYear() !== f.y || d.getMonth() !== f.M - 1 || d.getDate() !== f.d || d.getHours() !== hours || d.getMinutes() !== f.m) return null;
  return d;
}

/** Studio Pro FormattingInfo → the formatter config the compiler emits for a DateTime. */
export function dateConfigFromFormatting(f: { dateFormat?: string; customDateFormat?: string } | undefined): DateFormatConfig {
  const df = f?.dateFormat ?? "Date";
  if (df === "Custom") return { type: "custom", pattern: f?.customDateFormat ?? "" };
  if (df === "Time") return { type: "time" };
  if (df === "DateTime") return { type: "datetime" };
  return { type: "date" };
}
