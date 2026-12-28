---
id: SPB-308
title: Version questions nobody has tried yet
type: spike
status: done
priority: P3
epic: 
estimate: M
assignee: josh
labels: [versions]
depends_on: []
requested_by: 
---

# SPB-308 — Version questions nobody has tried yet

## Context

Left open by SPB-257 to SPB-260. Not known: making a full layout over the connection on 11.16; whether ped_update_document changes a page on 11.12 and 11.15; converting a flow in a Marketplace module on 11.18.0, whose menu showed no Convert; whether the starter's Java steps can use 11.16's and later Java actions; whether 11.15.0 and 11.17.0 can lose their looser rule for the connection's extra jobs (LOOSE_HANDLERS).

## Acceptance criteria

- [x] Each question has an answer from a run on a test app, in tested-limits.md
- [x] What can be simplified by the answers is, or has a ticket

## Notes
- **2026-12-28: released in 3.7.0 (0996f261).** Reviewed by fresh reviewers, findings fixed. Evidence in `planning/reviews/spb-308-evidence/` unless another place is named.
  - #1: all five questions answered from runs on test apps, in `tested-limits.md`.
  - #2: the special case for translation jobs is gone, and layouts from 11.16 are made directly. What is left has tickets: SPB-316 (the starter's Java actions), SPB-317 (page guard and role check), SPB-318 (title languages), SPB-319.
