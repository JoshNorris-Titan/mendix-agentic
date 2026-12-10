// Scheduled events and task queues with no person, through the model service (model.mjs).
// Shapes from Studio Pro 11.12.6's own schema (ped_get_schema): an event needs a `schedule` element, or it is the
// removed Legacy kind (CE0190); a queue needs a `config` with a parallelism expression, or `mx check` crashes.
//   event-new <Module.Name> <Module.Microflow> <schedule> [--time-zone server|utc] [--overlap skip|delay]
//             [--start <date-time>] [--doc "text"]   (disabled; the app's scheduled-event time zone; start: now)
//   event-set <Module.Name> [<schedule>] [--microflow <Module.Microflow>] [--time-zone ...] [--overlap ...]
//             [--start ...] [--doc ...] [--enabled true|false] [--excluded true|false]
//   <schedule> is one of: --every-minutes N | --hourly N [--at-minute M] | --daily HH:MM
//             | --weekly mon,tue,... --at HH:MM | --monthly D|last-friday --at HH:MM [--every-months N] [--month-offset K]
//             | --yearly MM/DD|MM/first-monday --at HH:MM   (jobs-core.mjs SCHEDULE_HELP; proven SPB-052)
//   rename event <Module.Name> --to <NewName>             (restructure.mjs)
//   queue-new <Module.Name> [--parallel N|@Module.Const] [--cluster-wide true|false] [--doc "text"]
//   queue-set <Module.Name> [--parallel ...] [--cluster-wide ...] [--doc ...] [--excluded true|false]
//   queue-use <Module.Flow> --call <Module.Called> --queue <Module.Queue> [--activity <id>]
//             [--retry none|fixed|exponential] [--retries N] [--interval N | --initial N --max N] [--unit seconds|minutes|hours]
//   queue-off <Module.Flow> --call <Module.Called> [--activity <id>]
//   rename queue <Module.Name> --to <NewName>             (restructure.mjs: every step that uses it is repointed)
//   delete queue <Module.Name> [--replace-with <Module.Q>] (restructure.mjs: the steps that used it are taken off it,
//                                                          so they run the work right away, or moved to --replace-with)
//   delete event <Module.Name>                            (restructure.mjs)
//   show event|queue <Module.Name>                       (with "folder": Module/Folder, read from the .mpr on disk)
// An event's microflow must exist and take no parameters. Deleting a microflow an event runs deletes the event too
// (restructure.mjs, Josh, Gate 1 SPB-052); renaming or moving the microflow repoints it.
// queue-use puts a Call Microflow or Call Java Action on a queue (replacing any queue setting it had); --call names
// what the step calls, and --activity picks one when the flow calls it more than once. What it calls must return Nothing
// (Studio Pro's CE7033 / CE7038; proven SPB-053), or queue-use refuses. The queue flags and the
// operations they become are in jobs-core.mjs (SPB-051).
// Every write is read back and compared; a mismatch fails (model.mjs expect()).
// Usage: node jobs.mjs [--app <app>] <command> ...   Writes need Gate 3 open. Check with `mx check` after.
// Library: runJobs(m, args, { restructure, containers }) runs one command on m (model.mjs's model(), or anything with the same
// byName/list/create/ops/remove); restructure(action, target, { to, replaceWith }) handles a queue or event rename or delete
// and returns an exit code; containers() gives unit id -> container id (show's folder). The command line hands
// those to restructure.mjs (plan, then apply) and bson.mjs (the .mpr).
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { EVENT, QUEUE, describeSchedule, eventFlags, eventSetOps, newEvent, newQueue, pickCall, plain, qualified, queueFlags, queueOffOps, queueSetOps, queueUseOps, reader, requireReturnsNothing, requireRunnable, requireWholeConstant, retry } from "./jobs-core.mjs";
import { index } from "./restructure-core.mjs";
import { expect } from "./unit-json.mjs";

