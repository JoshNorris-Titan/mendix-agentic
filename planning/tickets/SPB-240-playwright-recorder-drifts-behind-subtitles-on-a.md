---
id: SPB-240
title: Playwright recorder drifts behind subtitles on a busy machine in real demos
type: spike
status: in-progress
priority: P3
epic: 
estimate: M
assignee: josh
labels: [screen-demo]
depends_on: []
requested_by: 
---

# SPB-240 — Playwright recorder drifts behind subtitles on a busy machine in real demos

## Context

SPB-236 found Playwright 1.61.1's recorder drops misordered frames and then repeats the last frame over filled slots, so under load the video drifts 0.4-0.9 s behind the subtitles as the recording goes on. The default capture (screencast) is not affected; capture playwright and the fallback are. SPB-236 made the test wait for a quiet machine and documented the limit. Decide: warn when the end card's lag differs from the start card's, or drop or replace the fallback (for example with page.screencast frames that carry stamps). Demo videos must not get longer.

## Acceptance criteria

- [x] Decided: warn, not drop the fallback. When a video is made by Playwright's recorder (chosen, from the project's screenDemo.capture, or the fallback), demo-lib times the recorder's lag at the end card and, when it is more than 0.1 s off the measured start lag, adds a DRIFT line that gives the size, says the video is as recorded, and names where "playwright" came from and how to use the screencast instead.
- [x] The drift check runs only against a start lag that was measured, never the fixed RECORDER_LAG guess.
- [x] The end card's time is read from its own window to within 5 ms of the whole-video read.
- [x] Videos, their cut and their length are unchanged, and quiet recordings give no DRIFT line.
- [x] SKILL.md lists DRIFT, when it stays silent, and its known limits; the unit, docs and full test runs pass.

## Notes

**Close-out (2026-12-18)**

- Criterion 1: `planning/reviews/SPB-240-evidence/round3-fixture-runs.txt`, "busy (recordings)" with three other recorders plus 6 busy workers: runs 2 and 3 print "DRIFT: Playwright's recorder drifted during this recording: the end card is about 0.107 s later ..." and "... 0.171 s ..."; the load runs fire where the seen drift is 0.068 s and up and stay quiet at 0.004-0.007 s. Code: `plugins/mendix-agentic/skills/screen-demo/scripts/lib/capture.mjs:255` (DRIFT_LIMIT 0.1) and `:256` (recorderDrift).
- Criterion 2: `round3-unit-present.txt`: "the drift check runs only against a start lag that was measured, never the RECORDER_LAG guess (SPB-240)" passes.
- Criterion 3: `round3-seek-check.txt`: at 7.5, 7.51, 7.53 and 7.59 s the snapped window read equals the whole-video read (the unsnapped one was 0.01-0.03 s early). `round3-unit-present.txt`: "the end card's lag read from its window alone matches the whole video's read" passes.
- Criterion 4: `round3-fixture-runs.txt`: final code 12.2 s cut length in every run (load runs 12.12-12.24 s), against 12.2-12.24 s for the code before SPB-240 (bload1-3) under the same load; the 4 quiet runs give only "CHECKS OK". `git diff --stat c2c7dadf 8de19aef`: only SKILL.md, demo-lib.mjs, lib/capture.mjs and screen-demo-present.test.mjs change.
- Criterion 5: `plugins/mendix-agentic/skills/screen-demo/SKILL.md:260-266`. `round3-unit-present.txt` 20/20 (re-run by the orchestrator before merging), `round3-docs.txt` 3/3, `round3-suite-tests.txt` 1067 pass, 0 fail, 6 skipped.
- Commits: 0c6a5fe4, cf06482c (review round 1), 6608bc3f (review round 2). Merged to main as 8de19aef (a conflict in screen-demo-present.test.mjs with SPB-236 kept both).
- Review: 2 rounds (the cap). Round 1 found the start lag could be the 0.14 s guess and still be compared; the limit should be 0.1 s, not 0.05 s; the advice ignored the project's screenDemo.capture; wording and precision; a stale lastEndLag; no timeout on the end-card read. All fixed. Round 2 found the window read 0.01-0.03 s early when it didn't start on a frame, the 0.1 s evidence came from first-commit code (re-recorded in round 3), a fade-versus-settled timing bias of about +0.05 s, the advice when both option and project say playwright, and the end window's start. All fixed or written down. The orchestrator re-ran the unit file and checked the window read before merging.
- Known limits (`capture.mjs:248`, SKILL.md:266): the two ends are timed differently, so the figure reads 0.02-0.06 s high against what a viewer sees and the line can come at about 0.05 s of visible drift; not corrected, since the line only advises. A drift already there at the title card is not seen. Silent when the start lag wasn't measured or the end card wasn't found. The fallback still drifts; only the warning is new.
