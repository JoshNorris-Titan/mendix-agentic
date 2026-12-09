---
id: SPB-073
title: "Gate 5: the local build replaces the whole-app error sweep"
type: task
status: in-progress
priority: P1
epic: 
estimate: S
assignee: josh
labels: [gate-5, error-check]
depends_on: []
requested_by: 
---

# SPB-073 — Gate 5: the local build replaces the whole-app error sweep

## Context

Gate 5 step 1 asked for ped_check_errors over the whole app. On 11.12.x that means naming every document; in a Titan Time Gate 5 run on 11.12.6, 7 batches of 20 (140 documents) timed out at the connection's 30-second limit and were re-checked one at a time. Every written document is already checked at Gate 3, and Gate 5 builds and starts the app for the unit tests; a local build refuses on any error in the app, so a clean build and start is the whole-app check. Spec from Josh, 2026-12-09.

## Acceptance criteria

- [ ] `gate-5-prove` step 1 uses the local build and start as the whole-app check; `ERROR CHECK` reports the build's result; a failed build's errors are quoted and the ones this change caused are fixed.
- [ ] Where running the app isn't allowed or there is no local run, the fallback checks the plan's documents and says the whole app was not checked.
- [ ] The 11.15.x one-call form decided (recommendation and pick recorded in Notes).
- [ ] No other text asks for the whole-app sweep as a Gate 5 step; the mentions kept are listed with why.
- [ ] The Gate 3 after-write check, the Check ID handling and the safety floor are unchanged.
- [ ] `instruction-texts.test.mjs` matches; the suite's tests pass.
- [ ] CHANGELOG entry; released (tag, `main`, `release` branch).

## Notes

Josh's request (2026-12-09) gave the full spec and asked for a recommendation and a pick on the 11.15.x form,
so it stands as the approved Gate 1 for this ticket.

Worked in a separate worktree (`C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic-gate5`, branch `gate5-no-sweep`)
because another session had uncommitted 11.17 work (SPB-066..072) in the main checkout.
