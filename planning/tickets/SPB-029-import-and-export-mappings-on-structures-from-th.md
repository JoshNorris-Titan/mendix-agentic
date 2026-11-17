---
id: SPB-029
title: Import and export mappings on structures from the new route
type: story
status: in-progress
priority: P2
epic: SPB-026
estimate: M
assignee: josh
labels: [studio-pro, integrations]
depends_on: [SPB-028]
requested_by: 
---


# SPB-029 — Import and export mappings on structures from the new route

## Context

`integrations.md` already doubts import mapping elements are authorable over MCP. Prove import and export mappings on a structure made by SPB-028's route, on all three versions, and document what still needs Studio Pro.

## Acceptance criteria

- [ ] An export mapping and an import mapping are created on an SPB-028 structure on 11.12.6, 11.12.2 and 11.15.0, read back, and error-checked; evidence in `planning/reviews/spb-029-evidence/`
- [ ] Where mapping elements can't be authored, the hand-off (mapping table for Josh) is documented, and it's the same on every version unless evidence shows a difference
- [ ] `integrations.md` and `tested-limits.md` updated

## Notes

From SPB-027: 11.12.x MCP refuses JSON structures entirely. Expect mappings to need the model service too; probe MCP first, then the model service, on each version.
