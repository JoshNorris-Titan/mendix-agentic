---
id: SPB-197
title: "Old proof copies on studio-box-2 share Ameristar's and Titan Time's review ports"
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

# SPB-197 — Old proof copies on studio-box-2 share Ameristar's and Titan Time's review ports

## Context

From SPB-140/148 (2026-12-17). Since 2.35.0 the workspace doctor warns when another workspace on the machine uses the same review port. On studio-box-2, C:\Users\Josh\Mendix\spb-1115-proof still has Ameristar Orion X's ports (7790, 8790, 8810) and spb-072-proof has Titan Time's 8811, so both real projects will warn on every upgrade. The laptop's *.moved-2026-12-09 backups beside the originals likely clash the same way. Retire or re-port them; studio-box-1 probably has the same copies.

## Acceptance criteria

- [x] Each proof copy or backup that clashes is either retired (deleted, with Josh's OK) or given ports of its own
- [x] The workspace doctor in Ameristar Orion X and Titan Time no longer warns about a review port on any machine checked

## Notes
- 2026-12-18 (wave 3), Josh chose new ports, nothing deleted. **studio-box-2:** spb-1115-proof had Ameristar's 7790/8790/8810 and its app id; now mcp 7793, model 8793, review 8815, app `ameristar-1115-proof` (+ .mcp.json); spb-072-proof review 8811 -> 8816; backups `*.before-spb-197` beside each; apps.json `ameristar-1115-proof` port 7793. **Laptop:** review ports of Ameristar/Talon/Titan Time `.moved-2026-12-09` backups, spb-072-proof, spb-110-proof and spb-starter -> 8850-8855 (backups `C:\Users\Josh\Mendix\_sb-backups\SPB-197-20261218\`). Doctor (2.36.0's, since workspaces run 2.34.2 which has no port check): before, Ameristar and Titan Time warned on both machines; after, no review-port warning in any workspace on either (`planning/reviews/SPB-197-evidence/summary.txt`, `doctor-after.txt`, `laptop-summary.txt`, `laptop-doctor-*`). studio-box-1 unreachable from box 2 (key refused): SPB-219.
- 2026-12-18 close-out: discovered work filed as SPB-216 to SPB-221; nothing invalidated or deferred; no decision records.
