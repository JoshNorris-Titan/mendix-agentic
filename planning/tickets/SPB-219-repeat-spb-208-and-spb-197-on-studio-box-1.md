---
id: SPB-219
title: Repeat SPB-208 and SPB-197 on studio-box-1
type: chore
status: done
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

- [x] Nothing on studio-box-1 reads %LOCALAPPDATA%\spb-box (searched); its token files, if any, are deleted
- [x] Every proof copy or backup on studio-box-1 that shares a real project's review port has ports of its own, and 2.36.0's doctor in Ameristar Orion X and Titan Time there shows no review-port warning
## Notes

2026-12-18, wave 4 (box 1 reached through the laptop). Evidence: planning/reviews/SPB-219-evidence/ (summary.txt first).
- spb-box: searched ~179,000 script/config files under C:\Users\josh52 and C:\Users\Josh, all 277 scheduled tasks, env vars, processes, Run keys, startup folders. Only hand-run code reads it (probe-json-structures.mjs in 2.22.0/2.25.0 caches, old tools in stale worktrees). Deleted 3 token files (ameristar-1115-proof, ameristar-1117, throwaway); empty folder kept. box1-spb-box-search*.txt, box1-spb-box-delete-and-caches.txt.
- Ports: spb-1115-proof -> MCP 7793, model 8793, review 8815, own app id, .mcp.json 7793; spb-072-proof review 8811 -> 8816; Talon Scheduler review 8810 -> 8812 in the working tree only (its committed value since SPB-148; workspace is behind, SPB-230). Backups .before-spb-219 beside each file. Box 1 has no 2.36.0+ installed (newest 2.34.2), so the released 2.37.0 doctor from box 1's checkout was used: no review-port warning in Ameristar, Titan Time, Talon, Purchasing, WebCoQuote or either proof copy (box1-doctor-before/after.txt, box1-ports.txt).
- Old caches: none deleted, by SPB-208's rule (caches went to SPB-220). Also: box 1 checkout pulled cf192ba -> 8edd9a5 and install.ps1 run (SPB-204-evidence/box1-pull-and-install.txt).
- Follow-ups: SPB-230 (box 1 Talon workspace behind), SPB-231 (stale worktrees on box 1).

