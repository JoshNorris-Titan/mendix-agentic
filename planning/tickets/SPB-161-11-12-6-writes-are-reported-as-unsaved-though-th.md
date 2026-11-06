---
id: SPB-161
title: 11.12.6 writes are reported as unsaved though they are on disk
type: bug
status: in-review
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: SPB-114 run
---

# SPB-161 — 11.12.6 writes are reported as unsaved though they are on disk

## Context

Found on SPB-114 (2026-11-04). On a fresh 11.12.6 app, after ped_create_module the suite's after-tool hook said 'Written since Josh's last save (live in Studio Pro, not on disk)', and a session told Josh to press Ctrl+S. But tested-limits.md says writes save themselves on 11.12.6, and the constant written over the connection was found in mprcontents/ straight away. The message (hooks/after-tool.mjs:88) is wrong on versions where writes save themselves, and it sends Josh on needless saves.

## Acceptance criteria

- [x] On tested versions that save each write themselves (11.12.6, 11.15.x) the after-write note and session-start line no longer say "Written since Josh's last save"
- [x] Older or untested versions, or no studioProVersion, keep the note
- [x] studio-pro-authoring/SKILL.md says which versions save by themselves

## Notes

Evidence 2026-11-05: merged (876ac83, 93fe83a, 6fd2bfd, review fix f5ec921). writesSaveThemselves() in hooks/lib.mjs: true only for 11.12.6 / 11.15.x, null for untested. hooks.test.mjs runs ped_create_module with the .mpr time in the past per version (fails without the fix). Fresh-context review flagged untested versions being trusted; fixed. Suite 293/293 (planning/reviews/spb-161-evidence/suite-and-starter-tests-2.txt).
