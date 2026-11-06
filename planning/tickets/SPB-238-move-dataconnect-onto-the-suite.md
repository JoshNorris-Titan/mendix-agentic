---
id: SPB-238
title: Move DataConnect onto the suite
type: story
status: in-progress
priority: P1
epic: SPB-097
estimate: L
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-238 — Move DataConnect onto the suite

## Context

Josh asked (2026-11-06) to put the suite on DataConnect, C:\Users\Josh\Mendix\DataConnect-main (Studio Pro 11.12.2, MCP port 7782, a shared module embedded in Purchasing and other apps). It is not one of the four original projects. Today it runs its own local tooling: a 216-line CLAUDE.md, .claude hooks (guard-exec, pre-write-checkpoint, post-write-remind), 9 mxcli commands, 29 lint rules, .ai-context skills and mxcli. All of these are gitignored, so none are in the team repo. Unlike the other projects there is no workspace folder around the checkout: the checkout is the folder Claude runs in.

## Acceptance criteria

- [ ] 

## Notes

2026-11-06: Gate 1 at `reviews/spb-238-gate-1.html`, waiting on approval. Found while reading: the checkout is 24 commits behind `origin/main` and has an uncommitted `.gitignore` edit (left alone); its MCP port 7782 is Titan Time's (both 11.12.2, one global port setting); an external backup of its agent files is at `C:\Users\Josh\dataconnect-agentic-config`; tickets are `DC-###`, pasted, no Jira.
