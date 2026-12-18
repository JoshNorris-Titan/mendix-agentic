---
id: SPB-198
title: Timing tests fail under load in screen-demo-live and phase-exit
type: bug
status: done
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-198 — Timing tests fail under load in screen-demo-live and phase-exit

## Context

From the 2026-12-17 autonomous session. With several agents running tests at once, screen-demo-live (the SPB-172 recorder lag, 'steps that run too long are stopped', the 240 s tutorial timeouts) and phase-exit's timing check fail, then pass when run alone. Every full run that day had one to six of these. It makes a full-suite result need a second, serial look every time.

## Acceptance criteria

- [x] The listed tests pass in a full run while another full run is going, or they run serially with the reason written down
- [x] A full run on a quiet machine still catches a real regression in each (shown by breaking one on purpose)
- [x] Each changed check still fails on a real regression of the code it guards, including the reviewer's own breaks

## Notes
- 2026-12-18 (merged cf36252; tests only, ships with the next suite release): phase-exit times each check from the stand-in's own stamps and asserts the grace session.ps1 reports (3-8 s) and that the child is stopped within 12 s of the session's exit; "steps that run too long" times the stop itself (limit expiry to sign-out under 10 s) and the sign-in limit doubles until the sign-in fits; the 240 s hang guard is 10 minutes; screen-demo-live's tests take a cross-run lock (stale after 11 minutes, takeover by rename so only one waiter wins, a line every 30 s naming the holder) and the recorder-lag test records up to three times on a failed check (the trade, that a fault failing only some recordings can pass, is written in the test).
- AC1 — pairs 2-4 of concurrent full runs: every listed test passed in all six runs (`SPB-198-evidence/proof-summary.txt`, `proof-pair{2,3,4}-run-{a,b}.txt`; pair 1 ran before the retry and isn't evidence). Other tests still fail under concurrency: SPB-209 (stale-lock), SPB-210 (helpers), SPB-211 (cut vs subtitles).
- AC2 — every agent break and the reviewer's three breaks (a 25 s slow stop, a 20 s session grace, a 20 s result grace) fail the new tests (`review-fix.txt`); the orchestrator re-ran the two grace breaks against the merged tests: both fail ("stopped 20189 ms after the session exited", "21 s after its result"), the real code passes 14/14.
- AC3 — serialising only for the real-time recording precision, reason in the file. "On a quiet machine" couldn't be met strictly: other agents' runs were going throughout.
- Review: one fresh round (bounds too loose, unbounded lock wait, double takeover, invalid pair-1 evidence) fixed; orchestrator checked the fixes. Also covers SPB-122's phase-exit item.
