---
id: SPB-119
title: "Investigate studio-box's 0x1A MEMORY_MANAGEMENT blue screens"
type: bug
status: cancelled
priority: P2
epic: 
estimate: 
assignee: josh
labels: [studio-box, hardware]
depends_on: []
requested_by: 
---

# SPB-119 — Investigate studio-box's 0x1A MEMORY_MANAGEMENT blue screens

## Context

studio-box crashed with bugcheck 0x1A (MEMORY_MANAGEMENT, 0x41792) three times on 2026-12-09 23:50, 2026-12-10 11:10 and 12:28; minidumps in C:\WINDOWS\Minidump. A memory diagnostic restart was made 2026-12-10 13:02 but no result is logged. Until fixed, one Studio Pro at a time there (memory note studio-box-crashes). Hardware work needs Josh. Source: planning/reviews/orchestration-2026-12-10.md (2026-12-11).

## Acceptance criteria

- [ ] The memory-test result is found or a fresh one is run, and recorded in Notes
- [ ] The minidumps are read (driver or module named) and recorded
- [ ] Josh decides the fix (RAM swap, driver, BIOS); after it, studio-box runs a normal load (two Studio Pros) for a day without a 0x1A, or the limit stays and is said so

## Notes
- 2026-12-11 ~11:27: 4th crash, same bugcheck 0x1A (0x41792), dump C:\WINDOWS\Minidump\121126-12078-01.dmp, about 30 s into a full `node --test` run with NO Studio Pro open and ~7.5 GB in use (C:\ProgramData\memlog and planning/reviews/load-test-2026-12-11/). So not memory exhaustion: points at faulty RAM or memory hardware, hit at moderate load. The crash zeroed files mid-write (main's git ref, the index, a just-created worktree's 428 files): repaired from git.
- 2026-12-11: dropped by Josh. No crash since one RAM stick was pulled at 11:47 (box now 1x8 GB), through two full test suites and three Studio Pros at once.
