---
id: SPB-236
title: Video line-up test still fails when three or more full test runs share a machine
type: bug
status: in-progress
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-236 — Video line-up test still fails when three or more full test runs share a machine

## Context

From SPB-232 (2026-12-18). screen-demo-live 'the cut video lines up with the subtitles' now records up to three times when only its mean offset misses, under the same 0.05 s limit. Under sustained load (three or more full runs on the box) Playwright's recorder lag drifts 0.05-0.11 s late in every recording (planning/reviews/SPB-232-evidence/full-suite.txt: 0.111 then 0.081 s; forced-retry-scratch.txt: 0.074 s). Options: re-measure the recorder lag next to each step in demo-lib, or have the test wait while other full runs hold the machine. The limit itself must not be loosened, and demo videos must never get longer.

## Acceptance criteria

- [x] The root cause is measured and written down: Playwright 1.61's recorder places frames from the stamp before, so under load the picture slips later around page changes; the suite's screencast capture is not affected. The screen-demo docs say so.
- [x] The line-up test, holding screen-demo-live's lock, waits while other test runs' files are going (first up to 45 minutes, then before each retry), and runs never wait on each other (other runners and a queued screen-demo-live are not counted).
- [x] Every wait ends by its limit; the process listing is asynchronous, a failed listing is retried, a dead runner's files are not counted, and a run recorded under load says so.
- [x] The 0.05 s limit is unchanged and demo-lib is untouched, so no demo video gets longer.
- [x] The full suite passes when started together with two other full runs.

## Notes

**Close-out (2026-12-18)**

- Criterion 1: `planning/reviews/SPB-236-evidence/twin-recorder-vs-screencast.txt` (recorder and screencast on the same page: the recorder moves at a navigation, the screencast stays on the clock) and `probe-under-load.txt` (six recordings beside three full runs: 0.04-0.10 s before the sign-in, still 0.28-0.52 s off after the title card's correction). `README.txt` says what each file shows. Docs: `plugins/mendix-agentic/skills/screen-demo/SKILL.md` and `reference/writing-a-demo.md` (in merge 2889ee1e).
- Criterion 2: `round3-lineup-with-3-other-runs.txt` (and rounds 1-2): the test logs "waiting for other test runs to finish 15 file(s) before recording (SPB-236)" for about 16 minutes, then records and passes. `round4-full-suite-with-2-other-full-runs.txt`: "other runs' test files: a runner, this run's own files and another screen-demo-live are not counted" passes.
- Criterion 3: `review2-present-docs-and-listing.txt`: screen-demo-present and screen-demo-docs 22/22, including a wait ending at 2005 ms for a 2000 ms limit, a listing that never answers ending "unknown" at 1007 ms, retried failed listings, dead runners not counted, and a 100 ms timer firing 6 times during a real listing (0 times around the old synchronous one). `review1-present-docs-and-deadline.txt` 21/21.
- Criterion 4: `plugins/mendix-agentic/test/screen-demo-live.test.mjs:865` and `:872` (the 0.05 s check). `git diff --stat 4c153c16 2889ee1e` touches only the two docs, `test/other-runs-helpers.mjs`, `test/screen-demo-live.test.mjs` and `test/screen-demo-present.test.mjs`.
- Criterion 5: `round4-full-suite-with-2-other-full-runs.txt`: 1057 pass, 0 fail, 6 skipped, line-up -0.007 s (commit c1e357ff).
- Commits: c1e357ff, bb251118 (review round 1), 52a584e4 (review round 2). Merged to main as 2889ee1e.
- Review: 2 rounds (the cap). Round 1: waits had to end by their limit, a 45-minute first wait, docs matched to the evidence; fixed. Round 2: the listing blocked the lock heartbeat (synchronous), failed listings, dead runners, a per-recording under-load label; fixed. The orchestrator re-checked present and docs (22/22) and read the helper before merging.
- Known limits: the load rounds (1-4) ran code from before review 1; the current waits are proven by unit tests and short live listings only, not by another load round. The rounds show the test passes after it has waited, not while the load is running. A global --test-timeout shorter than the wait would fail the hook. `test/other-runs-helpers.mjs` names its own limits. Real demos made with Playwright's recorder on a busy machine still drift; that became SPB-240.
