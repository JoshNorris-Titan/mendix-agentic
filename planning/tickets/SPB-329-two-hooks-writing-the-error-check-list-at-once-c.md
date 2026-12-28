---
id: SPB-329
title: Two hooks writing the error-check list at once can lose an entry
type: bug
status: in-progress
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

- [ ] Several hooks writing the list at once keep every entry; a test with many writers at once shows it
- [ ] A write made while another program holds the file is still recorded, or Claude is told that the whole app owes a check
- [ ] No hook goes over its time limit because of the wait

## Notes
