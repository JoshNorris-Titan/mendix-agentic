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
- 2026-11-13 (SPB-283 rollout): hit again — four parallel upgrade runs (TT, BF, AM, DC) all refused on the shared marketplace clone (config lock, shallow.lock, EBUSY); each succeeded when re-run one at a time.
