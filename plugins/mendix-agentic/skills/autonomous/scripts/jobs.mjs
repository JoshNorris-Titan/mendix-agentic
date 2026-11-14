// Scheduled events and task queues with no person, through the model service (model.mjs) (SPB-067).
// Shapes from Studio Pro 11.12.6's own schema (ped_get_schema): an event needs a `schedule` element, or it is the
// removed Legacy kind (CE0190, SPB-056); a queue needs a `config` with a parallelism expression, or `mx check` crashes.
//   event-new <Module.Name> <Module.Microflow> --daily HH:MM | --hourly N   (disabled until switched on; start: now)
//   event-set <Module.Name> --daily HH:MM | --hourly N | --enabled true|false
//   queue-new <Module.Name> [--parallel N]
//   queue-set <Module.Name> --parallel N
//   delete event|queue <Module.Name>
//   show event|queue <Module.Name>
// Every write is read back and compared; a mismatch fails (model.mjs expect()).
// Usage: node jobs.mjs [--app <app>] <command> ...   Writes need Gate 3 open. Check with `mx check` after.
import crypto from "node:crypto";
import { expect, model } from "./model.mjs";

const id = () => crypto.randomUUID();
const TYPES = { event: "ScheduledEvents$ScheduledEvent", queue: "Queues$Queue" };
const args = process.argv.slice(2);
let app = (await import("./approvals.mjs")).cfg.app; // the configured app (the workspace's, config.mjs)
const ai = args.indexOf("--app");
if (ai >= 0) { app = args[ai + 1]; args.splice(ai, 2); }
const opt = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
const m = model(app);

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
// the schedule as read back, without ids, to compare with what was written
const schedOf = (s) => s && Object.fromEntries(Object.entries(s).filter(([k]) => !k.startsWith("$") || k === "$Type"));
const parallel = () => { const p = opt("parallel") ?? "1"; if (!/^[1-9]\d*$/.test(p)) throw new Error("--parallel is a whole number, 1 or more"); return p; };
const typeOf = (k) => { if (!TYPES[k]) throw new Error("event or queue"); return TYPES[k]; };

const [cmd, a, b] = args;
try {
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
    console.log(`scheduled event ${a} created (${got.$ID}), ${sched.$Type.replace("ScheduledEvents$", "")}, runs ${b}, disabled`);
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
    console.log(`${a}: ${JSON.stringify(schedOf(after.schedule))} enabled=${after.enabled}`);
  } else if (cmd === "queue-new") {
    const [mod, name] = a.split(".");
    const p = parallel();
    const unit = { $ID: id(), $Type: TYPES.queue, name, documentation: "", excluded: false,
      config: { $ID: id(), $Type: "Queues$BasicQueueConfig", parallelismExpression: p, clusterWide: false } };
    await m.create(unit, mod);
    const got = await m.byName(TYPES.queue, a);
    expect(`${a}'s parallelism`, got.config?.parallelismExpression, p);
    console.log(`task queue ${a} created (${got.$ID}), parallelism ${p}`);
  } else if (cmd === "queue-set") {
    const q = await m.byName(TYPES.queue, a);
    const p = parallel();
    const after = await m.ops(q.$ID, [{ type: "setProperty", unitId: q.$ID, targetId: q.config.$ID, propertyName: "parallelismExpression", value: p }]);
    expect(`${a}'s parallelism`, after.config.parallelismExpression, p);
    console.log(`${a}: parallelism ${p}`);
  } else if (cmd === "delete") {
    const type = typeOf(a);
    const u = await m.byName(type, b);
    await m.remove(u.$ID);
    expect(`${b} still there`, (await m.list(type)).some((x) => x.$ID === u.$ID), false);
    console.log(`${a} ${b} deleted`);
  } else if (cmd === "show") {
    const u = await m.byName(typeOf(a), b);
    for (const k of ["$UnitID", "$BaseTypes", "$ContainerID"]) delete u[k];
    console.log(JSON.stringify(u, null, 1));
  } else {
    throw new Error("Usage: see the header of jobs.mjs");
  }
} catch (e) { console.error(e.message); process.exit(1); }
