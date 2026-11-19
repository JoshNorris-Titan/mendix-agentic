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
