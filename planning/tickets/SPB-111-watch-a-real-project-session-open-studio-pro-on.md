---
id: SPB-111
title: Watch a real project session open Studio Pro on demand (2.26.0)
type: task
status: cancelled
priority: P3
epic: 
estimate: S
assignee: josh
labels: [suite, launch]
depends_on: []
requested_by: josh
---

# SPB-111 — Watch a real project session open Studio Pro on demand (2.26.0)

## Context

From SPB-107 (2026-12-10): 2.26.0 stops sessions opening Studio Pro at start. The hook messages, the ToolSearch safety net and the tests are proven, but nobody has yet watched a real project session follow the rule: stay closed for planning or docs, and start the launch once a Gate 1 reads the model or a plan that changes it is approved. Check it on the first project session after that project takes 2.26.0, and record what it did. If it opens too late or not at all, tighten the core rule or the session-start message.

## Acceptance criteria

- [ ] A real project session on 2.26.0 that does planning or docs only leaves Studio Pro closed
- [ ] A real project session whose work needs the model starts the launch as soon as that is clear, and connects after `Open.`
- [ ] What it did is recorded here; any gap is fixed or ticketed

## Notes

Cancelled 2026-12-17: Josh dropped the tickets that only test something already built. The live check described here was not done.
