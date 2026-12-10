---
id: SPB-102
title: "Decide: allow WebSearch in kickoff's tool list for hands-off runs"
type: spike
status: done
priority: P3
epic: 
estimate: S
assignee: josh
labels: [decision, for-josh]
depends_on: []
requested_by: 
---

# SPB-102 — Decide: allow WebSearch in kickoff's tool list for hands-off runs

## Context

From SPB-084 (2026-12-10): kickoff's --allowedTools is a run's only grant and doesn't include WebSearch (WebFetch is absent in -p). A run that needs a web lookup is refused and parks. Josh decides whether to add WebSearch to kickoff's $allowed (workspace-trust.test.mjs pins the list).

## Acceptance criteria

- [x] Josh decides whether hands-off runs may use WebSearch
- [x] The change is filed as its own ticket

## Notes

2026-12-10, Josh: "websearch is good." Hands-off runs may use WebSearch; add it to kickoff's allowed tools. Filed as SPB-104.
Close-out: Josh's decision in chat on 2026-12-10 is the evidence; finish.js review found nothing to cancel or defer and no decision records.
