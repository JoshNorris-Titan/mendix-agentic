// prove-version.mjs without a Studio Pro: what counts as working, what a resume goes back to, and what it refuses.
import test from "node:test";
import assert from "node:assert/strict";
import { explain, noticed, NotPossible, NotRun, count, report, runPart, settled, suggestRow } from "./prove-version/core.mjs";
import { refusal, Session } from "./prove-version/session.mjs";
import { PARTS } from "./prove-version/parts.mjs";

const part = (checks, run) => ({ id: "p", title: "P", checks: Object.fromEntries(checks.map((c) => [c, c])), run });
const run = (p, version = "11.12.6") => ({ version, app: "a", commit: "c", started: "t", parts: { p } });

test("each ending is recorded as itself, and only a pass counts as working", async () => {
  const p = await runPart(part(["a", "b", "c", "d"], async (_, check) => {
    await check("a", async () => ({ said: "ok" })); await check("b", async () => assert.equal(1, 2));
    await check("c", async () => { throw new NotPossible("no such tool"); }); await check("d", async () => { throw new NotRun("needs b"); });
  }), {});
  assert.deepEqual(Object.values(p.checks).map((c) => c.result), ["pass", "fail", "not possible", "not run"]);
  assert.deepEqual(count(run(p)), { pass: 1, fail: 1, "not possible": 1, "not run": 1 });
});
test("a part that breaks off, or never reaches a check, leaves it as not run", async () => {
  const off = await runPart(part(["a", "b"], async (_, check) => { await check("a", async () => {}); throw new Error("Studio Pro went away"); }), {});
  assert.equal(off.checks.b.result, "not run"); assert.match(off.checks.b.said, /went away/); assert.equal(settled(off), false);
  const missed = await runPart(part(["a", "b"], async (_, check) => { await check("a", async () => {}); }), {});
  assert.equal(missed.checks.b.result, "not run"); assert.equal(settled(missed), false);
});
test("a failed or impossible check is settled; one never tried isn't, so --resume goes back to it", async () => {
  const p = await runPart(part(["a", "b"], async (_, check) => { await check("a", async () => assert.fail("x")); await check("b", async () => { throw new NotPossible("y"); }); }), {});
  assert.equal(settled(p), true); assert.equal(settled(undefined), false);
});
test("a check the part never declared, or the same one twice, breaks the part", async () => {
  assert.match((await runPart(part(["a"], async (_, check) => { await check("z", async () => {}); }), {})).error, /no check 'z'/);
  assert.match((await runPart(part(["a"], async (_, check) => { await check("a", async () => {}); await check("a", async () => {}); }), {})).error, /twice/);
});
test("a fact that differs from the table is named, and one not learnt is null", async () => {
  const p = await runPart(part(["a"], async (_, check) => { await check("a", async () => ({ facts: { connection: "script" } })); }), {});
  const s = suggestRow(run(p));
  assert.deepEqual(s.differs, [{ fact: "connection", table: "documents", run: "script" }]); assert.equal(s.row.errorCheck, null);
  assert.equal(suggestRow(run(p, "11.99.0")).inTable, false); assert.match(report(run(p)), /Not finished/);
});
test("refused: no test app, a project's checkout, another folder, a missing app, a remote that isn't its own", () => {
  const home = "C:/Users/x", dir = `${home}/Mendix/throwaway-11.12.6`, own = { home, remote: `${dir}-remote.git`, exists: () => true }, e = { mpr: `${dir}/Throwaway.mpr`, version: "11.12.6", studioPro: "C:/Program Files/Mendix/11.12.6/modeler/studiopro.exe" };
  assert.equal(refusal("11.12.6", e, own), null);
  assert.match(refusal("11.12.6", undefined, own), /no test app/);
  assert.match(refusal("11.12.6", { ...e, workspace: "C:/w" }, own), /project's checkout/);
  assert.match(refusal("11.12.6", { mpr: "C:/Users/Josh/Mendix/Titan Time/app/App.mpr" }, own), /only the version's own test app/);
  assert.match(refusal("11.12.6", e, { ...own, exists: () => false }), /isn't there/);
  assert.match(refusal("11.12.6", e, { ...own, remote: "https://git.api.mendix.com/x.git" }), /team server/);
  assert.match(refusal("11.12.6", e, { ...own, push: "https://git.api.mendix.com/x.git" }), /team server/);
  assert.match(refusal("11.12.6", { ...e, version: "11.12.7" }, own), /wouldn't be 11\.12\.6's/); assert.match(refusal("11.12.6", { ...e, studioPro: "C:/Program Files/Mendix/11.12.7/modeler/studiopro.exe" }, own), /wouldn't be/);
});
test("the parts that take the mouse come last, and no id is used twice", () => {
  const screen = PARTS.map((p) => !!p.screen); assert.deepEqual(screen, [...screen].sort((a, b) => a - b));
  assert.equal(new Set(PARTS.map((p) => p.id)).size, PARTS.length);
});
test("a fail or a difference is listed with why, or as not explained; explaining it changes nothing else", async () => {
  const nano = await runPart({ id: "nanoflows", title: "N", checks: { there: "w" }, run: (_, check) => check("there", async () => { throw new Error("no App Explorer rows"); }) }, {});
  const known = run(nano, "11.17.0"); assert.match(explain(known)[0].why, /App Explorer/); assert.equal(count(known).fail, 1); assert.match(report(known), /\*\*fail\*\*/);
  assert.deepEqual(explain(run(nano, "11.12.6")), [{ what: "nanoflows/there", why: null }]); assert.match(report(run(nano, "11.12.6")), /not explained yet/);
});
test("a fail for another reason than the explained one isn't explained", async () => {
  const p = await runPart({ id: "nanoflows", title: "N", checks: { there: "w" }, run: (_, check) => check("there", async () => { throw new Error("connect ECONNREFUSED"); }) }, {});
  assert.equal(explain(run(p, "11.17.0"))[0].why, null);
});
test("Studio Pro gone in the middle: that check and the rest are not run, and the part isn't settled", async () => {
  const p = await runPart(part(["a", "b", "c"], async (_, check) => { await check("a", async () => {}); await check("b", async () => { throw new Error("fetch failed"); }); await check("c", async () => {}); }), { gone: () => true });
  assert.deepEqual(Object.values(p.checks).map((c) => c.result), ["pass", "not run", "not run"]); assert.equal(settled(p), false);
});
test("a break is noticed only by a check that used it and failed, and one that used it and passed is named", async () => {
  const s = { faked: 0 }, p = await runPart(part(["a", "b", "c"], async (_, check) => { await check("a", async () => { throw new Error("other"); }); await check("b", async () => { s.faked++; }); }), { s });
  assert.deepEqual(noticed(run(p)), { failed: [], passed: ["p/b"] });
  const q = await runPart(part(["a"], async (_, check) => { await check("a", async () => { s.faked++; throw new Error("nothing landed"); }); }), { s });
  assert.deepEqual(noticed(run(q)).failed, ["p/a"]);
});
test("the broken thing used in a part's setup: a fail resting on it counts, a pass doesn't, and breaking off for another reason isn't noticing", async () => {
  const s = { faked: 0 }, p = await runPart(part(["a", "b"], async (_, check) => { s.faked++; await check("a", async () => { throw new Error("it isn't there"); }); await check("b", async () => {}); }), { s });
  assert.deepEqual(noticed(run(p)), { failed: ["p/a"], passed: [] });
  const q = await runPart(part(["a", "b"], async (_, check) => { await check("a", async () => { s.faked++; }); throw new Error("something else"); }), { s });
  assert.deepEqual(noticed(run(q)), { failed: [], passed: ["p/a"] });
  const r = await runPart(part(["a"], async () => { s.faked++; throw new Error("nothing to work on"); }), { s });
  assert.deepEqual(noticed(run(r)).failed, ["p"]);
});

// Studio Pro's server answers "Request timed out" after 30 s and goes on with the call (SPB-259, 11.16.0)
const answers = (...list) => Object.assign(Object.create(Session.prototype), { late: [], asked: [], rpc(_, { name }) { this.asked.push(name); const a = list.shift(); if (a === null) throw new Error('tools/call: {"code":-32000,"message":"Request timed out"}'); if (a instanceof Error) throw a; return { content: [{ type: "text", text: a }] }; } });
test("a change that ran out of time is never sent again: the session waits for a read, and the result says it was late", async () => {
  const s = answers(null, "modules"), said = await s.call("ped_update_document", {});
  assert.deepEqual(s.asked, ["ped_update_document", "list_modules"]); assert.match(said, /no answer/); assert.deepEqual(s.late, ["ped_update_document"]);
  const p = await runPart(part(["a", "b"], async (c, check) => { await check("a", async () => ({ said: "there" })); await check("b", async () => { c.s.late.push("x"); return { said: "there" }; }); }), { s: { late: [] } });
  assert.equal(p.checks.a.said, "there"); assert.match(p.checks.b.said, /there \(LATE: no answer in time to x/);
});
test("any other error on a change, and a script that ran out of time, stay errors", async () => {
  await assert.rejects(answers(new Error("HTTP 400")).call("ped_update_document", {}), /HTTP 400/);
  await assert.rejects(answers(null).call("lisp_run_script", { script: "(create x)" }), /timed out/);
});
