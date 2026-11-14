---
id: SPB-280
title: upgrade-suite — two upgrades at once collide on the shared marketplace clone
type: bug
status: backlog
priority: P3
epic: SPB-265
estimate: S
assignee: josh
labels: [suite]
depends_on: []
requested_by: 
---

# SPB-280 — upgrade-suite — two upgrades at once collide on the shared marketplace clone

## Context

SPB-269 rollout ran three upgrade.mjs at once; claude plugin marketplace update failed with shallow.lock File exists / EBUSY / remote did not send all objects in ~/.claude/plugins/marketplaces/mendix-agentic..clone. A rerun worked. upgrade.mjs should take a machine-wide lock or retry, and say so.

## Acceptance criteria

- [ ] 

## Notes
