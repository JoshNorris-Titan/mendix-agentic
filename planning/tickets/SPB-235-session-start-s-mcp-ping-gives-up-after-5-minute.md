---
id: SPB-235
title: "Session start's MCP ping gives up after 5 minutes while a launch can take 26"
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

# SPB-235 — Session start's MCP ping gives up after 5 minutes while a launch can take 26

## Context

From the 2.38.0 notes review (2026-12-18). hooks/open-on-start.mjs:154 (the connect text, used at :159 and :170, also when another launch is already running) tells the session to ping every 20 s for up to 5 minutes. Since 2.38.0 (SPB-227) a launch can take up to about 26 minutes (2 min launch lock + up to 15 min lock wait + 4 min MCP + checks). A session can give up on a launch that is still working. Size the ping window from the launch's own budget (launch.lockWaitMinutes), with a test.

## Acceptance criteria

- [x] Session start's wait window is sized from the launch's own budget (revive's reopen steps with the project's launch.lockWaitMinutes), not a fixed 5 minutes; another launch already running gets the longest window.
- [x] The session waits with one background command, `open-on-start.mjs --wait-for-app <port> <minutes>`, which pings, pauses 20 s after each miss, and ends when the app answers or the window runs out.
- [x] `--wait-for-app` takes only a whole port from 1 to 65535 and whole minutes from 1 to 60; anything else exits 2 with its usage.
- [x] The messages say what the command does (a 20 s pause after each ping with no answer), and the hook's tests pass.

## Notes

**Close-out (2026-12-18)**

- Criterion 1: `plugins/mendix-agentic/hooks/open-on-start.mjs:188` (pingMinutes). `planning/reviews/SPB-235-evidence/round3-open-on-start.txt`: "the session pings for the launch's whole budget, sized from the project's launch.lockWaitMinutes" and "session start tells a closed app's session the project's own ping window" pass; the test at `plugins/mendix-agentic/test/open-on-start.test.mjs:327-329` checks the own window and the longest one for a launch already running.
- Criterion 2: `round3-open-on-start.txt` "--wait-for-app pings, pausing 20 s after each miss, until the app answers or the window runs out" passes (40.7 s, real pings). `open-on-start.mjs:199` (waitCommand).
- Criterion 3: test at `open-on-start.test.mjs:363-365` (bad arguments exit 2 with "Usage: open-on-start.mjs --wait-for-app <port 1-65535> <minutes 1-60>"), inside the passing test above; commit 1f8b2c0b.
- Criterion 4: `round3-open-on-start.txt` 28/28 pass, 0 fail. `round2-open-on-start-side-by-side-revive.txt` 69/69 with revive and side-by-side.
- Commits: d99be033, 80def2f3 (review round 1: one background command instead of about 90 pings), 1f8b2c0b (review round 2: argument checks, 20 s wording). Merged to main as 6464d4d0 (with SPB-233 and SPB-232; a conflict in guard-reviewers.mjs imports kept both sides).
- Review: 3 rounds. Round 1 met, with the ping cost raised (the session would have made about 90 tool calls); fixed with --wait-for-app. Round 2 met; round 3 added the argument checks (Infinity never ended, 70000 isn't a port, 0x1F read as 31) and the 20 s wording.
- Known limits: none written down.
