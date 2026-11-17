---
id: SPB-040
title: Prove restructure on nanoflows, snippets, enumerations and constants
type: task
status: ready
priority: P2
epic: 
estimate: M
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-040 — Prove restructure on nanoflows, snippets, enumerations and constants

## Context

Follow-up to SPB-037 (2026-11-17). restructure.mjs (delete, rename, move) was proven on microflows, pages, folders and modules only, on 11.12.6 and 11.15.0. Josh released 2.13.0 without the other types to keep moving. Until proven, a delete or move of a nanoflow, snippet, enumeration or constant may leave references the scan doesn't know how to fix.

## Acceptance criteria

- [ ] prove-restructure.mjs has cases deleting, renaming and moving a nanoflow, a snippet, an enumeration and a constant, each with a dependent that is fixed or deleted along, undone exactly.
- [ ] They pass on the throwaway (11.12.6) and the Ameristar proof copy (11.15.0); any type that can't be handled is refused with a STOP and named in scripts.md.
- [ ] Shipped as a mendix-agentic release.

## Notes
