// Scheduled events and task queues with no person, through the model service (model.mjs).
// Shapes from Studio Pro 11.12.6's own schema (ped_get_schema): an event needs a `schedule` element, or it is the
// removed Legacy kind (CE0190); a queue needs a `config` with a parallelism expression, or `mx check` crashes.
//   event-new <Module.Name> <Module.Microflow> --daily HH:MM | --hourly N   (disabled until switched on; start: now)
//   event-set <Module.Name> --daily HH:MM | --hourly N | --enabled true|false
//   queue-new <Module.Name> [--parallel N|@Module.Const] [--cluster-wide true|false] [--doc "text"]
//   queue-set <Module.Name> [--parallel ...] [--cluster-wide ...] [--doc ...] [--excluded true|false]
//   queue-use <Module.Flow> --call <Module.Called> --queue <Module.Queue> [--activity <id>]
//             [--retry none|fixed|exponential] [--retries N] [--interval N | --initial N --max N] [--unit seconds|minutes|hours]
//   queue-off <Module.Flow> --call <Module.Called> [--activity <id>]
//   rename queue <Module.Name> --to <NewName>             (restructure.mjs: every step that uses it is repointed)
//   delete queue <Module.Name> [--replace-with <Module.Q>] (restructure.mjs: the steps that used it are taken off it,
//                                                          so they run the work right away, or moved to --replace-with)
//   delete event <Module.Name>
//   show event|queue <Module.Name>
// queue-use puts a Call Microflow or Call Java Action on a queue (replacing any queue setting it had); --call names
// what the step calls, and --activity picks one when the flow calls it more than once. The queue flags and the
// operations they become are in jobs-core.mjs (SPB-051).
// Every write is read back and compared; a mismatch fails (model.mjs expect()).
// Usage: node jobs.mjs [--app <app>] <command> ...   Writes need Gate 3 open. Check with `mx check` after.
// Library: runJobs(m, args, { restructure }) runs one command on m (model.mjs's model(), or anything with the same
// byName/list/create/ops/remove); restructure(action, target, { to, replaceWith }) handles a queue rename or delete
// and returns an exit code. The command line hands those to restructure.mjs (plan, then apply).
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { QUEUE, newQueue, pickCall, plain, queueFlags, queueOffOps, queueSetOps, queueUseOps, reader, requireWholeConstant, retry } from "./jobs-core.mjs";
import { expect } from "./unit-json.mjs";

const id = () => crypto.randomUUID();
const TYPES = { event: "ScheduledEvents$ScheduledEvent", queue: QUEUE };
// the schedule as read back, without ids, to compare with what was written
const schedOf = (s) => s && Object.fromEntries(Object.entries(s).filter(([k]) => !k.startsWith("$") || k === "$Type"));
const typeOf = (k) => { if (!TYPES[k]) throw new Error("event or queue"); return TYPES[k]; };

