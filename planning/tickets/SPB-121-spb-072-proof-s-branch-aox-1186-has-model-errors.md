---
id: SPB-121
title: "spb-072-proof's branch AOX-1186 has model errors"
type: chore
status: done
priority: P3
epic: 
estimate: 
assignee: josh
labels: [11.17, proof]
depends_on: []
requested_by: 
---

# SPB-121 — spb-072-proof's branch AOX-1186 has model errors

## Context

Seen in SPB-095's 11.17 re-proof (planning/reviews/SPB-095-evidence/main-1117-run-app-start.txt): the proof copy C:\Users\Josh\Mendix\spb-072-proof on ticket/AOX-1186 can't run ('contains errors'). That made the run-app proof stop at the errors dialog; a proof that needs the app running there can't use it as is. A proof-copy note, low priority.

## Acceptance criteria

- [x] The errors are listed (mx check) in Notes and either fixed on the proof copy or the copy is noted as unrunnable in apps.json / research notes

## Notes
- 2026-12-18 (wave 3, studio-box-2): the copy is on `ticket/SPB-153-proof2` (b72ebf2), not AOX-1186. `mx check` 11.17.0 on a clone of `ticket/AOX-1186` (bedf4bf) and on a copy of the current tree: **0 errors** both, exit 0 (`planning/reviews/SPB-121-evidence/mx-check.txt`). The Run refusal isn't the model: 11.17.0's JdkLocations name JDKs not installed on the box (filed as SPB-216). Noted as unrunnable for app-running proofs in research-notes.md ("spb-072-proof can't run the app"); no model change.
- 2026-12-18 close-out: discovered work filed as SPB-216 to SPB-221; nothing invalidated or deferred; no decision records.
