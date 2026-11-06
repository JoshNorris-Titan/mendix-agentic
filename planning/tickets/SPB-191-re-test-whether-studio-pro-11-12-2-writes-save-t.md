---
id: SPB-191
title: Re-test whether Studio Pro 11.12.2 writes save themselves
type: spike
status: backlog
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-191 — Re-test whether Studio Pro 11.12.2 writes save themselves

## Context

From SPB-161 (2026-11-05): Titan Time's notes say 11.12.2 writes don't save themselves; the wq-proof notes say they do. The hook treats 11.12.2 as not saving. Measure on tt-proof and set writesSaveThemselves (hooks/lib.mjs) and tested-limits.md from the result.

## Acceptance criteria

- [ ] 

## Notes

SPB-151 (2026-11-05): on tt-proof (11.12.2) the port's writes were on disk by the time Studio Pro closed, with no save prompt - evidence that 11.12.2 writes may save themselves.

Again 2026-11-05 (SPB-151 live-2): tt-proof's 11.12.2 port writes were on disk when Studio Pro closed, no save prompt.