const TYPES = { event: EVENT, queue: QUEUE };
const typeOf = (k) => { if (!TYPES[k]) throw new Error("event or queue"); return TYPES[k]; };

/** One jobs.mjs command on model m. Returns an exit code (0 done); throws on a refusal or a read-back mismatch. */
export async function runJobs(m, args, { restructure, log = console.log, containers } = {}) {
  const opt = reader(args);
  const [cmd, a, b] = args;
  if (cmd === "event-new") {
    const [mod, name] = qualified("the event", a);
    const f = eventFlags(opt, { isNew: true });
    const unit = newEvent(name, b, f);
    if (await m.byName(EVENT, a).catch(() => null)) throw new Error(`${a} already exists; change it with event-set`);
    requireRunnable(await m.byName("Microflows$Microflow", b)); // an unknown microflow is refused here too
    await m.create(unit, mod);
    const got = await m.byName(EVENT, a);
    expect(`${a}'s schedule`, plain(got.schedule), plain(unit.schedule));
    for (const k of ["microflow", "timeZone", "onOverlap", "documentation", "enabled"]) expect(`${a}'s ${k}`, got[k], unit[k]);
    log(`scheduled event ${a} created (${got.$ID}): runs ${b} ${describeSchedule(got.schedule)}, ${got.timeZone === "Server" ? "the app's scheduled-event time zone" : "UTC"}, disabled (the Portal switches it on per environment)`);
  } else if (cmd === "event-set") {
    const ev = await m.byName(EVENT, a);
    const f = eventFlags(opt);
    if (f.microflow !== undefined) requireRunnable(await m.byName("Microflows$Microflow", f.microflow));
    const { ops, want } = eventSetOps(ev, f);
    const after = await m.ops(ev.$ID, ops);
    for (const [prop, read, value] of want) expect(`${a}'s ${prop}`, read(after), value);
    log(`${a}: runs ${after.microflow} ${describeSchedule(after.schedule)}, ${after.timeZone === "Server" ? "app time zone" : "UTC"}, ${after.enabled ? "enabled" : "disabled"}${after.excluded ? ", excluded" : ""}`);
  } else if (cmd === "queue-new") {
    const [mod, name] = qualified("the queue", a);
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
      // only something that returns Nothing runs on a queue (CE7033 / CE7038, SPB-053)
      requireReturnsNothing(c.kind, await m.byName(c.kind === "Microflows$JavaActionCallAction" ? "JavaActions$JavaAction" : "Microflows$Microflow", c.called));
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
  } else if ((cmd === "rename" || cmd === "delete") && a === "event") {
    // nothing points at an event, but restructure.mjs still gives the plan, the undo and the error check
    await m.byName(EVENT, b);
    const to = opt("to");
    if (cmd === "rename" && !to) throw new Error("rename event needs --to <NewName>");
    if (cmd === "delete" && to !== undefined) throw new Error("--to is for rename event");
    if (opt("replace-with") !== undefined) throw new Error("--replace-with is for delete queue");
    if (!restructure) throw new Error("no restructure handler given");
    return restructure(cmd, b, { to });
  } else if (cmd === "rename" || cmd === "delete") {
    throw new Error(`${cmd} event|queue <Module.Name>`);
  } else if (cmd === "show") {
    const u = await m.byName(typeOf(a), b);
    for (const k of ["$UnitID", "$BaseTypes", "$ContainerID"]) delete u[k];
    // where it sits (Module/Folder/Sub): the model service has no containers, so they come from the .mpr on disk
    // (containers(), as restructure.mjs reads them); null when they can't be read
    const map = containers && (await containers());
    u.folder = map?.size ? index(await m.all(), map).pathOf(u.$ID) || null : null;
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
    const containers = async () => (await (await import("../../studio-pro-authoring/scripts/lib/bson.mjs")).containers(path.dirname(cfg.mpr))) ?? new Map();
    process.exit(await runJobs(model(app), args, { restructure, containers }));
  } catch (e) { console.error(e.message); process.exit(1); }
}
