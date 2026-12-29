---
id: SPB-321
title: "revive.mjs doesn't take a Studio Pro whose web page crashed for one that works"
type: bug
status: cancelled
priority: P3
epic: 
estimate: 
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-321 — revive.mjs doesn't take a Studio Pro whose web page crashed for one that works

## Context

Found by reading during SPB-306, not reproduced. After "WebView2 process failed" (seen on 11.16.0, tested-limits.md) Studio Pro can still answer on its port while its editors are dead. `revive.mjs` may count that as answering and leave it.

## Acceptance criteria

- [ ] It is known whether revive.mjs does this, from a stand-in or a real case
- [ ] If it does, it says so and restarts that Studio Pro when nothing is unsaved

## Notes

**Cancelled 2026-12-28 by Josh.** Found by reading the code, never seen to happen. **Trigger to reopen:** `revive.mjs` leaves a Studio Pro with dead editors running.
