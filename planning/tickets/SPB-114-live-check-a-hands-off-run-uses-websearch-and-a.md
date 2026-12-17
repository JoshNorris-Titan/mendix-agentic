---
id: SPB-114
title: "Live check — a hands-off run uses WebSearch and a hand session in a trusted workspace gets the project's allow list"
type: task
status: cancelled
priority: P3
epic: 
estimate: 
assignee: josh
labels: [suite, autonomous]
depends_on: []
requested_by: 
---

# SPB-114 — Live check — a hands-off run uses WebSearch and a hand session in a trusted workspace gets the project's allow list

## Context

Split from SPB-104 and SPB-105 (2.27.0): both were proven by tests and a scripted kickoff trust step (planning/reviews/spb-104-evidence/tests.txt, spb-105-evidence/round3-kickoff-trust-step.txt) but not live. SPB-104's 'a hands-off run makes a web search without being refused' and SPB-105's 'a hand session in a trusted workspace gets the project's allow list' were not run. Use a proof copy (throwaway or a project proof copy) on 2.27.0, never a real checkout.

## Acceptance criteria

- [ ] A hands-off run on a proof copy on 2.27.0 or later makes a WebSearch call that is not refused (transcript line in Notes)
- [ ] After kickoff trusted that workspace, an interactive `claude` session there runs a command from the project's `permissions.allow` without a permission prompt (evidence in Notes)
- [ ] Anything that didn't hold is fixed or ticketed

## Notes

Cancelled 2026-12-17: Josh dropped the tickets that only test something already built. The live check described here was not done.
