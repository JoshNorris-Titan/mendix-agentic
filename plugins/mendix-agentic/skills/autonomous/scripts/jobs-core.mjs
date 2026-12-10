// The pure half of jobs.mjs's task queue commands (SPB-051): reading the flags, and the model operations they turn
// into. No connection to Studio Pro, so the tests run it on its own.
//
// What the spike found (Studio Pro 11.12.6 and 11.15.0, every step through `mx check`, SPB-051):
// - Queues$Queue: name, documentation, excluded, and config (Queues$BasicQueueConfig: parallelismExpression, an
//   expression that must give a whole number of 1 or more, and clusterWide). Without a config, `mx check` crashes.
// - A Call Microflow (on its microflowCall) and a Call Java Action carry queueSettings (Queues$QueueSettings: queue, by
//   qualified name, and retry: none, Queues$QueueFixedRetry or Queues$QueueExponentialRetry). It's created with
//   createElement and set with setProperty; setProperty to null takes it (or just its retry) off. A queue that doesn't
//   exist is CE1613 at `mx check`.
import crypto from "node:crypto";

export const QUEUE = "Queues$Queue";
const UNITS = { seconds: "Seconds", minutes: "Minutes", hours: "Hours" };
const CALLS = { "Microflows$MicroflowCallAction": (a) => [a.microflowCall, a.microflowCall?.microflow], "Microflows$JavaActionCallAction": (a) => [a, a.javaAction] };
const id = () => crypto.randomUUID();

/** A flag reader over an argument list: opt("parallel") is the value after --parallel, or undefined when the flag
 * isn't there. A flag with no value after it (the end, or another --flag) is refused, not read as that flag. */
export const reader = (args) => (name) => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return undefined;
  const v = args[i + 1];
  if (v === undefined || /^--[a-z]/.test(v)) throw new Error(`--${name} needs a value`);
  return v;
};

/** --parallel's constant: Studio Pro wants a whole number, so the constant must be an Integer or a Long. */
export function requireWholeConstant(c) {
  const t = c?.type?.$Type;
  if (t !== "DataTypes$IntegerType" && t !== "DataTypes$LongType") throw new Error(`--parallel's constant ${c?.$QualifiedName ?? ""} is ${t?.replace("DataTypes$", "") ?? "of no type"}; it must be an Integer or a Long`);
}

/** --parallel: a whole number of 1 or more, or a constant (@Module.Const) that holds one. */
export function parallelism(v) {
  if (v === undefined) return undefined;
  if (/^[1-9]\d*$/.test(v) || /^@[A-Za-z_]\w*\.[A-Za-z_]\w*$/.test(v)) return v;
  throw new Error("--parallel is a whole number, 1 or more, or a constant (@Module.Const)");
}
function bool(name, v) {
  if (v === undefined) return undefined;
  if (v !== "true" && v !== "false") throw new Error(`--${name} is true or false`);
  return v === "true";
}
function whole(name, v, dflt, min = 1) {
  if (v === undefined) return dflt;
  if (!/^\d+$/.test(v) || Number(v) < min) throw new Error(`--${name} is a whole number, ${min} or more`);
  return Number(v);
}

/** The queue settings a queue-new / queue-set names: { parallelism, clusterWide, documentation, excluded }, each
 * undefined when not given. queue-new can't set excluded (a new queue is always in). */
export function queueFlags(opt, { isNew = false } = {}) {
  const f = { parallelism: parallelism(opt("parallel")), clusterWide: bool("cluster-wide", opt("cluster-wide")), documentation: opt("doc"), excluded: bool("excluded", opt("excluded")) };
  if (isNew && f.excluded !== undefined) throw new Error("a new queue can't be excluded; queue-set --excluded true after");
  return f;
}

/** The unit queue-new writes. */
export function newQueue(name, f) {
  if (!/^[A-Za-z_]\w*$/.test(name ?? "")) throw new Error("the queue's name is Module.Name, letters, digits and _");
  return { $ID: id(), $Type: QUEUE, name, documentation: f.documentation ?? "", excluded: false,
    config: { $ID: id(), $Type: "Queues$BasicQueueConfig", parallelismExpression: f.parallelism ?? "1", clusterWide: f.clusterWide ?? false } };
}

