---
id: SPB-256
title: "open-on-start's session-start launch takes the machine-wide input lock"
type: bug
status: done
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
- [x] Shipped as a suite release with a CHANGELOG entry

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

2026-11-08, security review round 1 fixes (no-context reviewer):
- Injection: locked-launch.mjs quoted paths into the PowerShell text with '...', but PowerShell also ends a quoted
  string at U+2018-U+201B, so a workspace like "C:/x/Josh’; Write-Output 'INJECTED'; ’" ran code (and revive's reopen
  had used plain -File arguments before). The script text is now fixed: the input-lock script, launcher, workspace and
  a test lock name reach it as environment variables (MENDIX_LOCKED_LAUNCH_*). API: `lockedLaunch(launcher, ws)` returns
  `{ args, env }`. revive's closeScript quoting doubles curly single quotes too.
- OPEN_ON_START_INPUT_LOCK_NAME is honoured only with NODE_TEST_CONTEXT set and only for a
  Global\agentic-input-test-... name; lockedLaunch throws on any other lockName.
- revive's reopen timeout went from 210 s to 12 min (REOPEN_TIMEOUT_MS), beyond the launcher's own waits (5 + 4 min), so
  it isn't killed while holding the lock. open-studio-pro's SKILL now says to run revive in the background (up to about
  15 minutes). mendix-starter's scaffold-model-structure still says "a 10-minute command timeout": left for a starter
  release (a timeout there kills at worst the node process; a killed PowerShell leaves the mutex abandoned, which the
  next taker takes over).
- Tests: curly-quote workspaces ("Josh’s App", the injection string, all four curly quotes) reach a stand-in launcher
  byte for byte with nothing else run; the script holds no path; lockName validation; the env gate; closeScript's
  quoting read back by PowerShell. Full suite: 478 tests, 476 passed in the full run; the 2 that failed were timing checks under load (phase-exit within-seconds, SPB-253's known flake, and suite-version-review 2.1's pipe-gap timing) and both files pass 34/34 when run alone.

2026-11-08, security review round 2 fixes:
- revive (outside hands-off runs) now closes and reopens in one PowerShell process under one hold of the lock
  (locked-launch.mjs closePid), so another agent can't take it in between; the hands-off route still lets go between
  closeStudioPro and open-app.ps1 (known limit, in the SKILL, revive's header and the test header).
- Exit 3 is reserved for "another agent holds the lock": a launcher's own 3, 4 or 5 becomes 1.
- OPEN_ON_START_LAUNCHER is honoured only under the test runner and only for a .ps1 in the OS temp folder; LAUNCHER is
  no longer exported. NODE_TEST_CONTEXT can be set by any process: known limit.
- launchCommand single-quotes the paths for Bash (' as '\''), so $( ), backticks and $NAME in a folder name stay as
  written (test runs it through bash with printf).
- mendix-starter's scaffold-model-structure now runs revive in the background and waits for it (no 10-minute timeout).
- Full suite: 488 tests, 488 pass.

2026-11-08, released: merged as f3a3c56 (twins/2026-11-08, after two no-context security review rounds), bumped in
5b4e855 "Release mendix-agentic 1.26.0 and mendix-starter 1.4.2" with CHANGELOG entries; tags mendix-agentic--v1.26.0 and
mendix-starter--v1.4.2; `release` moved to 5b4e855; full suite on main 488/488. The release took the new release lock
(.claude/state/release.lock) before the merge and removed it after the tags were pushed. `git ls-remote origin`:
main, release, and both tags (peeled) at 5b4e855b8cb3d03c7e55f586fbd759daefc561f9. studio-agentic SAG-201 is told the id and
release through this session's report to the orchestrator (this session may not edit studio-agentic).
Follow-up filed: SPB-263. The hands-off revive gap stays under SPB-259 (note added there).
