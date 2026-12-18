---
id: SPB-197
title: "Old proof copies on studio-box-2 share Ameristar's and Titan Time's review ports"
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

# SPB-197 — Old proof copies on studio-box-2 share Ameristar's and Titan Time's review ports

## Context

From SPB-140/148 (2026-12-17). Since 2.35.0 the workspace doctor warns when another workspace on the machine uses the same review port. On studio-box-2, C:\Users\Josh\Mendix\spb-1115-proof still has Ameristar Orion X's ports (7790, 8790, 8810) and spb-072-proof has Titan Time's 8811, so both real projects will warn on every upgrade. The laptop's *.moved-2026-12-09 backups beside the originals likely clash the same way. Retire or re-port them; studio-box-1 probably has the same copies.

## Acceptance criteria

- [ ] Each proof copy or backup that clashes is either retired (deleted, with Josh's OK) or given ports of its own
- [ ] The workspace doctor in Ameristar Orion X and Titan Time no longer warns about a review port on any machine checked
- [ ] 

## Notes
