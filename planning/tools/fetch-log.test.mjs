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
    ["2026-12-10 12:40:00.0000", null, null, null, "no end line in the range"],
  ]);
  assert.equal(r.fetches[0].notes, true);
});

test("--since and --until keep only the fetches in the range", () => {
  const r = fetches(log, { since: "2026-12-10 12:35", until: "2026-12-10 12:38" });
  assert.deepEqual(r.fetches.map((f) => f.ok), [true]);
});
