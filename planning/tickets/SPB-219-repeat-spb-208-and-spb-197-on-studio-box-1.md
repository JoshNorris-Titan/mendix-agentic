---
id: SPB-219
title: Repeat SPB-208 and SPB-197 on studio-box-1
type: chore
status: in-progress
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-219 — Repeat SPB-208 and SPB-197 on studio-box-1

## Context

Split from SPB-208 and SPB-197 (2026-12-18). studio-box-1 refuses studio-box-2's SSH key, so its %LOCALAPPDATA%\spb-box token files, old suite caches and any proof copies sharing Ameristar's or Titan Time's review ports weren't checked. Do it from a session on studio-box-1 (or once box 2's key is accepted).

## Acceptance criteria

- [ ] Nothing on studio-box-1 reads %LOCALAPPDATA%\spb-box (searched); its token files, if any, are deleted
- [ ] Every proof copy or backup on studio-box-1 that shares a real project's review port has ports of its own, and 2.36.0's doctor in Ameristar Orion X and Titan Time there shows no review-port warning
- [ ] 

## Notes
