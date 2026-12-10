---
id: SPB-060
title: "Decide whether a hand session's model writes wait for the plan's approval"
type: spike
status: done
priority: P3
epic: 
estimate: S
assignee: josh
labels: [suite, autonomous, hand-session]
depends_on: []
requested_by: 
---

# SPB-060 — Decide whether a hand session's model writes wait for the plan's approval

## Context

Raised by the fresh review of SPB-057 (2026-11-19, suite 2.21.0). Since 2.21.0, a session Josh drives may make model-service writes (task queues, scheduled events, layouts, security, JSON structures) once Gate 1 is approved and the plan file is written. That was Josh's Gate 1 answer for SPB-057 ("First gate approved and plan written", over the stricter "also the plan's own approval").

The gap: in a project that keeps the plan stop (no `"plan"` in `workflow.skip`) and wasn't approved with auto-approve, Gate 2 writes the plan and stops for Josh's yes. The write gate already passes at that point, so a build could start before the plan is approved. MCP writes in a hand session aren't gated at all, so this only matters for the model-service scripts.

Trigger to decide: the first project that keeps the plan stop and wants model-service writes held until the plan is approved, or Josh asking for it.

## Acceptance criteria

- [x] Josh decides: keep as is, or hold model-service writes in a hand session until the plan is approved, when the project keeps the plan stop and Gate 1 wasn't auto-approve
- [x] Not needed (kept as is). If held: how a hand session's plan approval is recorded (the plan's Status line, or a new record), filed as its own ticket with criteria

## Notes

2026-12-10, Josh: "060 keep as is." A hand session's model-service writes stay allowed once Gate 1 is approved and the plan is written.
Close-out: Josh's decision in chat on 2026-12-10 is the evidence; finish.js review found nothing to cancel or defer and no decision records.

Also raised by the same review and left as is: a hand session's Gate 1 approval is a record Claude writes when Josh approves in chat, and nothing stops a session clearing `MENDIX_AUTONOMOUS_RUN` to take the hand route. The gate catches slips, not deliberate circumvention, the same as the approval hook. Not a decision unless Josh wants one.
