// Scheduled event commands (SPB-052): jobs.mjs's flags and the model operations they become (jobs-core.mjs).
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { EVENT, describeSchedule, eventFlags, eventSetOps, newEvent, plain, qualified, reader, requireRunnable, scheduleFrom, startTime } from "../skills/autonomous/scripts/jobs-core.mjs";

const opts = (...a) => reader(a);

test("schedules: every kind, from its flags", () => {
  const s = (...a) => plain(scheduleFrom(opts(...a)));
  assert.equal(scheduleFrom(opts()), null);
  assert.deepEqual(s("--every-minutes", "15"), { $Type: "ScheduledEvents$MinuteSchedule", multiplier: 15 });
  assert.deepEqual(s("--hourly", "2", "--at-minute", "30"), { $Type: "ScheduledEvents$HourSchedule", minuteOffset: 30, multiplier: 2 });
  assert.deepEqual(s("--hourly", "1"), { $Type: "ScheduledEvents$HourSchedule", minuteOffset: 0, multiplier: 1 });
  assert.deepEqual(s("--daily", "04:05"), { $Type: "ScheduledEvents$DaySchedule", hourOfDay: 4, minuteOfHour: 5 });
  assert.deepEqual(s("--weekly", "mon,Wed,friday", "--at", "6:15"), plain({ $Type: "ScheduledEvents$WeekSchedule", sunday: false, monday: true, tuesday: false, wednesday: true, thursday: false, friday: true, saturday: false, hourOfDay: 6, minuteOfHour: 15 }));
  assert.deepEqual(s("--monthly", "1", "--at", "02:00"), plain({ $Type: "ScheduledEvents$MonthDateSchedule", multiplier: 1, monthOffset: 0, hourOfDay: 2, minuteOfHour: 0, dayOfMonth: 1 }));
  assert.deepEqual(s("--monthly", "last-friday", "--at", "23:00", "--every-months", "3", "--month-offset", "1"), plain({ $Type: "ScheduledEvents$MonthWeekdaySchedule", multiplier: 3, monthOffset: 1, hourOfDay: 23, minuteOfHour: 0, daySelector: "Last", weekday: "Friday" }));
  assert.deepEqual(s("--yearly", "12/31", "--at", "22:00"), plain({ $Type: "ScheduledEvents$YearDateSchedule", month: 12, hourOfDay: 22, minuteOfHour: 0, dayOfMonth: 31 }));
  assert.deepEqual(s("--yearly", "9/first-monday", "--at", "08:00"), plain({ $Type: "ScheduledEvents$YearWeekdaySchedule", month: 9, hourOfDay: 8, minuteOfHour: 0, daySelector: "First", weekday: "Monday" }));
  assert.equal(describeSchedule(scheduleFrom(opts("--monthly", "last-friday", "--at", "23:00"))), "the last Friday of every 1 month(s) at 23:00");
  assert.equal(describeSchedule(scheduleFrom(opts("--weekly", "mon,fri", "--at", "06:00"))), "mon,fri at 06:00");
});