/** The operations queue-set sends to queue unit `q`, and what each property should read back as. */
export function queueSetOps(q, f) {
  const ops = [], want = [];
  const set = (targetId, propertyName, value, read) => { ops.push({ type: "setProperty", unitId: q.$ID, targetId, propertyName, value }); want.push([propertyName, read, value]); };
  if (f.parallelism !== undefined) set(q.config.$ID, "parallelismExpression", f.parallelism, (u) => u.config?.parallelismExpression);
  if (f.clusterWide !== undefined) set(q.config.$ID, "clusterWide", f.clusterWide, (u) => u.config?.clusterWide);
  if (f.documentation !== undefined) set(q.$ID, "documentation", f.documentation, (u) => u.documentation);
  if (f.excluded !== undefined) set(q.$ID, "excluded", f.excluded, (u) => u.excluded);
  if (!ops.length) throw new Error("nothing to change: give --parallel, --cluster-wide, --doc or --excluded");
  return { ops, want };
}

/** The retry a queue-use names: null (none, the default) or a Queues$Queue*Retry element.
 *   --retry fixed        [--retries N (3)] [--interval N (10)] [--unit seconds|minutes|hours]
 *   --retry exponential  [--retries N (10)] [--initial N (1)] [--max N (86400)] [--unit ...]   */
export function retry(opt) {
  const kind = opt("retry") ?? "none";
  const unitV = opt("unit");
  const stray = ["retries", "interval", "initial", "max", "unit"].filter((n) => opt(n) !== undefined);
  if (kind === "none") { if (stray.length) throw new Error(`--${stray[0]} needs --retry fixed or exponential`); return null; }
  if (unitV !== undefined && !UNITS[unitV]) throw new Error("--unit is seconds, minutes or hours");
  const intervalType = UNITS[unitV ?? "seconds"];
  if (kind === "fixed") {
    for (const n of ["initial", "max"]) if (opt(n) !== undefined) throw new Error(`--${n} is for --retry exponential; a fixed retry has --interval`);
    return { $ID: id(), $Type: "Queues$QueueFixedRetry", retries: whole("retries", opt("retries"), 3), interval: whole("interval", opt("interval"), 10), intervalType };
  }
  if (kind === "exponential") {
    if (opt("interval") !== undefined) throw new Error("--interval is for --retry fixed; an exponential retry has --initial and --max");
    const r = { $ID: id(), $Type: "Queues$QueueExponentialRetry", retries: whole("retries", opt("retries"), 10), initialInterval: whole("initial", opt("initial"), 1), maximumInterval: whole("max", opt("max"), 86400), intervalType };
    if (r.maximumInterval < r.initialInterval) throw new Error("--max can't be less than --initial");
    return r;
  }
  throw new Error("--retry is none, fixed or exponential");
}

/** Every Call Microflow and Call Java Action in a flow unit (inside loops too): { activity, holder, called }. The
 * holder is the element that carries queueSettings (the microflowCall, or the Java action call itself). */
export function calls(flow) {
  const out = [];
  const walk = (v, activity) => {
    if (Array.isArray(v)) { v.forEach((x) => walk(x, activity)); return; }
    if (!v || typeof v !== "object") return;
    const act = v.$Type === "Microflows$ActionActivity" ? v : activity;
    if (CALLS[v.$Type]) { const [holder, called] = CALLS[v.$Type](v); if (holder) out.push({ activity: act, holder, called, kind: v.$Type }); }
    for (const [k, x] of Object.entries(v)) if (!k.startsWith("$")) walk(x, act);
  };
  walk(flow, null);
  return out;
}

