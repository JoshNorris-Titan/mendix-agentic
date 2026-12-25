---
id: SPB-303
title: Closing a Studio Pro that only asks to save is a forced stop in revive.mjs
type: bug
status: in-progress
priority: P2
epic: SPB-253
estimate: 
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-303 — Closing a Studio Pro that only asks to save is a forced stop in revive.mjs

## Context

Found by SPB-301 on 2026-12-25. `revive.mjs` stops a Studio Pro by force when it hasn't closed after 20 s, also when all it does is ask whether to save a document. An edit a person hadn't saved is then lost. `close-app.ps1` answers that question Save since SPB-301. If this isn't done, reviving a Studio Pro can still lose an unsaved edit; it does say so.

## Acceptance criteria

- [ ] When Studio Pro asks to save on closing, `revive.mjs` answers Save and names the document before it goes on
- [ ] It stops Studio Pro by force only when it doesn't answer, and says that any unsaved edit in it is lost

## Notes
