// SPB-054: the starter creates its scheduled events itself with the suite's jobs.mjs. These checks keep the docs true:
// every `jobs.mjs event-new` line the starter tells Claude to run is one jobs.mjs accepts (read with jobs-core.mjs, the
// code the command runs), the events it names are the ones the starter promises, and no doc still hands a
// scheduled event to Josh as Sitting B2.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { eventFlags, newEvent, qualified, reader } from "../../mendix-agentic/skills/autonomous/scripts/jobs-core.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const docs = [];
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (p.endsWith(".md")) docs.push(p); } })(path.join(root, "skills"));
const read = (p) => fs.readFileSync(p, "utf8");
const rel = (p) => path.relative(root, p).replaceAll("\\", "/");

// the words after "jobs.mjs" on a line, with "double-quoted" arguments kept whole
function argsAfter(line) {
  const tail = line.slice(line.indexOf("jobs.mjs") + "jobs.mjs".length).replace(/`.*$/, "");
  return [...tail.matchAll(/"([^"]*)"|(\S+)/g)].map((x) => x[1] ?? x[2]);
}
const eventNewLines = () => docs.flatMap((p) => read(p).split(/\r?\n/).filter((l) => /jobs\.mjs event-new /.test(l)).map((line) => ({ file: rel(p), args: argsAfter(line) })));

test("every jobs.mjs event-new line in the starter is one jobs.mjs accepts, and makes a disabled event on the app's time zone", () => {
  const lines = eventNewLines();
  assert.ok(lines.length >= 2, "the starter names its event-new commands");
  for (const { file, args } of lines) {
    const [cmd, ev, mf] = args;
    assert.equal(cmd, "event-new", file);
    qualified("the event", ev);
    const unit = newEvent(ev.split(".")[1], mf, eventFlags(reader(args), { isNew: true }));
    assert.equal(unit.enabled, false, `${file}: ${ev} starts disabled`);
    assert.equal(unit.timeZone, "Server", `${file}: ${ev} is on the app's scheduled-event time zone`);
  }
});

test("the starter's two events have the schedules it promises", () => {
  const byEvent = Object.fromEntries(eventNewLines().map(({ args }) => [args[1], { mf: args[2], schedule: eventFlags(reader(args), { isNew: true }).schedule }]));
  const prune = byEvent["Core.ChangeLog_Prune"], send = byEvent["Core.SendQueuedEmails"];
  assert.equal(prune?.mf, "Core.SCE_ChangeLog_Prune_Guarded");
  assert.equal(prune.schedule.$Type, "ScheduledEvents$DaySchedule");
  assert.deepEqual([prune.schedule.hourOfDay, prune.schedule.minuteOfHour], [4, 0]);
  assert.equal(send?.mf, "Core.SCE_SendQueuedEmails_Guarded");
  assert.equal(send.schedule.$Type, "ScheduledEvents$MinuteSchedule");
  assert.equal(send.schedule.multiplier, 2);
});

test("no starter doc hands a scheduled event to Josh as Sitting B2, or says the events can't be made", () => {
  for (const p of docs) {
    const text = read(p);
    assert.doesNotMatch(text, /Sitting B2|\|\s*B2\s*\|/, `${rel(p)} still has Sitting B2`);
    assert.doesNotMatch(text, /scheduled event itself cannot|scheduled events\s+are not addressable/i, `${rel(p)} still says scheduled events can't be made`);
  }
});
