// Task queue commands (SPB-051): jobs.mjs's flags and the model operations they become (jobs-core.mjs).
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { calls, newQueue, parallelism, pickCall, plain, queueFlags, queueOffOps, queueSetOps, queueUseOps, reader, requireReturnsNothing, requireWholeConstant, retry } from "../skills/autonomous/scripts/jobs-core.mjs";

const opts = (...a) => reader(a);
const mfCall = (i, c) => ({ $ID: `act${i}`, $Type: "Microflows$ActionActivity", action: { $ID: `ca${i}`, $Type: "Microflows$MicroflowCallAction", microflowCall: { $ID: `mc${i}`, $Type: "Microflows$MicroflowCall", microflow: c, queueSettings: null } } });
const javaCall = (i, c) => ({ $ID: `act${i}`, $Type: "Microflows$ActionActivity", action: { $ID: `ja${i}`, $Type: "Microflows$JavaActionCallAction", javaAction: c, queueSettings: null } });
const flow = (...called) => ({ $ID: "u1", $QualifiedName: "A.ACT_Run", objectCollection: { objects: [
  { $ID: "start", $Type: "Microflows$StartEvent" },
  ...called.map((c, i) => (c.startsWith("java:") ? javaCall(i, c.slice(5)) : mfCall(i, c))),
  { $ID: "loop", $Type: "Microflows$LoopedActivity", objectCollection: { objects: [
    { $ID: "inloop", $Type: "Microflows$ActionActivity", action: { $ID: "cal", $Type: "Microflows$MicroflowCallAction", microflowCall: { $ID: "mcl", $Type: "Microflows$MicroflowCall", microflow: "A.SUB_InLoop", queueSettings: null } } }] } }] } });

test("parallelism: a whole number of 1 or more, or a constant", () => {
  assert.equal(parallelism("4"), "4");
  assert.equal(parallelism("@Core.QueueThreads"), "@Core.QueueThreads");
  assert.equal(parallelism(undefined), undefined);
  for (const bad of ["0", "-1", "1.5", "abc", "@Core", "4 + 1"]) assert.throws(() => parallelism(bad), /--parallel/);
});

