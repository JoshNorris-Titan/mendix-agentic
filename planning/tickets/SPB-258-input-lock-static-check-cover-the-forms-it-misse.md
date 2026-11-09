---
id: SPB-258
title: Input-lock static check — cover the forms it misses, or replace it with a UI entry-point registry
type: task
status: in-progress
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

- [ ] The choice (widen the static check, or a UI entry-point registry) is made and the reason recorded in Notes
- [ ] Each form in the test file's "Known limits" list is either caught (a test case that fails on a sample script driving Studio Pro that way before the lock, and passes once the lock comes first) or explicitly listed as out of scope in Notes with the reason
- [ ] .mjs scripts that drive Studio Pro (at least skills/open-studio-pro/scripts/revive.mjs and hooks/open-on-start.mjs) are covered by the check or registry, not only by their own one-off tests
- [ ] The "Known limits" header in input-lock.test.mjs is updated to match what the check still misses
- [ ] The suite's tests pass, and the change ships in a mendix-agentic release; studio-agentic SAG-139 is told the id and release

## Notes

2026-11-07, filed from studio-agentic's board close-out of SAG-152 (Josh's pre-approval). Related: SPB-256 (open-on-start's --launch path not taking the lock), which an .mjs-aware check would have caught.
