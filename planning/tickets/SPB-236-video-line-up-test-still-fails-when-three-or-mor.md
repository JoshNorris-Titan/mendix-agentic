---
id: SPB-236
title: Video line-up test still fails when three or more full test runs share a machine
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

# SPB-236 — Video line-up test still fails when three or more full test runs share a machine

## Context

From SPB-232 (2026-12-18). screen-demo-live 'the cut video lines up with the subtitles' now records up to three times when only its mean offset misses, under the same 0.05 s limit. Under sustained load (three or more full runs on the box) Playwright's recorder lag drifts 0.05-0.11 s late in every recording (planning/reviews/SPB-232-evidence/full-suite.txt: 0.111 then 0.081 s; forced-retry-scratch.txt: 0.074 s). Options: re-measure the recorder lag next to each step in demo-lib, or have the test wait while other full runs hold the machine. The limit itself must not be loosened, and demo videos must never get longer.

## Acceptance criteria

- [ ] 

## Notes
