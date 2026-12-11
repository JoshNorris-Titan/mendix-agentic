---
id: SPB-039
title: "Delete the leftover checkoutWrites block from five projects' settings"
type: chore
status: in-progress
priority: P3
epic: 
estimate: 
assignee: josh
labels: [suite, rollout, laptop]
depends_on: []
requested_by: 
---

# SPB-039 — Delete the leftover checkoutWrites block from five projects' settings

## Context

Found closing SPB-038 (suite 2.12.0 removed checkoutWrites.allowedPaths; the suite now ignores the block). Titan Time, WebCoQuote, Ameristar Orion X, DataConnect and Purchasing still carry it in .claude/mendix-project.json. Harmless; delete it when next touching each project's settings. WebCoQuote's tooling is never committed, so its edit stays local.

## Acceptance criteria

- [x] Titan Time's .claude/mendix-project.json has no checkoutWrites block
- [ ] Ameristar Orion X's has none (on a ticket branch)
- [ ] WebCoQuote's has none (working tree only, never committed)
- [ ] DataConnect's has none
- [ ] Purchasing's has none
## Notes
- 2026-12-11 (autonomous session, studio-box): Titan Time already has no checkoutWrites block (read on studio-box). Ameristar Orion X: removed on local branch ticket/SPB-039-drop-checkoutwrites, commit 3f98a56 (5 lines, file still valid JSON), not pushed (team remote); Ameristar left on main. WebCoQuote, DataConnect and Purchasing are on the laptop, unreachable over SSH this session: left open.