/** The one call to `called` in `flow` (or the one in activity `activityId`). Refuses none and several, naming them. */
export function pickCall(flow, called, activityId) {
  const all = calls(flow);
  const name = flow.$QualifiedName ?? flow.name;
  const list = (cs) => cs.map((c) => `  ${c.activity?.$ID ?? "?"}  ${c.called}${c.holder.queueSettings ? ` (on queue ${c.holder.queueSettings.queue})` : ""}`).join("\n");
  if (activityId) {
    const c = all.find((x) => x.activity?.$ID === activityId);
    if (!c) throw new Error(`${name} has no call activity ${activityId}. Its calls:\n${list(all) || "  (none)"}`);
    if (called && c.called !== called) throw new Error(`activity ${activityId} in ${name} calls ${c.called}, not ${called}`);
    return c;
  }
  if (!called) throw new Error("give --call <Module.Called> (the microflow or Java action the step calls)");
  const hits = all.filter((x) => x.called === called);
  if (!hits.length) throw new Error(`${name} doesn't call ${called}. Its calls:\n${list(all) || "  (none)"}`);
  if (hits.length > 1) throw new Error(`${name} calls ${called} ${hits.length} times; pick one with --activity <id>:\n${list(hits)}`);
  return hits[0];
}

/** Only something that returns nothing can run on a queue (SPB-053, 11.12.6, `mx check`): a queued call to a microflow
 * that returns a value is CE7033, to a Java action that returns one CE7038. `called` is the microflow or Java action
 * unit the call names, `kind` the call's $Type (from calls()). Throws with what it returns. */
export function requireReturnsNothing(kind, called) {
  const java = kind === "Microflows$JavaActionCallAction";
  const what = java ? "Java action" : "microflow", code = java ? "CE7038" : "CE7033";
  const name = called?.$QualifiedName ?? `the called ${what}`;
  const t = java ? called?.actionReturnType?.$Type : called?.microflowReturnType?.$Type;
  if (t === (java ? "CodeActions$VoidType" : "DataTypes$VoidType")) return;
  const rule = `only a ${what} that returns Nothing can run on a task queue (Studio Pro: ${code})`;
  // the unit as read has no return type at all: say so rather than guess, and still refuse
  if (!t) throw new Error(`${name}'s return type couldn't be read, so it can't be shown to return Nothing; ${rule}. Check it with show, or read the ${what}`);
  // the other family's Void (a microflow's DataTypes$VoidType on a Java action, or the other way round): not a value, but not a shape this knows either
  if (/\$VoidType$/.test(t)) throw new Error(`${name}'s return type is ${t}, not the ${java ? "CodeActions$VoidType" : "DataTypes$VoidType"} a ${what} has for Nothing; refused rather than guessed. ${rule[0].toUpperCase()}${rule.slice(1)}`);
  throw new Error(`${name} returns a ${t.replace(/^(CodeActions|DataTypes)\$|Type$/g, "")}; ${rule}. Make it return Nothing, or queue a microflow that calls it and returns Nothing`);
}

/** Put call `c` (in flow unit `flow`) on queue `queue`, with retry `r` (null for none). Replaces any queue setting it had. */
export function queueUseOps(flow, c, queue, r) {
  const qs = { $ID: id(), $Type: "Queues$QueueSettings", queue, retry: r };
  return { ops: [{ type: "createElement", element: qs }, { type: "setProperty", unitId: flow.$ID, targetId: c.holder.$ID, propertyName: "queueSettings", value: qs.$ID }], written: qs };
}

/** Take call `c` off its queue: it runs the work right away again. */
export function queueOffOps(flow, c) {
  if (!c.holder.queueSettings) throw new Error(`the call to ${c.called} isn't on a queue`);
  return { ops: [{ type: "setProperty", unitId: flow.$ID, targetId: c.holder.$ID, propertyName: "queueSettings", value: null }] };
}

/** An element as read back, without ids or the model's bookkeeping and with its keys sorted, to compare with what was
 * written (the model service returns properties in its own order). */
export const plain = (v) => Array.isArray(v) ? v.map(plain) : v && typeof v === "object"
  ? Object.fromEntries(Object.entries(v).filter(([k]) => !k.startsWith("$") || k === "$Type").sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, plain(x)])) : v;

