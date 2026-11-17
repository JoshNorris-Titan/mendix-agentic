---
id: SPB-030
title: Release the JSON route and prove it on Titan Time and Ameristar copies
type: task
status: in-progress
priority: P1
epic: SPB-026
estimate: M
assignee: josh
labels: [studio-pro, release]
depends_on: [SPB-028, SPB-029]
requested_by: 
---

# SPB-030 — Release the JSON route and prove it on Titan Time and Ameristar copies

## Context

Ship the JSON route (SPB-028) and mapping findings (SPB-029) as a suite release, then prove it on real-project copies, including 11.15.

## Acceptance criteria

- [ ] `plugin.json` version bumped; `CHANGELOG.md` says what each project gets, naming Titan Time, WebCoQuote, DataConnect, Purchasing (11.12.2), Brookfield (11.12.6) and Ameristar (11.15)
- [ ] `research-notes.md` updated and `research-notes.html` rebuilt; plugin tests pass
- [ ] Fresh no-context review of the diff; findings fixed or answered
- [ ] The suite's own path runs live under a real plan approval: `json.mjs create`, `update` and `mapping` through `model.mjs` (Gate 3, time limit, the command line), on 11.12.2 and 11.15.0
- [ ] `autonomous.modelPort` is set for Brookfield, DataConnect and Purchasing (they have none yet), so their Studio Pro opens with the model service
- [ ] At runtime the app imports a sample message through a `json.mjs mapping` import mapping and exports it back through the export mapping, on 11.12.2 and 11.15.0
- [ ] One ticket-sized JSON change runs end to end on a Titan Time proof copy (11.12.2) and on the Ameristar proof copy (11.15.0)

## Notes
