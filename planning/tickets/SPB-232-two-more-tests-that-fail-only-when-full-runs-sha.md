---
id: SPB-232
title: Two more tests that fail only when full runs share a machine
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

# SPB-232 — Two more tests that fail only when full runs share a machine

## Context

From SPB-223 (2026-12-18), seen in one of two concurrent full runs (plus a third run waiting on the screen-demo lock), each passing alone: open-on-start '--launch while another agent holds the input lock' ('' !== 'True': the stand-in agent didn't hold the lock in time); screen-demo-live 'the cut video lines up with the subtitles' (Playwright mean 0.148 s off against a 0.05 s limit, with the lock held). The second could take a retry like SPB-198's recorder-lag test. Evidence: planning/reviews/SPB-223-evidence/pair1-run-a.txt, rerun-*.txt.

## Acceptance criteria

- [ ] 

## Notes