// ---- Scheduled events (SPB-052) ----
// What the spike found (Studio Pro 11.12.6 and 11.15.0, every step through `mx check`, prove-events.mjs):
// - ScheduledEvents$ScheduledEvent: name, documentation, excluded, startDateTime, timeZone (UTC | Server: Server is
//   the app's scheduled-event time zone, App Settings > Runtime), schedule (one of the eight kinds below), onOverlap
//   (SkipNext | DelayNext), microflow (by qualified name), enabled. interval/intervalType are the removed Legacy kind's
//   and are ignored once a schedule is there; without a schedule `mx check` gives CE0190.
// - Every kind passes `mx check` when created and when switched to, and so does every property change. A microflow
//   that doesn't exist is CE1613.
// - `mx check` does NOT check a schedule's numbers: hourOfDay 25 passes. So every number is range-checked here.
export const EVENT = "ScheduledEvents$ScheduledEvent";
const S = "ScheduledEvents$";
const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const SELECTORS = ["first", "second", "third", "fourth", "last"];
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]; // a yearly event on 29 Feb runs in leap years

function inRange(name, v, lo, hi) {
  if (!/^\d+$/.test(String(v)) || Number(v) < lo || Number(v) > hi) throw new Error(`${name} is a whole number from ${lo} to ${hi}`);
  return Number(v);
}
/** HH:MM (24-hour) -> { hourOfDay, minuteOfHour }. */
export function timeOfDay(flag, v) {
  const t = /^(\d{1,2}):(\d{2})$/.exec(v ?? "");
  if (!t) throw new Error(`${flag} is a time, HH:MM (24-hour)`);
  return { hourOfDay: inRange(`${flag}'s hour`, t[1], 0, 23), minuteOfHour: inRange(`${flag}'s minute`, t[2], 0, 59) };
}
function weekday(v, flag) {
  const s = String(v).toLowerCase();
  const d = s.length >= 3 && DAYS.find((x) => x.startsWith(s));
  if (!d) throw new Error(`${flag}: '${v}' isn't a weekday (mon, tue, wed, thu, fri, sat, sun)`);
  return d;
}
// "last-friday" -> { daySelector: "Last", weekday: "Friday" }, or null when it isn't that shape
function nthWeekday(v, flag) {
  const t = /^([a-z]+)-([a-z]+)$/i.exec(v);
  if (!t) return null;
  if (!SELECTORS.includes(t[1].toLowerCase())) throw new Error(`${flag}: '${t[1]}' is first, second, third, fourth or last`);
  return { daySelector: cap(t[1].toLowerCase()), weekday: cap(weekday(t[2], flag)) };
}

export const SCHEDULE_HELP = `one schedule:
  --every-minutes N                       every N minutes
  --hourly N [--at-minute M]              every N hours, at minute M (0)
  --daily HH:MM                           every day
  --weekly mon,tue,... --at HH:MM         on those weekdays
  --monthly D | last-friday --at HH:MM [--every-months N] [--month-offset K]
                                          on day D (1-31), or the first..fourth/last weekday, every N months (1)
  --yearly MM/DD | MM/last-friday --at HH:MM`;

