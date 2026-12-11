---
id: SPB-134
title: "Prove mf-build's step kinds and the queued-call check on tt-proof (11.12.2)"
type: task
status: done
priority: P3
epic: 
estimate: M
assignee: josh
labels: [authoring, suite, laptop]
depends_on: []
requested_by: 
---

# SPB-134 — Prove mf-build's step kinds and the queued-call check on tt-proof (11.12.2)

## Context

Split from SPB-056 (2026-12-11): its proof (planning/tools/prove-mf-build-steps.mjs) ran on the 11.12.6 throwaway and an 11.15.0 copy on studio-box, but tt-proof (11.12.2) lives on the laptop, so the 11.12.2 half wasn't run. Until it is, nothing in mf-build's current payloads is proven on 11.12.2: positions still go as x/y there (11.12.6 needed relativeMiddlePoint), and SPB-099's by-path read of the called microflow's /microflowReturnType is unproven there. 11.12.2 refuses unknown keys and answers a refused create success-shaped, so a wrong shape may look like success. Can share a laptop sitting with SPB-077 (also tt-proof).

## Acceptance criteria

- [x] On tt-proof (11.12.2, `planning\tools\open-app.ps1 -App tt-proof`), `prove-mf-build-steps.mjs tt-proof` sends every step kind (and a non-Void return), saving with `save-app.ps1` (11.12.2 writes stay in memory), and `mx check` has 0 errors after every flow; evidence in `planning/reviews/`
- [x] `mf-build --compare` matches the spec for every flow; the position shape for 11.12.2 is settled (x/y or `relativeMiddlePoint`) and mf-build sends it per version, with a test
- [x] SPB-099's refusal works on 11.12.2: a queued call to an Integer-returning flow exits 2 with nothing written; one that returns Nothing builds
- [x] `scripts.md`, `tested-limits.md` and `research-notes.md` say what is proven on 11.12.2 (a suite change ships as a release)

## Notes
- **2026-12-11, done on the laptop over SSH (autonomous session; Gate 1 and final approval skipped by Josh's
  pre-approval).** Evidence `planning/reviews/SPB-134-evidence/`. Module `ZZ_SaveTest`, the app's own UnitTesting.
  - Round 1 (mf-build as shipped, `run-round1.txt`, `*-round1.*`): Void and Helper sent and saved, but every object at
    0,0 (`--compare`: position 0,0, spec builds 100,200); `ZZ056_All`'s call 2 `partially succeeded (2 of 3)`:
    `Cannot set element-valued property 'range': it already has a non-null value`, which also left the log's second
    argument unsent (`mx check` `CE0720`).
  - Probe (`planning/tools/probe-mf-build-1112-2.mjs`, `probe-1112-2-tt-proof.json`, `probe-1112-2-run.txt`):
    `relativeMiddlePoint` is taken on 11.12.2 (read back 100,200 / 250,200 / 400,200). The retrieve constructor gives
    the source `{"$Type":"Microflows$ConstantRange","singleObject":false}`; setting the CustomRange, setting `null`
    first (one call or two), a `range` inside the constructor (accepted, dropped) and a whole `RetrieveAction`
    element (accepted, becomes an empty by-association retrieve) all fail to set it.
  - Decision (recommended option): mf-build sends `relativeMiddlePoint` on 11.12.2 (as on 11.12.6) and refuses a
    retrieve with `range` on 11.12.2 (`CAN'T BUILD on 11.12.2`, exit 2, nothing written; a split's branches too);
    tests in `test/mf-build.test.mjs` (20/20 pass after the review fixes). The prove script proves the refusal on 11.12.2 and sends
    `ZZ056_All` without the range there.
  - Round 2 (`run-round2.txt`, `mf-build-steps-tt-proof.json`): ALL PASS. Refusal of the ranged spec ok; Void, Helper,
    All sent (All: create + 3 update calls), saved by `save-app.ps1` (`by File > Save All`), `mx check` 0 errors;
    `--compare` matched all three (All: 27 objects, 25 flows, 28 operations in 3 calls; read path by path in 14 calls).
  - SPB-099 on 11.12.2: a queued call to `ZZ056_Helper` (Integer) `REFUSED ... (Studio Pro: CE7033)`, exit 2, nothing
    written; a queued call to `ZZ056_Void` builds, and `ZZ056_All`'s queued call (fixed retry) passes `mx check`.
  - Docs: `scripts.md`, `tested-limits.md` (new 11.12.2 section), `research-notes.md` (+ html rebuilt). Ships in the
    next suite release (changelog fragment handed to the orchestrator). Criterion 4 stays unticked until that
    release (2.30.0) ships: the docs are written, the release is pending.
  - Clean-up: the proof's flows and queue removed by the script; the entities ZZ056_Item/ZZ056_Tag went with the
    tt-proof restore from a file backup.
- **Review follow-up (2026-12-11).**
  - The probe record `probe-1112-2-tt-proof.json` is from a `--keep` run (the last of three probe runs), so
    `ZZ_SaveTest.ZZ134_Pos`, `ZZ134_Range`, `ZZ134_Range_rangeInConstructor` and `ZZ134_Range_fullElement` were left in
    tt-proof until deleted through the model service (a small script, `del134.mjs`, DELETE by unit id; all 200). They
    were deleted before round 2, so round 2 ran without them. The extra read of the whole-element flow was
    `ped_read_document` on `ZZ_SaveTest.ZZ134_Range_fullElement` with paths `/objectCollection/objects/1/action`,
    `.../action/retrieveSource` and `.../retrieveSource/range` (a one-off MCP call; its answer is in the run log
    `probe-1112-2-run.txt`, last line).
  - The probe now builds its payloads with 11.12.6's shapes (what it sent on 11.12.2 that day), so it re-runs against
    the fixed mf-build, and a re-run writes a stamped file beside the record.
- 2026-12-11 review of the fix commit: the starter's `migrations.md` change ships as mendix-starter 2.3.1 alongside mendix-agentic 2.30.0. `del134.mjs` (the ZZ134_* clean-up) wasn't kept; it was a one-off delete of those flows through the model service.
- 2026-12-11: shipped in mendix-agentic 2.30.0 and mendix-starter 2.3.1 (e77aba6; main, release and both tags equal). Full suite 821 tests, 815 pass, 0 fail, 6 skipped; starter 15/15; planning 33/33 (planning/reviews/release-2.30.0/full-suite-main.txt).
