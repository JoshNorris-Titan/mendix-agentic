---
id: SPB-042
title: Find why Studio Pro sometimes hangs on a model-service module create or delete
type: spike
status: done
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

- [x] A repro script times module create/delete rounds through the model service and records which call stalls and what still answers (planning/tools/repro-module-hang.mjs)
- [x] The repro rate and conditions are recorded in research-notes and studio-pro-authoring scripts.md, with the cause marked unknown
- [x] Advice for sessions is written down (about 15 s between module creates/deletes, an unproven precaution; a module call with no answer in 2 minutes is this hang)

## Notes

### Seen in SPB-040 (2026-11-17, ameristar-proof 11.15.0)
- Reproducible: in one Studio Pro session, `prove-restructure.mjs` passed the first case, and the next case's fixture setup stalled every time (model-service writes >120 s). After that, writes failed at once with "Cannot store folder 'X' because its container (module 'ZZ_RA') is not yet in the database": the module was in memory but never saved. Reads still answered.
- Twice it stalled on the first case in a fresh session, at `POST /model/units` creating the second probe module (`Projects$Module ZZ_RB`), and twice on the clean-up's module `DELETE`. Every stalled call was a module create or delete; document writes never stalled.
- Workaround used: one case per session (close, discard, reopen). The proof now names the stalled call in its error (`planning/tools/prove-restructure.mjs`, `ms()`). Evidence: `planning/reviews/spb-040-evidence/ameristar-proof-*.json` (`tidy` and `error` fields).

### Seen in SPB-041 (2026-11-18, throwaway 11.12.6)
- Same pattern on 11.12.6: four stalls in four Studio Pro sessions, every one a module create (`POST /model/units` ZZ_RB) or the clean-up's module `DELETE`, each after the session had run `check-all.mjs` (a second MCP client beside the proof's own). Once stalled, MCP stopped answering (`mcp-ping` timed out) while the model service still answered reads. Killing Studio Pro lost every change since its last save (the ZZ_ modules were gone on reopen). Evidence: `planning/reviews/spb-041-evidence/*.json` (`tidy`, `error`).

2026-12-10 (autonomous session wave 1, spike):
- Findings on the throwaway (11.12.6): two module calls of the same kind in a row stalled in 2 of 8 rounds (second delete, session b; second create, session c); 19 rounds without that never stalled; 6 rounds with 15 s gaps didn't stall (~18% likely by chance). A stall: the change is made and the .mpr written, but the MCP call never answers; reads still answer; only a force-stop recovered. Cause not found. Open lead: both stalls came near Studio Pro's failing background git fetch.
- Code: 200b833, 244bc58 (repro script, scripts.md advice, research-notes). Evidence: planning/reviews/spb-042-evidence/module-hang-*.json.
- Review: one no-context round corrected the counts and the strength of the advice.
- Released in mendix-agentic 2.25.0 / mendix-starter 2.2.0 (commit 3f71bef; main, `release` and both tags at 3f71bef, checked with git ls-remote). Main after all merges: suite 680/686 pass, 0 fail, 6 skipped; starter 12/12.
- Follow-ups filed: the git-fetch lead; restructure.mjs waits after module create/delete and removes the leftover themesource folder.
- Follow-ups: SPB-098, SPB-101.