/** The schedule element a set of flags names, or null when none is given. Refuses two, or a number out of range. */
export function scheduleFrom(opt) {
  const kinds = ["every-minutes", "hourly", "daily", "weekly", "monthly", "yearly"].filter((k) => opt(k) !== undefined);
  const extras = ["at", "at-minute", "every-months", "month-offset"].filter((k) => opt(k) !== undefined);
  if (!kinds.length) { if (extras.length) throw new Error(`--${extras[0]} goes with a schedule:\n${SCHEDULE_HELP}`); return null; }
  if (kinds.length > 1) throw new Error(`one schedule at a time, not --${kinds.join(" and --")}`);
  const kind = kinds[0], v = opt(kind);
  const allowed = { "every-minutes": [], hourly: ["at-minute"], daily: [], weekly: ["at"], monthly: ["at", "every-months", "month-offset"], yearly: ["at"] }[kind];
  const stray = extras.find((e) => !allowed.includes(e));
  if (stray) throw new Error(`--${stray} doesn't go with --${kind}:\n${SCHEDULE_HELP}`);
  const at = () => { if (opt("at") === undefined) throw new Error(`--${kind} needs --at HH:MM`); return timeOfDay("--at", opt("at")); };
  const el = (type, props) => ({ $ID: id(), $Type: `${S}${type}`, ...props });
  if (kind === "every-minutes") return el("MinuteSchedule", { multiplier: inRange("--every-minutes", v, 1, 1440) });
  if (kind === "hourly") return el("HourSchedule", { multiplier: inRange("--hourly", v, 1, 24 * 366), minuteOffset: opt("at-minute") === undefined ? 0 : inRange("--at-minute", opt("at-minute"), 0, 59) });
  if (kind === "daily") return el("DaySchedule", timeOfDay("--daily", v));
  if (kind === "weekly") {
    const days = new Set(String(v).split(",").map((d) => weekday(d.trim(), "--weekly")));
    return el("WeekSchedule", { ...Object.fromEntries(DAYS.map((d) => [d, days.has(d)])), ...at() });
  }
  if (kind === "monthly") {
    const multiplier = opt("every-months") === undefined ? 1 : inRange("--every-months", opt("every-months"), 1, 120);
    const monthOffset = opt("month-offset") === undefined ? 0 : inRange("--month-offset", opt("month-offset"), 0, multiplier - 1);
    const nth = nthWeekday(v, "--monthly");
    if (nth) return el("MonthWeekdaySchedule", { multiplier, monthOffset, ...at(), ...nth });
    return el("MonthDateSchedule", { multiplier, monthOffset, ...at(), dayOfMonth: inRange("--monthly's day", v, 1, 31) });
  }
  // yearly: MM/DD or MM/last-friday
  const t = /^(\d{1,2})\/(.+)$/.exec(v);
  if (!t) throw new Error("--yearly is MM/DD or MM/<first..last>-<weekday> (12/31, 9/first-monday)");
  const month = inRange("--yearly's month", t[1], 1, 12);
  const nth = nthWeekday(t[2], "--yearly");
  if (nth) return el("YearWeekdaySchedule", { month, ...at(), ...nth });
  return el("YearDateSchedule", { month, ...at(), dayOfMonth: inRange(`--yearly's day (month ${month})`, t[2], 1, DAYS_IN_MONTH[month - 1]) });
}

/** A schedule in words, for the command's output. */
export function describeSchedule(s) {
  if (!s) return "no schedule (the removed Legacy kind)";
  const hm = `${String(s.hourOfDay).padStart(2, "0")}:${String(s.minuteOfHour).padStart(2, "0")}`;
  const nth = () => `the ${s.daySelector.toLowerCase()} ${s.weekday}`;
  switch (s.$Type.replace(S, "")) {
    case "MinuteSchedule": return `every ${s.multiplier} minute(s)`;
    case "HourSchedule": return `every ${s.multiplier} hour(s) at minute ${s.minuteOffset}`;
    case "DaySchedule": return `daily at ${hm}`;
    case "WeekSchedule": return `${DAYS.filter((d) => s[d]).map((d) => d.slice(0, 3)).join(",") || "no days"} at ${hm}`;
    case "MonthDateSchedule": return `day ${s.dayOfMonth} of every ${s.multiplier} month(s) at ${hm}`;
    case "MonthWeekdaySchedule": return `${nth()} of every ${s.multiplier} month(s) at ${hm}`;
    case "YearDateSchedule": return `every year on ${s.month}/${s.dayOfMonth} at ${hm}`;
    case "YearWeekdaySchedule": return `every year on ${nth()} of month ${s.month} at ${hm}`;
    default: return s.$Type;
  }
}

const TIME_ZONES = { server: "Server", utc: "UTC" };
const OVERLAP = { skip: "SkipNext", delay: "DelayNext" };
function choice(flag, v, map) {
  if (v === undefined) return undefined;
  if (!map[v]) throw new Error(`--${flag} is ${Object.keys(map).join(" or ")}`);
  return map[v];
}
// a date (midnight UTC) or a date-time with its zone (Z or +hh:mm): never read in the local time of the machine
export function startTime(v) {
  if (v === undefined) return undefined;
  const t = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2}))?$/.exec(v);
  const bad = () => new Error("--start is a date (2026-12-01, midnight UTC) or a date-time with its zone (2026-12-01T04:00:00Z, 2026-12-01T04:00-06:00)");
  if (!t) throw bad();
  const [, y, mo, d, h = "0", mi = "0", s = "0"] = t;
  const day = new Date(Date.UTC(+y, +mo - 1, +d));
  if (day.getUTCFullYear() !== +y || day.getUTCMonth() !== +mo - 1 || day.getUTCDate() !== +d || +h > 23 || +mi > 59 || +s > 59) throw bad();
  return new Date(v.length === 10 ? `${v}T00:00:00Z` : v).toISOString();
}
/** Module.Name, exactly one dot: [module, name]. */
export function qualified(what, v) {
  if (!/^[A-Za-z_]\w*\.[A-Za-z_]\w*$/.test(v ?? "")) throw new Error(`${what} is Module.Name, letters, digits and _`);
  return v.split(".");
}

