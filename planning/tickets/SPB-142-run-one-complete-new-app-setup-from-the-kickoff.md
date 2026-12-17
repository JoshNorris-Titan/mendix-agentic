---
id: SPB-142
title: Run one complete new-app setup from the kickoff with mendix-starter 2.3.0
type: task
status: cancelled
priority: P3
epic: 
estimate: M
assignee: josh
labels: [starter]
depends_on: []
requested_by: 
---

# SPB-142 — Run one complete new-app setup from the kickoff with mendix-starter 2.3.0

## Context

From SPB-097 (2026-12-11): mendix-starter 2.3.0 (with mendix-agentic 2.28.0) makes setup run setup.mjs, revive.mjs --model-service, setup-approval.mjs start/end and jobs.mjs itself. The live proof ran those steps one by one on the 11.12.6 throwaway made starter-style in place, not as one real setup from the kickoff through the starter's skills, so the hand-offs between the skills (scaffold-workspace check 3, Sitting A/B, the final pass) haven't run together.

## Acceptance criteria

- [ ] A new app set up from the kickoff with mendix-starter 2.3.0 and mendix-agentic 2.28.0: scaffold-workspace runs `setup.mjs` and `revive.mjs --model-service`, setup starts its approval, `jobs.mjs` makes `Core.ChangeLog_Prune` in `997. Scheduled Events`, and the final pass ends the approval; each step's output saved
- [ ] No scheduled event is parked under Sitting B6; `mx check` 0 errors at the end; `setup-approval.mjs status` closed after the final pass
- [ ] Anything that broke is filed as a ticket

## Notes

Cancelled 2026-12-17: Josh dropped the tickets that only test something already built. The live check described here was not done.
