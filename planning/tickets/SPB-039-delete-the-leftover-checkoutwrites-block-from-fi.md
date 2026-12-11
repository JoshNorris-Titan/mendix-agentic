---
id: SPB-039
title: "Delete the leftover checkoutWrites block from five projects' settings"
type: chore
status: done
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
- [x] Ameristar Orion X's has none (on a ticket branch)
- [x] WebCoQuote's has none (working tree only, never committed)
- [x] DataConnect's has none
- [x] Purchasing's has none
## Notes
- 2026-12-11 (autonomous session, studio-box): Titan Time already has no checkoutWrites block (read on studio-box). Ameristar Orion X: removed on local branch ticket/SPB-039-drop-checkoutwrites, commit 3f98a56 (5 lines, file still valid JSON), not pushed (team remote); Ameristar left on main. WebCoQuote, DataConnect and Purchasing are on the laptop, unreachable over SSH this session: left open.
- 2026-12-11 (from studio-box over SSH to the laptop): WebCoQuote's .claude/mendix-project.json has no checkoutWrites block (read; nothing changed). DataConnect and Purchasing: the 5-line block (allowedPaths [".claude/lint-rules"]) removed, every other key unchanged, both still valid JSON; backups in C:\Users\Josh\Mendix\_sb-backups\DataConnect-20261211-134520 and Purchasing-20261211-134521. Both workspaces are on suite 2.13.0, which no longer reads the block (removed in 2.12.0). These workspace folders aren't git repositories, so nothing to commit. Ameristar: done on its ticket branch ticket/SPB-039-drop-checkoutwrites (3f98a56), for Josh to merge.