/** The event settings a flag list names, each undefined when not given. */
export function eventFlags(opt, { isNew = false } = {}) {
  const f = { schedule: scheduleFrom(opt), timeZone: choice("time-zone", opt("time-zone"), TIME_ZONES), onOverlap: choice("overlap", opt("overlap"), OVERLAP),
    startDateTime: startTime(opt("start")), documentation: opt("doc"), microflow: opt("microflow"), enabled: bool("enabled", opt("enabled")), excluded: bool("excluded", opt("excluded")) };
  if (isNew) {
    if (!f.schedule) throw new Error(`a new event needs ${SCHEDULE_HELP}`);
    if (f.microflow !== undefined) throw new Error("event-new takes the microflow as its second argument, not --microflow");
    if (f.enabled !== undefined) throw new Error("a new event starts disabled (the Portal switches it on per environment); event-set --enabled true after if it must run locally");
    if (f.excluded !== undefined) throw new Error("a new event can't be excluded; event-set --excluded true after");
  }
  if (f.microflow !== undefined && !/^[A-Za-z_]\w*\.[A-Za-z_]\w*$/.test(f.microflow)) throw new Error("--microflow is Module.Microflow");
  return f;
}

/** A scheduled event's microflow must take no parameters (the runtime has nothing to pass). */
export function requireRunnable(mf) {
  const params = (mf?.objectCollection?.objects ?? []).filter((o) => o.$Type === "Microflows$MicroflowParameterObject");
  if (params.length) throw new Error(`${mf.$QualifiedName} takes ${params.map((p) => p.name).join(", ")}; a scheduled event can only run a microflow with no parameters`);
}

/** The unit event-new writes: disabled, and the app's scheduled-event time zone unless --time-zone utc (Josh, SPB-052). */
export function newEvent(name, microflow, f) {
  if (!/^[A-Za-z_]\w*$/.test(name ?? "")) throw new Error("the event's name is Module.Name, letters, digits and _");
  if (!/^[A-Za-z_]\w*\.[A-Za-z_]\w*$/.test(microflow ?? "")) throw new Error("the microflow is Module.Microflow");
  return { $ID: id(), $Type: EVENT, name, documentation: f.documentation ?? "", excluded: false, startDateTime: f.startDateTime ?? new Date().toISOString(),
    timeZone: f.timeZone ?? "Server", schedule: f.schedule, onOverlap: f.onOverlap ?? "SkipNext", interval: 1, intervalType: "Day", microflow, enabled: false };
}

/** The operations event-set sends to event unit `e`, and what each property should read back as. */
export function eventSetOps(e, f) {
  const ops = [], want = [];
  if (f.schedule) {
    ops.push({ type: "createElement", element: f.schedule }, { type: "setProperty", unitId: e.$ID, targetId: e.$ID, propertyName: "schedule", value: f.schedule.$ID });
    want.push(["schedule", (u) => plain(u.schedule), plain(f.schedule)]);
  }
  for (const k of ["microflow", "timeZone", "onOverlap", "startDateTime", "documentation", "enabled", "excluded"]) {
    if (f[k] === undefined) continue;
    ops.push({ type: "setProperty", unitId: e.$ID, targetId: e.$ID, propertyName: k, value: f[k] });
    want.push([k, k === "startDateTime" ? (u) => new Date(u[k]).toISOString() : (u) => u[k], f[k]]);
  }
  if (!ops.length) throw new Error(`nothing to change: give a schedule, --microflow, --time-zone, --overlap, --start, --doc, --enabled or --excluded\n${SCHEDULE_HELP}`);
  return { ops, want };
}
