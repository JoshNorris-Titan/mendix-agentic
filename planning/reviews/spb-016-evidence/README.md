# SPB-016 evidence: live run on the throwaway (11.12.6, port 7796), 2026-11-16

First attempt blocked at Studio Pro's sign-in window (`live-run-blocked.md`). On the retry the
"Sign In Later" button was clicked through UI Automation, and the app opened.

1. `plan --entity MyFirstModule.ZZ_AccessItem2 --role MyFirstModule.User --xpath-has "Amount > 0" --member Amount --rights ReadOnly`
   (a first plan with `--rights ReadWrite` said ALREADY: SPB-015's probe had left Amount at ReadWrite):
   matched rule 0, printed one call; output `plan.log`, snapshot `snapshot.json`.
2. The printed call written with `scripts/mcp-call.mjs 7796 ped_update_document ...`: `write.log` (SUCCESS).
3. `check --snapshot snapshot.json`: `check.log`, one CHANGED line (Amount ReadWrite -> ReadOnly), nothing
   else moved, **exit 0**.

Studio Pro closed afterwards (process stopped; the throwaway has no unsaved state on 11.12.6).

## Live run 2 (be9f5ea code, error check in check)

Sign In Later clicked; plan (Amount back to ReadWrite) `live-run-2-plan.log`, snapshot `live-run-2-snapshot.json`, write `live-run-2-write.log` (SUCCESS), check `live-run-2-check.log`: one CHANGED, "ERROR CHECK clean", exit 0. Studio Pro closed after.
