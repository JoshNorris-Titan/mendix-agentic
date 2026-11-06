---
id: SPB-179
title: "Ameristar's mirror flows are behind its model: re-pull them"
type: bug
status: done
priority: P2
epic: SPB-097
estimate: S
assignee: josh
labels: [ameristar]
depends_on: []
requested_by: 
---

# SPB-179 — Ameristar's mirror flows are behind its model: re-pull them

## Context

Found by SPB-177 on the real Ameristar Orion X mirror under suite 1.17.0, and there before the upgrade: `flows:check` FAILs with 13 generated flow files drifted from the model (`Core/SUB_TestData_Reset_OneAccountPerRole.ts` missing; the six `Main/ACT_WorkItem_Open*` flows now keep the result of `Main.SUB_WorkItem_SetLock` as `Locked`; and others). The checkout is clean and its model was last committed 2026-10-29; the mirror's flows were last committed 2026-11-04 (7fca69a, the proof-of-concept work saved as it stood), and the upgrade changed nothing that generates flows (only `src/config.ts` gained three settings). The spb-126-proof copy had regenerated flows and passed. Evidence: `planning/reviews/spb-177-evidence/am-check.txt`.

## Acceptance criteria

- [x] `npm run flows:generate` in the mirror; each changed flow checked for what it changes in the mirror's behaviour, and `flows:check` is PASS
- [x] Ameristar's `npm run check` output in Notes with no `flows:check` failure

## Notes

Done 2026-11-05 (orchestrated pass): `npm run flows:generate` from the last build's model.mdp changed 13 files (new Core.SUB_TestData_Reset_OneAccountPerRole; Main.SUB_WorkItem_SetLock returns Boolean; ten ACT_WorkItem_Open* open only when it returns true). `flows:check`: SAME, 101 generated files match the model (planning/reviews/spb-179-evidence/am-flows-check-after.txt). `npm run check`: 4 pass, 2 pending (css:verify needs F5; no reference set), 0 fail (am-check-after.txt). Mirror commit 0209bb7, pushed. Fresh-context review: no findings on the flows.