test("schedules: out-of-range numbers and wrong combinations are refused (mx check doesn't catch them)", () => {
  const bad = (re, ...a) => assert.throws(() => scheduleFrom(opts(...a)), re);
  bad(/hour is a whole number from 0 to 23/, "--daily", "25:00");
  bad(/minute is a whole number from 0 to 59/, "--daily", "04:60");
  bad(/HH:MM/, "--daily", "4am");
  bad(/needs --at/, "--weekly", "mon");
  bad(/isn't a weekday/, "--weekly", "mo", "--at", "06:00");
  bad(/day is a whole number from 1 to 31/, "--monthly", "32", "--at", "06:00");
  bad(/first, second, third, fourth or last/, "--monthly", "fifth-monday", "--at", "06:00");
  bad(/month-offset is a whole number from 0 to 2/, "--monthly", "1", "--at", "06:00", "--every-months", "3", "--month-offset", "3");
  bad(/day \(month 2\) is a whole number from 1 to 29/, "--yearly", "2/30", "--at", "06:00");
  bad(/MM\/DD/, "--yearly", "12-31", "--at", "06:00");
  bad(/every-minutes is a whole number from 1/, "--every-minutes", "0");
  bad(/one schedule at a time/, "--daily", "04:00", "--hourly", "2");
  bad(/--at doesn't go with --daily/, "--daily", "04:00", "--at", "05:00");
  bad(/--at goes with a schedule/, "--at", "05:00");
});

test("event-new: the app's time zone, disabled, start now; refusals", () => {
  const u = newEvent("SE_Nightly", "A.SCH_Cleanup", eventFlags(opts("--daily", "04:00"), { isNew: true }));
  assert.deepEqual([u.$Type, u.timeZone, u.enabled, u.onOverlap, u.microflow, u.excluded], [EVENT, "Server", false, "SkipNext", "A.SCH_Cleanup", false]);
  assert.ok(Math.abs(Date.parse(u.startDateTime) - Date.now()) < 60000);
  const v = newEvent("SE_X", "A.F", eventFlags(opts("--hourly", "1", "--time-zone", "utc", "--overlap", "delay", "--start", "2026-12-01", "--doc", "d"), { isNew: true }));
  assert.deepEqual([v.timeZone, v.onOverlap, v.startDateTime, v.documentation], ["UTC", "DelayNext", "2026-12-01T00:00:00.000Z", "d"]);
  assert.throws(() => eventFlags(opts(), { isNew: true }), /needs one schedule/);
  assert.throws(() => eventFlags(opts("--daily", "04:00", "--enabled", "true"), { isNew: true }), /starts disabled/);
  assert.throws(() => eventFlags(opts("--daily", "04:00", "--microflow", "A.F"), { isNew: true }), /second argument/);
  assert.throws(() => eventFlags(opts("--daily", "04:00", "--time-zone", "cst")), /server or utc/);
  assert.throws(() => eventFlags(opts("--start", "tomorrow")), /--start is a date/);
  assert.throws(() => newEvent("Bad-Name", "A.F", eventFlags(opts("--daily", "04:00"), { isNew: true })), /letters, digits/);
  assert.throws(() => newEvent("SE", "NoModule", eventFlags(opts("--daily", "04:00"), { isNew: true })), /Module.Microflow/);
});

test("event-set: one operation per flag; a new schedule is created then set; nothing given refuses", () => {
  const e = { $ID: "e" };
  const { ops, want } = eventSetOps(e, eventFlags(opts("--every-minutes", "5", "--microflow", "A.G", "--enabled", "true", "--time-zone", "server")));
  assert.deepEqual(ops.map((o) => o.type), ["createElement", "setProperty", "setProperty", "setProperty", "setProperty"]);
  assert.equal(ops[1].value, ops[0].element.$ID, "the schedule property points at the element just created");
  assert.deepEqual(ops.slice(2).map((o) => [o.propertyName, o.value]), [["microflow", "A.G"], ["timeZone", "Server"], ["enabled", true]]);
  assert.deepEqual(want.map((w) => w[0]), ["schedule", "microflow", "timeZone", "enabled"]);
  assert.equal(want[0][1]({ schedule: { $ID: "other", ...ops[0].element } }).$Type, "ScheduledEvents$MinuteSchedule");
  assert.throws(() => eventSetOps(e, eventFlags(opts())), /nothing to change/);
  assert.throws(() => eventFlags(opts("--microflow", "Flow")), /Module.Microflow/);
});

test("an event's microflow takes no parameters", () => {
  assert.doesNotThrow(() => requireRunnable({ $QualifiedName: "A.F", objectCollection: { objects: [{ $Type: "Microflows$StartEvent" }] } }));
  assert.throws(() => requireRunnable({ $QualifiedName: "A.F", objectCollection: { objects: [{ $Type: "Microflows$MicroflowParameterObject", name: "Order" }] } }), /takes Order; a scheduled event can only run a microflow with no parameters/);
});

test("--start: a date is midnight UTC; a date-time needs its zone; impossible or junk dates are refused", () => {
  assert.equal(startTime("2026-12-01"), "2026-12-01T00:00:00.000Z");
  assert.equal(startTime("2026-12-01T04:00:00Z"), "2026-12-01T04:00:00.000Z");
  assert.equal(startTime("2026-12-01T04:00-06:00"), "2026-12-01T10:00:00.000Z");
  assert.equal(startTime("2028-02-29"), "2028-02-29T00:00:00.000Z");
  for (const bad of ["2026-02-30", "2026-12-01 junk", "2026-12-01T04:00", "2026-13-01", "2026-12-01T24:00Z", "tomorrow"]) assert.throws(() => startTime(bad), /--start is a date/, bad);
});

test("names: exactly Module.Name", () => {
  assert.deepEqual(qualified("the event", "Core.ChangeLog_Prune"), ["Core", "ChangeLog_Prune"]);
  for (const bad of ["A.B.C", "NoDot", "A.", ".B", "A.B-C", undefined]) assert.throws(() => qualified("the event", bad), /Module.Name/);
});
