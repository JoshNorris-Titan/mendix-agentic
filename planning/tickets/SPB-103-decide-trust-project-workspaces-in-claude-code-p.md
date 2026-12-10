---
id: SPB-103
title: "Decide: trust project workspaces in Claude Code per workspace"
type: spike
status: done
priority: P3
epic: 
estimate: S
assignee: josh
labels: [decision, for-josh]
depends_on: []
requested_by: 
---

# SPB-103 — Decide: trust project workspaces in Claude Code per workspace

## Context

From SPB-084 (2026-12-10): an untrusted workspace loses only its permissions.allow; kickoff never trusts a workspace (that writes ~/.claude.json and widens every unattended session). Josh decides whether to trust each project workspace himself, once, so hand sessions get the project's allow list.

## Acceptance criteria

- [x] Josh decides how project workspaces are trusted
- [x] The change is filed as its own ticket

## Notes

2026-12-10, Josh: "we'll just trust all workspaces and have some we change that on." Trust every project workspace by default, with a per-project way to opt one out. Filed as SPB-105.
Close-out: Josh's decision in chat on 2026-12-10 is the evidence; finish.js review found nothing to cancel or defer and no decision records.
