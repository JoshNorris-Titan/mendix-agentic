---
id: SPB-256
title: "open-on-start's session-start launch takes the machine-wide input lock"
type: bug
status: in-review
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: [suite, ui]
depends_on: []
requested_by: 
---

# SPB-256 — open-on-start's session-start launch takes the machine-wide input lock

## Context

Found closing SPB-255 (1.25.0, 2026-11-07). SPB-255 made the hands-off Studio Pro scripts take the machine-wide input lock Global\agentic-input shared with studio-agentic, but 1.24.0's session-start open (hooks/open-on-start.mjs --launch, which runs skills/open-studio-pro/scripts/open-studio-pro.ps1 unattended in the background) does not take it, so a session start can launch and focus Studio Pro while studio-agentic's AI Studio driver is clicking. Listed as a known limit in the 1.25.0 CHANGELOG. SPB-255 left open-studio-pro.ps1 out because Josh runs it himself at the keyboard; the background launch is not at the keyboard.

## Acceptance criteria

- [x] open-on-start.mjs --launch takes Global\agentic-input (input-lock.ps1) before the launcher opens or focuses Studio Pro, and releases it in a finally however the launch ends
- [x] While another agent holds the lock, the launch opens nothing and the session is told why (a test with a test mutex name)
- [x] Josh's own /open-studio-pro run at the keyboard is unchanged
- [ ] Shipped as a suite release with a CHANGELOG entry

## Notes

2026-11-08, implemented on branch twins/2026-11-08 (commit ef55cd7), autonomous session under Josh's pre-approval
(twin of studio-agentic SAG-201). Merge and release wait for the orchestrator's no-context review.

- New skills/open-studio-pro/scripts/locked-launch.mjs builds one PowerShell process that dot-sources input-lock.ps1,
  takes the lock with Assert-UiInputLock (now or a refusal, never a wait), runs open-studio-pro.ps1 in the same thread
  with `&`, passes on its exit code, and releases the lock in `finally { Exit-UiInputLock }`. While another agent holds
  the lock it prints "Not opening Studio Pro: another agent is using the mouse and keyboard ..." and exits 3 before the
  launcher starts.
- open-on-start.mjs --launch runs the launcher through it (the version launch lock is still taken first and dropped
  after); on exit 3 it adds "<app> was not opened. Once the other agent has finished, /open-studio-pro opens it." to the
  console and log. The session's launch instructions say what to tell Josh in that case. The hook's -WhatIf dry run
  still runs the launcher directly (read-only). OPEN_ON_START_INPUT_LOCK_NAME (tests only) gives a test mutex.
- Same gap found and closed in revive.mjs's reopen (non-hands-off route): it ran open-studio-pro.ps1 unattended without
  the lock after its locked close step. It now runs through locked-launch.mjs and, if refused, says so and exits 1.
- open-studio-pro.ps1 is unchanged, and the skill still runs it directly, so Josh's /open-studio-pro takes no lock.
- Evidence (test/open-on-start.test.mjs, 18/18 pass; full suite 470/470): "--launch while another agent holds the input
  lock: the launcher never runs, exit 3, and it says why" (a windowless PowerShell holds a test mutex; the stand-in
  launcher's marker file is never written); "--launch with the input lock free: the launcher runs holding it, and it is
  released however the launch ends" (ends normally, refused with exit 1, and throwing; the stand-in records
  `held=True` from Test-InputLock, and the mutex reads `free`, not held or abandoned, afterwards); "Josh's own
  /open-studio-pro is unchanged"; the script-order test. Every existing launch test now uses a test mutex, never the
  real Global\agentic-input.