/** One jobs.mjs command on model m. Returns an exit code (0 done); throws on a refusal or a read-back mismatch. */
export async function runJobs(m, args, { restructure, log = console.log } = {}) {
  const opt = reader(args);
  const [cmd, a, b] = args;
  function schedule() {
    const daily = opt("daily"), hourly = opt("hourly");
    if (daily) {
      const [h, mi] = daily.split(":").map(Number);
      if (!(h >= 0 && h < 24 && mi >= 0 && mi < 60)) throw new Error("--daily is HH:MM");
      return { $ID: id(), $Type: "ScheduledEvents$DaySchedule", hourOfDay: h, minuteOfHour: mi };
    }
    if (hourly) {
      const n = Number(hourly);
      if (!(Number.isInteger(n) && n >= 1)) throw new Error("--hourly is a whole number of hours, 1 or more");
      return { $ID: id(), $Type: "ScheduledEvents$HourSchedule", multiplier: n, minuteOffset: 0 };
    }
    return null;
  }
  if (cmd === "event-new") {
    const [mod, name] = a.split(".");
    const sched = schedule();
    if (!sched) throw new Error("give --daily HH:MM or --hourly N");
    await m.byName("Microflows$Microflow", b); // refuse an unknown microflow up front
    const unit = { $ID: id(), $Type: TYPES.event, name, documentation: "", excluded: false, startDateTime: new Date().toISOString(),
      timeZone: "UTC", schedule: sched, onOverlap: "SkipNext", interval: 1, intervalType: "Day", microflow: b, enabled: false };
    await m.create(unit, mod);
    const got = await m.byName(TYPES.event, a);
    expect(`${a}'s schedule`, schedOf(got.schedule), schedOf(sched));
    expect(`${a}'s microflow`, got.microflow, b);
    expect(`${a}'s enabled`, got.enabled, false);
    log(`scheduled event ${a} created (${got.$ID}), ${sched.$Type.replace("ScheduledEvents$", "")}, runs ${b}, disabled`);
  } else if (cmd === "event-set") {
    const ev = await m.byName(TYPES.event, a);
    const ops = [];
    const sched = schedule();
    if (sched) ops.push({ type: "createElement", element: sched }, { type: "setProperty", unitId: ev.$ID, targetId: ev.$ID, propertyName: "schedule", value: sched.$ID });
    const en = opt("enabled");
    if (en !== undefined && en !== "true" && en !== "false") throw new Error("--enabled is true or false");
    if (en) ops.push({ type: "setProperty", unitId: ev.$ID, targetId: ev.$ID, propertyName: "enabled", value: en === "true" });
    if (!ops.length) throw new Error("nothing to change");
    const after = await m.ops(ev.$ID, ops);
    if (sched) expect(`${a}'s schedule`, schedOf(after.schedule), schedOf(sched));
    if (en) expect(`${a}'s enabled`, after.enabled, en === "true");
    log(`${a}: ${JSON.stringify(schedOf(after.schedule))} enabled=${after.enabled}`);
  } else if (cmd === "queue-new") {
    const [mod, name] = String(a).split(".");
    const f = queueFlags(opt, { isNew: true });
    if (f.parallelism?.startsWith("@")) requireWholeConstant(await m.byName("Constants$Constant", f.parallelism.slice(1)));
    const unit = newQueue(name, f);
    await m.create(unit, mod);
    const got = await m.byName(QUEUE, a);
    expect(`${a}'s settings`, plain(got.config), plain(unit.config));
    expect(`${a}'s documentation`, got.documentation, unit.documentation);
    log(`task queue ${a} created (${got.$ID}), parallelism ${got.config.parallelismExpression}, ${got.config.clusterWide ? "cluster-wide" : "per node"}`);
  } else if (cmd === "queue-set") {
    const q = await m.byName(QUEUE, a);
    const f = queueFlags(opt);
    if (f.parallelism?.startsWith("@")) requireWholeConstant(await m.byName("Constants$Constant", f.parallelism.slice(1)));
    const { ops, want } = queueSetOps(q, f);
    const after = await m.ops(q.$ID, ops);
    for (const [prop, read, value] of want) expect(`${a}'s ${prop}`, read(after), value);
    log(`${a}: parallelism ${after.config.parallelismExpression}, ${after.config.clusterWide ? "cluster-wide" : "per node"}, ${after.excluded ? "excluded" : "included"}`);
  } else if (cmd === "queue-use" || cmd === "queue-off") {
    const flow = await m.byName("Microflows$Microflow", a);
    const c = pickCall(flow, opt("call"), opt("activity"));
    const where = (u) => pickCall(u, c.called, c.activity?.$ID).holder.queueSettings;
    if (cmd === "queue-use") {
      const queue = opt("queue");
      if (!queue) throw new Error("give --queue <Module.Queue>");
      const r = retry(opt);
      await m.byName(QUEUE, queue); // refuse an unknown queue up front (it would be CE1613)
      const { ops, written } = queueUseOps(flow, c, queue, r);
      const after = await m.ops(flow.$ID, ops);
      expect(`${a}'s call to ${c.called}`, plain(where(after)), plain(written));
      log(`${a}: the call to ${c.called} runs on ${queue}${r ? `, ${r.$Type.replace(/^Queues\$Queue|Retry$/g, "").toLowerCase()} retry, ${r.retries} tries` : ", no retry"}`);
    } else {
      const after = await m.ops(flow.$ID, queueOffOps(flow, c).ops);
      expect(`${a}'s call to ${c.called}`, where(after), null);
      log(`${a}: the call to ${c.called} is off its queue; it runs the work right away`);
    }
  } else if ((cmd === "rename" || cmd === "delete") && a === "queue") {
    // one place handles a document's dependents: restructure.mjs plans, applies and checks it
    await m.byName(QUEUE, b);
    const to = opt("to"), replaceWith = opt("replace-with");
    if (cmd === "rename" && !to) throw new Error("rename queue needs --to <NewName>");
    if (cmd === "rename" && replaceWith) throw new Error("--replace-with is for delete queue");
    if (replaceWith === b) throw new Error("--replace-with names the queue being deleted; name another queue");
    if (replaceWith) await m.byName(QUEUE, replaceWith);
    if (!restructure) throw new Error("no restructure handler given");
    return restructure(cmd, b, { to, replaceWith });
  } else if (cmd === "delete") {
    if (a !== "event") throw new Error("delete event|queue <Module.Name>");
    const u = await m.byName(TYPES.event, b);
    await m.remove(u.$ID);
    expect(`${b} still there`, (await m.list(TYPES.event)).some((x) => x.$ID === u.$ID), false);
    log(`event ${b} deleted`);
  } else if (cmd === "show") {
    const u = await m.byName(typeOf(a), b);
    for (const k of ["$UnitID", "$BaseTypes", "$ContainerID"]) delete u[k];
    log(JSON.stringify(u, null, 1));
  } else {
    throw new Error("Usage: see the header of jobs.mjs");
  }
  return 0;
}

// run as a command (not imported as a library); Windows paths compare without case, so a differently cased path to
// this file still runs instead of silently doing nothing
const same = (x, y) => (process.platform === "win32" ? x.toLowerCase() === y.toLowerCase() : x === y);
const cli = process.argv[1] && same(path.resolve(process.argv[1]), path.resolve(fileURLToPath(import.meta.url)));
if (cli) {
  const args = process.argv.slice(2);
  try {
    const { cfg } = await import("./approvals.mjs");
    let app = cfg.app; // the configured app (the workspace's, config.mjs)
    const ai = args.indexOf("--app");
    if (ai >= 0) { app = args[ai + 1]; args.splice(ai, 2); }
    const { model } = await import("./model.mjs");
    const tool = path.join(path.dirname(fileURLToPath(import.meta.url)), "restructure.mjs");
    const restructure = (action, target, { to, replaceWith }) => {
      // kept where restructure.mjs keeps its own plans, so an undo --plan still has its file later
      const planFile = path.join(cfg.workspace, ".claude", "state", `restructure-${action}-${target.replace(/[^\w.-]+/g, "_")}-${Date.now()}.json`);
      const run = (xs) => spawnSync(process.execPath, [tool, "--app", app, ...xs], { stdio: "inherit" }).status ?? 2;
      const planned = run(["plan", action, target, ...(to ? ["--to", to] : []), ...(replaceWith ? ["--replace-with", replaceWith] : []), "--out", planFile]);
      return planned !== 0 ? planned : run(["apply", "--plan", planFile]);
    };
    process.exit(await runJobs(model(app), args, { restructure }));
  } catch (e) { console.error(e.message); process.exit(1); }
}
