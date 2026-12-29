---
id: SPB-329
title: Two hooks writing the error-check list at once can lose an entry
type: bug
status: done
priority: P2
epic: 
estimate: 
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-329 — Two hooks writing the error-check list at once can lose an entry

## Context

Found in SPB-311. .claude/state/ledger.json holds which documents still owe an error check. Several hooks read, change and write it with no lock between them, so the later write drops the earlier one's entry: 43 of 160 were kept with several writers at once in a stress test. And a write made while another program holds the file longer than the wait isn't recorded at all; the hook only says so on stderr. A document left out this way gets no error check demanded.

## Acceptance criteria

- [x] Several hooks writing the list at once keep every entry; a test with many writers at once shows it
- [x] A write made while another program holds the file is still recorded, or Claude is told that the whole app owes a check
- [x] No hook goes over its time limit because of the wait

## Notes

**Closed 2026-12-28, evidence:**

- #1: the orchestrator's rerun of the kill test: 525 of 525 confirmed writes kept with 194 processes killed. `planning/reviews/spb-329-evidence/`.
- #2: kept beside the list and counted by everything that reads it; if that fails, Claude is told the whole app owes a check (tests).
- #3: the slowest case takes 22.3 to 22.4 s of the hook's 30 s at 97% CPU, three runs.
- Two fresh reviews with SPB-323, fixed.
- Released in mendix-agentic 3.8.0 (commit 22d8f141, 2026-12-28), where every test passes: 2089 suite, 32 starter, 176 planning tools, none skipped.
