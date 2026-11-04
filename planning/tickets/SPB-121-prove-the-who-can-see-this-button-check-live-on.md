---
id: SPB-121
title: Prove the who-can-see-this-button check live on a real screen ticket
type: task
status: backlog
priority: P2
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: [SPB-105]
requested_by: 
---

# SPB-121 — Prove the who-can-see-this-button check live on a real screen ticket

## Context

SPB-105 built role-visibility.mjs (Gate 6) and the hook that records each written page's gates from the last build. It was shown on a real build (WebCoQuote proof copy) and in tests, but never compared after a save and run, because the throwaway has security off and the proof copy needs its database set up to run. Trigger: the first real screen ticket on a project with security on (Titan Time, WebCoQuote, Brookfield). Josh chose this on reviews/spb-105-evidence.html, 2026-11-03.

## Acceptance criteria

- [ ] On a real screen ticket, after Josh saves and runs, `role-visibility.mjs check` compares every written page and its output is quoted at Gate 6
- [ ] If the change moved who can see a widget, the check reported it; if not, a deliberate test change (a button's flow switched to one with other roles, then put back) shows it go red

## Notes
