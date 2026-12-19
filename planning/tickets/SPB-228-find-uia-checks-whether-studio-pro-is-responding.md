---
id: SPB-228
title: Find-Uia checks whether Studio Pro is responding before and after each search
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

# SPB-228 — Find-Uia checks whether Studio Pro is responding before and after each search

## Context

From SPB-224/225 (2026-12-18). A busy or blocked Studio Pro window gives the managed UI Automation client empty or partial answers (6 of 9 elements after 41 s in SPB-225's probe), not a timeout. SPB-224 added a user32 IsHungAppWindow check to sign-in-box.ps1 only. Putting the same check before and after each Find-Uia search would turn a busy window into the named UiaGaveUpException for every script. UIA3 (SPB-225) stays the route only if a real slow query shows up on a live Studio Pro again.

## Acceptance criteria

- [x] Every Find-Uia search asks Windows (IsHungAppWindow) whether the searched process is responding, before and after the search, reading the process from the runtime id or a ProcessId condition, never through the window.
- [x] A search that starts while Studio Pro isn't responding waits (up to 300 s by default) and then finds what it looked for, instead of failing at once.
- [x] A window that stays unresponsive past the wait ends in the named UiaGaveUpException with .Hung set; one-try callers (run-app.ps1 wait loop, close-app.ps1) are bounded at 75 s.
- [x] A Find-Uia inside another one's filter shares the outer search's deadline.
- [x] sign-in-box.ps1 uses the shared check, and a give-up there reads as a failed look with hung true, never "no box".
- [x] On a real idle Studio Pro 11.17.0 the check finds no unresponsive window and costs well under a millisecond a call; the plugin's tests pass.

## Notes

**Close-out (2026-12-18)**

- Criterion 1: `planning/reviews/SPB-228-evidence/round3-alone-uia-hung.txt`, test "Find-Uia's check reads the process from the runtime id and from a ProcessId condition, never through the window" passes (6/6 in the file). `probes.txt` shows why: a property read waits on a blocked window, GetRuntimeId answers at once.
- Criterion 2: `round3-probe-200s-window.txt` and `round3-probe-200s-tries1-default.txt`: a 200 s block, search started 7 s in, got all 3 elements at about 193 s, as base did. `round3-alone-uia-hung.txt` "a polling loop that starts while the window isn't responding waits it out" passes. `uia.ps1:117` sets `$UiaHungWaitSec = 300`.
- Criterion 3: `round3-probe-200s-window-bound75.txt`: with a 75 s bound the same block throws UiaGaveUpException at 75 235 ms. `round3-alone-uia-hung.txt` "gives up with UiaGaveUpException (Hung)" passes for the window, an element, the desktop by pid, a menu and a nested search.
- Criterion 4: `round3-probe-nested.txt`: the inner search gives up inside the outer 8 s budget (8171 ms total). `round3-alone-uia-hung.txt` nested-deadline test passes.
- Criterion 5: `round3-alone-sign-in-box.txt` 18/18 pass, including "Find-Uia giving up on a Studio Pro that isn't responding, during the look → failed with hung: true".
- Criterion 6: `round3-live-1117.txt`: Studio Pro 11.17.0 (ameristar-1117, pid 17980) idle 60 s, `[UiaHung]::Count = 0` at every read (0.15-4 ms), Find-TopMenu 'File' 39-214 ms against base 37-147 ms, then closed. `round3-alone-uia-find.txt` 26/26, `round3-three-together.txt` 50/50, `round2-full-suite-but-screen-demo-live.txt` 1007 pass 0 fail 6 skipped, `round2-screen-demo-live.txt` 27/27.
- Commits: a013a8fc (check), 7ae4f701 (review round 1: wait while hung), 945700fa (review round 2: 300 s, 75 s one-try callers, shared nested deadline). Merged to main as c00556ab.
- Review: 3 rounds. Round 1 found a regression: every polling loop (Wait-Dialog, after Commit and Push, sp-merge) failed at once on a hung window where it used to wait; plus a sign-in-box test race and the hung flag. Fixed by waiting while hung. Round 2: met with reservations; a busy window over 150 s failed sooner than base, the hung wait ignored -tries, nested searches got fresh budgets. Fixed in round 3 (300 s bound, one-try callers at 75 s, shared deadline, docs, a live idle 11.17 check). The orchestrator re-checked the round 3 probe outputs and merged.
- Known limits (written in `plugins/mendix-agentic/skills/studio-pro-authoring/reference/tested-limits.md:61`): a search against a Studio Pro busy longer than 300 s now gives up where it used to wait; a complete answer is thrown away if Studio Pro stops responding just after the search and stays so past the bound; Windows only calls a window hung after 5 s without messages; an element whose runtime id doesn't give the process, searched without a ProcessId condition (or with one only inside Or/Not), is not checked. Untested on a real busy Studio Pro.
