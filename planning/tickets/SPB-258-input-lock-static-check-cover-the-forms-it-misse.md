---
id: SPB-258
title: Input-lock static check — cover the forms it misses, or replace it with a UI entry-point registry
type: task
status: done
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: [suite, ui]
depends_on: []
requested_by: 
---

# SPB-258 — Input-lock static check — cover the forms it misses, or replace it with a UI entry-point registry

## Context

Twin of studio-agentic SAG-139 (C:\Users\Josh\code\JoshNorris-Titan\studio-agentic, planning/tickets/SAG-139-*.md), which came from studio-agentic SAG-041's review round 2 and was to be filed here once the input lock merged. That happened at studio-agentic SAG-152: SPB-255 merged (d7f8d12) and shipped in 1.25.0 (9e2a7e3).

plugins/mendix-agentic/test/input-lock.test.mjs checks, by regex over script text, that every script under skills/autonomous/scripts/*.ps1 takes the input lock (Global\agentic-input) before its first call that drives Studio Pro. Its own header lists what it misses: [Windows.Forms.SendKeys]::Send (only SendWait is matched), SendInput, PostMessage / WM_CLOSE, ShowWindow / SetFocus, Start-Process / Stop-Process / taskkill on studiopro; helper calls that aren't at the start of a line (`if ($x) { Press $b }`, `$r = Invoke-Menu ...`); a '#' or '<#' inside a string, which it reads as a comment; lock calls inside strings or dead code, which still count; and .mjs scripts, which aren't scanned at all. A new or edited script that drives Studio Pro through one of these forms would pass the test without taking the lock, and could then type into Studio Pro while Josh or studio-agentic's AI Studio driver is using the mouse and keyboard.

The open question (as in SAG-139) is whether to widen the regex or to replace it with a registry: a declared list of UI entry points that each must take the lock, checked by the test, so coverage doesn't depend on recognising every call form.

## Acceptance criteria

- [x] The choice (widen the static check, or a UI entry-point registry) is made and the reason recorded in Notes
- [x] Each form in the test file's "Known limits" list is either caught (a test case that fails on a sample script driving Studio Pro that way before the lock, and passes once the lock comes first) or explicitly listed as out of scope in Notes with the reason
- [x] .mjs scripts that drive Studio Pro (at least skills/open-studio-pro/scripts/revive.mjs and hooks/open-on-start.mjs) are covered by the check or registry, not only by their own one-off tests
- [x] The "Known limits" header in input-lock.test.mjs is updated to match what the check still misses
- [x] The suite's tests pass, and the change ships in a mendix-agentic release; studio-agentic SAG-139 is told the id and release

## Notes

2026-11-07, filed from studio-agentic's board close-out of SAG-152 (Josh's pre-approval). Related: SPB-256 (open-on-start's --launch path not taking the lock), which an .mjs-aware check would have caught.

2026-11-08, implemented on branch twins/2026-11-08 (commit ef55cd7), autonomous session under Josh's pre-approval
(twin of studio-agentic SAG-139). Merge and release wait for the orchestrator's no-context review.

**Decision: both, a wider check plus a registry, not one or the other.** A registry alone can't notice a new script that
drives Studio Pro but isn't listed, which is the failure the ticket worries about, so detection is still needed. A
wider regex alone leaves every unusual call form to chance. So the check now (1) reads every .ps1/.mjs/.js/.cjs file in
the plugin (not only skills/autonomous/scripts/*.ps1) for a widened set of drive forms, and (2) requires every file that
matches to be listed in REGISTRY with how it stays safe (entry: takes the lock itself, order-checked; locks-on-load;
library: main body drives nothing; node-entry: runs open-studio-pro.ps1 only through locked-launch.mjs and its built
PowerShell passes the order check; keyboard: Josh's own launcher, takes no lock by design; not-studio-pro: a kill aimed
at another process, with a proof string). A listed file that stops matching fails as stale. Two-way door: easy to
change later.

Known-limit forms, each now caught by a test case that fails before the lock and passes after it ("the rule's own
check ..." tests): `[Windows.Forms.SendKeys]::Send`, SendInput, PostMessage, SendMessage/WM_CLOSE, ShowWindow, SetFocus,
Start-Process of studiopro (literal path or a `$StudioPro`-style variable), Stop-Process (any case), taskkill, `.Kill()`,
helpers after `{`, `=` or `;`, and running open-studio-pro.ps1. A '#' or '<#' inside '...', "...", "$( )" or a
here-string is no longer read as a comment (string-aware scanner). Lock calls inside a string, a here-string, an
indented if or a scriptblock no longer count. .mjs files are scanned: revive.mjs and open-on-start.mjs are node-entry
listings, checked through their exported builders (closeScript, lockedLaunchScript). A mutation check (revive's reopen
put back to `-File OPEN`) failed the registry test as expected.

Out of scope, with reasons (listed in the test's header): a drive spelled at run time (Invoke-Expression, `& $cmd`,
reflection, COM, user32 calls the forms don't list), because no text check sees those; an unindented block body or
code after an unconditional exit, because judging that needs a parser; Start-Process of Studio Pro through a variable
with no "studio" on the line (kills always count); JavaScript trailing comments counting as code (a file then just
has to be listed); Python (the plugin's .py files read models and drive no UI); planning/tools/ (research tools, not
the plugin, as in 1.25.0).

Found by the new check and fixed here: revive.mjs's reopen ran open-studio-pro.ps1 unattended without the lock
(see SPB-256's notes).

Evidence: test/input-lock.test.mjs 15/15 pass; full suite 470/470.

2026-11-08, security review round 1 fixes (no-context reviewer):
- Listed files are still scanned: keyboard and not-studio-pro listings now name the lines allowed to drive, and any
  other driving line in the file fails (e.g. `Stop-Process -Name studiopro -Force` added to session.ps1).
- node-entry listings parse calls instead of lines: every call whose first argument is a "powershell"/"pwsh" literal is
  read whole (across lines, comments blanked) and must match one of the listed call patterns, and the launcher's
  variable may appear only in its definition, inside those calls, or as lockedLaunch's first argument. Tests show a
  call split across lines, an alias variable, -Command, and "-WhatIf" only in a comment each fail.
- Order check: a script's own functions that drive (to a fixed point) count as drives when called before the lock;
  new forms: spps / kill / start / saps / ii aliases, Invoke-Item, `& '...studiopro.exe'`, `return <helper>`, and
  launch-core's Set-VersionPort. Each has a before-and-after case (from the reviewer's probe-check.mjs).
- guard-git.mjs is now listed (its program-name list holds "invoke-item").
- Known limits header updated: functions of other files (except launch-core's two and the UI helpers), a new drive on
  an allowed line, PowerShell calls whose program name comes from a variable, plus the earlier ones.
- Full suite: 478 tests, 476 passed in the full run; the 2 that failed were timing checks under load (phase-exit within-seconds, SPB-253's known flake, and suite-version-review 2.1's pipe-gap timing) and both files pass 34/34 when run alone.

2026-11-08, security review round 2 fixes:
- node-entry listings: the normal drive scan runs over the whole file outside the exact allowed spans (the listed
  calls, lockedLaunch calls, named functions whose PowerShell is order-checked, the launcher's definition line and a
  named message line), so text handed to an allowed PowerShell call (a `ps` string with Stop-Process) and an appended
  cmd.exe call running the launcher both fail; call patterns are pinned to the whole call; every lockedLaunch call
  must match a listed shape (no extra lockName). Mutations from the reviewer's m1 and m10, a lockName and an extra
  option each fail.
- New forms: importing LAUNCHER, Node spawning a studiopro path or a variable named like it, `cmd /c start`,
  process.kill other than signal 0, [Diagnostics.Process]::Start of Studio Pro, Invoke-CimMethod / Invoke-WmiMethod /
  Terminate. Scanned types now include .psm1, .ts, .cmd, .bat and .vbs. The reviewer's m2 files are tests.
- locked-launch.mjs is listed as a builder (runs nothing; its PowerShell, close step included, is order-checked).
- The Known limits header lists what is still missed (run-time names, other files' functions, unindented blocks,
  Start-Process through an unnamed variable, drives on an allowed line, JavaScript trailing comments, NODE_TEST_CONTEXT
  being settable, the hands-off revive gap).
- Full suite: 488 tests, 488 pass.

2026-11-08, released: merged as f3a3c56 (twins/2026-11-08, after two no-context security review rounds), bumped in
5b4e855 "Release mendix-agentic 1.26.0 and mendix-starter 1.4.2" with CHANGELOG entries; tags mendix-agentic--v1.26.0 and
mendix-starter--v1.4.2; `release` moved to 5b4e855; full suite on main 488/488. The release took the new release lock
(.claude/state/release.lock) before the merge and removed it after the tags were pushed. `git ls-remote origin`:
main, release, and both tags (peeled) at 5b4e855b8cb3d03c7e55f586fbd759daefc561f9. studio-agentic SAG-139 is told the id and
release through this session's report to the orchestrator (this session may not edit studio-agentic).