test("queue-new: defaults, flags, and no --excluded on a new queue", () => {
  const u = newQueue("Batch", queueFlags(opts()));
  assert.deepEqual(plain(u), plain({ $Type: "Queues$Queue", name: "Batch", documentation: "", excluded: false, config: { $Type: "Queues$BasicQueueConfig", parallelismExpression: "1", clusterWide: false } }));
  const v = newQueue("Batch", queueFlags(opts("--parallel", "3", "--cluster-wide", "true", "--doc", "nightly import")));
  assert.deepEqual([v.config.parallelismExpression, v.config.clusterWide, v.documentation], ["3", true, "nightly import"]);
  assert.throws(() => queueFlags(opts("--excluded", "true"), { isNew: true }), /can't be excluded/);
  assert.throws(() => queueFlags(opts("--cluster-wide", "yes")), /true or false/);
  assert.throws(() => newQueue("Bad-Name", queueFlags(opts())), /letters, digits/);
});

test("queue-set: one operation per flag, on the right element; nothing given refuses", () => {
  const q = { $ID: "q", config: { $ID: "qc" } };
  const { ops, want } = queueSetOps(q, queueFlags(opts("--parallel", "2", "--cluster-wide", "false", "--doc", "", "--excluded", "true")));
  assert.deepEqual(ops.map((o) => [o.targetId, o.propertyName, o.value]), [["qc", "parallelismExpression", "2"], ["qc", "clusterWide", false], ["q", "documentation", ""], ["q", "excluded", true]]);
  assert.equal(want[0][1]({ config: { parallelismExpression: "2" } }), "2");
  assert.throws(() => queueSetOps(q, queueFlags(opts())), /nothing to change/);
});

test("retry: none by default; fixed and exponential with defaults; wrong flags refused", () => {
  assert.equal(retry(opts()), null);
  assert.deepEqual(plain(retry(opts("--retry", "fixed"))), plain({ $Type: "Queues$QueueFixedRetry", retries: 3, interval: 10, intervalType: "Seconds" }));
  assert.deepEqual(plain(retry(opts("--retry", "exponential", "--retries", "4", "--initial", "2", "--max", "60", "--unit", "minutes"))),
    plain({ $Type: "Queues$QueueExponentialRetry", retries: 4, initialInterval: 2, maximumInterval: 60, intervalType: "Minutes" }));
  assert.throws(() => retry(opts("--retries", "3")), /needs --retry fixed or exponential/);
  assert.throws(() => retry(opts("--retry", "fixed", "--max", "5")), /--max is for --retry exponential/);
  assert.throws(() => retry(opts("--retry", "exponential", "--interval", "5")), /--interval is for --retry fixed/);
  assert.throws(() => retry(opts("--retry", "exponential", "--initial", "10", "--max", "5")), /can't be less/);
  assert.throws(() => retry(opts("--retry", "fixed", "--unit", "days")), /seconds, minutes or hours/);
  assert.throws(() => retry(opts("--retry", "fixed", "--retries", "0")), /1 or more/);
  assert.throws(() => retry(opts("--retry", "sometimes")), /none, fixed or exponential/);
});

test("calls: microflow and Java action calls, inside loops too", () => {
  const c = calls(flow("A.SUB_Work", "java:A.JA_Send"));
  assert.deepEqual(c.map((x) => [x.called, x.holder.$ID, x.activity.$ID]), [["A.SUB_Work", "mc0", "act0"], ["A.JA_Send", "ja1", "act1"], ["A.SUB_InLoop", "mcl", "inloop"]]);
});

test("pickCall: the one call; several need --activity; none names what is there", () => {
  assert.equal(pickCall(flow("A.SUB_Work"), "A.SUB_Work").holder.$ID, "mc0");
  assert.throws(() => pickCall(flow("A.SUB_Work", "A.SUB_Work"), "A.SUB_Work"), /2 times; pick one with --activity[\s\S]*act0[\s\S]*act1/);
  assert.equal(pickCall(flow("A.SUB_Work", "A.SUB_Work"), "A.SUB_Work", "act1").holder.$ID, "mc1");
  assert.throws(() => pickCall(flow("A.SUB_Work"), "A.SUB_Other"), /doesn't call A\.SUB_Other[\s\S]*A\.SUB_Work/);
  assert.throws(() => pickCall(flow("A.SUB_Work"), "A.SUB_Other", "act0"), /calls A\.SUB_Work, not A\.SUB_Other/);
  assert.throws(() => pickCall(flow("A.SUB_Work"), undefined), /give --call/);
});

test("queue-use creates a queue setting and sets it on the call; queue-off sets it to null", () => {
  const f = flow("A.SUB_Work");
  const c = pickCall(f, "A.SUB_Work");
  const r = retry(opts("--retry", "fixed"));
  const { ops, written } = queueUseOps(f, c, "A.Batch", r);
  assert.equal(ops[0].type, "createElement");
  assert.deepEqual(plain(ops[0].element), plain({ $Type: "Queues$QueueSettings", queue: "A.Batch", retry: r }));
  assert.deepEqual([ops[1].targetId, ops[1].propertyName, ops[1].value], ["mc0", "queueSettings", written.$ID]);
  assert.throws(() => queueOffOps(f, c), /isn't on a queue/);
  c.holder.queueSettings = written;
  assert.deepEqual(queueOffOps(f, c).ops, [{ type: "setProperty", unitId: "u1", targetId: "mc0", propertyName: "queueSettings", value: null }]);
});

test("reader: a flag with no value, or another flag after it, is refused", () => {
  assert.equal(opts("--doc", "")("doc"), "", "an empty value is a value");
  assert.equal(opts("--doc", "x")("excluded"), undefined);
  assert.throws(() => opts("--doc")("doc"), /--doc needs a value/);
  assert.throws(() => opts("--doc", "--excluded", "true")("doc"), /--doc needs a value/);
});

test("--parallel's constant must be an Integer or a Long", () => {
  requireWholeConstant({ $QualifiedName: "A.N", type: { $Type: "DataTypes$IntegerType" } });
  requireWholeConstant({ $QualifiedName: "A.N", type: { $Type: "DataTypes$LongType" } });
  assert.throws(() => requireWholeConstant({ $QualifiedName: "A.S", type: { $Type: "DataTypes$StringType" } }), /A\.S is StringType; it must be an Integer or a Long/);
});

test("plain: ids dropped and keys sorted, so a read-back in the model's order compares equal", () => {
  assert.equal(JSON.stringify(plain({ $ID: "x", retry: null, $Type: "Q", queue: "A.B" })), JSON.stringify(plain({ queue: "A.B", $Type: "Q", retry: null })));
});

// SPB-053: on 11.12.6, `mx check` refused a queued call to a Java action returning String (CE7038) and to a microflow
// returning Boolean (CE7033); Nothing-returning ones passed
test("only a microflow or Java action that returns Nothing can be queued (CE7033 / CE7038)", () => {
  const JA = "Microflows$JavaActionCallAction", MF = "Microflows$MicroflowCallAction";
  requireReturnsNothing(JA, { $QualifiedName: "A.JA_Send", actionReturnType: { $Type: "CodeActions$VoidType" } });
  requireReturnsNothing(MF, { $QualifiedName: "A.SUB_Work", microflowReturnType: { $Type: "DataTypes$VoidType" } });
  assert.throws(() => requireReturnsNothing(JA, { $QualifiedName: "A.JA_Clean", actionReturnType: { $Type: "CodeActions$StringType" } }), /A\.JA_Clean returns a String; only a Java action that returns Nothing.*CE7038/);
  assert.throws(() => requireReturnsNothing(MF, { $QualifiedName: "A.SUB_Check", microflowReturnType: { $Type: "DataTypes$BooleanType" } }), /A\.SUB_Check returns a Boolean; only a microflow that returns Nothing.*CE7033/);
  assert.throws(() => requireReturnsNothing(MF, { $QualifiedName: "A.SUB_X" }), /A\.SUB_X's return type couldn't be read.*CE7033/);
  assert.throws(() => requireReturnsNothing(JA, { $QualifiedName: "A.JA_X", actionReturnType: { $Type: "DataTypes$VoidType" } }), /A\.JA_X's return type is DataTypes\$VoidType, not the CodeActions\$VoidType.*refused/);
});

test("queue-use refuses a call to something that returns a value, before writing anything", async () => {
  const { runJobs } = await import("../skills/autonomous/scripts/jobs.mjs");
  const flowUnit = flow("A.SUB_Work", "java:A.JA_Clean");
  const units = { "Microflows$Microflow:A.SUB_Work": flowUnit, "Queues$Queue:A.Q": { $QualifiedName: "A.Q" },
    "JavaActions$JavaAction:A.JA_Clean": { $QualifiedName: "A.JA_Clean", actionReturnType: { $Type: "CodeActions$StringType" } } };
  let wrote = false;
  const m = { byName: async (t, q) => { const u = units[`${t}:${q}`]; if (!u) throw new Error(`no ${t} named ${q}`); return u; }, ops: async () => { wrote = true; } };
  await assert.rejects(runJobs(m, ["queue-use", "A.SUB_Work", "--call", "A.JA_Clean", "--queue", "A.Q"], { log: () => {} }), /returns a String.*CE7038/);
  assert.equal(wrote, false);
  units["JavaActions$JavaAction:A.JA_Clean"].actionReturnType.$Type = "CodeActions$VoidType";
  m.ops = async (id, ops) => { wrote = true; const after = structuredClone(flowUnit); const qs = ops[0].element; after.objectCollection.objects.find((o) => o.action?.$ID === ops[1].targetId).action.queueSettings = qs; return after; };
  assert.equal(await runJobs(m, ["queue-use", "A.SUB_Work", "--call", "A.JA_Clean", "--queue", "A.Q"], { log: () => {} }), 0);
  assert.equal(wrote, true);
});

// show prints where the unit sits: the model service has no containers, so they come from the .mpr (containers())
test("show event prints its folder path from the containers, and null when they can't be read", async () => {
  const { runJobs } = await import("../skills/autonomous/scripts/jobs.mjs");
  const ev = { $ID: "e1", $Type: "ScheduledEvents$ScheduledEvent", $QualifiedName: "Core.ChangeLog_Prune", $UnitID: "e1", $ContainerID: "x", name: "ChangeLog_Prune" };
  const all = [{ $ID: "mod", $Type: "Projects$Module", name: "Core" }, { $ID: "f997", $Type: "Projects$Folder", name: "997. Scheduled Events" }, ev];
  const m = { byName: async () => structuredClone(ev), all: async () => all };
  const shown = async (containers) => { let out; await runJobs(m, ["show", "event", "Core.ChangeLog_Prune"], { log: (l) => { out = JSON.parse(l); }, containers }); return out; };
  const inFolder = await shown(async () => new Map([["e1", "f997"], ["f997", "mod"], ["mod", null]]));
  assert.equal(inFolder.folder, "Core/997. Scheduled Events");
  assert.equal(inFolder.$ContainerID, undefined);
  assert.equal((await shown(async () => new Map([["e1", "mod"], ["mod", null]]))).folder, "Core");
  assert.equal((await shown(async () => new Map())).folder, null);
  assert.equal((await shown(undefined)).folder, null);
});
