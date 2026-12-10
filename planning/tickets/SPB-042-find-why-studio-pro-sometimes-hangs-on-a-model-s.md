---
id: SPB-042
title: Find why Studio Pro sometimes hangs on a model-service module create or delete
type: spike
status: in-progress
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-042 — Find why Studio Pro sometimes hangs on a model-service module create or delete

## Context

Found in SPB-037 (2026-11-17). Saving a module's sortIndex hangs Studio Pro every time (handled: undo no longer does it). Separately, about twice in twenty proof runs a plain module create or delete through the model service never returned, Studio Pro's main thread stuck and MCP stopped answering; close, discard and reopen recovers. No cause found. Matters if sessions restructure modules often.

## Acceptance criteria

- [ ] 

## Notes

### Seen in SPB-040 (2026-11-17, ameristar-proof 11.15.0)
- Reproducible: in one Studio Pro session, `prove-restructure.mjs` passed the first case, and the next case's fixture setup stalled every time (model-service writes >120 s). After that, writes failed at once with "Cannot store folder 'X' because its container (module 'ZZ_RA') is not yet in the database": the module was in memory but never saved. Reads still answered.
- Twice it stalled on the first case in a fresh session, at `POST /model/units` creating the second probe module (`Projects$Module ZZ_RB`), and twice on the clean-up's module `DELETE`. Every stalled call was a module create or delete; document writes never stalled.
- Workaround used: one case per session (close, discard, reopen). The proof now names the stalled call in its error (`planning/tools/prove-restructure.mjs`, `ms()`). Evidence: `planning/reviews/spb-040-evidence/ameristar-proof-*.json` (`tidy` and `error` fields).

### Seen in SPB-041 (2026-11-18, throwaway 11.12.6)
- Same pattern on 11.12.6: four stalls in four Studio Pro sessions, every one a module create (`POST /model/units` ZZ_RB) or the clean-up's module `DELETE`, each after the session had run `check-all.mjs` (a second MCP client beside the proof's own). Once stalled, MCP stopped answering (`mcp-ping` timed out) while the model service still answered reads. Killing Studio Pro lost every change since its last save (the ZZ_ modules were gone on reopen). Evidence: `planning/reviews/spb-041-evidence/*.json` (`tidy`, `error`).
