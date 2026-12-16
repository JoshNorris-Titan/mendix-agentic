---
id: SPB-185
title: screen-demo — look only holds against real Mendix requests
type: bug
status: done
priority: P1
epic: SPB-167
estimate: M
assignee: josh
labels: [screen-demo]
depends_on: []
requested_by: 
---


# SPB-185 — screen-demo — look only holds against real Mendix requests

## Context

From SPB-169 (2026-12-15): the look-only network guard refuses commits, deletes and microflow calls whose names read as a change, proven only against the test app's request format. Newer Mendix (10, 11) can call microflows by operation id, which carries no readable name, so those calls would pass the guard and could save on dev. Needs the real request shapes from a deployed app, read from a look-only run that only views.

## Acceptance criteria

- [x] The request shapes a deployed Titan Time dev app sends for viewing, picking and saving are recorded from a look-only run that saves nothing, and written in this ticket's Notes
- [x] The guard refuses every save-shaped request in those shapes (including microflow calls by operation id that aren't known to be safe), shown by a fixture test using those shapes
- [x] The look-only invoice-month recording on dev still runs end to end with the guard on

## Notes

Evidence (2026-12-15):
- Request shapes from Titan Time dev, look-only run of the invoice-month steps with record:false (manual_hr, nothing saved), log in scratchpad tt/xas-log.jsonl. 34 POSTs to /xas/: login, get_session_data x3, logout, and 28 runtimeOperation calls by operationId only, no names. Two shapes, matching mxui's own senders (yd and Ls, read from the served client code): 23 data-source reads carry `options` (list views, data views, combo box options); 5 microflow calls carry `validationGuids` (on-change calls on the HR dashboard Sent tab and the Monthly Hours month/year pickers). The page code maps each operationId to its widget (e.g. lEm9quGViF6/qlIX7u7qnA is the Monthly Hours onChangeEvent callMicroflow); microflow names are not in the client. Client saves go out as action commit/delete with params.guids; offline sync as synchronize_objects.
- Guard (lib/env.mjs xasChange, demo-lib networkGuard): commit, delete and synchronize_objects with changes/deletes refused; a runtimeOperation read (has options) goes ahead; an unnamed microflow call (validationGuids/asyncid, no options) goes ahead only while a step is acting or within 5 s after it (click, pick, type, radio, go, the sign-in's page load), else refused as "runtimeOperation <id> (a microflow call no step started)". Named executeaction calls keep the word check.
- Tests: unit "the look-only network check on Mendix 10/11 request shapes, as Titan Time dev sends them (SPB-185)" (real ids and shapes); live "look only on a deployed environment..." now also clicks btnOpenReport (unnamed call allowed) and btnTimer (call 9 s later refused, never reaches the app). 5/5 look tests pass. Can fail: recentlyActed forced true makes the live test fail (Missing expected rejection).
- Real run with the new guard: probe-xas.mjs on Titan Time dev, look only: LOOKED, no LOOK-ONLY, 5 microflow calls and 23 reads went through.
- Limit, said plainly: a microflow a permitted step starts can still commit on the server; the browser can't see that. The word check on the step's control is what stands in front of it.

Close-out (2026-12-16, approved by Josh on planning/reviews/spb-167-evidence.html; shipped in 2.34.0 and 2.34.1). Discovered: work found on the way is filed as SPB-186 (masked field saved with its mask), SPB-187 (spike: read which microflows save from the model) and SPB-188 (before-recording gate, measured time table). Invalidated: none; SPB-166 was already cancelled at Gate 1 and folded into SPB-171/174/175. Deferrable: the ready queue (SPB-111, SPB-143, SPB-154) is unrelated and stays. Assumptions: no decision records exist (planning/decisions/ is absent).
