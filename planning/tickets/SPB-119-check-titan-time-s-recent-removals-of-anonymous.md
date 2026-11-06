---
id: SPB-119
title: "Check Titan Time's recent removals of anonymous access against the app today"
type: task
status: in-progress
priority: P2
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-119 — Check Titan Time's recent removals of anonymous access against the app today

## Context

SPB-103's history replay (anon-access.mjs over 756 commits of the tt-proof copy, reviews/spb-103-evidence/r6-tt-history-scan.txt) found 15 commits that removed anonymous grants. Several are deliberate (role renamed, Customer role removed, OIDC off, lint clean-up). Check the recent ones against Titan Time's main today, above all 25959982 (2026-10-01, 'bugfixes': Main.Anonymous removed from SUB_GetAttchmentDocmentslist, SUB_ShowAttachmentDocument, SUB_downladAttachment), and also c8cb6095, b2202878, 0e5d73ea, 64a19fb4. For each: intended, or a grant to restore (a Titan Time ticket). Read-only here; any fix is Titan Time's own work. Josh chose this on reviews/spb-103-evidence.html, 2026-11-03.

## Acceptance criteria

- [ ] 

## Notes
