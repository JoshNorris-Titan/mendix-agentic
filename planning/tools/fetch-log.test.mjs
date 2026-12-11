// fetch-log.mjs reads Studio Pro's git log into automatic fetches (SPB-101). Lines as 11.12.6 wrote them, shortened.
// Run with: node --test planning/tools/fetch-log.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { fetches } from "./fetch-log.mjs";

const R = "TRACE Mendix.Modeler.VersionControl.Git.GitProcessRunner";
const log = [
  `2026-12-10 12:34:10.2266 ${R} <6:34 PM_1>: Git process started. command used: -c http.extraHeader=Fetch-Mode:automatic fetch --verbose --prune --no-auto-gc origin +refs/heads/*:refs/remotes/origin/* +refs/notes/mx_metadata:refs/notes/mx_metadata process output:`,
  `2026-12-10 12:34:10.3000 ${R} <6:34 PM_2>: Git process started. command used: --no-optional-locks config --get remote.origin.url process output:`,
  `2026-12-10 12:34:10.4000 ${R} <6:34 PM_2>: Git process completed successfully. `,
  `2026-12-10 12:34:11.5028 ERROR Mendix.Modeler.VersionControl.Git.GitProcessRunner <6:34 PM_1>: Git process failed with code 128. command used: fetch ... fatal: couldn't find remote ref refs/notes/mx_metadata  process error:  `,
  `2026-12-10 12:37:00.0000 ${R} <6:37 PM_3>: Git process started. command used: -c http.extraHeader=Fetch-Mode:automatic fetch origin`,
  `2026-12-10 12:37:01.0000 ${R} <6:37 PM_3>: Git process completed successfully. `,
  `2026-12-10 12:40:00.0000 ${R} <6:40 PM_4>: Git process started. command used: -c http.extraHeader=Fetch-Mode:automatic fetch origin`,
].join("\r\n");

test("automatic fetches with their end and outcome; other git processes only counted", () => {
  const r = fetches(log);
  assert.equal(r.processes, 4);
  assert.deepEqual(r.fetches.map((f) => [f.start, f.end, f.ok, f.code, f.fatal]), [
    ["2026-12-10 12:34:10.2266", "2026-12-10 12:34:11.5028", false, 128, "couldn't find remote ref refs/notes/mx_metadata"],
    ["2026-12-10 12:37:00.0000", "2026-12-10 12:37:01.0000", true, 0, null],
    ["2026-12-10 12:40:00.0000", null, null, null, "no end line in the log"],
  ]);
  assert.equal(r.fetches[0].notes, true);
});

test("--since and --until keep only the fetches in the range", () => {
  const r = fetches(log, { since: "2026-12-10 12:35", until: "2026-12-10 12:38" });
  assert.deepEqual(r.fetches.map((f) => f.ok), [true]);
});

// review round 2
const edgeLog = [
  `2026-12-10 12:37:59.5000 ${R} <a>: Git process started. command used: -c http.extraHeader=Fetch-Mode:automatic fetch origin`,
  `2026-12-10 12:38:00.4000 ${R} <a>: Git process completed successfully. `,
  `2026-12-10 12:38:30.0000 ${R} <b>: Git process started. command used: -c http.extraHeader=Fetch-Mode:automatic fetch origin`,
  `2026-12-10 12:38:31.0000 ${R} <b>: Git process completed successfully. `,
  `2026-12-10 12:40:00.0000 ERROR Mendix.Modeler.VersionControl.Git.GitProcessRunner <c>: Git process started. command used: -c http.extraHeader=Fetch-Mode:automatic fetch origin`,
  `2026-12-10 12:40:01.0000 ERROR Mendix.Modeler.VersionControl.Git.GitProcessRunner <c>: Git process failed with code 128. command used: ... process output:`,
  `fatal: couldn't find remote ref refs/notes/mx_metadata`,
].join("\n");

test("a fetch running across a range edge is listed with its real end, marked", () => {
  const u = fetches(edgeLog, { until: "2026-12-10 12:38" }).fetches;
  assert.deepEqual(u.map((f) => [f.start, f.end, f.ok, f.edge]), [["2026-12-10 12:37:59.5000", "2026-12-10 12:38:00.4000", true, "ended after --until"]]);
  const s = fetches(edgeLog, { since: "2026-12-10 12:38" }).fetches;
  assert.deepEqual(s.map((f) => [f.start, f.edge]), [["2026-12-10 12:37:59.5000", "started before --since"], ["2026-12-10 12:38:30.0000", null], ["2026-12-10 12:40:00.0000", null]]);
});

test("a fetch with no end line from before the range is left out once a later one started", () => {
  const cut = `2026-12-10 12:30:00.0000 ${R} <z>: Git process started. command used: -c http.extraHeader=Fetch-Mode:automatic fetch origin\n${edgeLog}`;
  assert.deepEqual(fetches(cut, { since: "2026-12-10 12:38:10" }).fetches.map((f) => f.start), ["2026-12-10 12:38:30.0000", "2026-12-10 12:40:00.0000"]);
  assert.equal(fetches(cut).fetches[0].fatal, "no end line in the log", "with no range it is still listed");
});

test("the range is compared as times, not text", () => {
  // "12:38:5" sorts after "12:38:30" as text; as a time it is before it
  const r = fetches(edgeLog, { since: "2026-12-10T12:38:05", until: "2026-12-10 12:39" }).fetches;
  assert.deepEqual(r.map((f) => f.start), ["2026-12-10 12:38:30.0000"]);
  assert.throws(() => fetches(edgeLog, { since: "yesterday" }), /--since\/--until/);
});

test("a fatal: on a line of its own after the failure line is the reason", () => {
  assert.equal(fetches(edgeLog).fetches.at(-1).fatal, "couldn't find remote ref refs/notes/mx_metadata");
});
